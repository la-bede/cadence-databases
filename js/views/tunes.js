// cadence-databases — AGPL-3.0-or-later — list of tunes: filter by title and type, sort by title, recordings or date
import * as model from '../model.js';
import { t, getLang } from '../i18n.js';
import { html, $, shortDate, collator } from '../util.js';
import { tuneLine, typeOptions, typeLinks, bindTypeLinks } from '../components.js';

const SORTS = ['title', 'type', 'recordings', 'recordings-asc', 'date', 'date-asc'];

export default function tunes(main, params, { setTitle }) {
  const q0 = new URLSearchParams(location.search);
  const counts = model.recordingCounts();
  // the list comes in alphabetical order, kept between equal tunes
  const order = {
    type: (a, b) => collator.compare(a.type, b.type),
    recordings: (a, b) => counts.get(b.tune_id) - counts.get(a.tune_id),
    'recordings-asc': (a, b) => counts.get(a.tune_id) - counts.get(b.tune_id),
    date: (a, b) => collator.compare(b.date, a.date),
    'date-asc': (a, b) => collator.compare(a.date, b.date),
  };
  main.innerHTML = html`
    <h1 id="ttl"></h1>
    <form class="search-bar" id="filter" role="search">
      <input type="search" name="q" placeholder="${t('home.search')}" value="${q0.get('q') || ''}" aria-label="${t('home.search')}">
      <select name="type" aria-label="${t('tune.type')}"><option value="">${t('home.allTypes')}</option>${typeOptions(q0.get('type') || '')}</select>
      <select name="sort" aria-label="${t('sort.label')}">${SORTS.map((s) => html`<option value="${s}" ${s === q0.get('sort') ? 'selected' : ''}>${t('sort.' + s)}</option>`)}</select>
      <a class="btn" href="tunes/composers">${t('composers.title')}</a>
      <a class="btn primary edit-only" href="tunes/new">${t('nav.add')}</a>
    </form>
    ${counts.size ? typeLinks() : ''}
    <p class="dim" id="count"></p>
    <ul class="tune-list" id="list"></ul>`.toString();
  bindTypeLinks(main);
  const form = $('#filter');
  const update = () => {
    const sort = form.sort.value;
    const list = model.searchTunes(form.q.value, form.type.value);
    if (order[sort]) list.sort(order[sort]);
    const extra = (tu) => {
      if (sort.startsWith('date')) return shortDate(tu.date, getLang());
      const n = counts.get(tu.tune_id);
      return n || sort.startsWith('recordings') ? t('tune.recordingsCount', { n }) : '';
    };
    const homonyms = model.homonyms();
    const heading = form.type.value || t('tunes.title');
    $('#ttl').textContent = heading;
    setTitle(heading);
    $('#count').textContent = t('home.results', { n: list.length });
    $('#list').innerHTML = list.length ? html`${list.map((tu) => tuneLine(tu, { homonyms, extra: extra(tu) }))}`.toString() : html`<li class="muted">${t('tunes.none')}</li>`.toString();
    const sp = new URLSearchParams();
    if (form.q.value) sp.set('q', form.q.value);
    if (form.type.value) sp.set('type', form.type.value);
    if (sort !== 'title') sp.set('sort', sort);
    history.replaceState(null, '', location.pathname + (sp.toString() ? '?' + sp : ''));
  };
  form.addEventListener('input', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  update();
}
