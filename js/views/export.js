// cadence-databases — AGPL-3.0-or-later — /export: full backup, TheSession-data export
import * as model from '../model.js';
import { t, tErr, getLang } from '../i18n.js';
import { html, $, $$, download, toast, shortDate, copyText } from '../util.js';
import { REPO, markPublished, hasUnpublished, publishedIndexUrl, newerPublished, publishedNow, publishRepo, canPublish } from '../public-data.js';
import { downloadBackup } from '../components.js';
import { publishFrom, pubVars } from '../app.js';
import { exportFiles, exportZip, cadenceIndex } from '../export.js';

const today = () => new Date().toISOString().slice(0, 10);

/** The address of Base La Bède's recognition index, with its copy button. */
const indexLink = () => html`<div class="inline-form"><input type="text" id="labede-index" value="${publishedIndexUrl()}" readonly aria-label="${t('exp.labedeIndexTitle')}" style="flex:1 1 320px">
        <button type="button" class="btn" id="copy-labede-index">${t('exp.copyLink')}</button></div>`;
function bindIndexLink() {
  $('#labede-index').addEventListener('focus', (e) => e.target.select());
  $('#copy-labede-index').addEventListener('click', async () => { if (await copyText(publishedIndexUrl())) toast(t('exp.linkCopied')); });
}

/** Base La Bède: a visitor has nothing to back up, and the files are online already. */
function dataView(main, ctx) {
  ctx.setTitle(t('data.title'));
  const [before, after] = t('data.cadenceIntro').split('{cadence}');
  main.innerHTML = html`
    <h1>${t('data.title')}</h1>
    <section class="panel">
      <h2>${t('data.cadenceTitle')}</h2>
      <p class="muted">${before}<a href="https://batpapa.github.io/Cadence/" target="_blank" rel="noopener">Cadence</a>${after}</p>
      <ol class="steps">
        <li>${t('data.step1')}${indexLink()}</li>
        <li>${t('data.step2')}</li>
        <li>${t('data.step3')}</li>
      </ol>
      <p class="help">${t('data.after')}</p>
    </section>
    <section class="panel">
      <h2>${t('data.filesTitle')}</h2>
      <p class="muted">${t('data.files')} <a href="https://github.com/${REPO}" target="_blank" rel="noopener">github.com/${REPO}</a></p>
    </section>`.toString();
  bindIndexLink();
}

export default function exportView(main, params, ctx) {
  if (model.readOnly()) { dataView(main, ctx); return; }
  ctx.setTitle(t('exp.title'));
  const names = ['tunes', 'aliases', 'recordings'];
  // publishing: shown once a GitHub token and a repository are saved (see preferences.js)
  const maintainer = canPublish();
  const pv = pubVars();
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
      <h3>${t('exp.labedeIndexTitle')}</h3>
      <p class="help">${t('exp.labedeIndexHelp')}</p>
      ${indexLink()}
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

    ${maintainer ? html`<section class="panel" id="publish">
      <h2>4. ${t('pub.title')}</h2>
      <p class="muted">${t('pub.intro', pv)} <a href="https://github.com/${publishRepo()}" target="_blank" rel="noopener">${publishRepo()}</a>.</p>
      <p class="dim" id="pub-status"></p>
      <div class="actions"><button type="button" class="btn primary" id="pub-go">${t('pub.button')}</button></div>
      <h3>${t('pub.loadTitle', pv)}</h3>
      <p class="help">${t('pub.loadHelp', pv)}</p>
      <div class="actions"><button type="button" class="btn" id="pub-load">${t('pub.load', pv)}</button></div>
    </section>` : ''}`.toString();

  const status = async () => {
    // published from another device since: Ma base must be updated first (banner), never published over it
    const newer = await newerPublished();
    if (newer) {
      $('#pub-go').hidden = true;
      $('#pub-status').textContent = t('pub.blocked', pubVars({ date: shortDate(newer.exported, getLang()), time: String(newer.exported).slice(11, 16) }));
      return;
    }
    if (!model.S.meta.index_id) {
      $('#pub-go').hidden = true;
      $('#pub-status').innerHTML = html`${t('err.noIndexId')} <a href="preferences#p-indexid">${t('prefs.title')}</a>`.toString();
      return;
    }
    const at = model.S.meta.published_at;
    const lines = [at ? t('pub.last', { date: shortDate(at, getLang()) }) : t('pub.never')];
    if (at && await hasUnpublished()) lines.push(t('base.unpublished'));
    $('#pub-status').innerHTML = html`${lines.join(' · ')}${lines.length > 1 ? html` <a href="modifications">${t('chg.see')}</a>` : ''}`.toString();
  };
  if (maintainer) void status();
  $('#pub-go')?.addEventListener('click', (e) => publishFrom(e.currentTarget, $('#pub-status')));
  $('#pub-load')?.addEventListener('click', async () => {
    if (!confirm(t('pub.loadConfirm', pv))) return;
    try {
      // from the repository of this device (live), or as GitHub Pages serves it
      const published = (await publishedNow()).base;
      if (!published) throw new Error('err.publicUnreachable');
      downloadBackup();
      await model.restoreBackup(published);
      await markPublished(published);
      toast(t('pub.loaded', pv));
      ctx.render();
    } catch (err) { toast(tErr(err)); }
  });
  bindIndexLink();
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
