// cadence-databases — AGPL-3.0-or-later
import { t } from '../i18n.js';
import { html } from '../util.js';
import { setNoIndex } from '../app.js';

export default function notFound(main, params, { setTitle }) {
  setTitle(t('notfound.title'));
  setNoIndex(true);
  main.innerHTML = html`<p class="big-status">404</p><h1>${t('notfound.title')}</h1>
    <p>${t('notfound.text')}</p><p><a href="./">${t('back.home')}</a></p>`.toString();
}
