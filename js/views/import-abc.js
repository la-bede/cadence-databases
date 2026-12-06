// cadence-databases — AGPL-3.0-or-later — /import: add an ABC tunebook, or restore a whole database
import * as model from '../model.js';
import { t, tErr } from '../i18n.js';
import { html, $, $$, readFileText, normalize, toast } from '../util.js';
import { splitTunes, parseAbc, extractFields, parseRedirects, defaultUnit, validateSetting } from '../abc.js';
import { albumLinks } from '../import-recordings.js';
import { OTHER_TYPE } from '../types.js';
import { backupFromZip } from '../export.js';
import { downloadBackup } from '../components.js';

/** Analyses a tunebook: one entry per X: block. */
export function analyse(text) {
  return splitTunes(text).map((chunk, idx) => {
    const f = extractFields(chunk);
    const p = parseAbc(f.abc);
    if (p.meter && !p.unit) p.unit = defaultUnit(p.meter);
    const title = p.titles[0] || '';
    const errors = validateSetting(p).map((k) => t(k));
    if (!title) errors.unshift(t('err.noTitle'));
    const matchType = p.rhythm ? model.findType(p.rhythm) : null;
    return {
      idx, title,
      x: /^\d+$/.test(p.x) && Number(p.x) > 0 ? Number(p.x) : null,
      parsed: p,
      aliases: p.titles.slice(1),
      rhythm: p.rhythm,
      type: matchType ? matchType.name : p.rhythm ? '__create__' : OTHER_TYPE,
      composer: f.composers.join(', '),
      comment: [f.sources[0], ...f.notes].filter(Boolean).join('\n'),
      albums: albumLinks(f.sources),
      dropped: f.dropped,
      date: f.date,
      dups: title ? model.findTunesByTitle(title) : [],
      action: 'new', // a shared title is never enough to join two tunes
      include: !errors.length,
      errors,
    };
  });
}

/** X: is usable as tune_id when every tune has one, and a repeated X: always carries the same title. */
export function canUseX(items) {
  const seen = new Map();
  return items.length > 0 && items.every((it) => {
    if (!it.x) return false;
    const n = normalize(it.title);
    if (seen.has(it.x) && seen.get(it.x) !== n) return false;
    seen.set(it.x, n);
    return true;
  });
}

/** Builds the list expected by model.importTunebook(). */
export function buildImport(items, useX, redirects = []) {
  const seen = new Set();
  const spare = [...redirects];
  return items.filter((it) => it.include && !it.errors.length).map((it) => {
    let dest = {};
    let order = it.x || it.idx;
    if (useX) {
      dest = { x: it.x };
      // an extra setting coming from a redirected tune keeps its former rank (album medleys)
      if (seen.has(it.x)) {
        const k = spare.findIndex((r) => r[1] === it.x);
        if (k >= 0) order = spare.splice(k, 1)[0][0];
      }
      seen.add(it.x);
    } else if (it.action.startsWith('setting:')) dest = { tune_id: Number(it.action.split(':')[1]) };
    const create = it.type === '__create__';
    return {
      dest, order, date: it.date,
      title: it.title, aliases: it.aliases, parsed: it.parsed, comment: it.comment, composer: it.composer, albums: it.albums,
      type: create ? it.rhythm : it.type,
      newType: create ? { name: it.rhythm, meter: it.parsed.meter, unit: it.parsed.unit || '1/8', builtin: false } : null,
    };
  });
}

