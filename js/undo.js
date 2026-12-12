// cadence-databases — AGPL-3.0-or-later
// Puts parts of Ma base back as they are published. Each change found by changes.js says how, in `undo`:
//   { set: [store, id, fields] }   these fields take their published value again
//   { restore: [store, id] }       the record was deleted: it comes back
//   { remove: [store, id] }        the record was added: it goes away
//   { unmerge: tuneId }            the tune was merged into another one
//   { meta: key }                  a preference
import { normalize } from './util.js';

const clone = (v) => (v === undefined ? undefined : structuredClone(v));
const KEYS = { tunes: 'tune_id', settings: 'setting_id', comments: 'comment_id', composers: 'composer_id', artists: 'artist_id', recordings: 'record_id', types: 'name' };

/**
 * now: { meta, tunes: Map, settings: Map… } (model.S), left untouched; before: the published base (backup format).
 * Returns the writes to do, and those that would bring the present state back: { ops, inverse }.
 * Throws an i18n key when another change has to be undone first.
 */
export function planUndo(now, before, undos) {
  const published = (store, id) => (before[store] || []).find((o) => o[KEYS[store]] === id);
  const draft = Object.fromEntries(Object.keys(KEYS).map((s) => [s, new Map()])); // id → record, or null once removed
  let meta = null;
  const getMeta = () => (meta ??= clone(now.meta));
  const peek = (store, id) => (draft[store].has(id) ? draft[store].get(id) : now[store].get(id)) || null;
  const edit = (store, id) => { if (!draft[store].has(id)) draft[store].set(id, clone(now[store].get(id)) || null); return draft[store].get(id); };
  const put = (store, rec) => { draft[store].set(rec[KEYS[store]], rec); };
  const all = (store) => [...new Set([...now[store].keys(), ...draft[store].keys()])].map((id) => peek(store, id)).filter(Boolean);

  /** What a record refers to must exist: a composer, an artist or a type deleted since comes back too. */
  function references(store, rec) {
    const need = (s, id) => { if (id && !peek(s, id) && published(s, id)) restore(s, id); };
    if (store === 'tunes') {
      need('composers', rec.composer_id);
      need('types', rec.type);
      rec.aliases = (rec.aliases || []).filter((a) => normalize(a.alias) !== normalize(rec.name));
    }
    if (store === 'recordings') {
      need('artists', rec.artist_id);
      for (const tu of rec.tracks.flatMap((tr) => tr.tunes)) if (tu.tune_id && !peek('tunes', tu.tune_id)) tu.tune_id = null;
    }
    if (store === 'comments' && rec.setting_id && !peek('settings', rec.setting_id)) rec.setting_id = null;
  }

  function restore(store, id) {
    const rec = clone(published(store, id));
    if (!rec) return;
    put(store, rec);
    references(store, rec);
    if (store === 'types') getMeta().removed_types = (getMeta().removed_types || []).filter((n) => n !== id);
    // the comments of a deleted setting had lost their link to it
    if (store === 'settings') for (const c of before.comments || []) if (c.setting_id === id && peek('comments', c.comment_id)?.setting_id === null) edit('comments', c.comment_id).setting_id = id;
  }

  function remove(store, id) {
    if (store === 'settings') {
      const s = peek('settings', id);
      if (s && !all('settings').some((x) => x.tune_id === s.tune_id && x.setting_id !== id)) throw new Error('chg.errLastSetting');
      for (const c of all('comments')) if (c.setting_id === id) edit('comments', c.comment_id).setting_id = null;
    }
    if (store === 'tunes') {
      const own = (s) => all(s).filter((x) => x.tune_id === id);
      if (['settings', 'comments'].some((s) => own(s).some((x) => published(s, x[KEYS[s]]))) || all('tunes').some((x) => x.merged_into === id && x.status === 'merged')) throw new Error('chg.errMergedIn');
      for (const s of ['settings', 'comments']) for (const x of own(s)) draft[s].set(x[KEYS[s]], null);
      for (const r of all('recordings')) if (r.tracks.some((tr) => tr.tunes.some((tu) => tu.tune_id === id))) for (const tu of edit('recordings', r.record_id).tracks.flatMap((tr) => tr.tunes)) if (tu.tune_id === id) tu.tune_id = null;
    }
    if ((store === 'composers' && all('tunes').some((x) => x.status === 'active' && x.composer_id === id))
      || (store === 'artists' && all('recordings').some((x) => x.artist_id === id))
      || (store === 'types' && all('tunes').some((x) => x.status === 'active' && x.type === id))) throw new Error('chg.errUsed');
    if (store === 'types' && before.meta?.removed_types?.includes(id)) getMeta().removed_types = [...(getMeta().removed_types || []), id];
    draft[store].set(id, null);
  }

  function set(store, id, fields) {
    const was = published(store, id);
    const rec = edit(store, id);
    if (!was || !rec) return;
    for (const f of fields || Object.keys({ ...rec, ...was })) { if (was[f] === undefined) delete rec[f]; else rec[f] = clone(was[f]); }
    references(store, rec);
  }

  function unmerge(id) {
    const from = peek('tunes', id);
    const was = published('tunes', id);
    const to = from?.merged_into;
    if (!was || !to) return;
    set('tunes', id);
    for (const s of ['settings', 'comments']) for (const x of before[s] || []) if (x.tune_id === id && peek(s, x[KEYS[s]])?.tune_id === to) edit(s, x[KEYS[s]]).tune_id = id;
    for (const r of before.recordings || []) r.tracks.forEach((tr, i) => tr.tunes.forEach((tu, j) => {
      const cur = peek('recordings', r.record_id)?.tracks[i]?.tunes[j];
      if (tu.tune_id === id && cur?.tune_id === to && cur.title === tu.title) edit('recordings', r.record_id).tracks[i].tunes[j].tune_id = id;
    }));
    // the titles received from this tune leave the other one
    const target = edit('tunes', to);
    if (!target) return;
    const titles = new Set([was.name, ...was.aliases.map((a) => a.alias)].map(normalize));
    const own = new Set((published('tunes', to)?.aliases || []).map((a) => normalize(a.alias)));
    target.aliases = target.aliases.filter((a) => own.has(normalize(a.alias)) || !titles.has(normalize(a.alias)));
  }

  for (const u of undos) {
    if (u.set) set(...u.set);
    else if (u.restore) restore(...u.restore);
    else if (u.remove) remove(...u.remove);
    else if (u.unmerge) unmerge(u.unmerge);
    else if (u.meta) { const v = before.meta?.[u.meta]; if (v === undefined) delete getMeta()[u.meta]; else getMeta()[u.meta] = clone(v); }
  }

  const write = (store, id, rec) => (rec ? { store, put: rec } : { store, del: id });
  const ops = [];
  const inverse = [];
  for (const [store, recs] of Object.entries(draft)) for (const [id, rec] of recs) {
    ops.push(write(store, id, rec));
    inverse.push(write(store, id, clone(now[store].get(id))));
  }
  if (meta && !meta.removed_types?.length && !before.meta?.removed_types) delete meta.removed_types;
  if (meta) { ops.push({ store: 'meta', put: meta }); inverse.push({ store: 'meta', put: clone(now.meta) }); }
  return { ops, inverse };
}
