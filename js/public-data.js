// cadence-databases — AGPL-3.0-or-later
// « Base La Bède »: the maintainer's base, published in the data repository
// github.com/la-bede/cadence-databases-data (ODbL), served by GitHub Pages on the same site.
//   - every visitor can display it, read-only (loadPublished → model.initPublic);
//   - only the maintainer publishes it, from « Ma base », with a GitHub token limited to that
//     repository (publish). Hiding the editing controls is a convenience: the write access to the
//     repository is the real protection.
// Published files: cadence-databases.json (complete, read by the site), cadence-index.json
// (recognition index for Cadence), README.md, LICENSE.
import * as model from './model.js';
import { canon } from './changes.js';
import { cadenceIndex } from './export.js';
import { stamp } from './util.js';

/** The repository of Base La Bède, read by every visitor. */
export const REPO = 'la-bede/cadence-databases-data';
const BRANCH = 'main';
export const DATA_FILE = 'cadence-databases.json';
export const INDEX_FILE = 'cadence-index.json';
const DEFAULT_DATA_URL = 'https://la-bede.github.io/cadence-databases-data/';
const CACHE = 'cdb-public';
/** The id of each kind of record (db.js STORES). */
const STORE_KEYS = { tunes: 'tune_id', settings: 'setting_id', comments: 'comment_id', artists: 'artist_id', composers: 'composer_id', recordings: 'record_id', types: 'name' };

/** The address of Base La Bède's recognition index, to add in Cadence (analyser › recognition indexes). */
export const publishedIndexUrl = () => dataUrl() + INDEX_FILE;

/** Where the published base is read from; `localStorage['cdb.dataUrl']` overrides it (development). */
export function dataUrl() {
  try { return localStorage.getItem('cdb.dataUrl') || DEFAULT_DATA_URL; } catch { return DEFAULT_DATA_URL; }
}

// ---------------------------------------------------------------- where this device publishes

/**
 * The repository this device publishes to (Préférences › Publication), « owner/name », or ''.
 * Base La Bède for its maintainer; anyone else may publish their own base in their own repository.
 */
export function publishRepo() {
  return String(model.S.meta?.github_repo || '').trim();
}
/** True when this device publishes Base La Bède itself. */
export const publishesLabede = () => publishRepo().toLowerCase() === REPO;
/** A device that publishes: a token and a repository. Publication, update banner and their checks need both. */
export const canPublish = () => !!(model.S.meta?.github_token && publishRepo());
/** Where GitHub Pages serves a repository: « owner/name » → https://owner.github.io/name/ */
export const pagesUrl = (repo) => { const [owner, name] = repo.split('/'); return `https://${owner.toLowerCase()}.github.io/${name}/`; };
/** « owner/name » from what is typed in the preferences (also a github.com address); null if it is not one. */
export function cleanRepo(text) {
  const s = String(text || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!s) return '';
  return /^[\w.-]+\/[\w.-]+$/.test(s) ? s : null;
}

// ---------------------------------------------------------------- which base is shown

const BASE_KEY = 'cdb.base';
/** 'local' (Ma base, the default) or 'labede' (Base La Bède). */
export function chosenBase() {
  try { return localStorage.getItem(BASE_KEY) === 'labede' ? 'labede' : 'local'; } catch { return 'local'; }
}
export function chooseBase(base) {
  try { localStorage.setItem(BASE_KEY, base === 'labede' ? 'labede' : 'local'); } catch { /* private mode */ }
}

// ---------------------------------------------------------------- reading

function checked(obj) {
  if (!obj || obj.format !== 'cadence-databases-backup' || !Array.isArray(obj.tunes)) throw new Error('err.publicBad');
  return obj;
}

/** The published base (Base La Bède, or the one served at `root`); the last copy seen when offline. */
export async function loadPublished(root = dataUrl()) {
  const url = root + DATA_FILE;
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const obj = checked(await res.clone().json());
    try { (await caches.open(CACHE)).put(url, res); } catch { /* no Cache API: no offline copy */ }
    return obj;
  } catch (e) {
    try {
      const hit = await (await caches.open(CACHE)).match(url);
      if (hit) return checked(await hit.json());
    } catch { /* fall through */ }
    if (e?.message === 'err.publicBad') throw e;
    throw new Error('err.publicUnreachable');
  }
}