export default function importAbc(main, params, { setTitle, navigate }) {
  setTitle(t('imp.title'));
  let items = [];
  let redirects = [];
  let useX = false;
  const pending = model.pendingAlbums().length;
  main.innerHTML = html`
    <h1>${t('imp.title')}</h1>
    ${pending ? html`<p class="notice"><a href="import/albums">${t('alb.pending', { n: pending })} →</a></p>` : ''}
    <section class="panel" id="restore">
      <h2>1. ${t('imp.restoreTitle')}</h2>
      <p class="muted"><strong>${t('imp.restoreEffect')}</strong> ${t('imp.restoreIntro')}</p>
      <label for="restore-file">${t('exp.restore')}</label>
      <input type="file" id="restore-file" accept=".json,.zip,application/json,application/zip">
      <p id="restore-msg" role="status"></p>
    </section>

    <section class="panel" id="book">
    <h2>2. ${t('imp.bookTitle')}</h2>
    <p class="muted"><strong>${t('imp.bookEffect')}</strong> ${t('imp.intro')}</p>
    <p class="error" id="imp-wrong" role="status"></p>
    <label for="imp-file">${t('imp.file')}</label>
    <input type="file" id="imp-file" accept=".abc,.txt,text/plain">
    <label for="imp-text" class="sr-only">ABC</label>
    <textarea id="imp-text" rows="10" style="font-family:var(--mono);margin-top:10px" placeholder="X:1&#10;T:…&#10;R:…&#10;M:…&#10;L:…&#10;K:…"></textarea>
    <p class="help">${t('imp.rules')}</p>
    <div class="actions"><button type="button" class="btn primary" id="imp-analyse">${t('imp.analyse')}</button></div>
    <div id="imp-result"></div>
    </section>
    <p class="help">${t('imp.purgeHint')} <a href="preferences#purge">${t('purge.title')}</a>.</p>`.toString();

  $('#restore-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    const msg = $('#restore-msg');
    const say = (m, bad) => { msg.textContent = m; msg.classList.toggle('error', bad); };
    if (!f) return;
    e.target.value = '';
    if (/\.(abc|txt)$/i.test(f.name)) { say(t('imp.wrongAbc'), true); return; }
    if (!confirm(t('exp.restoreConfirm'))) return;
    try {
      const obj = /\.zip$/i.test(f.name) ? backupFromZip(new Uint8Array(await f.arrayBuffer())) : JSON.parse(await readFileText(f));
      if (model.S.tunes.size || model.S.recordings.size) downloadBackup();
      await model.restoreBackup(obj);
      toast(t('exp.restored'));
      say(`${t('exp.restored')} ${t('home.stats', model.stats())}`, false);
    } catch (err) {
      console.error(err);
      say(tErr(err instanceof SyntaxError ? new Error('err.badBackup') : err), true);
    }
  });

  $('#imp-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const wrong = /\.(json|zip)$/i.test(f.name);
    $('#imp-wrong').textContent = wrong ? t('imp.wrongJson') : '';
    if (wrong) { e.target.value = ''; return; }
    $('#imp-text').value = await readFileText(f);
    run();
  });
  $('#imp-analyse').addEventListener('click', run);

  function run() {
    const text = $('#imp-text').value;
    items = analyse(text);
    redirects = parseRedirects(text);
    useX = canUseX(items);
    draw();
  }

  function typeSelect(it) {
    const opts = model.typeList().map((ty) => html`<option value="${ty.name}" ${ty.name === it.type ? 'selected' : ''}>${ty.name}</option>`);
    const create = it.rhythm && !model.findType(it.rhythm)
      ? html`<option value="__create__" ${it.type === '__create__' ? 'selected' : ''}>${t('imp.createType', { name: it.rhythm, meter: it.parsed.meter || '?', unit: it.parsed.unit || '1/8' })}</option>`
      : '';
    return html`<select data-f="type" aria-label="${t('tune.type')}">${create}${opts}</select>`;
  }

  function destination(it, seen) {
    if (it.errors.length) return '';
    if (useX) {
      const again = seen.has(it.x);
      seen.add(it.x);
      return again ? t('imp.xSetting', { id: it.x }) : `tune_id ${it.x}`;
    }
    return html`<select data-f="action" aria-label="${t('imp.action')}">
      <option value="new">${t('imp.asNew')}</option>
      ${it.dups.map((d) => html`<option value="setting:${d.tune_id}" ${it.action === `setting:${d.tune_id}` ? 'selected' : ''}>${t('imp.asSetting', { id: d.tune_id, name: d.name })}</option>`)}
    </select>`;
  }

  function draw() {
    const res = $('#imp-result');
    if (!items.length) { res.innerHTML = html`<p class="error">${t('err.nothing')}</p>`.toString(); return; }
    const seen = new Set();
    const taken = useX ? model.takenIds([...items.filter((i) => i.include).map((i) => i.x), ...redirects.map((r) => r[0])]) : [];
    // same tunebook already imported, now with dates: no need to import it again
    const dated = items.filter((i) => i.date && i.x && !i.errors.length);
    const dates = taken.length && dated.length ? model.planDates(dated) : null;
    const canDate = dates && dates.skipped.length <= dated.length / 10;
    const dropped = items.filter((i) => i.dropped.length);
    res.innerHTML = html`
      <p>${t('imp.found', { n: items.length })}${useX && redirects.length ? ' ' + t('imp.redirects', { list: redirects.map(([a, b]) => `${a} → ${b}`).join(', ') }) : ''}</p>
      <p><label class="inline"><input type="checkbox" id="use-x" ${useX ? 'checked' : ''} ${items.every((i) => i.x) ? '' : 'disabled'}> ${t('imp.useX')}</label></p>
      ${dropped.length ? html`<p class="help">${t('imp.dropped', { list: dropped.map((i) => `${i.title} (${i.dropped.join(' ; ')})`).join(', ') })}</p>` : ''}
      ${canDate ? html`<div class="notice"><p>${t('imp.datesIntro', { n: dates.updates.length })}</p>
        ${dates.skipped.length ? html`<p class="help">${t('imp.datesSkipped', { list: dates.skipped.map((i) => `${i.x} ${i.title}`).join(', ') })}</p>` : ''}
        <button type="button" class="btn primary" id="imp-dates">${t('imp.dates')}</button></div>` : ''}
      ${taken.length ? html`<div class="notice"><p class="error">${t('imp.taken', { n: taken.length, list: taken.slice(0, 8).join(', ') + (taken.length > 8 ? '…' : '') })}</p>
        <button type="button" class="btn danger" id="imp-clear">${t('imp.clear')}</button></div>` : ''}
      <div class="actions"><button type="button" class="btn primary" id="imp-do" ${taken.length ? 'disabled' : ''}>${t('imp.do')}</button></div>
      <p id="imp-msg" role="status"></p>
      <div class="table-wrap"><table class="import-table">
        <thead><tr><th>${t('imp.include')}</th><th>${t('form.title')}</th><th>${t('tune.type')}</th><th>${t('tune.meter')} / ${t('tune.key')}</th><th>${t('imp.action')}</th></tr></thead>
        <tbody>${items.map((it) => html`<tr data-i="${it.idx}" class="${it.errors.length ? 'invalid' : ''}">
          <td><input type="checkbox" data-f="include" ${it.include ? 'checked' : ''} ${it.errors.length ? 'disabled' : ''} aria-label="${t('imp.include')}"></td>
          <td>${it.title || '—'}${it.aliases.length ? html`<div class="dim">${it.aliases.join(' · ')}</div>` : ''}
            ${it.composer ? html`<div class="dim">${t('tune.composer')} : ${it.composer}</div>` : ''}
            ${it.comment ? html`<div class="dim" style="overflow-wrap:anywhere">« ${it.comment} »</div>` : ''}
            ${it.albums.length ? html`<span class="badge">${t('rec.albums', { n: it.albums.length })}</span>` : ''}
            ${it.errors.length ? html`<div class="error">${t('imp.invalid', { why: it.errors.join(' ') })}</div>` : ''}</td>
          <td>${it.errors.length ? it.rhythm : typeSelect(it)}</td>
          <td>${it.parsed.meter} · ${it.parsed.key}</td>
          <td>${destination(it, seen)}</td>
        </tr>`)}</tbody>
      </table></div>`.toString();

    for (const tr of $$('tbody tr', res)) {
      const it = items[Number(tr.dataset.i)];
      tr.addEventListener('change', (e) => {
        const f = e.target.dataset.f;
        if (f === 'include') { it.include = e.target.checked; if (useX) draw(); }
        if (f === 'type') it.type = e.target.value;
        if (f === 'action') it.action = e.target.value;
      });
    }
    $('#use-x').addEventListener('change', (e) => { useX = e.target.checked; draw(); });
    $('#imp-do').addEventListener('click', doImport);
    $('#imp-dates')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      await model.applyDates(dates.updates);
      toast(t('imp.datesDone', { n: dates.updates.length }));
      navigate('synthese');
    });
    $('#imp-clear')?.addEventListener('click', async () => {
      downloadBackup();
      if (!confirm(t('imp.clearConfirm'))) return;
      await model.clearDatabase();
      run();
    });
  }

  async function doImport() {
    const btn = $('#imp-do');
    btn.disabled = true;
    try {
      const list = buildImport(items, useX, redirects);
      // a redirect only makes sense if its target is part of the import
      const red = useX ? redirects.filter(([, to]) => list.some((i) => i.dest.x === to)) : [];
      const r = await model.importTunebook(list, red);
      toast(t('imp.done', { n: r.settings }));
      if (list.some((i) => i.albums.length)) navigate('import/albums');
      else $('#imp-msg').innerHTML = html`${t('imp.done', { n: r.settings })} <a href="synthese">${t('nav.summary')} →</a>`.toString();
    } catch (e) {
      $('#imp-msg').textContent = tErr(e);
      $('#imp-msg').classList.add('error');
      btn.disabled = false;
    }
  }
}
