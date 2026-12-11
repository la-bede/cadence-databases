// cadence-databases — AGPL-3.0-or-later — /recordings/artists/:aid — unique, editable name + albums
import * as model from '../model.js';
import { t, tErr } from '../i18n.js';
import { html, $ } from '../util.js';
import notFound from './not-found.js';

export default function artist(main, params, ctx) {
  const a = model.getArtist(params.aid);
  if (!a) return notFound(main, params, ctx);
  ctx.setTitle(a.name);
  const albums = model.recordingsOfArtist(a.artist_id);
  main.innerHTML = html`
    <p class="dim"><a href="recordings/artists">← ${t('artists.title')}</a></p>
    <h1>${a.name}</h1>
    <h2>${t('artist.albums')}</h2>
    <ul class="tune-list">${albums.map((r) => html`<li><a href="recordings/${r.record_id}">${r.title}</a>
      <span class="meta">${t('rec.tracks', { n: r.tracks.length })}</span></li>`)}</ul>
    <details class="manage edit-only">
      <summary>${t('artist.rename')}</summary>
      <form class="inline-form" id="ren">
        <input type="text" name="name" value="${a.name}" aria-label="${t('artist.rename')}">
        <button class="btn small" type="submit">${t('artist.rename')}</button>
      </form>
      <p class="error" id="ren-err"></p>
    </details>`.toString();
  $('#ren').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await model.renameArtist(a.artist_id, e.target.name.value); ctx.render(); } catch (err) { $('#ren-err').textContent = tErr(err); }
  });
}
