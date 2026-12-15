// cadence-databases — AGPL-3.0-or-later
// Business logic. All reads are synchronous on the in-memory state; every
// mutation is persisted atomically through db.commit().

import { loadAll, commit as dbCommit, clearAll as dbClearAll, STORES } from './db.js';
import { DEFAULT_TYPES, OTHER, OTHER_TYPE } from './types.js';
import { keyToMode } from './abc.js';
import { stripTrackLabels } from './match-albums.js';
import { normalize, stamp, uuid, collator, sortKey } from './util.js';

export const S = {
  meta: null,
  tunes: new Map(),
  settings: new Map(),
  comments: new Map(),
  artists: new Map(),
  composers: new Map(),
  recordings: new Map(),
  types: new Map(),
};

const COUNTERS = ['tune', 'setting', 'record', 'artist', 'comment', 'composer'];

// ---------------------------------------------------------------- the two bases
// « Ma base » is the visitor's own, in IndexedDB (init). « Base La Bède » is the published one
// (public-data.js), held in memory only and read-only (initPublic): every write is refused, as a
// safeguard behind the interface, which hides the editing controls.

let readOnlyMode = false;
export const readOnly = () => readOnlyMode;

async function commit(ops) {
  if (readOnlyMode) throw new Error('err.readOnly');
  return dbCommit(ops);
}

async function clearAll() {
  if (readOnlyMode) throw new Error('err.readOnly');
  return dbClearAll();
}

/** Personal secrets: never written into backup files, never published. */
export const SECRET_META = ['discogs_token', 'github_token', 'github_repo'];

// ---------------------------------------------------------------- init

export async function init() {
  const all = await loadAll();
  Object.assign(S, all);
  S.meta = all.meta.get('main') || null;
  const ops = [];
  if (!S.meta) {
    S.meta = { key: 'main', user_uuid: uuid(), username: '', counters: {}, created: stamp() };
  }
  for (const c of COUNTERS) if (!S.meta.counters[c]) S.meta.counters[c] = 1;
  ops.push({ store: 'meta', put: S.meta });
  // older recordings: single source_url, or a cover address
  for (const r of S.recordings.values()) {
    if (!r.links || 'cover' in r) {
      r.links = r.links || (r.source_url ? [r.source_url] : []);
      delete r.source_url;
      delete r.cover;
      ops.push({ store: 'recordings', put: r });
    }
  }
  // the default used to be 120, stored as such whenever the preferences were saved
  if (!S.meta.tempo_180) {
    S.meta.tempo_180 = true;
    if (S.meta.default_tempo === 120) delete S.meta.default_tempo;
  }
  // recordings saved with "A1" or "Mes IV" counted as tunes
  if (!S.meta.track_labels) {
    S.meta.track_labels = true;
    for (const r of S.recordings.values()) {
      const tracks = cleanTracks(stripTrackLabels(r.tracks));
      if (JSON.stringify(tracks) !== JSON.stringify(r.tracks)) { r.tracks = tracks; ops.push({ store: 'recordings', put: r }); }
    }
  }
  // recordings saved before album titles became alternative titles
  if (!S.meta.album_titles) {
    S.meta.album_titles = true;
    for (const r of S.recordings.values()) ops.push(...albumTitleOps(r.tracks));
  }
  // predefined types, except those deleted by the user
  for (const t of [...DEFAULT_TYPES, OTHER]) {
    if (!S.types.has(t.name) && !(S.meta.removed_types || []).includes(t.name)) {
      S.types.set(t.name, { ...t });
      ops.push({ store: 'types', put: t });
    }
  }
  await commit(ops);
}

const metaOp = () => ({ store: 'meta', put: S.meta });

function nextId(counter) {
  const id = S.meta.counters[counter];
  S.meta.counters[counter] = id + 1;
  return id;
}

export const username = () => S.meta?.username || '';
/** Who added a setting or a comment: those saved before a username was chosen are the owner's too. */
export const authorOf = (o) => o.username || username();
export const userUuid = () => S.meta?.user_uuid || '';

export async function setUsername(name) {
  S.meta.username = String(name || '').trim();
  await commit([metaOp()]);
}

/** The name of the base: shown by Cadence for its recognition index, title of the published base. Stored in the base itself. */
export async function setBaseName(name) {
  S.meta.base_name = String(name || '').trim();
  await commit([metaOp()]);
}

