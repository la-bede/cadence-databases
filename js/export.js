// cadence-databases — AGPL-3.0-or-later
// Export in the TheSession-data format (github.com/adactio/TheSession-data):
//   aliases  (tune_id,alias,name)
//   recordings (id,artist,recording,track,number,tune,tune_id)
//   tunes    (tune_id,setting_id,name,type,meter,mode,abc,date,username,composer)
// plus complementary files in extra/ and re-import of such an export.

/* global fflate */
import * as model from './model.js';
import { exportBody, recognitionBody, parseAbc, keyToMode, modeToKey } from './abc.js';
import { stamp } from './util.js';
import { DEFAULT_TYPES } from './types.js';

export const COLUMNS = {
  tunes: ['tune_id', 'setting_id', 'name', 'type', 'meter', 'mode', 'abc', 'date', 'username', 'composer'],
  aliases: ['tune_id', 'alias', 'name'],
  recordings: ['id', 'artist', 'recording', 'track', 'number', 'tune', 'tune_id'],
};

export const EXTRA_COLUMNS = {
  comments: ['comment_id', 'tune_id', 'setting_id', 'comment', 'date', 'edited', 'username'],
  artists: ['artist_id', 'name'],
  composers: ['composer_id', 'name'],
  recordings_meta: ['id', 'artist', 'recording', 'links', 'date'],
  types: ['name', 'meter', 'L', 'builtin'],
  tombstones: ['tune_id', 'status', 'merged_into', 'date'],
};

/** CSV field, quoted like TheSession-data: when it contains a space, comma, quote or line break. */
export function csvField(v) {
  const s = String(v ?? '');
  return /[\s,"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows, cols) {
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvField(r[c])).join(','))].join('\n') + '\n';
}

/** JSON array of flat objects, one per line, every value a string (as in TheSession-data). */
export function toJson(rows, cols) {
  const lines = rows.map((r) => JSON.stringify(Object.fromEntries(cols.map((c) => [c, String(r[c] ?? '')]))));
  return '[\n' + lines.join(',\n') + '\n]\n';
}

export function tuneRows() {
  const rows = [];
  for (const tu of model.activeTunes().sort((a, b) => a.tune_id - b.tune_id)) {
    for (const s of model.settingsOf(tu.tune_id).sort((a, b) => a.setting_id - b.setting_id)) {
      rows.push({ tune_id: tu.tune_id, setting_id: s.setting_id, name: tu.name, type: tu.type, meter: s.meter, mode: s.mode, abc: exportBody(s), date: s.date, username: model.authorOf(s), composer: model.getComposer(tu.composer_id)?.name || '' });
    }
  }
  return rows;
}

export function aliasRows() {
  const rows = [];
  for (const tu of model.activeTunes().sort((a, b) => a.tune_id - b.tune_id)) {
    rows.push({ tune_id: tu.tune_id, alias: tu.name, name: tu.name });
    for (const a of tu.aliases) rows.push({ tune_id: tu.tune_id, alias: a.alias, name: tu.name });
  }
  return rows;
}

export function recordingRows() {
  const rows = [];
  for (const r of [...model.S.recordings.values()].sort((a, b) => a.record_id - b.record_id)) {
    r.tracks.forEach((tr, i) => tr.tunes.forEach((tu, j) => {
      const id = tu.tune_id ? model.resolveTuneId(tu.tune_id) : null;
      const ok = id && model.getTune(id)?.status === 'active';
      rows.push({ id: r.record_id, artist: r.artist_id, recording: r.title, track: i + 1, number: j + 1, tune: tu.title, tune_id: ok ? id : '' });
    }));
  }
  return rows;
}

export function extraRows() {
  const active = new Set(model.activeTunes().map((x) => x.tune_id));
  return {
    comments: [...model.S.comments.values()].filter((c) => active.has(c.tune_id)).sort((a, b) => a.comment_id - b.comment_id)
      .map((c) => ({ comment_id: c.comment_id, tune_id: c.tune_id, setting_id: c.setting_id ?? '', comment: c.text, date: c.date, edited: c.edited ?? '', username: model.authorOf(c) })),
    artists: [...model.S.artists.values()].sort((a, b) => a.artist_id - b.artist_id).map((a) => ({ artist_id: a.artist_id, name: a.name })),
    composers: [...model.S.composers.values()].sort((a, b) => a.composer_id - b.composer_id).map((c) => ({ composer_id: c.composer_id, name: c.name })),
    recordings_meta: [...model.S.recordings.values()].sort((a, b) => a.record_id - b.record_id)
      .map((r) => ({ id: r.record_id, artist: r.artist_id, recording: r.title, links: r.links.join(' '), date: r.date })),
    types: model.typeList().map((ty) => ({ name: ty.name, meter: ty.meter, L: ty.unit, builtin: ty.builtin ? '1' : '0' })),
    tombstones: [...model.S.tunes.values()].filter((x) => x.status !== 'active').sort((a, b) => a.tune_id - b.tune_id)
      .map((x) => ({ tune_id: x.tune_id, status: x.status === 'merged' ? 'merged' : 'gone', merged_into: x.status === 'merged' ? model.resolveTuneId(x.tune_id) ?? x.merged_into : '', date: x.status_date })),
  };
}

