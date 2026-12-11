// cadence-databases — AGPL-3.0-or-later — home: search + recent additions
import * as model from '../model.js';
import { t, getLang } from '../i18n.js';
import { html, shortDate, $ } from '../util.js';
import { tuneLine, typeOptions, typeLinks, bindTypeLinks, recordingLine } from '../components.js';
import { mountListen } from '../listen.js';
import { switchBase } from '../app.js';

export default function home(main, params, { setTitle }) {
  setTitle('');
  const st = model.stats();
  const lastRecording = model.recordingsList()[0];
  const recent = model.allSettingsChrono().slice(-12).reverse();
  main.innerHTML = html`
    <p class="muted">${t('site.tagline')}</p>
    <form class="search-bar" id="search" role="search">
      <input type="search" name="q" placeholder="${t('home.search')}" aria-label="${t('home.search')}" autofocus>
      <select name="type" aria-label="${t('tune.type')}"><option value="">${t('home.allTypes')}</option>${typeOptions('')}</select>
    </form>
    ${st.tunes ? html`<div id="listen" class="listen"></div>` : ''}
    <div id="results"></div>
    <div id="recent">
      ${st.tunes
        ? html`<p class="dim">${t('home.stats', st)}</p>
          ${typeLinks()}
          <h2>${t('home.recent')}</h2>
          <ul class="tune-list">${recent.map((s) => {
            const tu = model.getTune(s.tune_id);
            return html`<li><a href="tunes/${tu.tune_id}#setting${s.setting_id}">${tu.name}</a>
              <span class="meta">${tu.type} · ${shortDate(s.date, getLang())}</span></li>`;
          })}</ul>
          ${lastRecording ? html`<h2>${t('home.lastRecording')}</h2><ul class="tune-list" id="last-rec">${recordingLine(lastRecording)}</ul>` : ''}`
        : html`<div class="notice">${t('home.empty')}</div>
          <div class="actions edit-only"><a class="btn primary" href="tunes/new">${t('nav.add')}</a><a class="btn" href="import">${t('nav.import')}</a></div>
          ${model.readOnly() ? '' : html`<p class="muted">${t('home.discover')} <button type="button" class="btn" id="to-labede">${t('base.toLabede')}</button></p>`}`}
    </div>`.toString();

  bindTypeLinks(main);
  $('#to-labede')?.addEventListener('click', () => switchBase('labede'));
  const form = $('#search');
  const update = () => {
    const q = form.q.value.trim();
    const type = form.type.value;
    const res = $('#results');
    if (!q && !type) { res.innerHTML = ''; $('#recent').hidden = false; return; }
    $('#recent').hidden = true;
    const list = model.searchTunes(q, type);
    const homonyms = model.homonyms();
    res.innerHTML = html`<p class="dim">${t('home.results', { n: list.length })}</p>
      <ul class="tune-list">${list.slice(0, 200).map((tu) => tuneLine(tu, { homonyms }))}</ul>`.toString();
  };
  form.addEventListener('input', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  // « Écouter » : Cadence's recognition, on the tunes of this database only (listen.js).
  const listen = $('#listen');
  if (listen) return mountListen(listen, { title: t('home.listen') });
}