/** The identifier of the base's Cadence index (see validIndexId, export.js). Stored in the base itself. */
export async function setIndexId(id) {
  S.meta.index_id = String(id || '').trim();
  await commit([metaOp()]);
}

/** Tempo of tunes without Q:, in quarter notes per minute. */
export const DEFAULT_TEMPO = 180;
export const defaultTempo = () => S.meta?.default_tempo || DEFAULT_TEMPO;

export async function setMetaValue(k, v) {
  S.meta[k] = v;
  await commit([metaOp()]);
}

// ---------------------------------------------------------------- types

export function typeList() {
  const list = [...S.types.values()].filter((t) => t.name !== OTHER_TYPE);
  list.sort((a, b) => collator.compare(a.name, b.name));
  const other = S.types.get(OTHER_TYPE);
  if (other) list.push(other);
  return list;
}

export const getType = (name) => S.types.get(name) || null;

export function findType(name) {
  const n = normalize(name);
  if (!n) return null;
  for (const t of S.types.values()) if (normalize(t.name) === n) return t;
  return null;
}

export async function saveType({ name, meter, unit }, originalName = null) {
  name = String(name || '').trim();
  if (!name) throw new Error('err.typeName');
  const existing = findType(name);
  if (existing && existing.name !== originalName) throw new Error('err.typeExists');
  const ops = [];
  const prev = originalName ? S.types.get(originalName) : null;
  const t = { name, meter: String(meter || '').trim(), unit: String(unit || '').trim() || '1/8', builtin: prev?.builtin || false };
  if (name === OTHER_TYPE) { t.meter = ''; t.unit = ''; }
  if (prev && originalName !== name) {
    if (prev.builtin) throw new Error('err.typeBuiltin');
    S.types.delete(originalName);
    ops.push({ store: 'types', del: originalName });
    for (const tune of S.tunes.values()) {
      if (tune.type === originalName) { tune.type = name; ops.push({ store: 'tunes', put: tune }); }
    }
  }
  if (S.meta.removed_types?.includes(name)) {
    S.meta.removed_types = S.meta.removed_types.filter((x) => x !== name);
    t.builtin = true;
    ops.push(metaOp());
  }
  S.types.set(name, t);
  ops.push({ store: 'types', put: t });
  await commit(ops);
  return t;
}

export function typeUsage(name) {
  let n = 0;
  for (const t of S.tunes.values()) if (t.status === 'active' && t.type === name) n++;
  return n;
}

/** Types having tunes, most used first: [{ name, n }]. */
export function typeCounts() {
  const n = new Map();
  for (const t of activeTunes()) n.set(t.type, (n.get(t.type) || 0) + 1);
  return [...n].map(([name, k]) => ({ name, n: k })).sort((a, b) => b.n - a.n || collator.compare(a.name, b.name));
}

export async function deleteType(name) {
  const t = S.types.get(name);
  if (!t || name === OTHER_TYPE) throw new Error('err.typeBuiltin');
  if (typeUsage(name)) throw new Error('err.typeUsed');
  S.types.delete(name);
  // init() would otherwise create a predefined type again
  if (t.builtin) S.meta.removed_types = [...(S.meta.removed_types || []), name];
  await commit([metaOp(), { store: 'types', del: name }]);
}

// ---------------------------------------------------------------- tunes

export const getTune = (id) => S.tunes.get(Number(id)) || null;

/** Follows merge chains: returns the final active tune id, or null. */
export function resolveTuneId(id) {
  let t = getTune(id);
  const seen = new Set();
  while (t && t.status === 'merged' && t.merged_into && !seen.has(t.tune_id)) {
    seen.add(t.tune_id);
    t = getTune(t.merged_into);
  }
  return t ? t.tune_id : null;
}

export function activeTunes() {
  return [...S.tunes.values()].filter((t) => t.status === 'active');
}

export function tunesAlpha() {
  return activeTunes().sort((a, b) => collator.compare(sortKey(a.name), sortKey(b.name)));
}

export function settingsOf(tuneId) {
  return [...S.settings.values()]
    .filter((s) => s.tune_id === Number(tuneId))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.setting_id - b.setting_id));
}

export function allSettingsChrono() {
  return [...S.settings.values()]
    .filter((s) => getTune(s.tune_id)?.status === 'active')
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.setting_id - b.setting_id));
}

