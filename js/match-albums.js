// cadence-databases — AGPL-3.0-or-later
// Finds on which track of an album a tune is played, from titles and from the S: line.
// Pure functions: nothing is saved here, the user validates on /import/albums.

import { normalize } from './util.js';

const plain = (s) => normalize(s).replace(/'/g, ' ').replace(/\s+/g, ' ').trim();

const TYPE_WORD = /^(rond(eau|eaux|eu|eus)|bourrees?|bourees?|mazurkas?|polkas?|scottish(es)?|valses?|marches?|cercles?|sautieres?|sauts?|branles?|rigodons?|gavottes?|jotas?|fandangos?|banakos?|biribilketas?|reels?|boleros?|circassiens?|arin)$/;
const FILLER = /^(a|de|des|du|d|l|la|le|les|lo|los|las|temps|piquee?s?|suite|seguida|apres|\d+)$/;

/** Significant words of a title, without dance types and small words. */
const core = (s) => plain(s).split(' ').filter((w) => w && !TYPE_WORD.test(w) && !FILLER.test(w));
const hasType = (s) => plain(s).split(' ').some((w) => TYPE_WORD.test(w));

/**
 * Removes what some albums write before the title and is not a tune: side and position
 * ("A1 - …", "B - …") or a numbered chapter ("Mes IV - …"). Only when it is a habit of the
 * album, and never for a tune already paired.
 */
export function stripTrackLabels(tracks) {
  const first = (tr) => (tr.tunes.length > 1 && !tr.tunes[0].tune_id ? tr.tunes[0].title.trim() : '');
  const position = (tr) => first(tr).match(/^([A-F])\d{0,2}$/);
  const numbered = (s) => s.match(/^(\S+)\s+(?:[IVXLC]+|\d+)$/)?.[1];
  const chapter = (tr) => {
    const word = numbered(first(tr));
    return word && !TYPE_WORD.test(plain(word)) && !tr.tunes.slice(1).some((x) => numbered(x.title) === word) ? word : '';
  };
  const n = tracks.filter(position).length;
  const byPosition = n >= 2 && n >= tracks.length / 2;
  return tracks.map((tr) => {
    const p = byPosition && position(tr);
    if (p) return { ...tr, side: p[1], tunes: tr.tunes.slice(1) };
    const word = chapter(tr);
    return word && tracks.filter((x) => chapter(x) === word).length >= 3 ? { ...tr, tunes: tr.tunes.slice(1) } : tr;
  });
}

/** "Rondeau", "Bourrée 3 temps"…: a dance name, not a real title. */
export const isGeneric = (title) => hasType(title) && !core(title).length;

function lcsRatio(a, b) {
  let prev = new Array(b.length + 1).fill(0);
  for (const ch of a) {
    const cur = [0];
    for (let j = 1; j <= b.length; j++) cur[j] = ch === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return (2 * prev[b.length]) / (a.length + b.length || 1);
}

/** Similarity of a tune title and a track entry, 0…1. */
export function titleScore(title, entry) {
  const a = plain(title);
  const b = plain(entry);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (!isGeneric(title) && a.length >= 5 && ` ${b} `.includes(` ${a} `)) return 0.97;
  let s = lcsRatio(a, b);
  const ca = core(title);
  const cb = core(entry);
  // "Cercle de Diaz" ↔ "Diaz" (second title of "Cercle de Barbastro / Diaz")
  if (ca.length && !hasType(entry) && ca.join(' ') === cb.join(' ')) s = Math.max(s, 0.89);
  const shared = ca.filter((w) => w.length >= 4 && cb.includes(w)).length;
  if (shared) s = Math.max(s, 0.6 + 0.2 * (shared / Math.max(ca.length, cb.length)));
  else s *= 0.97;
  return s;
}

const SURE = 0.9;

/**
 * refs: [{ tune_id, order, titles, type, note }], tracks: [{ tunes: [{ title }] }].
 * Returns one proposal per tune: { ref, track, entry, pos, total, sure }
 *   track / entry: 0-based position, or null when nothing plausible was found;
 *   pos / total: rank inside a medley listed under a single title ("Suite de rondeaux").
 */
export function matchAlbum(refs, tracks) {
  const uniq = new Map();
  for (const r of [...refs].sort((a, b) => a.order - b.order)) if (!uniq.has(r.tune_id)) uniq.set(r.tune_id, r);
  const list = [...uniq.values()];
  const entries = tracks.flatMap((tr, i) => tr.tunes.map((tu, j) => ({ i, j, title: tu.title, full: tr.tunes.map((x) => x.title).join(' ') })));
  const names = list.map((r) => plain(r.titles[0]));
  const out = list.map((ref, k) => {
    const note = ref.note || '';
    const res = { ref, track: null, entry: null, pos: null, total: null, sure: false, score: 0, series: false };
    const rank = note.match(/(\d+)\s*sur\s*(\d+)/i);
    if (rank) { res.pos = Number(rank[1]); res.total = Number(rank[2]); }
    const piste = note.match(/\b(?:piste|plage)\s*(\d+)/i);
    if (piste && tracks[piste[1] - 1]) {
      const tr = tracks[piste[1] - 1];
      return { ...res, track: piste[1] - 1, entry: tr.tunes.length - 1, sure: true, score: 1 };
    }
    const face = note.match(/\bface\s+([A-D])\b/i);
    if (face) {
      const side = tracks.filter((tr) => tr.side === face[1].toUpperCase() || plain(tr.tunes[0]?.title) === face[1].toLowerCase());
      const i = tracks.indexOf(side[0]);
      if (side.length === 1) return { ...res, track: i, entry: tracks[i].tunes.length - 1, sure: true, score: 1 };
    }
    // several tunes of the album share this title, or it is only a dance name
    res.series = isGeneric(ref.titles[0]) || names.filter((n) => n === names[k]).length > 1;
    const hints = [...note.matchAll(/[("]([^()"]+)[)"]/g)].map((m) => m[1]);
    const titles = [...ref.titles.filter((x) => !isGeneric(x)), ...hints];
    const ranked = entries.map((e) => ({ e, s: Math.max(0, ...titles.map((x) => titleScore(x, e.title))) })).sort((a, b) => b.s - a.s);
    const [best, second] = ranked;
    if (!best || best.s < 0.5) return res;
    const tie = second && second.s >= SURE && second.s === best.s && second.e.i !== best.e.i;
    return { ...res, track: best.e.i, entry: best.e.j, score: best.s, sure: best.s >= SURE && !res.series && !tie };
  });
  // medleys: tunes of one type without a distinctive title go, in order, to the same track
  for (const type of new Set(out.filter((o) => o.series).map((o) => o.ref.type))) {
    const group = out.filter((o) => o.ref.type === type && !o.sure);
    const words = new Set(group.flatMap((o) => core(o.ref.titles[0])));
    const stem = plain(type).slice(0, 4);
    const best = entries
      .map((e) => {
        const w = plain(e.title).split(' ');
        const ty = w.filter((x) => TYPE_WORD.test(x) && x.startsWith(stem));
        const plural = ty.some((x) => /[sx]$/.test(x));
        return { e, s: (ty.length ? 1 : 0) + (plural ? 1 : 0) + (w.includes('suite') || w.includes('seguida') ? 1 : 0) + core(e.title).filter((x) => words.has(x)).length };
      })
      .sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < 2) {
      for (const o of group) if (isGeneric(o.ref.titles[0])) o.track = o.entry = null;
      continue;
    }
    group.forEach((o, n) => Object.assign(o, { track: best.e.i, entry: best.e.j, pos: o.pos ?? n + 1, total: o.total ?? group.length }));
  }
  return out;
}

/**
 * Applies validated choices to a tracklist and returns the new tracks.
 * choices: [{ tune_id, name, track, entry, pos, total }] — track null: not linked;
 * entry null: one more tune, not listed, on that track.
 */
export function applyChoices(tracks, choices) {
  return tracks.map((tr, i) => {
    const here = choices.filter((c) => c.track === i);
    const tunes = tr.tunes.flatMap((tu, j) => {
      const on = here.filter((c) => c.entry === j);
      if (!on.length) return [tu];
      const n = Math.max(on.length, ...on.map((c) => Math.max(c.total || 1, c.pos || 1)));
      if (n === 1) return [{ ...tu, tune_id: on[0].tune_id }];
      const slots = new Array(n).fill(null);
      const rest = on.filter((c) => {
        if (!c.pos || slots[c.pos - 1]) return true;
        slots[c.pos - 1] = c.tune_id;
        return false;
      });
      for (const c of rest) slots[slots.indexOf(null)] = c.tune_id;
      return slots.map((id, k) => ({ title: `${tu.title} (${k + 1}/${n})`, tune_id: id }));
    });
    return { tunes: [...tunes, ...here.filter((c) => c.entry === null).map((c) => ({ title: c.name, tune_id: c.tune_id }))] };
  });
}

/** Name written before the link in an S: line: "Toad https://…" → "Toad". */
export function noteName(note) {
  const s = String(note || '').replace(/https?:\/\/.*$/, '').replace(/\([^)]*\)/g, '').replace(/^autre source\s*:/i, '').replace(/[\s–—-]+$/, '').trim();
  return /\balbum\b/i.test(s) ? '' : s;
}
