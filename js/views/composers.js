// cadence-databases — AGPL-3.0-or-later — /tunes/composers
import * as model from '../model.js';
import { t } from '../i18n.js';
import { html } from '../util.js';

export default function composers(main, params, { setTitle }) {
  setTitle(t('composers.title'));
  const list = model.composersAlpha();
  main.innerHTML = html`
    <p class="dim"><a href="tunes">← ${t('tunes.title')}</a></p>
    <h1>${t('composers.title')}</h1>
    ${list.length ? '' : html`<p class="muted">${t('composers.none')}</p>`}
    <ul class="tune-list">${list.map((c) => html`<li><a href="tunes/composers/${c.composer_id}">${c.name}</a>
      <span class="meta">${t('prefs.used', { n: model.tunesOfComposer(c.composer_id).length })}</span></li>`)}</ul>`.toString();
}
