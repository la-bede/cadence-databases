// cadence-databases — AGPL-3.0-or-later — return point of the Spotify PKCE login
import { t, tErr } from '../i18n.js';
import { html } from '../util.js';
import { spotifyFinishLogin } from '../import-recordings.js';

export default async function spotifyCallback(main, params, ctx) {
  ctx.setTitle('Spotify');
  const q = new URLSearchParams(location.search);
  main.innerHTML = html`<p>${t('common.loading')}</p>`.toString();
  try {
    if (q.get('error')) throw Object.assign(new Error('err.fetch'), { detail: q.get('error') });
    const albumUrl = await spotifyFinishLogin(q.get('code'));
    ctx.navigate(`recordings/new?url=${encodeURIComponent(albumUrl || '')}`, { replace: true });
  } catch (e) {
    main.innerHTML = html`<h1>Spotify</h1><p class="error">${e.detail ? t('err.fetch', { msg: e.detail }) : tErr(e)}</p>
      <p><a href="recordings/new">${t('rec.newTitle')}</a></p>`.toString();
  }
}
