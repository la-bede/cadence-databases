// cadence-databases — AGPL-3.0-or-later — /synthese: chronological table of every setting
import * as model from '../model.js';
import { t, getLang } from '../i18n.js';
import { html, $, moveArticle, normalize, shortDate } from '../util.js';
import { modeLabel } from '../abc.js';

export default function summary(main, params, { setTitle }) {
  setTitle(t('sum.title'));
  const lang = getLang();
  const rows = model.allSettingsChrono().map((s) => {
    const tu = model.getTune(s.tune_id);
    return {
      s, tu,
      title: moveArticle(tu.name),
      aliases: tu.aliases.map((a) => a.alias).join(' · '),
      key: modeLabel(s.mode, lang) || s.key,
    };
  });
  rows.forEach((r) => { r.hay = normalize([r.tu.tune_id, r.s.setting_id, r.title, r.tu.name, r.tu.type, r.key, r.aliases].join(' ')); });

  main.innerHTML = html`
    <h1>${t('sum.title')}</h1>
    <p class="muted">${t('sum.intro')}</p>
    <div class="search-bar"><input type="search" id="sq" placeholder="${t('sum.filter')}" aria-label="${t('sum.filter')}"></div>
    <p class="dim" id="scount"></p>
    <div class="table-wrap"><table>
      <thead><tr>
        <th>tune_id</th><th>setting_id</th><th>${t('sum.mainTitle')}</th><th>${t('tune.type')}</th>
        <th>${t('tune.key')}</th><th>${t('sum.aliases')}</th><th>${t('sum.date')}</th>
      </tr></thead>
      <tbody id="sbody"></tbody>
    </table></div>`.toString();

  const draw = () => {
    const q = normalize($('#sq').value);
    const list = q ? rows.filter((r) => q.split(' ').every((w) => r.hay.includes(w))) : rows;
    $('#scount').textContent = t('home.results', { n: list.length });
    $('#sbody').innerHTML = html`${list.map((r) => html`<tr>
      <td class="num"><a href="tunes/${r.tu.tune_id}">${r.tu.tune_id}</a></td>
      <td class="num"><a href="tunes/${r.tu.tune_id}#setting${r.s.setting_id}">${r.s.setting_id}</a></td>
      <td><a href="tunes/${r.tu.tune_id}#setting${r.s.setting_id}">${r.title}</a></td>
      <td>${r.tu.type}</td>
      <td>${r.key}</td>
      <td>${r.aliases}</td>
      <td style="white-space:nowrap">${shortDate(r.s.date, lang)}</td>
    </tr>`)}`.toString();
  };
  $('#sq').addEventListener('input', draw);
  draw();
}
