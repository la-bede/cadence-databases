#!/usr/bin/env python3
# cadence-databases — local development server
# Copyright (C) 2026 cadence-databases contributors — AGPL-3.0-or-later
"""
Serves the site under /cadence-databases/ exactly like GitHub Pages will,
with a single-page-application fallback (every unknown route returns index.html)
and a small read-only proxy (/__proxy?url=...) used by the tracklist importers
(Bandcamp, Spotify embed pages) which cannot be fetched directly from a browser.

Usage:  python serve.py [port]
"""
import http.server
import os
import shutil
import socket
import subprocess
import socketserver
import sys
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
BASE = "/cadence-databases/"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000

PROXY_HOSTS = (
    "bandcamp.com",
    "open.spotify.com",
    "api.deezer.com",
    "www.deezer.com",
    "deezer.com",
    "link.deezer.com",
    "deezer.page.link",
    "api.discogs.com",
    "violoneux.fr",
)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".abc": "text/plain; charset=utf-8",
        # Cadence's recognition widget (vendor/cadence-embed/): WebAssembly is streamed only with this type.
        ".wasm": "application/wasm",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        if path in ("/", ""):
            self.send_response(302)
            self.send_header("Location", BASE)
            self.end_headers()
            return
        if path == BASE + "__proxy" or path == "/__proxy":
            return self.proxy(parsed.query)
        if not path.startswith(BASE):
            self.send_error(404)
            return
        rel = urllib.parse.unquote(path[len(BASE):])
        local = os.path.normpath(os.path.join(ROOT, rel))
        if not local.startswith(ROOT):
            self.send_error(403)
            return
        if rel and os.path.isdir(local) and os.path.isfile(os.path.join(local, "index.html")):
            rel = rel.rstrip("/") + "/index.html"
            local = os.path.join(local, "index.html")
        if rel and os.path.isfile(local):
            self.path = "/" + rel.replace(os.sep, "/") + (("?" + parsed.query) if parsed.query else "")
        else:
            # SPA fallback: the client-side router renders the route.
            self.path = "/index.html"
        return super().do_GET()

    def proxy(self, query):
        params = urllib.parse.parse_qs(query)
        url = (params.get("url") or [""])[0]
        host = urllib.parse.urlsplit(url).hostname or ""
        # violoneux.fr is only available over plain HTTP
        http_ok = host == "violoneux.fr" or host.endswith(".violoneux.fr")
        if not url.startswith(("https://", "http://") if http_ok else "https://") or not any(host == h or host.endswith("." + h) for h in PROXY_HOSTS):
            self.send_error(400, "URL not allowed")
            return
        try:
            body, ctype, final_url = fetch(url)
        except Exception as e:  # noqa: BLE001
            self.send_error(502, str(e)[:200])
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("X-Final-Url", final_url)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        sys.stderr.write("  " + (fmt % args) + "\n")


CURL = shutil.which("curl")
MARK = b"\n__CDB_PROXY__"


def fetch(url):
    """Some sites (Bandcamp) reject Python's TLS client: use curl when available."""
    if CURL:
        out = subprocess.run(
            [CURL, "-sSL", "--max-time", "25", "-A", UA, "-H", "Accept-Language: fr,en;q=0.8",
             "-w", "\n__CDB_PROXY__%{url_effective}\t%{content_type}\t%{http_code}", url],
            capture_output=True, timeout=30, check=False,
        )
        if out.returncode == 0 and MARK in out.stdout:
            body, _, tail = out.stdout.rpartition(MARK)
            final_url, ctype, code = tail.decode("utf-8", "replace").split("\t")
            if code.startswith("2"):
                return body, ctype or "text/html; charset=utf-8", final_url
            raise RuntimeError(f"HTTP {code}")
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "fr,en;q=0.8"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read(), r.headers.get("Content-Type", "text/html; charset=utf-8"), r.geturl()


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128  # 5 by default: a browser opening more connections at once was refused some files


if __name__ == "__main__":
    with Server(("0.0.0.0", PORT), Handler) as httpd:
        print(f"cadence-databases : http://localhost:{PORT}{BASE}")
        ip = lan_ip()
        if ip:
            print(f"Depuis le smartphone (même Wi-Fi) : http://{ip}:{PORT}{BASE}")
        print("Ctrl+C pour arrêter.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
