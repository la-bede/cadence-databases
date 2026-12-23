// cadence-databases — AGPL-3.0-or-later
// Add a tune / add a setting / edit a setting — ABC editor with live sheet music and playback.
import * as model from '../model.js';
import { t, tErr } from '../i18n.js';
import { html, $, toast, normalize } from '../util.js';
import { parseAbc, buildAbc, setHeader, getHeader, validateSetting } from '../abc.js';
import { createEditor } from '../editor.js';
import { noteRange } from '../timing.js';
import { renderScore, createPlayer } from '../player.js';
import { typeOptions } from '../components.js';
import { OTHER_TYPE } from '../types.js';
import notFound from './not-found.js';

export default function settingForm(main, params, { setTitle, navigate }) {
  const tune = params.id ? model.getTune(params.id) : null;
  const setting = params.sid ? model.getSetting(params.sid) : null;
  if ((params.id && (!tune || tune.status !== 'active')) || (params.sid && (!setting || setting.tune_id !== tune.tune_id))) {
    return notFound(main, params, { setTitle });
  }
  const mode = setting ? 'edit' : tune ? 'add' : 'new';
  main.classList.add('wide');
  // "add as a tune" on an album page: the new tune will be paired with that track
  const q = new URLSearchParams(location.search);
  const album = mode === 'new' && q.has('recording') ? model.getRecording(q.get('recording')) : null;
  const slot = album?.tracks[q.get('track')]?.tunes[q.get('tune')];
  const back = tune ? `tunes/${tune.tune_id}` : album ? `recordings/${album.record_id}` : 'tunes';

  let initialAbc;
  let heading;
  if (mode === 'edit') {
    const x = model.settingsOf(tune.tune_id).findIndex((s) => s.setting_id === setting.setting_id) + 1;
    initialAbc = buildAbc({ x, title: tune.name, rhythm: tune.type, ...setting });
    heading = t('form.editSetting', { id: setting.setting_id, name: tune.name });
  } else if (mode === 'add') {
    const ty = model.getType(tune.type);
    const x = model.settingsOf(tune.tune_id).length + 1;
    initialAbc = `X:${x}\nT:${tune.name}\nR:${tune.type}\nM:${ty?.meter || ''}\nL:${ty?.unit || ''}\nK:\n`;
    heading = t('form.newSetting', { name: tune.name });
  } else {
    initialAbc = 'X:1\nT:\nR:\nM:\nL:\nK:\n';
    heading = t('form.newTune');
  }
  setTitle(heading);

  main.innerHTML = html`
    <p class="dim">${tune ? html`<a href="tunes/${tune.tune_id}">← ${tune.name}</a>` : html`<a href="${back}">← ${album ? album.title : t('nav.tunes')}</a>`}</p>
    <h1>${heading}</h1>
    ${slot ? html`<p class="notice">${t('form.forTrack', { title: slot.title, track: Number(q.get('track')) + 1, album: album.title })}</p>` : ''}
    <form id="sf" novalidate>
      ${mode === 'new'
        ? html`<div class="field-row">
            <div><label for="f-title">${t('form.title')}</label><input type="text" id="f-title" name="title" required autocomplete="off"></div>
            <div><label for="f-type">${t('form.type')}</label>
              <select id="f-type" name="type"><option value="" selected disabled>—</option>${typeOptions('', { withNew: true })}</select></div>
          </div>
          <div id="dup"></div>
          <div id="newtype" class="notice" hidden>
            <div class="field-row">
              <div><label for="nt-name">${t('form.newTypeName')}</label><input type="text" id="nt-name"></div>
              <div><label for="nt-meter">${t('form.meter')}</label><input type="text" id="nt-meter" placeholder="2/4"></div>
              <div><label for="nt-unit">${t('form.unit')}</label><input type="text" id="nt-unit" value="1/8"></div>
              <div><button type="button" class="btn" id="nt-create">${t('form.createType')}</button></div>
            </div>
            <p class="error" id="nt-err"></p>
          </div>`
        : html`<p class="muted">${t('tune.type')} : ${tune.type}</p>`}
      <div class="editor-layout">
        <div>
          <label for="abc-ta">${t('form.abc')}</label>
          <p class="help" id="abc-help">${t('form.abcHelp')}</p>
          <div id="editor"></div>
          <ul class="errors" id="errors"></ul>
          ${mode !== 'edit' ? html`<label for="f-comment">${t('form.comment')}</label><textarea id="f-comment" name="comment" rows="3"></textarea>` : ''}
          <div class="actions">
            <button class="btn primary" type="submit">${t('form.submit')}</button>
            <a class="btn" href="${back}">${t('form.cancel')}</a>
          </div>
        </div>
        <div class="preview">
          <div class="player" id="pv-controls"></div>
          <div class="score" id="pv-score"></div>
        </div>
      </div>
    </form>`.toString();

  const editor = createEditor($('#editor'), { value: initialAbc, label: t('form.abc'), onInput: () => { syncFromEditor(); schedulePreview(); } });
  editor.textarea.id = 'abc-ta';

  // ------------------------------------------------ title / type ↔ T: R: M: L:
  const titleEl = $('#f-title');
  const typeEl = $('#f-type');
  const helpEl = $('#abc-help');

  function applyType(name) {
    const ty = model.getType(name);
    let v = setHeader(editor.value, 'R', name);
    v = setHeader(v, 'M', ty?.meter || '');
    v = setHeader(v, 'L', ty?.unit || '');
    editor.value = v;
    helpEl.textContent = t('form.abcHelp') + (name === OTHER_TYPE ? ' ' + t('form.abcHelpOther') : '');
    schedulePreview();
  }

  function showDuplicates() {
    const dup = $('#dup');
    const found = model.findTunesByTitle(titleEl.value);
    dup.innerHTML = found.length
      ? `<div class="notice">${t('form.duplicate', {
          links: found.map((f) => html`<a href="tunes/${f.tune_id}/settings/new">${f.name} (#${f.tune_id})</a>`).join(', '),
        })}</div>`
      : '';
  }

  function syncFromEditor() {
    if (mode !== 'new') return;
    const tv = getHeader(editor.value, 'T');
    if (document.activeElement !== titleEl && tv !== titleEl.value) { titleEl.value = tv; showDuplicates(); }
  }

  if (mode === 'new') {
    titleEl.addEventListener('input', () => {
      editor.value = setHeader(editor.value, 'T', titleEl.value);
      showDuplicates();
      schedulePreview();
    });
    typeEl.addEventListener('change', () => {
      if (typeEl.value === '__new__') { $('#newtype').hidden = false; $('#nt-name').focus(); return; }
      $('#newtype').hidden = true;
      applyType(typeEl.value);
    });
    $('#nt-create').addEventListener('click', async () => {
      try {
        const ty = await model.saveType({ name: $('#nt-name').value, meter: $('#nt-meter').value, unit: $('#nt-unit').value });
        typeEl.innerHTML = html`<option value="" disabled>—</option>${typeOptions(ty.name, { withNew: true })}`.toString();
        typeEl.value = ty.name;
        $('#newtype').hidden = true;
        $('#nt-err').textContent = '';
        applyType(ty.name);
      } catch (e) {
        $('#nt-err').textContent = tErr(e);
      }
    });
  } else if (model.getType(tune.type)?.name === OTHER_TYPE) {
    helpEl.textContent = t('form.abcHelp') + ' ' + t('form.abcHelpOther');
  }

  // ------------------------------------------------ preview & playback
  // The sheet music follows the text as it is typed (as in Michael Eskin's ABC Transcription Tools): drawn
  // again at each keystroke, on the next frame. Drawing a long tune takes up to ~100 ms: the next drawing
  // then waits as long as the last one took, so that typing never waits for the score. The player, whose
  // sounds take longer to prepare, is made again once the typing pauses.
  let player = null;
  let visual = null;
  let drawn = null; // the ABC of the score shown: drawn again, it would leave the player a score no longer on the page
  function drawScore() {
    const scoreEl = $('#pv-score');
    if (!scoreEl || editor.value === drawn) return;
    drawn = editor.value;
    visual = renderScore(scoreEl, editor.value, {
      clickListener: (el) => { if (el && el.startChar >= 0) editor.select(el.startChar, el.endChar); },
    });
  }
  let drawing = false;
  let pending = false;
  function scheduleScore() {
    if (drawing) { pending = true; return; }
    drawing = true;
    requestAnimationFrame(() => {
      const t0 = performance.now();
      drawScore();
      setTimeout(() => {
        drawing = false;
        if (pending) { pending = false; scheduleScore(); }
      }, Math.min(300, performance.now() - t0));
    });
  }
  function attachPlayer() {
    const scoreEl = $('#pv-score');
    if (!scoreEl) return;
    const old = player;
    player = null;
    try { old?.destroy(); } catch (e) { console.warn('player', e); } // a dead player must not stay behind « Lire »
    if (visual && visual.lines && visual.lines.length) {
      player = createPlayer($('#pv-controls'), scoreEl, visual, {
        onEvent: (ev) => {
          if (!ev) { editor.mark(-1, -1); return; }
          if (ev.startChar != null) editor.mark(...noteRange(editor.value, ev.startChar, ev.endChar));
        },
      });
    } else {
      $('#pv-controls').innerHTML = '';
    }
  }
  let playerTimer = 0;
  const schedulePlayer = () => { clearTimeout(playerTimer); playerTimer = setTimeout(() => { playerTimer = 0; attachPlayer(); }, 450); };
  const schedulePreview = () => { scheduleScore(); schedulePlayer(); };
  drawScore();
  attachPlayer();
  // « Lire » pressed before the typing pause: the player made then would stop the music at once.
  // It is made now, for the ABC as it stands, and plays within the same click (the browser allows the sound).
  $('#pv-controls').addEventListener('click', (e) => {
    if (!playerTimer || !e.target.closest('.play')) return;
    e.stopImmediatePropagation();
    clearTimeout(playerTimer);
    playerTimer = 0;
    drawScore();
    pending = false;
    attachPlayer();
    $('#pv-controls .play')?.click();
  }, true);

  if (slot) {
    titleEl.value = slot.title.replace(/\s*\(\d+\/\d+\)$/, '');
    titleEl.dispatchEvent(new Event('input'));
    const guess = model.guessType(slot.title);
    if (guess) { typeEl.value = guess; applyType(guess); }
  }

  // ------------------------------------------------ submit
  $('#sf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errs = [];
    const parsed = parseAbc(editor.value);
    let title = '';
    let type = '';
    if (mode === 'new') {
      title = titleEl.value.trim() || parsed.titles[0] || '';
      type = typeEl.value && typeEl.value !== '__new__' ? typeEl.value : '';
      if (!title) errs.push(t('err.noTitle'));
      if (!type) errs.push(t('err.noType'));
    }
    errs.push(...validateSetting(parsed).map((k) => t(k)));
    $('#errors').innerHTML = errs.map((m) => html`<li>${m}</li>`).join('');
    if (errs.length) { $('#errors').scrollIntoView({ block: 'center' }); return; }
    const comment = $('#f-comment')?.value || '';
    try {
      if (mode === 'new') {
        const extra = parsed.titles.filter((x) => normalize(x) !== normalize(title));
        const { tune: nt, setting: ns } = await model.createTune({ name: title, type, parsed, extraAliases: extra, comment });
        // the album may have been edited in another tab meanwhile
        const now = slot && model.getRecording(album.record_id)?.tracks[q.get('track')]?.tunes[q.get('tune')];
        if (now && now.title === slot.title && !now.tune_id) await model.linkTrackTune(album.record_id, Number(q.get('track')), Number(q.get('tune')), nt.tune_id);
        toast(t('form.saved'));
        navigate(`tunes/${nt.tune_id}#setting${ns.setting_id}`);
      } else if (mode === 'add') {
        const ns = await model.addSetting(tune.tune_id, parsed, comment);
        toast(t('form.saved'));
        navigate(`tunes/${tune.tune_id}#setting${ns.setting_id}`);
      } else {
        await model.updateSetting(setting.setting_id, parsed);
        toast(t('form.saved'));
        navigate(`tunes/${tune.tune_id}#setting${setting.setting_id}`);
      }
    } catch (err) {
      $('#errors').innerHTML = html`<li>${tErr(err)}</li>`.toString();
    }
  });

  return () => {
    clearTimeout(playerTimer);
    if (player) player.destroy();
    editor.destroy();
  };
}