export const getSetting = (id) => S.settings.get(Number(id)) || null;

/** Tunes whose main title or one alias matches every word of the query. */
export function searchTunes(query, type = '') {
  const words = normalize(query).split(' ').filter(Boolean);
  return tunesAlpha().filter((t) => {
    if (type && t.type !== type) return false;
    if (!words.length) return true;
    const hay = [t.name, ...t.aliases.map((a) => a.alias)].map(normalize).join(' | ');
    return words.every((w) => hay.includes(w));
  });
}

/** Normalized main titles carried by several tunes ("Rondeau", "Bourrée 3 temps"…). */
export function homonyms() {
  const seen = new Set();
  const out = new Set();
  for (const t of activeTunes()) {
    const n = normalize(t.name);
    if (seen.has(n)) out.add(n);
    seen.add(n);
  }
  return out;
}

/** Exact (normalized) title/alias match — used to detect duplicates on import. */
export function findTunesByTitle(title) {
  const n = normalize(title);
  if (!n) return [];
  return activeTunes().filter((t) => normalize(t.name) === n || t.aliases.some((a) => normalize(a.alias) === n));
}

function settingFromParsed(p) {
  return {
    meter: p.meter,
    unit: p.unit,
    key: p.key,
    mode: keyToMode(p.key),
    otherHeaders: p.otherHeaders || [],
    body: p.body,
  };
}

/**
 * Creates a tune with its first setting.
 * p: parsed ABC (see abc.parseAbc). extraAliases: additional titles (other T: lines).
 */
export async function createTune({ name, type, parsed, extraAliases = [], comment = '', date = null }) {
  name = String(name || '').trim();
  if (!name) throw new Error('err.noTitle');
  const now = date || stamp();
  const tune = {
    tune_id: nextId('tune'),
    name,
    type: type || OTHER_TYPE,
    aliases: [],
    status: 'active',
    merged_into: null,
    status_date: null,
    date: now,
  };
  const seen = new Set([normalize(name)]);
  for (const a of extraAliases) {
    const n = normalize(a);
    if (n && !seen.has(n)) { seen.add(n); tune.aliases.push({ alias: a.trim(), date: now }); }
  }
  const setting = { setting_id: nextId('setting'), tune_id: tune.tune_id, ...settingFromParsed(parsed), date: now, updated: null, username: username() };
  S.tunes.set(tune.tune_id, tune);
  S.settings.set(setting.setting_id, setting);
  const ops = [metaOp(), { store: 'tunes', put: tune }, { store: 'settings', put: setting }];
  if (comment.trim()) ops.push(...commentOps(tune.tune_id, setting.setting_id, comment, now));
  await commit(ops);
  return { tune, setting };
}

export async function addSetting(tuneId, parsed, comment = '', date = null) {
  const tune = getTune(tuneId);
  if (!tune || tune.status !== 'active') throw new Error('err.noTune');
  const now = date || stamp();
  const setting = { setting_id: nextId('setting'), tune_id: tune.tune_id, ...settingFromParsed(parsed), date: now, updated: null, username: username() };
  S.settings.set(setting.setting_id, setting);
  const ops = [metaOp(), { store: 'settings', put: setting }];
  if (comment.trim()) ops.push(...commentOps(tune.tune_id, setting.setting_id, comment, now));
  await commit(ops);
  return setting;
}

export async function updateSetting(settingId, parsed) {
  const s = getSetting(settingId);
  if (!s) throw new Error('err.noSetting');
  Object.assign(s, settingFromParsed(parsed), { updated: stamp() });
  await commit([{ store: 'settings', put: s }]);
  return s;
}

/** Deleting the only setting of a tune deletes the tune. Returns true if the tune was deleted. */
export async function deleteSetting(settingId) {
  const s = getSetting(settingId);
  if (!s) return false;
  const remaining = settingsOf(s.tune_id).filter((x) => x.setting_id !== s.setting_id);
  if (!remaining.length) {
    await deleteTune(s.tune_id);
    return true;
  }
  S.settings.delete(s.setting_id);
  const ops = [{ store: 'settings', del: s.setting_id }];
  for (const c of S.comments.values()) {
    if (c.setting_id === s.setting_id) { c.setting_id = null; ops.push({ store: 'comments', put: c }); }
  }
  await commit(ops);
  return false;
}