// ---------------------------------------------------------------- what is published

/** The only settings that leave the browser: no id, no token, nothing pending. */
const PUBLIC_META = ['counters', 'removed_types', 'username', 'base_name', 'index_id', 'default_tempo', 'tempo_180', 'track_labels', 'album_titles', 'created'];

/** « Ma base » as published: the backup format, without anything personal. */
export function publicBackup() {
  const b = model.backupObject();
  b.meta = Object.fromEntries(PUBLIC_META.filter((k) => b.meta[k] !== undefined).map((k) => [k, b.meta[k]]));
  b.license = 'ODbL-1.0';
  b.source = 'https://la-bede.github.io/cadence-databases/';
  return b;
}

/** One record per line: a publication changes only the lines of what changed (readable git diffs). */
function backupText(b) {
  const head = Object.entries(b).filter(([, v]) => !Array.isArray(v)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const lists = Object.entries(b).filter(([, v]) => Array.isArray(v))
    .map(([k, v]) => `  ${JSON.stringify(k)}: [${v.length ? '\n' + v.map((o) => '    ' + JSON.stringify(o)).join(',\n') + '\n  ' : ''}]`);
  return '{\n' + [...head, ...lists].join(',\n') + '\n}\n';
}

/** The name of the published base, in its files: the name of the base (Préférences), else its repository's. */
const publishedTitle = () => `${model.S.meta?.base_name || publishRepo() || 'cadence-databases'} — cadence-databases`;

/** The data repository's licence: the ODbL notice recommended by Open Data Commons (full texts linked). */
const licenseText = () => `${publishedTitle()}

This database is made available under the Open Database License (ODbL) v1.0:
https://opendatacommons.org/licenses/odbl/1-0/

Any rights in individual contents of the database are licensed under the
Database Contents License (DbCL) v1.0:
https://opendatacommons.org/licenses/dbcl/1-0/

Cette base de données est mise à disposition sous la licence ODbL v1.0 ; les
droits sur ses contenus individuels sous la licence DbCL v1.0 (liens ci-dessus).
Les airs restent ceux de leurs compositeurs : une composition récente n'est pas
dans le domaine public. Retrait sur demande.
`;

/** The data repository's README, with the publication's figures. */
function readmeText(b) {
  const active = b.tunes.filter((x) => x.status === 'active').length;
  const settings = b.settings.filter((s) => b.tunes.find((x) => x.tune_id === s.tune_id)?.status === 'active').length;
  // the base the site shows to every visitor: say where to find it
  const labede = publishesLabede();
  const index = (labede ? DEFAULT_DATA_URL : pagesUrl(publishRepo())) + INDEX_FILE;
  return `# ${publishedTitle()}

Base de tunes en notation ABC publiée depuis [cadence-databases](https://la-bede.github.io/cadence-databases/), lisible par tous.
A database of tunes in ABC notation, published from [cadence-databases](https://la-bede.github.io/cadence-databases/), readable by anyone.

${active} tunes · ${settings} settings · ${b.recordings.length} recordings — publiée le / published on ${b.exported}.

${labede ? '**Consulter / browse:** sur le site, en bas de page, choisir « Base La Bède » / on the site, choose “Base La Bède” at the bottom of the page.\n\n' : ''}## Fichiers / Files

- \`${DATA_FILE}\` : la base complète (format de sauvegarde de cadence-databases), lue par le site / the complete base, read by the site.
- \`cadence-index.json\` : index de reconnaissance pour l'app [Cadence](https://batpapa.github.io/Cadence/) (Analyseur › roue dentée, « Réglages de l’analyseur » › Index de reconnaissance › Ajouter cette adresse : \`${index}\`) / recognition index for the Cadence app.

Les numéros de tunes et de settings ne changent jamais / tune and setting ids never change.

## Licence / License

[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) — voir / see \`LICENSE\`. Citer « ${publishedTitle()} » avec un lien vers ce dépôt / credit “${publishedTitle()}” with a link to this repository.

Ce dépôt est mis à jour par le bouton « Publier » de cadence-databases : ne pas le modifier à la main / this repository is updated by cadence-databases' “Publish” button: do not edit it by hand.
`;
}

/** Every file of a publication: { path: text }. */
export function publicFiles(b = publicBackup()) {
  return {
    'README.md': readmeText(b),
    LICENSE: licenseText(),
    '.nojekyll': '\n',
    [DATA_FILE]: backupText(b),
    [INDEX_FILE]: JSON.stringify(cadenceIndex(), null, 1) + '\n',
  };
}

/** Files earlier publications wrote and none writes any more (the TheSession-data format): removed by the next one. */
const OBSOLETE = /^(json|csv|extra)\//;

/** A fingerprint of what would be published (its date left out): tells whether anything is unpublished. */
export async function contentHash(b = publicBackup()) {
  const { exported, ...rest } = b;
  // nor the next numbers to give: they move when a tune is added then taken back
  if (rest.meta) { const { counters, ...meta } = rest.meta; rest.meta = meta; }
  // the same content in another order is the same base: records by id, fields by name
  const byKey = (key) => (x, y) => (x[key] < y[key] ? -1 : x[key] > y[key] ? 1 : 0);
  const norm = canon(Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, Array.isArray(v) && STORE_KEYS[k] ? [...v].sort(byKey(STORE_KEYS[k])) : v])));
  const bytes = new TextEncoder().encode(JSON.stringify(norm));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** True when Ma base differs from what this browser last published (or loaded from Base La Bède). */
