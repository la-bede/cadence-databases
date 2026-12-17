// cadence-databases — AGPL-3.0-or-later
// /recordings/new and /recordings/:rid/edit — manual tracklist entry, or import (Bandcamp,
// Discogs, Deezer, Spotify, violoneux.fr, pasted text), always through the same editable preview;
// with, under the address field, the help of each source (that of the address typed, as soon as it is recognised).
import * as model from '../model.js';
import { t, tErr } from '../i18n.js';
import { html, raw, $, $$, toast } from '../util.js';
import { importFromUrl, parsePasted, splitSet, detectSource, hasProxy, BANDCAMP_BOOKMARKLET } from '../import-recordings.js';
import notFound from './not-found.js';

const SOURCES = { bandcamp: 'Bandcamp', deezer: 'Deezer', spotify: 'Spotify', discogs: 'Discogs', violoneux: 'violoneux.fr', text: null };
const has = (key) => t(key) !== key;

/**
 * How to import from one source, here: online (GitHub Pages) or locally (serve.py, whose proxy reads
 * Bandcamp, violoneux.fr and the Spotify embed page). Keys src.<id>.*, the first one defined wins.
 */
function sourceHelp(id, local, detected) {
  const k = (x) => `src.${id}.${x}`;
  const first = (...keys) => keys.find(has);
  const accepts = t(first(...(local ? [k('acceptsLocal')] : []), k('accepts')));
  const steps = t(first(k(local ? 'local' : 'online'), k('steps'), 'src.direct')).split('\n')
    .map((line) => raw(html`${line}`.toString()
      .replace('{bookmarklet}', html`<a href="${BANDCAMP_BOOKMARKLET}" class="btn small" id="bm">→ cadence-databases : Bandcamp</a>`.toString())
      .replace('{prefs}', html`<a href="preferences">${t('nav.prefs')}</a>`.toString())));
  const notes = [k(local ? 'localNote' : 'onlineNote'), k('note')].filter(has);
  return html`${detected ? html`<p class="dim src-detected">${t('src.detected')}</p>` : ''}
    <h3>${SOURCES[id] || t('src.text')} <span class="dim">— ${accepts}</span></h3>
    ${steps.length > 1 ? html`<ol>${steps.map((x) => html`<li>${x}</li>`)}</ol>` : html`<p>${steps[0]}</p>`}
    ${notes.map((n) => html`<p class="help">${t(n)}</p>`)}`.toString();
}

