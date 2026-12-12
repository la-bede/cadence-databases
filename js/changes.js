// cadence-databases — AGPL-3.0-or-later
// What differs between two states of a base (backup format): the published Base La Bède and Ma base.
// Pure functions, shown by views/changes.js. Labels are i18n keys.
import { collator } from './util.js';

/** Same content, whatever the order of the fields; an absent field is the same as an undefined one. */
export const canon = (v) => (Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Lines removed (-) and added (+) from one text to the other, in reading order; unchanged lines are left out. */
export function diffLines(before, after) {
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  // longest common subsequence, from the end
  const len = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; }
    else if (j >= b.length || (i < a.length && len[i + 1][j] >= len[i][j + 1])) out.push({ op: '-', text: a[i++] });
    else out.push({ op: '+', text: b[j++] });
  }
  return out;
}

const abcText = (s) => [`M:${s.meter || ''}`, `L:${s.unit || ''}`, ...(s.otherHeaders || []).map((h) => (typeof h === 'string' ? h : JSON.stringify(h))), `K:${s.key || ''}`, s.body || ''].join('\n');
const trackText = (r) => (r?.tracks || []).map((tr, i) => `${i + 1}. ${tr.tunes.map((x) => x.title + (x.tune_id ? ` (#${x.tune_id})` : '')).join(' / ')}`).join('\n');

/**
 * { tunes, recordings, others }: lists of { id, name, status, items }, status being added, changed or removed.
 * An item: { label, vars, from, to } (a field), or { label, vars, lines } (a text, see diffLines).
 * undo, on an item or (added, removed) on the entry: how to take it back, see undo.js.
 */
export function diffBases(before, after) {
  const index = (base, store, key) => new Map((base[store] || []).map((o) => [o[key], o]));
  const pair = (store, key) => {
    const a = index(before, store, key);
    const b = index(after, store, key);
    return { a, b, ids: [...new Set([...a.keys(), ...b.keys()])].filter((id) => !same(a.get(id), b.get(id))) };
  };
  const tunes = pair('tunes', 'tune_id');
  const settings = pair('settings', 'setting_id');
  const comments = pair('comments', 'comment_id');
  const composers = pair('composers', 'composer_id');
  const artists = pair('artists', 'artist_id');
  const recordings = pair('recordings', 'record_id');
  const types = pair('types', 'name');

  const entry = (store, id, name, a, b, items) => ({ id, name, status: !a ? 'added' : !b ? 'removed' : 'changed', items, undo: !a ? { remove: [store, id] } : !b ? { restore: [store, id] } : undefined });
  const field = (items, label, from, to, undo, vars) => { if ((from ?? '') !== (to ?? '')) items.push({ label, vars, from: from ?? '', to: to ?? '', undo }); };
  /** A record that differs must say so, even by a field with no label here. */
  const orOther = (items, n, store, id) => { if (items.length === n) items.push({ label: 'chg.other', undo: { set: [store, id] } }); };
  const byName = (x, y) => collator.compare(x.name, y.name);

  // ---------------------------------------------------------------- tunes, with their settings and comments
  const rank = new Map(); // setting_id → its number on the page of the tune
  for (const base of [before, after]) {
    const n = new Map();
    for (const s of [...(base.settings || [])].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.setting_id - y.setting_id))) {
      n.set(s.tune_id, (n.get(s.tune_id) || 0) + 1);
      rank.set(s.setting_id, n.get(s.tune_id));
    }
  }
  const ofTune = new Map(); // tune_id → items of its settings and comments
  const itemsOf = (id) => { if (!ofTune.has(id)) ofTune.set(id, []); return ofTune.get(id); };
  for (const id of settings.ids.sort((x, y) => x - y)) {
    const a = settings.a.get(id);
    const b = settings.b.get(id);
    const items = itemsOf((b || a).tune_id);
    const vars = { n: rank.get(id) };
    if (!a || !b) { items.push({ label: a ? 'chg.settingRemoved' : 'chg.settingAdded', vars, lines: diffLines(a && abcText(a), b && abcText(b)), undo: a ? { restore: ['settings', id] } : { remove: ['settings', id] } }); continue; }
    const n = items.length;
    if (a.tune_id !== b.tune_id) items.push({ label: 'chg.settingMoved', vars: { ...vars, id: a.tune_id } });
    const lines = diffLines(abcText(a), abcText(b));
    if (lines.length) items.push({ label: 'chg.settingAbc', vars, lines, undo: { set: ['settings', id, ['meter', 'unit', 'key', 'mode', 'otherHeaders', 'body', 'updated']] } });
    field(items, 'chg.settingDate', a.date?.slice(0, 10), b.date?.slice(0, 10), { set: ['settings', id, ['date']] }, vars);
    field(items, 'chg.settingUser', a.username, b.username, { set: ['settings', id, ['username']] }, vars);
    orOther(items, n, 'settings', id);
  }
  for (const id of comments.ids.sort((x, y) => x - y)) {
    const a = comments.a.get(id);
    const b = comments.b.get(id);
    const items = itemsOf((b || a).tune_id);
    if (!a || !b) { items.push({ label: a ? 'chg.commentRemoved' : 'chg.commentAdded', lines: diffLines(a?.text, b?.text), undo: a ? { restore: ['comments', id] } : { remove: ['comments', id] } }); continue; }
    const n = items.length;
    const lines = diffLines(a.text, b.text);
    if (lines.length) items.push({ label: 'chg.commentEdited', lines, undo: { set: ['comments', id, ['text', 'edited']] } });
    if (a.tune_id !== b.tune_id) items.push({ label: 'chg.commentMoved', vars: { id: a.tune_id } });
    const of = (x) => (x.setting_id ? `#${rank.get(x.setting_id) ?? '?'}` : '');
    field(items, 'chg.commentSetting', of(a), of(b), { set: ['comments', id, ['setting_id']] });
    field(items, 'chg.commentDate', a.date?.slice(0, 10), b.date?.slice(0, 10), { set: ['comments', id, ['date']] });
    orOther(items, n, 'comments', id);
  }
  const tuneEntries = [];
  for (const id of new Set([...tunes.ids, ...ofTune.keys()])) {
    const a = tunes.a.get(id);
    const b = tunes.b.get(id);
    const name = (b || a)?.name || `#${id}`;
    const live = (x) => x?.status === 'active';
    if (b?.status === 'merged' && a?.status !== 'merged') {
      tuneEntries.push({ id, name, status: 'removed', undo: live(a) ? { unmerge: id } : undefined, items: [{ label: 'chg.merged', vars: { id: b.merged_into, name: tunes.b.get(b.merged_into)?.name || '' } }] });
      continue;
    }
    if (!live(b)) {
      // added then deleted since the publication: nothing to tell, but its number is taken
      if (live(a)) tuneEntries.push({ id, name, status: 'removed', undo: { set: ['tunes', id, ['status', 'status_date', 'merged_into']] }, items: [] });
      else if (!same(a, b) && a) tuneEntries.push({ id, name, status: 'changed', items: [{ label: 'chg.other', undo: { set: ['tunes', id] } }] });
      continue;
    }
    const items = [];
    const was = live(a) ? a : undefined;
    if (!same(was, b)) {
      if (was) field(items, 'chg.name', was.name, b.name, { set: ['tunes', id, ['name']] });
      field(items, 'chg.type', was?.type, b.type, { set: ['tunes', id, ['type']] });
      field(items, 'chg.composer', composers.a.get(was?.composer_id)?.name, composers.b.get(b.composer_id)?.name, { set: ['tunes', id, ['composer_id']] });
      const titles = (x) => (x?.aliases || []).map((y) => y.alias).join('\n');
      const lines = diffLines(titles(was), titles(b));
      if (lines.length) items.push({ label: 'chg.aliases', lines, undo: { set: ['tunes', id, ['aliases']] } });
      if (was) { field(items, 'chg.date', was.date?.slice(0, 10), b.date?.slice(0, 10), { set: ['tunes', id, ['date']] }); orOther(items, 0, 'tunes', id); }
    }
    items.push(...(ofTune.get(id) || []));
    const e = entry('tunes', id, name, was, b, items);
    // deleted when published, active again here
    if (!was && a) e.undo = { set: ['tunes', id, ['status', 'status_date', 'merged_into']] };
    tuneEntries.push(e);
  }

  // ---------------------------------------------------------------- recordings
  const recordingEntries = recordings.ids.map((id) => {
    const a = recordings.a.get(id);
    const b = recordings.b.get(id);
    const items = [];
    if (b) {
      if (a) field(items, 'chg.name', a.title, b.title, { set: ['recordings', id, ['title']] });
      field(items, 'chg.artist', artists.a.get(a?.artist_id)?.name, artists.b.get(b.artist_id)?.name, { set: ['recordings', id, ['artist_id']] });
      const links = diffLines((a?.links || []).join('\n'), (b.links || []).join('\n'));
      if (links.length) items.push({ label: 'chg.links', lines: links, undo: { set: ['recordings', id, ['links']] } });
      const lines = diffLines(trackText(a), trackText(b));
      if (lines.length) items.push({ label: 'chg.tracks', lines, undo: { set: ['recordings', id, ['tracks']] } });
      if (a) orOther(items, 0, 'recordings', id);
    }
    return entry('recordings', id, (b || a).title, a, b, items);
  });

  // ---------------------------------------------------------------- the rest
  const others = [];
  for (const [kind, store, p] of [['composer', 'composers', composers], ['artist', 'artists', artists], ['type', 'types', types]]) {
    for (const id of p.ids) {
      const a = p.a.get(id);
      const b = p.b.get(id);
      const items = [];
      if (a && b) {
        field(items, 'chg.name', a.name, b.name, { set: [store, id, ['name']] });
        if (kind === 'type') { field(items, 'chg.meter', a.meter, b.meter, { set: [store, id, ['meter']] }); field(items, 'chg.unit', a.unit, b.unit, { set: [store, id, ['unit']] }); }
        orOther(items, 0, store, id);
      }
      others.push({ ...entry(store, id, (b || a).name, a, b, items), kind });
    }
  }
  const prefs = [];
  field(prefs, 'chg.username', before.meta?.username, after.meta?.username, { meta: 'username' });
  field(prefs, 'chg.tempo', before.meta?.default_tempo, after.meta?.default_tempo, { meta: 'default_tempo' });
  if (prefs.length) others.push({ id: 'prefs', name: '', kind: 'prefs', status: 'changed', items: prefs });

  return { tunes: tuneEntries.sort(byName), recordings: recordingEntries.sort(byName), others };
}