export async function hasUnpublished() {
  return (await contentHash()) !== model.S.meta?.published_hash;
}

/**
 * On a maintainer's device: the published base when it was published since this device last published
 * or loaded it (from another device), else null. Only the live copy of the repository counts: the site
 * serves a publication a minute or two late, which would look like another one. Read every 5 minutes at most.
 */
let remoteCheck = null; // { at, base }
const REMOTE_EVERY = 5 * 60 * 1000;
export async function newerPublished() {
  if (!canPublish()) return null;
  if (remoteCheck && Date.now() - remoteCheck.at < REMOTE_EVERY) return remoteCheck.base;
  let base = null;
  try {
    const now = await publishedNow();
    if (now.live && now.base && now.base.exported !== model.S.meta?.published_exported) base = now.base;
  } catch { /* offline: nothing to say */ }
  remoteCheck = { at: Date.now(), base };
  return base;
}

/** Another repository: this device has never published nor loaded its base. */
export function forgetPublished() {
  remoteCheck = null;
  void model.setMetaValue('published_exported', null);
  void model.setMetaValue('published_hash', null);
  void model.setMetaValue('published_at', null);
}

/** Remembers that Ma base now matches the published base (after a publication or a load). */
export async function markPublished(b, hash) {
  remoteCheck = null;
  await model.setMetaValue('published_exported', b.exported);
  await model.setMetaValue('published_hash', hash ?? await contentHash(b));
  await model.setMetaValue('published_at', stamp());
}

// ---------------------------------------------------------------- publishing (GitHub API)

const ERRORS = { 401: 'err.ghToken', 403: 'err.ghForbidden', 404: 'err.ghRepo', 409: 'err.ghConflict', 422: 'err.ghConflict' };

