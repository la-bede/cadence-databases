// cadence-databases — AGPL-3.0-or-later
// /import/albums — albums cited in the S: lines of an imported tunebook: fetched one by one,
// matched with the tunes, and saved as recordings only after validation by the user.
import * as model from '../model.js';
import { t, tErr } from '../i18n.js';
import { html, $, $$, toast } from '../util.js';
import { importFromUrl, sourceName } from '../import-recordings.js';
import { matchAlbum, applyChoices, noteName } from '../match-albums.js';

const PAUSE = 1100; // ms between two pages (Discogs allows 60 requests per minute)

/** Label pages: Bandcamp gives the label as the artist. */
const LABELS = ['La Nòvia'];

function prepare(pending, album) {
  const refs = pending.refs
    .map((r) => ({ ...r, tune: model.getTune(model.resolveTuneId(r.tune_id) ?? 0) }))
    .filter((r) => r.tune?.status === 'active')
    .map((r) => ({ tune_id: r.tune.tune_id, order: r.order, note: r.note, type: r.tune.type, titles: [r.tune.name, ...r.tune.aliases.map((a) => a.alias)] }));
  const named = noteName(pending.refs[0]?.note);
  const artist = (!album.artist || LABELS.includes(album.artist)) && named ? named : album.artist;
  return { ...album, artist, url: pending.url, matches: matchAlbum(refs, album.tracks) };
}

