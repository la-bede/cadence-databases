// cadence-databases — AGPL-3.0-or-later
// Tracklist importers (Bandcamp, Discogs, Deezer, Spotify, violoneux.fr, pasted text) and set splitting.
// Every importer returns { artist, title, source_url, tracks: [{ tunes: [{ title, tune_id }] }] }
// or { choices: [{ url, title, artist }] } for label / artist pages.

import * as model from './model.js';
import { url as appUrl } from './paths.js';
import { stripTrackLabels } from './match-albums.js';

// ---------------------------------------------------------------- set splitting

/** Separators: " / ", "/", " - ", " – ", " — ", " + " (dashes and "+" only when surrounded by spaces). */
const SET_SEP = /\s*\/\s*|\s+[-–—+]\s+/;

const capFirst = (s) => (s && /[a-zà-ÿ]/.test(s[0]) ? s[0].toLocaleUpperCase('fr') + s.slice(1) : s);

export function splitSet(title) {
  return String(title ?? '')
    .split(SET_SEP)
    .map((s) => capFirst(s.trim()))
    .filter(Boolean);
}

/** Track list (array of raw titles) → tracks, each split into tunes. */
export function tracksFromTitles(titles, split = true) {
  const tracks = titles
    .map((s) => String(s ?? '').trim())
    .filter(Boolean)
    .map((s) => ({ tunes: (split ? splitSet(s) : [s]).map((title) => ({ title, tune_id: null })) }));
  return stripTrackLabels(tracks);
}

const NOISE = /^(buy track|lyrics|info|video|play|download|acheter|paroles|\d+:\d+)$/i;

/** Cleans one pasted line: numbering ("1.", "01 -", "A1", "1)") and durations ("3:45", "(03:45)"). */
export function cleanTrackLine(line) {
  let s = String(line ?? '').replace(/\t+/g, ' ').trim();
  s = s.replace(/^(?:[A-D]?\d{1,3})(?:\s*[.):]\s*|\s+[-–—]\s+|\s+)(?=\S)/, '');
  s = s.replace(/\s*\(?\b\d{1,2}:\d{2}(?::\d{2})?\)?\s*$/, '');
  return s.trim();
}

/**
 * Pasted text: plain tracklist (one track per line) or the JSON produced by the Bandcamp bookmarklet.
 * `url`: the address in the URL field, if any. A violoneux.fr page there (or « transmis par » in the
 * text) means a list copied from violoneux.fr: « Title — Dance — transmis par … », one tune per line.
 */
export function parsePasted(text, { url = '' } = {}) {
  const s = String(text ?? '').trim();
  if (s.startsWith('{')) {
    try {
      const o = JSON.parse(s);
      const { title, artist } = splitOgTitle(o.ogTitle || '');
      return { artist: o.artist || artist, title: o.title || title, source_url: o.url || '', tracks: tracksFromTitles(o.tracks || []) };
    } catch { /* plain text */ }
  }
  const src = detectSource(url);
  const fromVioloneux = src?.source === 'violoneux' || /\btransmis par\b/i.test(s);
  const lines = s.split(/\r?\n/).map((l) => cleanTrackLine(fromVioloneux ? violoneuxTitle(l) : l)).filter((l) => l && !NOISE.test(l));
  return { artist: '', title: '', source_url: src?.source === 'violoneux' ? src.url : '', tracks: tracksFromTitles(lines) };
}

/** violoneux.fr: « Title — Dance — transmis par … » → « Title » (the dash there is no set separator). */
export const violoneuxTitle = (line) => String(line ?? '').split(/\s+—\s+/)[0].replace(/\s+/g, ' ').trim();

function splitOgTitle(og) {
  const i = og.lastIndexOf(', by ');
  return i > 0 ? { title: og.slice(0, i).trim(), artist: og.slice(i + 5).trim() } : { title: og.trim(), artist: '' };
}

// ---------------------------------------------------------------- transport

