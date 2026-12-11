// cadence-databases — AGPL-3.0-or-later
// Copies, from a built Cadence (its dist/), only the files the tune recognition
// widget needs: its page (TuneAnalyser/thesession-embed/index.html) and every
// file reachable from it — bundles, worker chunks, WASM, styles, fonts.
// Reachability is found by name: a file is needed when a needed file mentions
// its content hash (webpack's runtime lists its chunks by hash) or its name.
//
//   node tools/copy-cadence-embed.mjs <Cadence/dist> <vendor/cadence-embed>

import { readdirSync, readFileSync, statSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { join, relative, dirname, basename, sep } from 'node:path';

const [dist, out] = process.argv.slice(2);
if (!dist || !out) {
  console.error('usage: node tools/copy-cadence-embed.mjs <Cadence/dist> <vendor/cadence-embed>');
  process.exit(2);
}
const PAGE = 'TuneAnalyser/thesession-embed/index.html';
if (!existsSync(join(dist, PAGE))) {
  console.error(`${PAGE} not found in ${dist}: build Cadence first (npm run build).`);
  process.exit(1);
}

/** Every file under dist, as a path relative to it, with forward slashes. */
function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(relative(dist, p).split(sep).join('/'));
  }
  return acc;
}

/** What names a file in the others: its content hash when it has one, else its name. */
function tokenOf(file) {
  const parts = basename(file).split('.');
  const hash = parts.filter((p) => /^[0-9a-f]{8,}$/i.test(p)).sort((a, b) => b.length - a.length)[0];
  return hash ?? basename(file);
}

const TEXT = /\.(html|js|mjs|css|json)$/i;
// Never the app's own pages, service worker, data or icons: the widget does not load them.
const candidates = walk(dist).filter((f) => f !== PAGE && f.includes('.') && !/\.(html|map|txt|xml|zip)$/i.test(f)
  && !f.startsWith('data/') && !f.startsWith('icons/') && !['sw.js', 'manifest.json', 'version.json'].includes(f));

const needed = new Set([PAGE]);
const queue = [PAGE];
while (queue.length) {
  const file = queue.shift();
  if (!TEXT.test(file)) continue;
  const text = readFileSync(join(dist, file), 'utf8');
  for (const c of candidates) {
    if (needed.has(c)) continue;
    if (text.includes(tokenOf(c))) { needed.add(c); queue.push(c); }
  }
}

// The previous build goes, not the source of the changes kept beside it.
const KEEP = new Set(['cadence.patch', 'SOURCE.md']);
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) if (!KEEP.has(name)) rmSync(join(out, name), { recursive: true, force: true });
let bytes = 0;
for (const f of [...needed].sort()) {
  const to = join(out, f);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(join(dist, f), to);
  bytes += statSync(to).size;
}
console.log(`${needed.size} files, ${(bytes / 1e6).toFixed(1)} MB → ${out}`);
for (const f of [...needed].sort()) console.log(`  ${f}`);