/** The tune page then answers "410 Gone". Settings are kept (hidden) for a possible restore. */
export async function deleteTune(tuneId) {
  const t = getTune(tuneId);
  if (!t) return;
  t.status = 'deleted';
  t.status_date = stamp();
  await commit([{ store: 'tunes', put: t }]);
}

export async function restoreTune(tuneId) {
  const t = getTune(tuneId);
  if (!t || t.status !== 'deleted') return;
  t.status = 'active';
  t.status_date = null;
  await commit([{ store: 'tunes', put: t }]);
}

/** Merges tune `fromId` into `toId`: settings, titles, comments and recording links move. */
export async function mergeTunes(fromId, toId) {
  const from = getTune(fromId);
  const to = getTune(toId);
  if (!from || !to || from.tune_id === to.tune_id || to.status !== 'active') throw new Error('err.merge');
  const ops = [];
  const now = stamp();
  for (const s of S.settings.values()) {
    if (s.tune_id === from.tune_id) { s.tune_id = to.tune_id; ops.push({ store: 'settings', put: s }); }
  }
  for (const c of S.comments.values()) {
    if (c.tune_id === from.tune_id) { c.tune_id = to.tune_id; ops.push({ store: 'comments', put: c }); }
  }
  const seen = new Set([normalize(to.name), ...to.aliases.map((a) => normalize(a.alias))]);
  for (const title of [from.name, ...from.aliases.map((a) => a.alias)]) {
    const n = normalize(title);
    if (n && !seen.has(n)) { seen.add(n); to.aliases.push({ alias: title, date: now }); }
  }
  for (const r of S.recordings.values()) {
    let changed = false;
    for (const tr of r.tracks) for (const tu of tr.tunes) if (tu.tune_id === from.tune_id) { tu.tune_id = to.tune_id; changed = true; }
    if (changed) ops.push({ store: 'recordings', put: r });
  }
  if (!to.composer_id && from.composer_id) to.composer_id = from.composer_id;
  from.status = 'merged';
  from.merged_into = to.tune_id;
  from.status_date = now;
  ops.push({ store: 'tunes', put: from }, { store: 'tunes', put: to });
  await commit(ops);
}

export async function renameTune(tuneId, newName) {
  const t = getTune(tuneId);
  newName = String(newName || '').trim();
  if (!t || !newName) throw new Error('err.noTitle');
  t.name = newName;
  t.aliases = t.aliases.filter((a) => normalize(a.alias) !== normalize(newName));
  await commit([{ store: 'tunes', put: t }]);
}

export async function setTuneType(tuneId, type) {
  const t = getTune(tuneId);
  if (!t || !S.types.has(type)) throw new Error('err.noType');
  t.type = type;
  await commit([{ store: 'tunes', put: t }]);
}

export async function addAlias(tuneId, alias) {
  const t = getTune(tuneId);
  alias = String(alias || '').trim();
  if (!t || !alias) return false;
  const n = normalize(alias);
  if (normalize(t.name) === n || t.aliases.some((a) => normalize(a.alias) === n)) return false;
  t.aliases.push({ alias, date: stamp() });
  await commit([{ store: 'tunes', put: t }]);
  return true;
}

export async function removeAlias(tuneId, alias) {
  const t = getTune(tuneId);
  if (!t) return;
  t.aliases = t.aliases.filter((a) => a.alias !== alias);
  await commit([{ store: 'tunes', put: t }]);
}

/** The alternative title becomes the main title; the former main title becomes an alias. */
export async function promoteAlias(tuneId, alias) {
  const t = getTune(tuneId);
  if (!t) return;
  const idx = t.aliases.findIndex((a) => a.alias === alias);
  if (idx === -1) return;
  const old = t.name;
  t.name = alias;
  t.aliases.splice(idx, 1, { alias: old, date: stamp() });
  await commit([{ store: 'tunes', put: t }]);
}

// ---------------------------------------------------------------- composers

export const getComposer = (id) => S.composers.get(Number(id)) || null;

export function findComposerByName(name) {
  const n = normalize(name);
  for (const c of S.composers.values()) if (normalize(c.name) === n) return c;
  return null;
}

export function tunesOfComposer(id) {
  return tunesAlpha().filter((t) => t.composer_id === Number(id));
}

