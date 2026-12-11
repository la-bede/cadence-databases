// cadence-databases — AGPL-3.0-or-later — /tunes/composers/:cid — editable name + tunes
import * as model from '../model.js';
import { t, tErr } from '../i18n.js';
import { html, $ } from '../util.js';
import { tuneLine } from '../components.js';
import notFound from './not-found.js';

export default function composer(main, params, ctx) {
  const c = model.getComposer(params.cid);
  if (!c) return notFound(main, params, ctx);
  ctx.setTitle(c.name);
  const homonyms = model.homonyms();
  main.innerHTML = html`
    <p class="dim"><a href="tunes/composers">← ${t('composers.title')}</a></p>
    <h1>${c.name}</h1>
    <ul class="tune-list">${model.tunesOfComposer(c.composer_id).map((tu) => tuneLine(tu, { homonyms }))}</ul>
    <details class="manage edit-only">
      <summary>${t('artist.rename')}</summary>
      <form class="inline-form" id="ren">
        <input type="text" name="name" value="${c.name}" aria-label="${t('artist.rename')}">
        <button class="btn small" type="submit">${t('artist.rename')}</button>
      </form>
      <p class="error" id="ren-err"></p>
    </details>`.toString();
  $('#ren').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await model.renameComposer(c.composer_id, e.target.name.value); ctx.render(); } catch (err) { $('#ren-err').textContent = tErr(err); }
  });
}