let proxyOk;
/** True when the local development server (serve.py) and its proxy are available. */
export async function hasProxy() {
  if (proxyOk !== undefined) return proxyOk;
  try {
    const r = await fetch(appUrl('__proxy'), { cache: 'no-store' });
    proxyOk = r.status === 400;
  } catch {
    proxyOk = false;
  }
  return proxyOk;
}

async function proxyText(url) {
  if (!(await hasProxy())) throw new Error('err.proxyOnly');
  const r = await fetch(appUrl('__proxy') + '?url=' + encodeURIComponent(url));
  if (!r.ok) throw Object.assign(new Error('err.fetch'), { detail: `HTTP ${r.status}` });
  return { text: await r.text(), finalUrl: r.headers.get('X-Final-Url') || url };
}

let jsonpSeq = 0;
function jsonp(url) {
  return new Promise((resolve, reject) => {
    const cb = `__cdb_jsonp_${Date.now()}_${jsonpSeq++}`;
    const sc = document.createElement('script');
    const clean = () => { delete window[cb]; sc.remove(); };
    const timer = setTimeout(() => { clean(); reject(Object.assign(new Error('err.fetch'), { detail: 'timeout' })); }, 15000);
    window[cb] = (data) => { clearTimeout(timer); clean(); resolve(data); };
    sc.onerror = () => { clearTimeout(timer); clean(); reject(Object.assign(new Error('err.fetch'), { detail: 'network' })); };
    sc.src = url + (url.includes('?') ? '&' : '?') + `output=jsonp&callback=${cb}`;
    document.head.appendChild(sc);
  });
}

const parseHtml = (s) => new DOMParser().parseFromString(s, 'text/html');

// ---------------------------------------------------------------- source detection

export function detectSource(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { return null; }
  const h = u.hostname.replace(/^www\./, '');
  let m;
  if (h.endsWith('bandcamp.com')) {
    if (/^\/(album|track)\//.test(u.pathname)) return { source: 'bandcamp', kind: 'album', url: u.origin + u.pathname };
    return { source: 'bandcamp', kind: 'list', url: u.origin + '/music' };
  }
  if (h.endsWith('discogs.com')) {
    if ((m = u.pathname.match(/\/release\/(\d+)/))) return { source: 'discogs', kind: 'release', id: m[1], url: `https://www.discogs.com/release/${m[1]}` };
    if ((m = u.pathname.match(/\/master\/(\d+)/))) return { source: 'discogs', kind: 'master', id: m[1], url: `https://www.discogs.com/master/${m[1]}` };
    if ((m = u.pathname.match(/\/label\/(\d+)/))) return { source: 'discogs', kind: 'label', id: m[1], url: u.href };
    if ((m = u.pathname.match(/\/artist\/(\d+)/))) return { source: 'discogs', kind: 'artist', id: m[1], url: u.href };
  }
  if (h.endsWith('deezer.com') || h.endsWith('deezer.page.link')) {
    if ((m = u.pathname.match(/\/album\/(\d+)/))) return { source: 'deezer', kind: 'album', id: m[1], url: `https://www.deezer.com/album/${m[1]}` };
    return { source: 'deezer', kind: 'short', url: u.href };
  }
  if (h.endsWith('violoneux.fr') && u.pathname.startsWith('/wiki/')) return { source: 'violoneux', kind: 'album', url: `http://www.violoneux.fr${u.pathname}` };
  if (h === 'open.spotify.com') {
    if ((m = u.pathname.match(/\/album\/([A-Za-z0-9]+)/))) return { source: 'spotify', kind: 'album', id: m[1], url: `https://open.spotify.com/album/${m[1]}` };
  }
  return null;
}

const SOURCE_NAMES = { bandcamp: 'Bandcamp', discogs: 'Discogs', deezer: 'Deezer', spotify: 'Spotify', violoneux: 'violoneux.fr' };

/** Button label of an album link. */
export function sourceName(link) {
  const s = detectSource(link);
  if (s) return SOURCE_NAMES[s.source];
  try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return link; }
}

