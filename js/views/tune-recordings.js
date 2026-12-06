// cadence-databases — AGPL-3.0-or-later — /tunes/:id/recordings
import * as model from '../model.js';
import { t } from '../i18n.js';
import { html } from '../util.js';
import notFound from './not-found.js';

export default function tuneRecordings(main, params, ctx) {
  const tune = model.getTune(params.id);
  if (!tune) return notFound(main, params, ctx);
  if (tune.status === 'merged') {
    const target = model.resolveTuneId(tune.tune_id);
    if (target) { ctx.navigate(`tunes/${target}/recordings`, { replace: true }); return; }
  }
  const list = model.recordingsOfTune(tune.tune_id);
  ctx.setTitle(t('rec.tuneRecordings', { name: tune.name }));
  main.innerHTML = html`
    <p class="dim"><a href="tunes/${tune.tune_id}">← ${tune.name}</a></p>
    <h1>${t('rec.tuneRecordings', { name: tune.name })}</h1>
    ${list.length
      ? html`<ul class="tune-list">${list.map(({ recording: r, tracks }) => {
          const artist = model.getArtist(r.artist_id);
          return html`<li>
            <a href="recordings/${r.record_id}">${r.title}</a>
            <span class="meta">${t('rec.by')} <a href="recordings/artists/${artist?.artist_id}">${artist?.name || '?'}</a></span>
            <span class="meta">${tracks.map((x) => t('rec.trackOf', { track: x.track })).join(', ')}</span>
          </li>`;
        })}</ul>`
      : html`<p class="muted">${t('rec.tuneNone')}</p>`}
    <div class="actions"><a class="btn" href="recordings">${t('rec.title')}</a></div>`.toString();
}
