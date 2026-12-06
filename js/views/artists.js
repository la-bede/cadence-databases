// cadence-databases — AGPL-3.0-or-later — /recordings/artists
import * as model from '../model.js';
import { t } from '../i18n.js';
import { html } from '../util.js';

export default function artists(main, params, { setTitle }) {
  setTitle(t('artists.title'));
  const list = model.artistsAlpha();
  main.innerHTML = html`
    <p class="dim"><a href="recordings">← ${t('rec.title')}</a></p>
    <h1>${t('artists.title')}</h1>
    <ul class="tune-list">${list.map((a) => html`<li><a href="recordings/artists/${a.artist_id}">${a.name}</a>
      <span class="meta">${t('rec.albums', { n: model.recordingsOfArtist(a.artist_id).length })}</span></li>`)}</ul>`.toString();
}