export default function importAlbums(main, params, ctx) {
  ctx.setTitle(t('alb.title'));
  let stopped = false;
  let albums = [];
  const failed = new Map();

  main.innerHTML = html`
    <p class="dim"><a href="import">← ${t('imp.title')}</a></p>
    <h1>${t('alb.title')}</h1>
    <p class="muted">${t('alb.intro')}</p>
    <div class="actions">
      <button type="button" class="btn primary" id="alb-fetch">${t('alb.fetch')}</button>
      <button type="button" class="btn" id="alb-save" hidden></button>
    </div>
    <p id="alb-status" role="status"></p>
    <div id="alb-failed"></div>
    <div id="alb-list"></div>`.toString();

  const status = (m) => { if (!stopped) $('#alb-status').textContent = m; };
  const doubts = (a) => a.matches.filter((m) => !m.sure).length;
  const allDoubts = () => albums.reduce((n, a) => n + doubts(a), 0);

  async function fetchAll() {
    $('#alb-fetch').disabled = true;
    $('#alb-save').disabled = true;
    failed.clear();
    const todo = model.pendingAlbums().filter((p) => !albums.some((a) => a.url === p.url));
    for (const [n, p] of todo.entries()) {
      status(t('alb.progress', { n: n + 1, total: todo.length }));
      try {
        const known = model.findRecordingByLink(p.url);
        const album = known
          ? { record_id: known.record_id, artist: model.getArtist(known.artist_id)?.name, title: known.title, links: known.links, tracks: structuredClone(known.tracks) }
          : await importFromUrl(p.url);
        if (!album.tracks?.length) throw new Error('err.nothing');
        albums.push(prepare(p, album));
        if (!known) await new Promise((r) => setTimeout(r, PAUSE));
      } catch (e) {
        failed.set(p.url, e.detail ? t('err.fetch', { msg: e.detail }) : tErr(e));
      }
      if (stopped) return;
    }
    albums.sort((a, b) => (doubts(b) > 0) - (doubts(a) > 0));
    $('#alb-fetch').disabled = false;
    $('#alb-save').disabled = false;
    draw();
  }

  function options(a, m) {
    const cur = m.track === null ? '' : `${m.track}:${m.entry ?? '+'}${m.pos ? `:${m.pos}` : ''}`;
    // rank inside a medley listed under a single title: every position can be chosen
    const ranks = (i, j) => (m.pos && m.track === i && m.entry === j ? Array.from({ length: m.total }, (_, k) => k + 1) : [0]);
    const opt = (v, label) => html`<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
    return html`${opt('', t('alb.none'))}${a.tracks.map((tr, i) => html`
      ${tr.tunes.map((tu, j) => ranks(i, j).map((k) => opt(`${i}:${j}${k ? `:${k}` : ''}`, `${i + 1}. ${tu.title}${k ? ` (${k}/${m.total})` : ''}`)))}
      ${opt(`${i}:+`, `${i + 1}. ${t('alb.extra')}`)}`)}`;
  }

  function draw() {
    if (stopped) return;
    const left = model.pendingAlbums().length;
    status(albums.length ? t('alb.ready', { n: albums.length, doubts: allDoubts() }) : t('alb.pending', { n: left }));
    $('#alb-fetch').hidden = left <= albums.length;
    $('#alb-save').hidden = !albums.length;
    $('#alb-save').textContent = t('alb.saveAll', { n: albums.length });
    $('#alb-failed').innerHTML = failed.size
      ? html`<div class="notice"><p>${t('alb.failed', { n: failed.size })}</p><ul>${[...failed].map(([u, why]) => html`<li><a href="${u}" target="_blank" rel="noopener" style="word-break:break-all">${u}</a> — ${why}
          <button type="button" class="linkbtn muted" data-drop="${u}">${t('alb.drop')}</button></li>`)}</ul></div>`.toString()
      : '';
    $('#alb-list').innerHTML = html`${albums.map((a, k) => html`<section class="album-card ${doubts(a) ? 'doubt' : ''}" data-k="${k}">
      <div class="album-head">
        <div class="field-row">
          <div><label>${t('rec.artist')}<input type="text" data-f="artist" value="${a.artist}"></label></div>
          <div><label>${t('rec.album')}<input type="text" data-f="title" value="${a.title}"></label></div>
        </div>
        <a class="btn small" href="${a.url}" target="_blank" rel="noopener">${sourceName(a.url)}</a>
      </div>
      ${a.matches.map((m, n) => html`<div class="ref ${m.sure ? '' : 'doubt'}">
        <span><a href="tunes/${m.ref.tune_id}" target="_blank">${m.ref.titles[0]}</a> <span class="dim">#${m.ref.tune_id} · ${m.ref.type}</span></span>
        <select data-n="${n}" aria-label="${t('rec.track')}">${options(a, m)}</select></div>`)}
      <div class="actions"><button type="button" class="btn small" data-save>${t('rec.save')}</button></div>
    </section>`)}`.toString();
  }

  async function save(a) {
    const choices = a.matches.map((m) => ({ tune_id: m.ref.tune_id, name: m.ref.titles[0], track: m.track, entry: m.entry, pos: m.pos, total: m.total }));
    await model.saveRecording({ record_id: a.record_id, artistName: a.artist, title: a.title, links: a.links || [a.url], tracks: applyChoices(a.tracks, choices) });
    await model.dropPendingAlbum(a.url);
    albums = albums.filter((x) => x !== a);
  }

  $('#alb-fetch').addEventListener('click', fetchAll);
  $('#alb-save').addEventListener('click', async () => {
    const nd = allDoubts();
    if (nd && !confirm(t('alb.confirmDoubts', { n: nd }))) return;
    const n = albums.length;
    $('#alb-save').disabled = true;
    try {
      // recordings are numbered in the order of the tunebook
      const rank = new Map(model.pendingAlbums().map((p, i) => [p.url, i]));
      for (const a of [...albums].sort((x, y) => rank.get(x.url) - rank.get(y.url))) await save(a);
      toast(t('alb.saved', { n }));
    } catch (e) { toast(tErr(e)); }
    if (stopped) return;
    $('#alb-save').disabled = false;
    draw();
  });
  $('#alb-failed').addEventListener('click', async (e) => {
    const u = e.target.dataset.drop;
    if (!u) return;
    await model.dropPendingAlbum(u);
    failed.delete(u);
    draw();
  });
  const cardOf = (el) => albums[Number(el.closest('[data-k]').dataset.k)];
  $('#alb-list').addEventListener('input', (e) => { if (e.target.dataset.f) cardOf(e.target)[e.target.dataset.f] = e.target.value; });
  $('#alb-list').addEventListener('change', (e) => {
    if (!e.target.dataset.n) return;
    const { matches } = cardOf(e.target);
    const m = matches[Number(e.target.dataset.n)];
    const [i, j, k] = e.target.value.split(':');
    if (k) {
      // new rank in the same medley: swap with the tune that had it
      const other = matches.find((o) => o !== m && o.track === m.track && o.entry === m.entry && o.pos === Number(k));
      if (other) other.pos = m.pos;
      Object.assign(m, { pos: Number(k), sure: true });
      const y = scrollY;
      draw();
      scrollTo(0, y);
      return;
    }
    Object.assign(m, { track: i === '' ? null : Number(i), entry: j === undefined || j === '+' ? null : Number(j), pos: null, total: null, sure: true });
    const row = e.target.closest('.ref');
    const card = row.closest('.album-card');
    row.classList.remove('doubt');
    card.classList.toggle('doubt', !!$$('.ref.doubt', card).length);
    status(t('alb.ready', { n: albums.length, doubts: allDoubts() }));
  });
  $('#alb-list').addEventListener('click', async (e) => {
    if (!e.target.matches('[data-save]')) return;
    const y = scrollY;
    try { await save(cardOf(e.target)); toast(t('form.saved')); } catch (err) { toast(tErr(err)); }
    draw();
    scrollTo(0, y);
  });
  draw();
  return () => { stopped = true; };
}
