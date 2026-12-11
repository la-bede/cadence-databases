// cadence-databases — AGPL-3.0-or-later — /recordings
import * as model from '../model.js';
import { t } from '../i18n.js';
import { html, $, normalize, collator } from '../util.js';
import { recordingLine } from '../components.js';

const SORTS = ['added', 'linked', 'linked-asc', 'title'];

export default function recordings(main, params, { setTitle }) {
  setTitle(t('rec.title'));
  const all = model.recordingsList(); // last added first
  const linked = new Map(all.map((r) => [r, model.linkStats(r).n]));
  const order = {
    linked: (a, b) => linked.get(b) - linked.get(a),
    'linked-asc': (a, b) => linked.get(a) - linked.get(b),
    title: (a, b) => collator.compare(a.title, b.title),
  };
  const sort0 = new URLSearchParams(location.search).get('sort');
  main.innerHTML = html`
    <h1>${t('rec.title')}</h1>
    <div class="search-bar">
      <input type="search" id="rq" placeholder="${t('sum.filter')}" aria-label="${t('sum.filter')}">
      <select id="rsort" aria-label="${t('sort.label')}">${SORTS.map((s) => html`<option value="${s}" ${s === sort0 ? 'selected' : ''}>${t('sort.' + s)}</option>`)}</select>
      <a class="btn primary edit-only" href="recordings/new">${t('rec.add')}</a>
      <a class="btn" href="recordings/artists">${t('rec.artists')}</a>
    </div>
    <p class="dim" id="rcount"></p>
    <ul class="tune-list" id="rlist"></ul>`.toString();
  const draw = () => {
    const q = normalize($('#rq').value);
    const sort = $('#rsort').value;
    const list = all.filter((r) => !q || normalize(r.title + ' ' + (model.getArtist(r.artist_id)?.name || '')).includes(q));
    if (order[sort]) list.sort(order[sort]);
    $('#rcount').textContent = (q ? t('home.results', { n: list.length }) + ' · ' : '') + t('rec.total', { n: all.length });
    $('#rlist').innerHTML = list.length ? html`${list.map(recordingLine)}`.toString() : html`<li class="muted">${t(all.length ? 'rec.noMatch' : 'rec.none')}</li>`.toString();
    history.replaceState(null, '', location.pathname + (sort === 'added' ? '' : `?sort=${sort}`));
  };
  $('#rq').addEventListener('input', draw);
  $('#rsort').addEventListener('change', draw);
  draw();
}