async function gh(token, path, { method = 'GET', body, raw = false } = {}) {
  let res;
  try {
    res = await fetch(`https://api.github.com/repos/${publishRepo()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error('err.ghNetwork');
  }
  if (!res.ok) {
    const e = new Error(ERRORS[res.status] || 'err.ghFailed');
    e.status = res.status;
    throw e;
  }
  return raw ? res.text() : res.json();
}

/**
 * The published base as it is right now: { base, live }. Read from the repository with the token of
 * the maintainer (live), since the site serves a publication one or two minutes late; else from the site.
 * base is null when nothing has been published yet.
 */
export async function publishedNow() {
  const token = model.S.meta?.github_token;
  if (canPublish()) {
    try {
      return { base: checked(JSON.parse(await gh(token, `/contents/${DATA_FILE}?ref=${BRANCH}`, { raw: true }))), live: true };
    } catch (e) {
      if (e.status === 404) return { base: null, live: true };
      // offline, expired token…: the copy served by GitHub Pages
    }
    return { base: await loadPublished(pagesUrl(publishRepo())), live: false };
  }
  return { base: await loadPublished(), live: false };
}

const KINDS = [['tunes', 'tune_id', 'tunes'], ['settings', 'setting_id', 'settings'], ['recordings', 'record_id', 'recordings'], ['comments', 'comment_id', 'commentaires']];

/** « 3 tunes ajoutés, 1 modifié ; 2 settings ajoutés » — the commit message of a publication. */
export function changeSummary(before, after) {
  if (!before) return 'Première publication';
  const parts = [];
  for (const [store, key, label] of KINDS) {
    const old = new Map((before[store] || []).map((o) => [o[key], JSON.stringify(o)]));
    const now = new Map((after[store] || []).map((o) => [o[key], JSON.stringify(o)]));
    let added = 0, changed = 0, removed = 0;
    for (const [id, v] of now) { if (!old.has(id)) added++; else if (old.get(id) !== v) changed++; }
    for (const id of old.keys()) if (!now.has(id)) removed++;
    const bits = [added && `${added} ajouté${added > 1 ? 's' : ''}`, changed && `${changed} modifié${changed > 1 ? 's' : ''}`, removed && `${removed} retiré${removed > 1 ? 's' : ''}`].filter(Boolean);
    if (bits.length) parts.push(`${label} : ${bits.join(', ')}`);
  }
  return parts.length ? `Publication — ${parts.join(' ; ')}` : 'Publication — mise à jour';
}

/**
 * Publishes Ma base to the data repository, as one commit.
 * Returns { conflict: true } (nothing done) when the base was published from another device since this
 * one last published or loaded it: publishing would erase that publication, Ma base must be updated
 * first. { unchanged: true } when there is nothing new; else { message }.
 */
export async function publish() {
  const token = model.S.meta?.github_token;
  if (!canPublish()) throw new Error('err.ghNoToken');
  // a published index needs its own identifier: two indexes with the same one cannot be installed together in Cadence
  if (!model.S.meta?.index_id) throw new Error('err.noIndexId');
  const ref = await gh(token, `/git/ref/heads/${BRANCH}`);
  const head = ref.object.sha;
  let current = null;
  try {
    current = JSON.parse(await gh(token, `/contents/${DATA_FILE}?ref=${head}`, { raw: true }));
  } catch (e) {
    if (e.status !== 404) throw e; // 404: nothing published yet
  }
  if (current && current.exported !== model.S.meta?.published_exported) {
    remoteCheck = { at: Date.now(), base: current }; // the banner offers the update at once
    return { conflict: true, publishedAt: current.exported };
  }

  const b = { ...publicBackup(), exported: stamp() };
  const hash = await contentHash(b);
  const commit = await gh(token, `/git/commits/${head}`);
  const old = (await gh(token, `/git/trees/${commit.tree.sha}?recursive=1`)).tree
    .filter((e) => e.type === 'blob' && OBSOLETE.test(e.path)).map((e) => e.path);
  const same = current && (await contentHash(current)) === hash;
  // the same content, but for its date, and nothing to remove: no commit
  if (same && !old.length) { await markPublished(current, hash); return { unchanged: true }; }
  const tree = await gh(token, '/git/trees', {
    method: 'POST',
    body: {
      base_tree: commit.tree.sha,
      tree: [
        ...Object.entries(publicFiles(b)).map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })),
        ...old.map((path) => ({ path, mode: '100644', type: 'blob', sha: null })), // sha null: deleted
      ],
    },
  });
  if (tree.sha === commit.tree.sha) { await markPublished(current || b, hash); return { unchanged: true }; }
  const message = same ? 'Publication — fichiers au format TheSession-data retirés' : changeSummary(current, b);
  const created = await gh(token, '/git/commits', { method: 'POST', body: { message, tree: tree.sha, parents: [head] } });
  await gh(token, `/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: created.sha } });
  await markPublished(b, hash);
  return { message };
}