/** Composers having at least one tune. */
export function composersAlpha() {
  const used = new Set(activeTunes().map((t) => t.composer_id));
  return [...S.composers.values()].filter((c) => used.has(c.composer_id)).sort((a, b) => collator.compare(a.name, b.name));
}

/** Sets the composer of a tune from a name (created if needed); an empty name removes it. */
export async function setTuneComposer(tuneId, name) {
  const t = getTune(tuneId);
  if (!t) throw new Error('err.noTune');
  name = String(name || '').trim();
  const ops = [];
  if (!name) t.composer_id = null;
  else {
    let c = findComposerByName(name);
    if (!c) {
      c = { composer_id: nextId('composer'), name, date: stamp() };
      S.composers.set(c.composer_id, c);
      ops.push(metaOp(), { store: 'composers', put: c });
    }
    t.composer_id = c.composer_id;
  }
  await commit([...ops, { store: 'tunes', put: t }]);
}

export async function renameComposer(id, name) {
  const c = getComposer(id);
  name = String(name || '').trim();
  if (!c || !name) throw new Error('err.noComposer');
  const other = findComposerByName(name);
  if (other && other !== c) throw new Error('err.composerExists');
  c.name = name;
  await commit([{ store: 'composers', put: c }]);
}

// ---------------------------------------------------------------- tunebook import

/** tune_ids (wanted by X: or %redirect) that already exist in the database, whatever their status. */
export const takenIds = (ids) => [...new Set(ids)].filter((id) => S.tunes.has(Number(id)));

/**
 * Imports a whole tunebook in a single transaction (all or nothing).
 * items: [{ dest: { x } | { tune_id } | {}, title, aliases, type, newType, parsed, comment, composer, albums, order, date }]
 *   date: "YYYY-MM-DD" (%date line), otherwise now
 *   dest.x       → tune_id imposed by X: (a repeated X: adds a setting to the same tune)
 *   dest.tune_id → extra setting of an existing tune
 * redirects: [[from, to]] — /tunes/from redirects to /tunes/to.
 * albums: [{ url, note }] are kept in meta.pending_albums for the /import/albums screen.
 */
export async function importTunebook(items, redirects = []) {
  const wanted = [...items.filter((i) => i.dest.x).map((i) => i.dest.x), ...redirects.map((r) => r[0])];
  if (takenIds(wanted).length) throw new Error('err.idsTaken');
  const now = stamp();
  const meta = structuredClone(S.meta);
  const next = (k) => meta.counters[k]++;
  if (wanted.length) meta.counters.tune = Math.max(meta.counters.tune, ...wanted.map((n) => n + 1));
  const tunes = new Map();
  const composers = new Map([...S.composers.values()].map((c) => [normalize(c.name), c]));
  const pending = new Map((meta.pending_albums || []).map((p) => [p.url, p]));
  const ops = [];
  for (const it of items) {
    const date = it.date ? `${it.date} 00:00:00` : now;
    const id = it.dest.x || it.dest.tune_id || next('tune');
    let tune = tunes.get(id) || (it.dest.tune_id ? structuredClone(getTune(id)) : null);
    if (!tune) tune = { tune_id: id, name: it.title, type: it.type, aliases: [], composer_id: null, status: 'active', merged_into: null, status_date: null, date };
    if (date < tune.date) tune.date = date;
    tunes.set(id, tune);
    if (it.newType) ops.push({ store: 'types', put: it.newType });
    const known = new Set([tune.name, ...tune.aliases.map((a) => a.alias)].map(normalize));
    for (const a of [it.title, ...it.aliases]) {
      if (!known.has(normalize(a))) { known.add(normalize(a)); tune.aliases.push({ alias: a, date: now }); }
    }
    if (it.composer && !tune.composer_id) {
      const n = normalize(it.composer);
      if (!composers.has(n)) {
        composers.set(n, { composer_id: next('composer'), name: it.composer, date: now });
        ops.push({ store: 'composers', put: composers.get(n) });
      }
      tune.composer_id = composers.get(n).composer_id;
    }
    const setting = { setting_id: next('setting'), tune_id: id, ...settingFromParsed(it.parsed), date, updated: null, username: username() };
    ops.push({ store: 'settings', put: setting });
    if (it.comment) ops.push({ store: 'comments', put: { comment_id: next('comment'), tune_id: id, setting_id: setting.setting_id, text: it.comment, date, edited: null, username: username() } });
    for (const al of it.albums || []) {
      if (!pending.has(al.url)) pending.set(al.url, { url: al.url, refs: [] });
      pending.get(al.url).refs.push({ tune_id: id, order: it.order ?? id, note: al.note });
    }
  }
  for (const [from, to] of redirects) {
    const target = tunes.get(to);
    if (!target) throw new Error('err.merge');
    ops.push({ store: 'tunes', put: { ...target, tune_id: from, aliases: [], composer_id: null, status: 'merged', merged_into: to, status_date: now } });
  }
  for (const tune of tunes.values()) ops.push({ store: 'tunes', put: tune });
  meta.pending_albums = [...pending.values()];
  ops.push({ store: 'meta', put: meta });
  await commit(ops);
  await init();
  return { tunes: tunes.size, settings: items.length, redirects: redirects.length, albums: meta.pending_albums.length };
}