/** All export files: { 'json/tunes.json': text, 'csv/tunes.csv': text, … }. */
export function exportFiles({ extra = true } = {}) {
  const files = {};
  const main = { tunes: tuneRows(), aliases: aliasRows(), recordings: recordingRows() };
  for (const [name, rows] of Object.entries(main)) {
    files[`json/${name}.json`] = toJson(rows, COLUMNS[name]);
    files[`csv/${name}.csv`] = toCsv(rows, COLUMNS[name]);
  }
  if (extra) {
    for (const [name, rows] of Object.entries(extraRows())) {
      files[`extra/json/${name}.json`] = toJson(rows, EXTRA_COLUMNS[name]);
      files[`extra/csv/${name}.csv`] = toCsv(rows, EXTRA_COLUMNS[name]);
    }
  }
  return files;
}

const SITE = 'https://la-bede.github.io/cadence-databases/';

/**
 * Recognition index for the Cadence app
 * (github.com/Batpapa/Cadence/blob/main/docs/recognition-index-format.md).
 * `id` and the tune and setting ids are stored by Cadence's analyses: they must never change.
 * `site`: where the tune links point (the widget on the home page passes the current address).
 */
/**
 * An identifier Cadence accepts for an index (docs/recognition-index-format.md of Cadence): letters, digits,
 * « . - _ », starting with a letter or a digit, 40 characters at most, none of those Cadence keeps.
 */
export function validIndexId(id) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(id) && !['card', 'set', 'thesession'].includes(id);
}

export function cadenceIndex(site = SITE) {
  // id and name: those of the base (Préférences). Cadence stores the id in its analyses: it must not change once used.
  const out = { id: model.S.meta?.index_id || 'cadence-databases', name: model.S.meta?.base_name || 'cadence-databases', tuneUrl: `${site}tunes/{tune}`, settingUrl: `${site}tunes/{tune}#setting{setting}`, settings: {}, aliases: {} };
  for (const tu of model.activeTunes().sort((a, b) => a.tune_id - b.tune_id)) {
    out.aliases[tu.tune_id] = [tu.name, ...tu.aliases.map((a) => a.alias)];
    for (const s of model.settingsOf(tu.tune_id)) {
      out.settings[s.setting_id] = { tune_id: String(tu.tune_id), meter: s.meter, unit: s.unit, mode: s.mode, dance: tu.type, abc: recognitionBody(s.body) };
    }
  }
  return out;
}

export function exportZip(opts) {
  const files = exportFiles(opts);
  const enc = {};
  for (const [k, v] of Object.entries(files)) enc[`cadence-databases-data/${k}`] = fflate.strToU8(v);
  return new Blob([fflate.zipSync(enc, { level: 6 })], { type: 'application/zip' });
}

// ---------------------------------------------------------------- re-import of an export (.zip)