/** Album links found in S: lines: [{ url, note }]. Other sites (YouTube…) are ignored. */
export function albumLinks(sources) {
  return sources.flatMap((note) => (note.match(/https?:\/\/\S+/g) || [])
    .map(detectSource)
    .filter((s) => s && ['album', 'release', 'master'].includes(s.kind))
    .map((s) => ({ url: s.url, note })));
}

/** Fetches a tracklist (or a list of albums to choose from) for any supported URL. */
export async function importFromUrl(input) {
  const src = detectSource(input);
  if (!src) throw new Error('err.unknownSource');
  switch (src.source) {
    case 'bandcamp': return src.kind === 'album' ? bandcampAlbum(src.url) : bandcampList(src.url);
    case 'discogs': return discogs(src);
    case 'deezer': return deezer(src);
    case 'spotify': return spotify(src);
    case 'violoneux': return parseVioloneux((await proxyText(src.url)).text, src.url);
    default: throw new Error('err.unknownSource');
  }
}

// ---------------------------------------------------------------- Bandcamp (local proxy)

export function parseBandcampAlbum(htmlText, url = '') {
  const doc = parseHtml(htmlText);
  const og = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
  let { title, artist } = splitOgTitle(og);
  const nameSection = doc.querySelector('#name-section');
  if (nameSection) {
    title = nameSection.querySelector('.trackTitle')?.textContent.trim() || title;
    artist = nameSection.querySelector('h3 span a, h3 a')?.textContent.trim() || artist;
  }
  let titles = [...doc.querySelectorAll('#track_table .track-title, .track_list .track-title')].map((e) => e.textContent.trim());
  if (!titles.length) titles = [...doc.querySelectorAll('.track-title')].map((e) => e.textContent.trim());
  if (!titles.length && /\/track\//.test(url)) titles = [title];
  return { artist, title, source_url: url, tracks: tracksFromTitles(titles) };
}

async function bandcampAlbum(url) {
  const { text } = await proxyText(url);
  return parseBandcampAlbum(text, url);
}

export function parseBandcampList(htmlText, origin) {
  const doc = parseHtml(htmlText);
  const seen = new Map();
  for (const a of doc.querySelectorAll('#music-grid a[href], .music-grid a[href], a[href*="/album/"]')) {
    const href = a.getAttribute('href');
    if (!/\/album\//.test(href)) continue;
    const full = new URL(href, origin).href.split('?')[0];
    const tEl = (a.querySelector('.title') || a).cloneNode(true);
    const ov = tEl.querySelector('.artist-override');
    const artist = ov ? ov.textContent.replace(/\s+/g, ' ').trim() : '';
    if (ov) ov.remove();
    const title = tEl.textContent.replace(/\s+/g, ' ').trim();
    if (!seen.has(full) || (!seen.get(full).title && title)) seen.set(full, { url: full, title, artist });
  }
  const raw = doc.querySelector('[data-client-items]')?.getAttribute('data-client-items');
  if (raw) {
    try {
      for (const it of JSON.parse(raw)) {
        if (!it.page_url || !/\/album\//.test(it.page_url)) continue;
        const full = new URL(it.page_url, origin).href;
        seen.set(full, { url: full, title: it.title || '', artist: it.artist || '' });
      }
    } catch { /* ignore */ }
  }
  return [...seen.values()];
}

async function bandcampList(url) {
  const { text, finalUrl } = await proxyText(url);
  const choices = parseBandcampList(text, new URL(finalUrl).origin);
  return { choices };
}

// ---------------------------------------------------------------- violoneux.fr (local proxy, HTTP only)

export function parseVioloneux(htmlText, url) {
  const doc = parseHtml(htmlText);
  const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const info = {};
  for (const th of doc.querySelectorAll('.infobox_album th')) {
    const td = th.nextElementSibling;
    td?.querySelectorAll('br').forEach((b) => b.replaceWith(', '));
    info[text(th)] = text(td).replace(/ ,/g, ',');
  }
  const titles = [];
  for (let el = doc.getElementById('Titres')?.closest('h2')?.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) {
    if (el.tagName !== 'OL') continue;
    for (const li of el.children) {
      li.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
      // "Title — Dance — transmis par …", one tune per line
      titles.push(li.textContent.split('\n').map(violoneuxTitle).filter(Boolean));
    }
  }
  return {
    artist: info.Groupe || info['Interprète'] || info['Interprètes'] || '',
    title: info.Titre || text(doc.querySelector('h1')).replace(/^Album - /, ''),
    source_url: url,
    tracks: titles.filter((x) => x.length).map((x) => ({ tunes: x.flatMap(splitSet).map((title) => ({ title, tune_id: null })) })),
  };
}

// ---------------------------------------------------------------- Discogs (personal token required)

const stripDiscogsNum = (s) => String(s || '').replace(/\s*\(\d+\)$/, '').replace(/\*$/, '').trim();

function discogsTracks(tracklist) {
  const titles = [];
  for (const tr of tracklist || []) {
    if (tr.type_ === 'heading') continue;
    if (tr.type_ === 'index' && tr.sub_tracks?.length) { titles.push(tr.sub_tracks.map((s) => s.title).join(' / ')); continue; }
    titles.push(tr.title);
  }
  return titles;
}

async function discogsGet(path) {
  const token = model.S.meta.discogs_token;
  if (!token) throw new Error('err.discogsToken');
  const r = await fetch('https://api.discogs.com' + path, { headers: { Authorization: `Discogs token=${token}` } });
  if (!r.ok) throw Object.assign(new Error('err.fetch'), { detail: `Discogs HTTP ${r.status}` });
  return r.json();
}

async function discogs(src) {
  if (src.kind === 'label' || src.kind === 'artist') {
    const base = src.kind === 'label' ? `/labels/${src.id}/releases` : `/artists/${src.id}/releases`;
    const choices = [];
    for (let page = 1; page <= 5; page++) {
      const d = await discogsGet(`${base}?per_page=100&page=${page}`);
      for (const r of d.releases || []) {
        const kind = r.type === 'master' ? 'master' : 'release';
        choices.push({ url: `https://www.discogs.com/${kind}/${r.id}`, title: `${r.title}${r.year ? ` (${r.year})` : ''}`, artist: stripDiscogsNum(r.artist) });
      }
      if (!d.pagination || page >= d.pagination.pages) break;
    }
    return { choices };
  }
  const d = await discogsGet(src.kind === 'master' ? `/masters/${src.id}` : `/releases/${src.id}`);
  const artist = stripDiscogsNum(d.artists_sort || d.artists?.map((a) => stripDiscogsNum(a.name)).join(', '));
  return { artist, title: d.title || '', source_url: src.url, tracks: tracksFromTitles(discogsTracks(d.tracklist)) };
}

// ---------------------------------------------------------------- Deezer (public API, JSONP)

async function deezer(src) {
  let id = src.id;
  if (src.kind === 'short') {
    const { finalUrl } = await proxyText(src.url);
    const m = finalUrl.match(/\/album\/(\d+)/);
    if (!m) throw new Error('err.unknownSource');
    id = m[1];
  }
  const d = await jsonp(`https://api.deezer.com/album/${id}`);
  if (!d || d.error) throw Object.assign(new Error('err.fetch'), { detail: d?.error?.message || 'Deezer' });
  let items = d.tracks?.data || [];
  let next = d.tracks?.next;
  while (next && items.length < d.nb_tracks) {
    const more = await jsonp(next.replace(/[?&](output|callback)=[^&]*/g, ''));
    items = items.concat(more.data || []);
    next = more.next;
  }
  return { artist: d.artist?.name || '', title: d.title || '', source_url: `https://www.deezer.com/album/${id}`, tracks: tracksFromTitles(items.map((x) => x.title)) };
}

// ---------------------------------------------------------------- Spotify

export function parseSpotifyEmbed(htmlText, url) {
  const doc = parseHtml(htmlText);
  const raw = doc.getElementById('__NEXT_DATA__')?.textContent;
  if (!raw) throw new Error('err.nothing');
  const e = JSON.parse(raw)?.props?.pageProps?.state?.data?.entity;
  if (!e) throw new Error('err.nothing');
  return {
    artist: String(e.subtitle || '').replace(/ /g, ' '),
    title: e.name || e.title || '',
    source_url: url,
    tracks: tracksFromTitles((e.trackList || []).map((x) => x.title)),
  };
}

const SPOTIFY_TOKEN = 'cdb.spotify.token';

async function spotify(src) {
  if (await hasProxy()) {
    const { text } = await proxyText(`https://open.spotify.com/embed/album/${src.id}`);
    return parseSpotifyEmbed(text, src.url);
  }
  const tok = JSON.parse(sessionStorage.getItem(SPOTIFY_TOKEN) || 'null');
  if (!tok || tok.expires < Date.now()) {
    await spotifyLogin(src.url);
    return new Promise(() => {}); // page is redirecting
  }
  const get = async (u) => {
    const r = await fetch(u, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    if (!r.ok) throw Object.assign(new Error('err.fetch'), { detail: `Spotify HTTP ${r.status}` });
    return r.json();
  };
  const d = await get(`https://api.spotify.com/v1/albums/${src.id}`);
  let items = d.tracks?.items || [];
  let next = d.tracks?.next;
  while (next) {
    const more = await get(next);
    items = items.concat(more.items || []);
    next = more.next;
  }
  return { artist: (d.artists || []).map((a) => a.name).join(', '), title: d.name || '', source_url: src.url, tracks: tracksFromTitles(items.map((x) => x.name)) };
}

export const spotifyRedirectUri = () => new URL(appUrl('spotify-callback'), location.origin).href;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Spotify Authorization Code + PKCE (no client secret involved). */
export async function spotifyLogin(returnAlbumUrl) {
  const clientId = model.S.meta.spotify_client_id;
  if (!clientId) throw new Error('err.spotifyClient');
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem('cdb.spotify.pkce', JSON.stringify({ verifier, returnAlbumUrl }));
  const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: spotifyRedirectUri(), code_challenge_method: 'S256', code_challenge: challenge });
  location.href = `https://accounts.spotify.com/authorize?${q}`;
}

/** Called on /spotify-callback. Returns the album URL to resume. */
export async function spotifyFinishLogin(code) {
  const pk = JSON.parse(sessionStorage.getItem('cdb.spotify.pkce') || 'null');
  if (!pk) throw new Error('err.spotifyClient');
  const body = new URLSearchParams({ client_id: model.S.meta.spotify_client_id, grant_type: 'authorization_code', code, redirect_uri: spotifyRedirectUri(), code_verifier: pk.verifier });
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!r.ok) throw Object.assign(new Error('err.fetch'), { detail: `Spotify HTTP ${r.status}` });
  const d = await r.json();
  sessionStorage.setItem(SPOTIFY_TOKEN, JSON.stringify({ access_token: d.access_token, expires: Date.now() + (d.expires_in - 60) * 1000 }));
  sessionStorage.removeItem('cdb.spotify.pkce');
  return pk.returnAlbumUrl;
}

/** Bookmarklet copying a Bandcamp album's tracklist as JSON (for the online site, where no proxy exists). */
export const BANDCAMP_BOOKMARKLET =
  "javascript:(()=>{const m=document.querySelector('meta[property=\"og:title\"]');const tr=[...document.querySelectorAll('.track-title')].map(e=>e.textContent.trim());const d=JSON.stringify({source:'bandcamp',url:location.href.split('?')[0],ogTitle:m?m.content:document.title,tracks:tr});navigator.clipboard.writeText(d).then(()=>alert('cadence-databases : '+tr.length+(tr.length>1?' pistes copiées':' piste copiée')),()=>prompt('Copier :',d));})()";