/**
 * Compares the %date lines of a tunebook with the database, without importing anything.
 * items: [{ x, title, date }] in file order. Returns { updates: [{ setting, date }], skipped: [item] }.
 */
export function planDates(items) {
  const rank = new Map();
  const updates = [];
  const skipped = [];
  for (const it of items) {
    const k = rank.get(it.x) || 0;
    rank.set(it.x, k + 1);
    const tune = getTune(it.x);
    const setting = settingsOf(it.x).sort((a, b) => a.setting_id - b.setting_id)[k];
    const same = tune?.status === 'active' && [tune.name, ...tune.aliases.map((a) => a.alias)].some((n) => normalize(n) === normalize(it.title));
    if (same && setting) updates.push({ setting, date: `${it.date} 00:00:00` });
    else skipped.push(it);
  }
  return { updates, skipped };
}

/** Applies planDates(): settings, their tunes, and the comments imported along with them. */
export async function applyDates(updates) {
  const ops = [];
  for (const { setting, date } of updates) {
    for (const c of S.comments.values()) {
      if (c.setting_id === setting.setting_id && c.date === setting.date) { c.date = date; ops.push({ store: 'comments', put: c }); }
    }
    setting.date = date;
    ops.push({ store: 'settings', put: setting });
  }
  for (const id of new Set(updates.map((u) => u.setting.tune_id))) {
    const tune = getTune(id);
    tune.date = settingsOf(id)[0].date;
    ops.push({ store: 'tunes', put: tune });
  }
  await commit(ops);
}

export const pendingAlbums = () => S.meta.pending_albums || [];
export const dropPendingAlbum = (url) => setMetaValue('pending_albums', pendingAlbums().filter((p) => p.url !== url));

/** Empties the database; identifier, username and import tokens are kept. */
export async function clearDatabase() {
  const { user_uuid, username: name, discogs_token, github_token, github_repo, spotify_client_id, default_tempo, created } = S.meta;
  await clearAll();
  await commit([{ store: 'meta', put: { key: 'main', user_uuid, username: name, discogs_token, github_token, github_repo, spotify_client_id, default_tempo, created, counters: {} } }]);
  await init();
}

// ---------------------------------------------------------------- comments

function commentOps(tuneId, settingId, text, date) {
  const c = { comment_id: nextId('comment'), tune_id: Number(tuneId), setting_id: settingId ? Number(settingId) : null, text: text.trim(), date: date || stamp(), edited: null, username: username() };
  S.comments.set(c.comment_id, c);
  return [metaOp(), { store: 'comments', put: c }];
}

export function commentsOf(tuneId) {
  return [...S.comments.values()]
    .filter((c) => c.tune_id === Number(tuneId))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.comment_id - b.comment_id));
}

export async function addComment(tuneId, settingId, text) {
  if (!String(text || '').trim()) return null;
  const ops = commentOps(tuneId, settingId, text);
  await commit(ops);
  return ops[1].put;
}

export async function editComment(id, text) {
  const c = S.comments.get(Number(id));
  if (!c || !String(text || '').trim()) return;
  c.text = text.trim();
  c.edited = stamp();
  await commit([{ store: 'comments', put: c }]);
}

export async function deleteComment(id) {
  S.comments.delete(Number(id));
  await commit([{ store: 'comments', del: Number(id) }]);
}

// ---------------------------------------------------------------- artists & recordings

