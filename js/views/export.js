// cadence-databases — AGPL-3.0-or-later — /export: full backup, TheSession-data export
import * as model from '../model.js';
import { t } from '../i18n.js';
import { html, $, $$, download } from '../util.js';
import { downloadBackup } from '../components.js';
import { exportFiles, exportZip, cadenceIndex } from '../export.js';

const today = () => new Date().toISOString().slice(0, 10);

export default function exportView(main, params, ctx) {
  ctx.setTitle(t('exp.title'));
  const names = ['tunes', 'aliases', 'recordings'];
  const [before, after] = t('exp.cadenceIntro').split('{cadence}');
  main.innerHTML = html`
    <h1>${t('exp.title')}</h1>
    <p class="muted">${t('exp.where')} <a href="import#restore">${t('imp.restoreTitle')}</a>.</p>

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
    </section>`.toString();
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