/** Rebuilds a backup object from an export zip (TheSession-data format + optional extra/). */
export function backupFromZip(bytes) {
  const raw = fflate.unzipSync(bytes);
  const files = {};
  for (const [k, v] of Object.entries(raw)) files[k.replace(/^.*?(?=(extra\/)?(json|csv)\/)/, '')] = v;
  const read = (name) => (files[name] ? JSON.parse(fflate.strFromU8(files[name])) : []);
  const tunesRows = read('json/tunes.json');
  if (!tunesRows.length && !files['json/tunes.json']) throw new Error('err.badBackup');
  const aliases = read('json/aliases.json');
  const recs = read('json/recordings.json');
  const comments = read('extra/json/comments.json');
  const artists = read('extra/json/artists.json');
  const composers = new Map(read('extra/json/composers.json').map((c) => [c.name, { composer_id: Number(c.composer_id), name: c.name, date: stamp() }]));
  const recMeta = read('extra/json/recordings_meta.json');
  const types = read('extra/json/types.json');
  const tombs = read('extra/json/tombstones.json');
  const N = (v) => (v === '' || v === undefined || v === null ? null : Number(v));

  const tunes = new Map();
  const settings = [];
  for (const r of tunesRows) {
    const id = N(r.tune_id);
    if (!tunes.has(id)) tunes.set(id, { tune_id: id, name: r.name, type: r.type, aliases: [], status: 'active', merged_into: null, status_date: null, date: r.date });
    const tu = tunes.get(id);
    if (r.date < tu.date) tu.date = r.date;
    if (r.composer) {
      if (!composers.has(r.composer)) composers.set(r.composer, { composer_id: Math.max(0, ...[...composers.values()].map((c) => c.composer_id)) + 1, name: r.composer, date: stamp() });
      tu.composer_id = composers.get(r.composer).composer_id;
    }
    // headers that were moved into the body (L:, Q:, C:…) go back to the header
    const p = parseAbc(`X:1\nK:${r.mode || 'C'}\n${String(r.abc).replace(/\r\n?/g, '\n')}`);
    const bodyLines = p.body.split('\n');
    const other = [];
    let unit = '1/8';
    while (bodyLines.length && /^[A-OQ-Za-z]:(?![|:])/.test(bodyLines[0])) {
      const l = bodyLines.shift();
      if (/^L:/.test(l)) unit = l.slice(2).trim(); else other.push(l);
    }
    settings.push({ setting_id: N(r.setting_id), tune_id: id, meter: r.meter, unit, key: modeToKey(r.mode), mode: keyToMode(r.mode) || r.mode, otherHeaders: other, body: bodyLines.join('\n'), date: r.date, updated: null, username: r.username || '' });
  }
  for (const a of aliases) {
    const tu = tunes.get(N(a.tune_id));
    if (tu && a.alias !== tu.name) tu.aliases.push({ alias: a.alias, date: tu.date });
  }
  for (const tb of tombs) {
    const id = N(tb.tune_id);
    if (!tunes.has(id)) tunes.set(id, { tune_id: id, name: `#${id}`, type: 'Autre', aliases: [], status: tb.status === 'merged' ? 'merged' : 'deleted', merged_into: N(tb.merged_into), status_date: tb.date, date: tb.date });
  }
  const artistMap = new Map(artists.map((a) => [N(a.artist_id), { artist_id: N(a.artist_id), name: a.name, date: stamp() }]));
  const recordings = new Map();
  for (const m of recMeta) recordings.set(N(m.id), { record_id: N(m.id), artist_id: N(m.artist), title: m.recording, links: (m.links || m.source_url || '').split(' ').filter(Boolean), date: m.date || stamp(), tracks: [] });
  for (const r of recs) {
    const id = N(r.id);
    if (!recordings.has(id)) recordings.set(id, { record_id: id, artist_id: N(r.artist), title: r.recording, links: [], date: stamp(), tracks: [] });
    const rec = recordings.get(id);
    const ti = N(r.track) - 1;
    while (rec.tracks.length <= ti) rec.tracks.push({ tunes: [] });
    rec.tracks[ti].tunes[N(r.number) - 1] = { title: r.tune, tune_id: N(r.tune_id) };
  }
  for (const rec of recordings.values()) {
    if (!artistMap.has(rec.artist_id)) artistMap.set(rec.artist_id, { artist_id: rec.artist_id, name: `Artist ${rec.artist_id}`, date: stamp() });
    rec.tracks = rec.tracks.map((tr) => ({ tunes: tr.tunes.filter(Boolean) })).filter((tr) => tr.tunes.length);
  }
  const typeList = types.map((ty) => ({ name: ty.name, meter: ty.meter, unit: ty.L, builtin: ty.builtin === '1' }));
  for (const tu of tunes.values()) {
    if (tu.type && !typeList.some((ty) => ty.name === tu.type)) {
      const s = settings.find((x) => x.tune_id === tu.tune_id);
      typeList.push({ name: tu.type, meter: s?.meter || '', unit: s?.unit || '1/8', builtin: false });
    }
  }
  const commentList = comments.map((c) => ({ comment_id: N(c.comment_id), tune_id: N(c.tune_id), setting_id: N(c.setting_id), text: c.comment, date: c.date, edited: c.edited || null, username: c.username || '' }));
  const max = (arr, k) => arr.reduce((m, o) => Math.max(m, Number(o[k]) || 0), 0) + 1;
  const tuneArr = [...tunes.values()];
  const recArr = [...recordings.values()];
  const artArr = [...artistMap.values()];
  const meta = {
    ...model.S.meta,
    album_titles: true,
    removed_types: types.length ? DEFAULT_TYPES.map((x) => x.name).filter((n) => !typeList.some((ty) => ty.name === n)) : [],
    counters: {
      tune: max(tuneArr, 'tune_id'),
      setting: max(settings, 'setting_id'),
      record: max(recArr, 'record_id'),
      artist: max(artArr, 'artist_id'),
      comment: max(commentList, 'comment_id'),
      composer: max([...composers.values()], 'composer_id'),
    },
  };
  return { format: 'cadence-databases-backup', version: 1, exported: stamp(), meta, tunes: tuneArr, settings, comments: commentList, artists: artArr, composers: [...composers.values()], recordings: recArr, types: typeList };
}
