// cadence-databases — AGPL-3.0-or-later — /recordings/:rid — tracklist with manual tune pairing
import * as model from '../model.js';
import { t } from '../i18n.js';
import { html, $, $$ } from '../util.js';
import { tunePicker } from '../components.js';
import { sourceName } from '../import-recordings.js';
import notFound from './not-found.js';

export default function recording(main, params, ctx) {
  const r = model.getRecording(params.rid);
  if (!r) return notFound(main, params, ctx);
  const artist = model.getArtist(r.artist_id);
  ctx.setTitle(r.title);
  const refresh = async () => { const y = scrollY; await ctx.render(); scrollTo(0, y); };

  main.innerHTML = html`
    <p class="dim"><a href="recordings">← ${t('rec.title')}</a></p>
    <h1>${r.title}</h1>
    <p class="muted">${t('rec.by')} <a href="recordings/artists/${artist?.artist_id}">${artist?.name || '?'}</a></p>
    <div class="actions">${r.links.map((l) => html`<a class="btn" href="${l}" target="_blank" rel="noopener">${sourceName(l)}</a>`)}</div>
    <ol class="tracklist">${r.tracks.map((tr, i) => html`<li>
      <span class="tno">${i + 1}</span>
      <div class="ttunes">${tr.tunes.map((tu, j) => {
        const tune = tu.tune_id ? model.getTune(model.resolveTuneId(tu.tune_id) || tu.tune_id) : null;
        const ok = tune && tune.status === 'active';
        return html`<div class="ttune" data-i="${i}" data-j="${j}">
          ${ok ? html`<a href="tunes/${tune.tune_id}">${tu.title}</a>${tune.name !== tu.title ? html` <span class="dim">(${tune.name})</span>` : ''}`
               : html`<span class="unlinked">${tu.title}</span>`}
          ${ok ? html`<button type="button" class="linkbtn muted edit-only" data-unlink>${t('rec.unlink')}</button>`
               : html`<button type="button" class="linkbtn muted edit-only" data-link>${t('rec.link')}</button>
                 <a class="linkbtn muted edit-only" data-add href="tunes/new?recording=${r.record_id}&track=${i}&tune=${j}">${t('rec.addAsTune')}</a>`}
        </div>`;
      })}</div>
    </li>`)}</ol>
    <div class="actions edit-only">
      <a class="btn" href="recordings/${r.record_id}/edit">${t('rec.edit')}</a>
      <button type="button" class="btn danger" id="del">${t('rec.delete')}</button>
    </div>`.toString();

  for (const row of $$('.ttune', main)) {
    const i = Number(row.dataset.i);
    const j = Number(row.dataset.j);
    row.querySelector('[data-unlink]')?.addEventListener('click', async () => { await model.linkTrackTune(r.record_id, i, j, null); refresh(); });
    row.querySelector('[data-link]')?.addEventListener('click', (e) => {
      e.target.remove();
      const picker = tunePicker({
        placeholder: t('rec.linkPrompt'),
        initial: r.tracks[i].tunes[j].title,
        onPick: async (id) => { await model.linkTrackTune(r.record_id, i, j, id); refresh(); },
      });
      row.appendChild(picker);
      picker.input.focus();
      picker.input.dispatchEvent(new Event('input'));
    });
  }
  $('#del').addEventListener('click', async () => {
    if (!confirm(t('rec.confirmDelete'))) return;
    await model.deleteRecording(r.record_id);
    ctx.navigate('recordings');
  });
}