export default function recordingEdit(main, params, ctx) {
  const existing = params.rid ? model.getRecording(params.rid) : null;
  if (params.rid && !existing) return notFound(main, params, ctx);
  const heading = existing ? t('rec.editTitle') : t('rec.newTitle');
  ctx.setTitle(heading);

  const state = existing
    ? { artist: model.getArtist(existing.artist_id)?.name || '', title: existing.title, links: existing.links, tracks: structuredClone(existing.tracks) }
    : { artist: '', title: '', links: [], tracks: [{ tunes: [{ title: '', tune_id: null }] }] };

  main.innerHTML = html`
    <p class="dim"><a href="${existing ? `recordings/${existing.record_id}` : 'recordings'}">← ${existing ? existing.title : t('rec.title')}</a></p>
    <h1>${heading}</h1>

    <details class="manage" id="import-box" ${existing ? '' : 'open'}>
      <summary>${t('rec.import')}</summary>
      <form class="inline-form" id="url-form">
        <input type="url" name="url" placeholder="${t('rec.url')}" aria-label="${t('rec.url')}">
        <button class="btn" type="submit">${t('rec.fetch')}</button>
      </form>
      <div class="src-chips"><span class="label">${t('src.help')}</span>${Object.keys(SOURCES).map((id) => html`
        <button type="button" class="chip" data-src="${id}" aria-pressed="false" aria-controls="src-help">${SOURCES[id] || t('src.text')}</button>`)}</div>
      <div class="notice src-notice" id="src-help" hidden></div>
      <p class="help" id="url-status" role="status"></p>
      <div id="choices"></div>
      <label for="paste">${t('rec.paste')}</label>
      <textarea id="paste" rows="5"></textarea>
      <div class="actions"><button type="button" class="btn small" id="paste-apply">${t('rec.pasteApply')}</button></div>
    </details>

    <form id="rec-form" novalidate>
      <h2>${t('rec.manual')}</h2>
      <div class="field-row">
        <div><label for="r-artist">${t('rec.artist')}</label>
          <input type="text" id="r-artist" name="artist" list="artist-list" autocomplete="off" required>
          <datalist id="artist-list">${model.artistsAlpha().map((a) => html`<option value="${a.name}">`)}</datalist></div>
        <div><label for="r-title">${t('rec.album')}</label><input type="text" id="r-title" name="title" required></div>
      </div>
      <label for="r-links">${t('rec.links')}</label>
      <textarea id="r-links" name="links" rows="2"></textarea>
      <ol class="track-editor" id="tracks"></ol>
      <div class="actions">
        <button type="button" class="btn small" id="add-track">${t('rec.addTrack')}</button>
        <button type="button" class="btn small" id="split-all">${t('rec.splitAll')}</button>
      </div>
      <p class="help">${t('rec.splitHelp')}</p>
      <p class="error" id="rec-err"></p>
      <div class="actions">
        <button class="btn primary" type="submit">${t('rec.save')}</button>
        <a class="btn" href="${existing ? `recordings/${existing.record_id}` : 'recordings'}">${t('common.cancel')}</a>
      </div>
    </form>`.toString();

  const form = $('#rec-form');

  function fillHeader() {
    form.artist.value = state.artist;
    form.title.value = state.title;
    form.links.value = state.links.join('\n');
  }
  form.artist.addEventListener('input', () => { state.artist = form.artist.value; });
  form.title.addEventListener('input', () => { state.title = form.title.value; });
  form.links.addEventListener('input', () => { state.links = form.links.value.split(/\s+/).filter(Boolean); });

  // ------------------------------------------------ track editor
  function drawTracks() {
    const ol = $('#tracks');
    ol.innerHTML = html`${state.tracks.map((tr, i) => html`<li data-i="${i}">
      <div class="trow">
        <span class="tno">${i + 1}.</span>
        <div class="tune-inputs">${tr.tunes.map((tu, j) => html`<div class="tune-input">
          <input type="text" value="${tu.title}" data-j="${j}" aria-label="${t('rec.track')} ${i + 1}.${j + 1}">
          ${tu.tune_id ? html`<a class="badge" href="tunes/${tu.tune_id}" title="tune_id">#${tu.tune_id}</a>` : ''}
          <button type="button" class="iconbtn" data-act="deltune" data-j="${j}" title="${t('rec.remove')}">×</button>
        </div>`)}</div>
        <div class="tools">
          <button type="button" class="iconbtn" data-act="addtune" title="${t('rec.addTune')}">${t('rec.addTune')}</button>
          <button type="button" class="iconbtn" data-act="split" title="${t('rec.split')}">✂</button>
          <button type="button" class="iconbtn" data-act="join" title="${t('rec.join')}" ${i === 0 ? 'disabled' : ''}>⤒</button>
          <button type="button" class="iconbtn" data-act="up" title="${t('rec.moveUp')}" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="iconbtn" data-act="down" title="${t('rec.moveDown')}" ${i === state.tracks.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="iconbtn" data-act="deltrack" title="${t('rec.remove')}">🗑</button>
        </div>
      </div>
    </li>`)}`.toString();
  }

  $('#tracks').addEventListener('input', (e) => {
    const inp = e.target.closest('input[data-j]');
    if (!inp) return;
    const i = Number(inp.closest('li').dataset.i);
    state.tracks[i].tunes[Number(inp.dataset.j)].title = inp.value;
  });
  $('#tracks').addEventListener('keydown', (e) => {
    const inp = e.target.closest('input[data-j]');
    if (!inp || e.key !== 'Enter') return;
    e.preventDefault();
    const i = Number(inp.closest('li').dataset.i);
    state.tracks.splice(i + 1, 0, { tunes: [{ title: '', tune_id: null }] });
    drawTracks();
    $(`#tracks li[data-i="${i + 1}"] input`)?.focus();
  });
  $('#tracks').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const i = Number(b.closest('li').dataset.i);
    const tr = state.tracks[i];
    switch (b.dataset.act) {
      case 'addtune': tr.tunes.push({ title: '', tune_id: null }); break;
      case 'deltune':
        tr.tunes.splice(Number(b.dataset.j), 1);
        if (!tr.tunes.length) state.tracks.splice(i, 1);
        break;
      case 'split':
        tr.tunes = tr.tunes.flatMap((tu) => { const parts = splitSet(tu.title); return parts.length > 1 ? parts.map((title) => ({ title, tune_id: null })) : [tu]; });
        break;
      case 'join':
        state.tracks[i - 1].tunes.push(...tr.tunes);
        state.tracks.splice(i, 1);
        break;
      case 'up': [state.tracks[i - 1], state.tracks[i]] = [tr, state.tracks[i - 1]]; break;
      case 'down': [state.tracks[i + 1], state.tracks[i]] = [tr, state.tracks[i + 1]]; break;
      case 'deltrack': state.tracks.splice(i, 1); break;
      default:
    }
    if (!state.tracks.length) state.tracks.push({ tunes: [{ title: '', tune_id: null }] });
    drawTracks();
    if (b.dataset.act === 'addtune') { const ins = $$(`#tracks li[data-i="${i}"] input`); ins[ins.length - 1]?.focus(); }
  });
  $('#add-track').addEventListener('click', () => {
    state.tracks.push({ tunes: [{ title: '', tune_id: null }] });
    drawTracks();
    const ins = $$('#tracks input');
    ins[ins.length - 1]?.focus();
  });
  $('#split-all').addEventListener('click', () => {
    for (const tr of state.tracks) {
      tr.tunes = tr.tunes.flatMap((tu) => { const parts = splitSet(tu.title); return parts.length > 1 ? parts.map((title) => ({ title, tune_id: null })) : [tu]; });
    }
    drawTracks();
  });

  // ------------------------------------------------ help of the sources
  // shown: the source picked with a chip ('' : closed on purpose), else that of the address typed
  let picked = null;
  let local = false;
  const detectedSource = () => detectSource($('#url-form').url.value)?.source || null;
  function drawHelp() {
    const detected = detectedSource();
    const id = picked ?? detected;
    for (const c of $$('.src-chips .chip')) c.setAttribute('aria-pressed', String(c.dataset.src === id));
    const box = $('#src-help');
    box.hidden = !id;
    const auto = !!id && id === detected && picked === null;
    box.classList.toggle('detected', auto);
    if (id) box.innerHTML = sourceHelp(id, local, auto);
  }
  $('.src-chips').addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const shown = picked ?? detectedSource();
    picked = shown === c.dataset.src ? '' : c.dataset.src;
    drawHelp();
  });
  $('#url-form').url.addEventListener('input', () => { picked = null; drawHelp(); });
  // the bookmarklet is to be dragged to the bookmarks, not followed
  $('#src-help').addEventListener('click', (e) => { if (e.target.closest('#bm')) e.preventDefault(); });
  hasProxy().then((p) => { local = p; drawHelp(); });

  // ------------------------------------------------ imports
  function applyAlbum(a) {
    if (a.artist) state.artist = a.artist;
    if (a.title) state.title = a.title;
    if (a.source_url && !state.links.includes(a.source_url)) state.links = [...state.links, a.source_url];
    if (a.tracks?.length) state.tracks = a.tracks;
    fillHeader();
    drawTracks();
  }
  const status = (msg, err = false) => { const s = $('#url-status'); s.textContent = msg; s.classList.toggle('error', err); };

  async function fetchUrl(u) {
    status(t('rec.loading'));
    $('#choices').innerHTML = '';
    try {
      const res = await importFromUrl(u);
      if (res.choices) {
        status(res.choices.length ? t('rec.labelReleases') : t('err.nothing'), !res.choices.length);
        $('#choices').innerHTML = html`<ul class="choices">${res.choices.map((c, k) => html`<li><button type="button" data-k="${k}">${c.title || c.url}${c.artist ? html` <span class="dim">— ${c.artist}</span>` : ''}</button></li>`)}</ul>`.toString();
        $('#choices').onclick = (e) => {
          const b = e.target.closest('button[data-k]');
          if (b) { const c = res.choices[Number(b.dataset.k)]; $('#url-form').url.value = c.url; fetchUrl(c.url); }
        };
        return;
      }
      if (!res.tracks.length) { status(t('err.nothing'), true); return; }
      applyAlbum(res);
      status(t('rec.loaded'));
    } catch (e) {
      status(e.detail ? t('err.fetch', { msg: e.detail }) : tErr(e), true);
    }
  }
  $('#url-form').addEventListener('submit', (e) => { e.preventDefault(); if (e.target.url.value.trim()) fetchUrl(e.target.url.value.trim()); });
  $('#paste-apply').addEventListener('click', () => {
    const a = parsePasted($('#paste').value, { url: $('#url-form').url.value });
    if (!a.tracks.length) { status(t('err.nothing'), true); return; }
    applyAlbum(a);
    status(t('rec.loaded'));
  });

  // ------------------------------------------------ save
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await model.saveRecording({ record_id: existing?.record_id, artistName: state.artist, title: state.title, links: state.links, tracks: state.tracks });
      toast(t('form.saved'));
      ctx.navigate(`recordings/${r.record_id}`);
    } catch (err) {
      $('#rec-err').textContent = tErr(err);
    }
  });

  fillHeader();
  drawTracks();
  const pre = new URLSearchParams(location.search).get('url');
  if (pre) { $('#url-form').url.value = pre; drawHelp(); fetchUrl(pre); }
}