export const getArtist = (id) => S.artists.get(Number(id)) || null;
export const getRecording = (id) => S.recordings.get(Number(id)) || null;

export function findArtistByName(name) {
  const n = normalize(name);
  for (const a of S.artists.values()) if (normalize(a.name) === n) return a;
  return null;
}

export function artistsAlpha() {
  return [...S.artists.values()].sort((a, b) => collator.compare(a.name, b.name));
}

function artistOps(name) {
  name = String(name || '').trim();
  if (!name) throw new Error('err.noArtist');
  const existing = findArtistByName(name);
  if (existing) return { artist: existing, ops: [] };
  const a = { artist_id: nextId('artist'), name, date: stamp() };
  S.artists.set(a.artist_id, a);
  return { artist: a, ops: [metaOp(), { store: 'artists', put: a }] };
}

export async function renameArtist(id, name) {
  const a = getArtist(id);
  name = String(name || '').trim();
  if (!a || !name) throw new Error('err.noArtist');
  const other = findArtistByName(name);
  if (other && other.artist_id !== a.artist_id) throw new Error('err.artistExists');
  a.name = name;
  await commit([{ store: 'artists', put: a }]);
}

export function recordingsOfArtist(artistId) {
  return [...S.recordings.values()].filter((r) => r.artist_id === Number(artistId)).sort((a, b) => collator.compare(a.title, b.title));
}

export const findRecordingByLink = (url) => [...S.recordings.values()].find((r) => r.links.includes(url)) || null;

export function recordingsList() {
  return [...S.recordings.values()].sort((a, b) => b.record_id - a.record_id);
}

/** Recordings (with track positions) on which a tune appears. */
export function recordingsOfTune(tuneId) {
  const id = Number(tuneId);
  const out = [];
  for (const r of S.recordings.values()) {
    const tracks = [];
    r.tracks.forEach((tr, i) => tr.tunes.forEach((tu, j) => { if (tu.tune_id === id) tracks.push({ track: i + 1, number: j + 1, title: tu.title }); }));
    if (tracks.length) out.push({ recording: r, tracks });
  }
  return out.sort((a, b) => b.recording.record_id - a.recording.record_id);
}

/** Number of recordings of each tune: Map(tune_id → n). */
export const recordingCounts = () => new Map(activeTunes().map((t) => [t.tune_id, recordingsOfTune(t.tune_id).length]));

/** Tunes listed on an album, and how many are paired with a tune of the database. */
export function linkStats(r) {
  const tunes = r.tracks.flatMap((tr) => tr.tunes);
  return { total: tunes.length, n: tunes.filter((tu) => tu.tune_id && getTune(resolveTuneId(tu.tune_id) ?? 0)?.status === 'active').length };
}

function cleanTracks(tracks) {
  return (tracks || [])
    .map((tr) => ({ tunes: (tr.tunes || []).map((tu) => ({ title: String(tu.title || '').trim(), tune_id: tu.tune_id ? Number(tu.tune_id) : null })).filter((tu) => tu.title) }))
    .filter((tr) => tr.tunes.length);
}

/**
 * The title given by an album to a newly linked tune becomes an alternative title.
 * Ranks in a medley ("Suite de rondeaux (2/4)") are not titles.
 * before: former tracks of the album — links already there are ignored, so that an
 * alternative title removed by the user does not come back.
 */
function albumTitleOps(tracks, before = []) {
  const key = (tu) => `${tu.tune_id}|${normalize(tu.title)}`;
  const known = new Set(before.flatMap((tr) => tr.tunes).map(key));
  const changed = new Set();
  for (const tu of tracks.flatMap((tr) => tr.tunes)) {
    const tune = tu.tune_id && getTune(resolveTuneId(tu.tune_id) ?? 0);
    const n = normalize(tu.title);
    if (!tune || !n || known.has(key(tu)) || /\(\d+\/\d+\)\s*$/.test(tu.title)) continue;
    if ([tune.name, ...tune.aliases.map((a) => a.alias)].some((x) => normalize(x) === n)) continue;
    tune.aliases.push({ alias: tu.title, date: stamp() });
    changed.add(tune);
  }
  return [...changed].map((put) => ({ store: 'tunes', put }));
}

