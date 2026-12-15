// cadence-databases — AGPL-3.0-or-later — /preferences
import * as model from '../model.js';
import { t, tErr, getLang, setLang, LANGS } from '../i18n.js';
import { html, $, $$, toast } from '../util.js';
import { THEMES, applyTheme, getTheme } from '../app.js';
import { spotifyRedirectUri } from '../import-recordings.js';
import { OTHER_TYPE } from '../types.js';
import { downloadBackup } from '../components.js';
import { cleanRepo, forgetPublished } from '../public-data.js';
import { validIndexId } from '../export.js';

export default function preferences(main, params, ctx) {
  ctx.setTitle(t('prefs.title'));
  const m = model.S.meta;
  // only the maintainer of Base La Bède needs this token: on a new device, open preferences#publication
  const maintainer = !!m.github_token || location.hash === '#publication';
  main.innerHTML = html`
    <h1>${t('prefs.title')}</h1>
    <form id="pf">
      <label for="p-user">${t('prefs.username')}</label>
      <input type="text" id="p-user" name="username" value="${m.username}" maxlength="80" autocomplete="nickname">
      <label for="p-basename">${t('prefs.baseName')}</label>
      <input type="text" id="p-basename" name="basename" value="${m.base_name || ''}" maxlength="60" placeholder="cadence-databases" autocomplete="off">
      <p class="help">${t('prefs.baseNameHelp')}</p>
      <label for="p-indexid">${t('prefs.indexId')}</label>
      <input type="text" id="p-indexid" name="indexid" value="${m.index_id || ''}" maxlength="40" placeholder="cadence-databases" autocomplete="off" autocapitalize="off" spellcheck="false">
      <p class="help">${t('prefs.indexIdHelp')}</p>
      <div class="field-row">
        <div><label for="p-lang">${t('prefs.lang')}</label>
          <select id="p-lang" name="lang">${LANGS.map((l) => html`<option value="${l}" ${l === getLang() ? 'selected' : ''}>${l === 'fr' ? 'Français' : 'English'}</option>`)}</select></div>
        <div><label for="p-theme">${t('prefs.theme')}</label>
          <select id="p-theme" name="theme">${THEMES.map((th) => html`<option value="${th}" ${th === getTheme() ? 'selected' : ''}>${t('theme.' + th)}</option>`)}</select></div>
      </div>
      <label for="p-tempo">${t('prefs.tempo')}</label>
      <input type="number" id="p-tempo" name="tempo" min="40" max="300" value="${model.defaultTempo()}" required>
      <p class="help">${t('prefs.tempoHelp')}</p>
      <label>${t('prefs.uuid')}</label>
      <p><code>${m.user_uuid}</code></p>
      <p class="help">${t('prefs.uuidHelp')}</p>

      <h2>${t('prefs.connectors')}</h2>
      <label for="p-discogs">${t('prefs.discogsToken')}</label>
      <input type="password" id="p-discogs" name="discogs" value="${m.discogs_token || ''}" autocomplete="off" style="width:100%">
      <p class="help">${t('prefs.discogsHelp')}</p>
      <label for="p-spotify">${t('prefs.spotifyClient')}</label>
      <input type="text" id="p-spotify" name="spotify" value="${m.spotify_client_id || ''}" autocomplete="off" style="width:100%">
      <p class="help">${t('prefs.spotifyHelp', { uri: spotifyRedirectUri() })}</p>
      ${maintainer ? html`<div id="publication"><label for="p-github">${t('prefs.githubToken')}</label>
      <input type="password" id="p-github" name="github" value="${m.github_token || ''}" autocomplete="off" style="width:100%">
      <p class="help">${t('prefs.githubHelp')}</p>
      <label for="p-repo">${t('prefs.githubRepo')}</label>
      <input type="text" id="p-repo" name="github_repo" value="${m.github_repo || ''}" placeholder="prenom/cadence-databases-data" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:100%">
      <p class="help">${t('prefs.githubRepoHelp')}</p></div>` : ''}
      <div class="actions"><button class="btn primary" type="submit">${t('prefs.save')}</button></div>
    </form>

    <h2 id="types">${t('prefs.types')}</h2>
    <p class="help">${t('prefs.typesHelp')}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>R:</th><th>M:</th><th>L:</th><th></th><th></th></tr></thead>
      <tbody id="types-body"></tbody>
    </table></div>
    <h3>${t('prefs.typeAdd')}</h3>
    <form class="field-row" id="type-add">
      <div><label for="ta-name">R:</label><input type="text" id="ta-name" name="name" required></div>
      <div><label for="ta-meter">M:</label><input type="text" id="ta-meter" name="meter" placeholder="2/4" required></div>
      <div><label for="ta-unit">L:</label><input type="text" id="ta-unit" name="unit" value="1/8"></div>
      <div><button class="btn" type="submit">${t('prefs.typeAdd')}</button></div>
    </form>
    <p class="error" id="type-err"></p>

    <h2 id="purge">${t('purge.title')}</h2>
    <p class="help">${t('purge.help')}</p>
    <button type="button" class="btn danger" id="purge-btn">${t('purge.button')}</button>
    <form class="notice" id="purge-form" hidden>
      <p>${t('purge.confirm', { ...model.stats(), word: t('purge.word') })}</p>
      <div class="inline-form"><input type="text" name="word" autocomplete="off" aria-label="${t('purge.word')}">
        <button type="submit" class="btn danger" disabled>${t('purge.do')}</button>
        <button type="button" class="btn" id="purge-cancel">${t('common.cancel')}</button></div>
    </form>`.toString();

  const purge = $('#purge-form');
  $('#purge-btn').addEventListener('click', () => { downloadBackup(); purge.hidden = false; purge.word.focus(); });
  $('#purge-cancel').addEventListener('click', () => { purge.reset(); purge.hidden = true; });
  purge.addEventListener('input', () => { purge.querySelector('[type=submit]').disabled = purge.word.value.trim() !== t('purge.word'); });
  purge.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (purge.word.value.trim() !== t('purge.word')) return;
    await model.clearDatabase();
    toast(t('purge.done'));
    ctx.navigate('import');
  });

  $('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const indexId = f.indexid.value.trim();
    if (indexId && !validIndexId(indexId)) { toast(t('prefs.indexIdBad')); f.indexid.focus(); return; }
    if (indexId !== (m.index_id || '') && m.index_id && !confirm(t('prefs.indexIdChange'))) return;
    await model.setUsername(f.username.value);
    await model.setIndexId(indexId);
    await model.setBaseName(f.basename.value);
    await model.setMetaValue('discogs_token', f.discogs.value.trim());
    await model.setMetaValue('spotify_client_id', f.spotify.value.trim());
    if (f.github) {
      const repo = cleanRepo(f.github_repo.value);
      if (repo === null) { toast(t('prefs.repoBad')); f.github_repo.focus(); return; }
      await model.setMetaValue('github_token', f.github.value.trim());
      if (repo !== (m.github_repo || '')) forgetPublished();
      await model.setMetaValue('github_repo', repo);
    }
    await model.setMetaValue('default_tempo', Math.min(300, Math.max(40, Number(f.tempo.value) || model.DEFAULT_TEMPO)));
    setLang(f.lang.value);
    applyTheme(f.theme.value);
    toast(t('prefs.saved'));
    ctx.render();
  });

  function drawTypes() {
    $('#types-body').innerHTML = html`${model.typeList().map((ty) => {
      const n = model.typeUsage(ty.name);
      const fixed = ty.name === OTHER_TYPE;
      return html`<tr data-name="${ty.name}">
        <td>${ty.name}</td>
        <td>${fixed ? '—' : html`<input type="text" value="${ty.meter}" data-f="meter" size="5" aria-label="M: ${ty.name}">`}</td>
        <td>${fixed ? '—' : html`<input type="text" value="${ty.unit}" data-f="unit" size="5" aria-label="L: ${ty.name}">`}</td>
        <td class="dim">${t('prefs.used', { n })}</td>
        <td>${!fixed && !n ? html`<button type="button" class="linkbtn danger" data-del>${t('common.delete')}</button>` : ''}</td>
      </tr>`;
    })}`.toString();
    for (const tr of $$('#types-body tr')) {
      const name = tr.dataset.name;
      tr.addEventListener('change', async () => {
        const ty = model.getType(name);
        try {
          await model.saveType({ name, meter: tr.querySelector('[data-f=meter]')?.value ?? ty.meter, unit: tr.querySelector('[data-f=unit]')?.value ?? ty.unit }, name);
          toast(t('prefs.saved'));
        } catch (err) { $('#type-err').textContent = tErr(err); }
      });
      tr.querySelector('[data-del]')?.addEventListener('click', async () => {
        try { await model.deleteType(name); drawTypes(); } catch (err) { $('#type-err').textContent = tErr(err); }
      });
    }
  }
  drawTypes();

  $('#type-add').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await model.saveType({ name: e.target.name.value, meter: e.target.meter.value, unit: e.target.unit.value });
      e.target.reset();
      e.target.unit.value = '1/8';
      $('#type-err').textContent = '';
      drawTypes();
    } catch (err) { $('#type-err').textContent = tErr(err); }
  });
}
