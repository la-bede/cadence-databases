// cadence-databases — AGPL-3.0-or-later — /export: full backup, TheSession-data export
import * as model from '../model.js';
import { t, tErr, getLang } from '../i18n.js';
import { html, $, $$, download, toast, shortDate, copyText } from '../util.js';
import { REPO, publish, loadPublished, markPublished, hasUnpublished, publishedIndexUrl } from '../public-data.js';
import { downloadBackup } from '../components.js';
import { exportFiles, exportZip, cadenceIndex } from '../export.js';

const today = () => new Date().toISOString().slice(0, 10);

export default function exportView(main, params, ctx) {
  ctx.setTitle(t('exp.title'));
  const names = ['tunes', 'aliases', 'recordings'];
  const [before, after] = t('exp.cadenceIntro').split('{cadence}');
  main.innerHTML = html`
    <h1>${t('exp.title')}</h1>
    <p class="muted edit-only">${t('exp.where')} <a href="import#restore">${t('imp.restoreTitle')}</a>.</p>

    <section class="panel">
      <h2>1. ${t('exp.backupTitle')}</h2>
      <p class="muted">${t('exp.backupIntro')}</p>
      <div class="actions"><button type="button" class="btn primary" id="backup">${t('exp.backup')}</button></div>
    </section>

    <section class="panel" id="cadence">
      <h2>2. ${t('exp.cadenceTitle')}</h2>
      <p class="muted">${before}<a href="https://batpapa.github.io/Cadence/" target="_blank" rel="noopener">Cadence</a>${after}</p>
      <p class="help">${t('exp.cadenceWarn')}</p>
      <div class="actions"><button type="button" class="btn primary" id="cadence-index">${t('exp.cadence')}</button></div>
      <h3>${t('exp.labedeIndexTitle')}</h3>
      <p class="help">${t('exp.labedeIndexHelp')}</p>
      <div class="inline-form"><input type="text" id="labede-index" value="${publishedIndexUrl()}" readonly aria-label="${t('exp.labedeIndexTitle')}" style="flex:1 1 320px">
        <button type="button" class="btn" id="copy-labede-index">${t('exp.copyLink')}</button></div>
    </section>

    <section class="panel">
      <h2>3. ${t('exp.sessionTitle')}</h2>
      <p class="muted">${t('exp.intro')}</p>
      <label class="inline"><input type="checkbox" id="with-extra" checked> ${t('exp.withExtra')}</label>
      <div class="actions"><button type="button" class="btn primary" id="zip">${t('exp.zip')}</button></div>
      <h3>${t('exp.files')}</h3>
      <div class="actions">${names.map((n) => html`
        <button type="button" class="btn small" data-file="json/${n}.json">${n}.json</button>
        <button type="button" class="btn small" data-file="csv/${n}.csv">${n}.csv</button>`)}</div>
    </section>

    <section class="panel edit-only" id="publish">
      <h2>4. ${t('pub.title')}</h2>
      <p class="muted">${t('pub.intro')} <a href="https://github.com/${REPO}" target="_blank" rel="noopener">${REPO}</a>.</p>
      <p class="dim" id="pub-status"></p>
      ${model.S.meta.github_token
        ? html`<div class="actions"><button type="button" class="btn primary" id="pub-go">${t('pub.button')}</button></div>`
        : html`<p class="help">${t('pub.noToken')} <a href="preferences">${t('nav.prefs')}</a>.</p>`}
      <h3>${t('pub.loadTitle')}</h3>
      <p class="help">${t('pub.loadHelp')}</p>
      <div class="actions"><button type="button" class="btn" id="pub-load">${t('pub.load')}</button></div>
    </section>`.toString();

  const status = async () => {
    const at = model.S.meta.published_at;
    const lines = [at ? t('pub.last', { date: shortDate(at, getLang()) }) : t('pub.never')];
    if (at && await hasUnpublished()) lines.push(t('base.unpublished'));
    $('#pub-status').textContent = lines.join(' · ');
  };
  if (!model.readOnly()) void status();
  $('#pub-go')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    $('#pub-status').textContent = t('pub.running');
    try {
      let r = await publish();
      if (r.conflict) {
        if (!confirm(t('pub.conflict', { date: r.publishedAt ? shortDate(r.publishedAt, getLang()) : '—' }))) { await status(); return; }
        r = await publish({ force: true });
      }
      toast(r.unchanged ? t('pub.unchanged') : t('pub.done'));
      await status();
      ctx.render();
    } catch (err) {
      $('#pub-status').textContent = tErr(err);
    } finally {
      btn.disabled = false;
    }
  });
  $('#pub-load').addEventListener('click', async () => {
    if (!confirm(t('pub.loadConfirm'))) return;
    try {
      const published = await loadPublished();
      downloadBackup();
      await model.restoreBackup(published);
      await markPublished(published);
      toast(t('pub.loaded'));
      ctx.render();
    } catch (err) { toast(tErr(err)); }
  });
  $('#labede-index').addEventListener('focus', (e) => e.target.select());
  $('#copy-labede-index').addEventListener('click', async () => { if (await copyText(publishedIndexUrl())) toast(t('exp.linkCopied')); });
  $('#cadence-index').addEventListener('click', () => download('cadence-index.json', JSON.stringify(cadenceIndex(), null, 1), 'application/json;charset=utf-8'));

  $('#zip').addEventListener('click', () => download(`cadence-databases-export-${today()}.zip`, exportZip({ extra: $('#with-extra').checked })));
  for (const b of $$('[data-file]', main)) {
    b.addEventListener('click', () => {
      const f = b.dataset.file;
      const content = exportFiles({ extra: false })[f];
      download(f.split('/')[1], content, f.endsWith('.json') ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8');
    });
  }
  $('#backup').addEventListener('click', downloadBackup);
}