export async function saveRecording({ record_id = null, artistName, title, links = [], tracks }) {
  title = String(title || '').trim();
  if (!title) throw new Error('err.noRecordingTitle');
  const { artist, ops } = artistOps(artistName);
  let r = record_id ? getRecording(record_id) : null;
  if (!r) {
    r = { record_id: nextId('record'), date: stamp() };
    ops.push(metaOp());
  }
  const before = r.tracks;
  Object.assign(r, { artist_id: artist.artist_id, title, links: [...new Set(links.map((l) => String(l).trim()).filter((l) => /^https?:\/\//i.test(l)))], tracks: cleanTracks(tracks) });
  S.recordings.set(r.record_id, r);
  ops.push({ store: 'recordings', put: r }, ...albumTitleOps(r.tracks, before));
  await commit(ops);
  return r;
}

export async function deleteRecording(id) {
  S.recordings.delete(Number(id));
  await commit([{ store: 'recordings', del: Number(id) }]);
}

/** Only type whose name appears in a title ("Mazurka à Camille" → Mazurka), or ''. */
export function guessType(title) {
  const words = normalize(title).split(/[ ']/);
  const found = typeList().filter((ty) => ty.name !== OTHER_TYPE && normalize(ty.name).split(/[ ']/).every((w) => words.includes(w)));
  return found.length === 1 ? found[0].name : '';
}

export async function linkTrackTune(recordId, trackIdx, tuneIdx, tuneId) {
  const r = getRecording(recordId);
  const tu = r?.tracks[trackIdx]?.tunes[tuneIdx];
  if (!tu) return;
  tu.tune_id = tuneId ? Number(tuneId) : null;
  await commit([{ store: 'recordings', put: r }, ...albumTitleOps([{ tunes: [tu] }])]);
}

/** Writes prepared elsewhere (undo.js), saved first, then shown. */
export async function applyOps(ops) {
  await commit(ops);
  for (const op of ops) {
    if (op.store === 'meta') S.meta = op.put;
    else if (op.put) S[op.store].set(op.put[STORES[op.store]], op.put);
    else S[op.store].delete(op.del);
  }
}

// ---------------------------------------------------------------- backup / restore

/** Base La Bède: a published backup object, in memory and read-only (nothing touches IndexedDB). */
export function initPublic(obj) {
  if (!obj || obj.format !== 'cadence-databases-backup') throw new Error('err.badBackup');
  readOnlyMode = true;
  for (const name of Object.keys(STORES)) {
    if (name === 'meta') continue;
    S[name] = new Map((obj[name] || []).map((o) => [o[STORES[name]], o]));
  }
  S.meta = { counters: {}, ...obj.meta, key: 'main' };
  if (!S.meta.username) S.meta.username = 'La Bède'; // published before its owner chose a username
}

export function backupObject() {
  const dump = (m) => [...m.values()];
  return {
    format: 'cadence-databases-backup',
    version: 1,
    exported: stamp(),
    // personal secrets (Discogs, GitHub tokens): never written into backup files
    meta: { ...S.meta, ...Object.fromEntries(SECRET_META.map((k) => [k, undefined])) },
    tunes: dump(S.tunes),
    settings: dump(S.settings),
    comments: dump(S.comments),
    artists: dump(S.artists),
    composers: dump(S.composers),
    recordings: dump(S.recordings),
    types: dump(S.types),
  };
}

/** Replaces the whole database with a backup object (or an equivalent built from an export). */
export async function restoreBackup(obj) {
  if (!obj || obj.format !== 'cadence-databases-backup') throw new Error('err.badBackup');
  await clearAll();
  const ops = [];
  // this browser's own: its id and its secrets stay (a published base carries none of them)
  const meta = { ...obj.meta, key: 'main', user_uuid: obj.meta?.user_uuid || S.meta?.user_uuid || uuid() };
  for (const k of SECRET_META) {
    const v = S.meta?.[k] || obj.meta?.[k];
    if (v !== undefined) meta[k] = v; else delete meta[k]; // never set: stays so (app.js, the repository of older devices)
  }
  ops.push({ store: 'meta', put: meta });
  for (const name of Object.keys(STORES)) {
    if (name === 'meta') continue;
    for (const o of obj[name] || []) ops.push({ store: name, put: o });
  }
  await commit(ops);
  await init();
}

export function stats() {
  return {
    tunes: activeTunes().length,
    settings: allSettingsChrono().length,
    recordings: S.recordings.size,
    artists: S.artists.size,
  };
}
