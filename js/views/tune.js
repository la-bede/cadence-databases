// cadence-databases — AGPL-3.0-or-later — tune page (/tunes/:id)
import * as model from '../model.js';
import { t, tErr, getLang } from '../i18n.js';
import { html, raw, $, $$, shortDate, download, copyText, toast, slugFile } from '../util.js';
import { buildAbc, modeLabel } from '../abc.js';
import { renderScore, createPlayer } from '../player.js';
import { startPlayAlong, stopPlayAlong, isPlayingAlong } from '../play-along.js';
import { highlightHtml } from '../editor.js';
import { noteRange } from '../timing.js';
import { typeOptions, tunePicker, textToHtml } from '../components.js';
import { setNoIndex, setCanonical } from '../app.js';
import notFound from './not-found.js';

const MIC = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1a2.5 2.5 0 0 0-2.5 2.5v4a2.5 2.5 0 0 0 5 0v-4A2.5 2.5 0 0 0 8 1zM3.5 7.2h1.2a3.3 3.3 0 0 0 6.6 0h1.2a4.5 4.5 0 0 1-3.9 4.46V14h2.2v1.2H5.2V14h2.2v-2.34A4.5 4.5 0 0 1 3.5 7.2z"/></svg>';
const PENCIL = raw('<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11.6 1.2l3.2 3.2-9 9L1.6 14.4l1-4.2z"/></svg>');

export default function tunePage(main, params, ctx) {
  const { setTitle, navigate, render } = ctx;
  const tune = model.getTune(params.id);
  if (!tune) return notFound(main, params, ctx);

  if (tune.status === 'merged') {
    const target = model.resolveTuneId(tune.tune_id);
    if (target && target !== tune.tune_id) {
      setCanonical(`tunes/${target}`);
      navigate(`tunes/${target}${location.hash}`, { replace: true });
      return;
    }
  }
  if (tune.status !== 'active') return gone(main, tune, ctx);

  const lang = getLang();
  const settings = model.settingsOf(tune.tune_id);
  const comments = model.commentsOf(tune.tune_id);
  const recCount = model.recordingsOfTune(tune.tune_id).length;
  const xOf = new Map(settings.map((s, i) => [s.setting_id, i + 1]));
  const abcOf = (s) => buildAbc({ x: xOf.get(s.setting_id), title: tune.name, rhythm: tune.type, ...s });
  const composer = model.getComposer(tune.composer_id);
  setTitle(tune.name);

  const refresh = async () => {
    const y = window.scrollY;
    const open = $('#manage', main)?.hidden === false;
    await render();
    if (open) toggleManage(true);
    window.scrollTo(0, y);
  };

  const toggleManage = (open) => {
    const panel = $('#manage');
    if (!panel) return;
    panel.hidden = !open;
    $('#manage-toggle').setAttribute('aria-expanded', String(open));
  };

  main.innerHTML = html`
    <div class="tune-head">
      <h1>${tune.name}</h1>
      <div class="tune-meta">
        <span>${tune.type}</span>
        ${composer ? html`<span>${t('tune.composer')} : <a href="tunes/composers/${composer.composer_id}">${composer.name}</a></span>` : ''}
        <a class="rec-link" href="tunes/${tune.tune_id}/recordings">${t('tune.recordingsCount', { n: recCount })}</a>
        <span class="dim">#${tune.tune_id}</span>
      </div>
      <button type="button" class="btn small no-print edit-only" id="manage-toggle" aria-expanded="false" aria-controls="manage">${PENCIL}<span class="label">${t('tune.actions')}</span></button>
    </div>
    ${tune.aliases.length ? html`<p class="aka-line">${t('tune.akaShort')} : ${tune.aliases.map((a) => a.alias).join(' · ')}</p>` : ''}

    <div id="manage" class="manage no-print edit-only" hidden>
      <form id="tune-form">
        <div class="manage-grid">
          <label>${t('form.title')}<input type="text" name="name" value="${tune.name}" required></label>
          <label>${t('form.type')}<select name="type">${typeOptions(tune.type)}</select></label>
          <label>${t('tune.composer')}<input type="text" name="composer" value="${composer?.name || ''}" list="composer-list" autocomplete="off"></label>
          <label>${t('tune.addAlias')}<input type="text" name="alias"></label>
        </div>
        <datalist id="composer-list">${model.composersAlpha().map((c) => html`<option value="${c.name}">`)}</datalist>
        <div class="actions">
          <button class="btn primary" type="submit">${t('common.save')}</button>
          <a class="dim" href="preferences#types">${t('prefs.typeAdd')}</a>
        </div>
      </form>
      ${tune.aliases.length
        ? html`<div class="aliases">${t('tune.aka')} :
          <ul>${tune.aliases.map((a) => html`<li><span>${a.alias}</span>
            <button type="button" class="linkbtn muted" data-promote="${a.alias}">${t('tune.makeMain')}</button>
            <button type="button" class="linkbtn muted" data-unalias="${a.alias}">${t('tune.removeAlias')}</button></li>`)}</ul></div>`
        : ''}
      <div class="manage-end">
        <details>
          <summary>${t('tune.merge')}</summary>
          <p class="help">${t('tune.mergeHelp')}</p>
          <div class="inline-form" id="merge-row"></div>
        </details>
        <button type="button" class="linkbtn danger" id="del-tune">${t('tune.deleteTune')}</button>
      </div>
    </div>

    ${settings.map((s) => {
      const x = xOf.get(s.setting_id);
      const sc = comments.filter((c) => c.setting_id === s.setting_id);
      return html`<section class="setting" id="setting${s.setting_id}" data-sid="${s.setting_id}">
        <h3 class="sr-only">${t('tune.setting')} #${x}</h3>
        <div class="tabs no-print">
          <span role="tablist">
            <button type="button" role="tab" aria-selected="true" data-tab="sheet">${t('tune.sheet')}</button>
            <button type="button" role="tab" aria-selected="false" data-tab="abc">${t('tune.abc')}</button>
          </span>
          <a class="setting-no" href="tunes/${tune.tune_id}#setting${s.setting_id}" title="${t('tune.setting')} #${x}">${x}</a>
        </div>
        <div class="tab-panel sheet-panel" role="tabpanel">
          <div class="score"></div>
        </div>
        <div class="tab-panel abc-panel" role="tabpanel" hidden>
          <pre class="abc-text">${raw(abcHtml(abcOf(s)))}</pre>
          <div class="actions">
            <a class="btn small edit-only" href="tunes/${tune.tune_id}/settings/${s.setting_id}/edit">${PENCIL}${t('tune.edit')}</a>
            <button type="button" class="btn small" data-copy>${t('tune.copy')}</button>
            <button type="button" class="btn small" data-download>${t('tune.download')}</button>
            <button type="button" class="linkbtn danger edit-only" data-delsetting title="${t('tune.deleteSetting')}">${t('common.delete')}</button>
          </div>
        </div>
        <div class="sheet-bar no-print">
          <div class="player"></div>
          <button type="button" class="btn quiet" data-print>${t('tune.print')}</button>
        </div>
        <p class="setting-foot">${modeLabel(s.mode, lang) || s.key} · ${model.authorOf(s) ? t('tune.added', { date: shortDate(s.date, lang), user: model.authorOf(s) }) : t('tune.addedNoUser', { date: shortDate(s.date, lang) })}${s.updated ? ' · ' + t('tune.updated', { date: shortDate(s.updated, lang) }) : ''}${sc.length ? html`<span class="no-print"> · <a href="tunes/${tune.tune_id}#comment${sc[0].comment_id}">${t('tune.commentsOn', { n: sc.length })}</a></span>` : ''}</p>
      </section>`;
    })}

    <a class="add-setting no-print edit-only" href="tunes/${tune.tune_id}/settings/new">+ ${t('tune.addSetting')}</a>

    <section class="comments no-print" id="comments">
      <h2>${t('comments.title')}</h2>
      ${comments.length ? '' : html`<p class="muted">${t('comments.none')}</p>`}
      ${comments.map((c) => html`<article class="comment" id="comment${c.comment_id}" data-cid="${c.comment_id}">
        <div class="c-meta">
          <span>${model.authorOf(c) || '—'} · ${shortDate(c.date, lang)}${c.edited ? ' · ' + t('comments.edited', { date: shortDate(c.edited, lang) }) : ''}</span>
          ${c.setting_id && xOf.has(c.setting_id) ? html`<a href="tunes/${tune.tune_id}#setting${c.setting_id}">${t('comments.toSetting', { n: xOf.get(c.setting_id) })}</a>` : ''}
          <button type="button" class="linkbtn muted edit-only" data-cedit>${t('comments.edit')}</button>
          <button type="button" class="linkbtn muted danger edit-only" data-cdel>${t('comments.delete')}</button>
        </div>
        <div class="c-text">${textToHtml(c.text)}</div>
      </article>`)}
      <h3 class="edit-only">${t('comments.add')}</h3>
      <form id="comment-form" class="edit-only">
        <label for="c-setting">${t('comments.about')}</label>
        <select id="c-setting" name="setting">
          <option value="">${t('comments.general')}</option>
          ${settings.map((s) => html`<option value="${s.setting_id}">${t('tune.setting')} #${xOf.get(s.setting_id)}</option>`)}
        </select>
        <label for="c-text" class="sr-only">${t('comments.add')}</label>
        <textarea id="c-text" name="text" rows="4" placeholder="${t('comments.placeholder')}"></textarea>
        <div class="actions"><button class="btn primary" type="submit">${t('comments.send')}</button></div>
      </form>
    </section>`.toString();

  // ------------------------------------------------ settings: score, tabs, buttons
  const players = [];
  // on a long tune the bar of the player stays at the bottom of the screen, over the music: it is then
  // set apart from it. Stuck, it touches the bottom of the window, shortened here by one pixel.
  const stuck = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle('stuck', e.intersectionRatio < 1 && e.boundingClientRect.bottom >= window.innerHeight - 1);
  }, { rootMargin: '0px 0px -1px 0px', threshold: [0, 0.5, 0.9, 1] });
  // Printed, each line of music is an image of its own, which a page break never cuts (css/print.css).
  // Drawn when printing starts, from the button or from the browser's menu, then kept.
  const printScores = () => {
    for (const sec of $$('.setting', main)) {
      if ($('.print-score', sec)) continue;
      const el = document.createElement('div');
      el.className = 'score print-score';
      el.setAttribute('aria-hidden', 'true');
      $('.sheet-panel', sec).before(el); // outside the tabs: drawn even while the ABC view is shown
      renderScore(el, abcOf(model.getSetting(sec.dataset.sid)), { oneSvgPerLine: true, foregroundColor: '#000' });
    }
  };
  window.addEventListener('beforeprint', printScores);

  // « Jouer avec » : Cadence's Play-along in place of a setting's score (js/play-along.js). It is given
  // every setting of the tune, in the page's order: « La version 2 … » is setting #2.
  const versions = settings.map(abcOf);
  const sections = $$('.setting', main);
  const paintPlayAlong = () => {
    for (const b of $$('.btn.play-along', main)) b.setAttribute('aria-pressed', String(isPlayingAlong(b.closest('.setting'))));
  };
  const playAlong = (i, page = false) => {
    if (!sections[i]) return;
    players.forEach((p) => p.stop());
    startPlayAlong(sections[i], { versions, index: i, page, onVersion: playAlong, onChange: paintPlayAlong });
  };

  for (const sec of sections) {
    const s = model.getSetting(sec.dataset.sid);
    const abc = abcOf(s);
    const scoreEl = $('.score', sec);
    const visual = renderScore(scoreEl, abc);
    // the ABC text follows the music too, as in the editor: the note being heard is marked
    const pre = $('.abc-text', sec);
    const onEvent = (ev) => {
      pre.innerHTML = ev?.startChar != null ? abcHtml(abc, ...noteRange(abc, ev.startChar, ev.endChar)) : abcHtml(abc);
      if (ev && !$('.abc-panel', sec).hidden) keepInView($('mark.play', pre), sec);
    };
    const pa = document.createElement('button');
    pa.type = 'button';
    pa.className = 'btn play-along';
    pa.innerHTML = `${MIC}${html`${t('playAlong.button')}`}`;
    pa.title = t('playAlong.hint');
    pa.setAttribute('aria-pressed', 'false');
    pa.addEventListener('click', () => (isPlayingAlong(sec) ? stopPlayAlong() : playAlong(sections.indexOf(sec))));
    if (visual) players.push(createPlayer($('.player', sec), scoreEl, visual, { onEvent, segment: pa, onPlay: stopPlayAlong }));
    stuck.observe($('.sheet-bar', sec));
    for (const b of $$('[role=tab]', sec)) {
      b.addEventListener('click', () => {
        // the Play-along shows the sheet music: it stops with the ABC view
        if (b.dataset.tab === 'abc' && isPlayingAlong(sec)) stopPlayAlong();
        // the music goes on in the ABC view, with its controls (the ABC text follows it); at rest, they are with the sheet music only
        sec.classList.toggle('abc-view', b.dataset.tab === 'abc');
        $('.sheet-bar', sec).hidden = b.dataset.tab === 'abc' && !$('.player.playing', sec);
        for (const o of $$('[role=tab]', sec)) o.setAttribute('aria-selected', String(o === b));
        $('.sheet-panel', sec).hidden = b.dataset.tab !== 'sheet';
        $('.abc-panel', sec).hidden = b.dataset.tab !== 'abc';
      });
    }
    $('[data-print]', sec).addEventListener('click', () => {
      printScores();
      // the address printed in the footer leads to this setting
      history.replaceState(history.state, '', `${location.pathname}${location.search}#setting${s.setting_id}`);
      document.body.classList.add('print-one');
      sec.classList.add('print-target');
      const done = () => { document.body.classList.remove('print-one'); sec.classList.remove('print-target'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
    });
    $('[data-download]', sec).addEventListener('click', () => download(`${slugFile(tune.name)}-${s.setting_id}.abc`, abc + '\n'));
    $('[data-copy]', sec).addEventListener('click', async () => { if (await copyText(abc)) toast(t('tune.copied')); });
    $('[data-delsetting]', sec).addEventListener('click', async () => {
      const last = settings.length === 1;
      if (!confirm(last ? t('tune.confirmDeleteLast') : t('tune.confirmDeleteSetting'))) return;
      await model.deleteSetting(s.setting_id);
      if (last) render(); else refresh();
    });
  }

  // ------------------------------------------------ titles & type
  $('#manage-toggle').addEventListener('click', () => toggleManage($('#manage').hidden));
  $('#tune-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const id = tune.tune_id;
    try {
      const alias = f.alias.value.trim();
      if (alias && !(await model.addAlias(id, alias))) { f.alias.select(); return; } // already one of its titles
      if (f.name.value.trim() !== tune.name) await model.renameTune(id, f.name.value);
      if (f.type.value !== tune.type) await model.setTuneType(id, f.type.value);
      if (f.composer.value.trim() !== (composer?.name || '')) await model.setTuneComposer(id, f.composer.value);
      await render();
      toast(t('tune.saved'));
    } catch (err) { toast(tErr(err)); }
  });
  for (const b of $$('[data-promote]', main)) b.addEventListener('click', async () => { await model.promoteAlias(tune.tune_id, b.dataset.promote); refresh(); });
  for (const b of $$('[data-unalias]', main)) b.addEventListener('click', async () => { await model.removeAlias(tune.tune_id, b.dataset.unalias); refresh(); });

  // ------------------------------------------------ merge & delete
  const picker = tunePicker({
    placeholder: t('tune.mergeTarget'),
    exclude: tune.tune_id,
    onPick: async (targetId) => {
      const target = model.getTune(targetId);
      if (!target || !confirm(t('tune.mergeConfirm', { from: tune.name, fromId: tune.tune_id, to: target.name, toId: target.tune_id }))) return;
      try {
        await model.mergeTunes(tune.tune_id, target.tune_id);
        navigate(`tunes/${target.tune_id}`);
      } catch (err) { toast(tErr(err)); }
    },
  });
  $('#merge-row').appendChild(picker);
  $('#del-tune').addEventListener('click', async () => {
    if (!confirm(t('tune.confirmDeleteTune'))) return;
    await model.deleteTune(tune.tune_id);
    render();
  });

  // ------------------------------------------------ comments
  $('#comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const c = await model.addComment(tune.tune_id, e.target.setting.value || null, e.target.text.value);
    if (c) {
      history.replaceState(null, '', `${location.pathname}#comment${c.comment_id}`);
      render();
    }
  });
  for (const art of $$('.comment', main)) {
    const id = Number(art.dataset.cid);
    $('[data-cdel]', art).addEventListener('click', async () => {
      if (!confirm(t('comments.confirmDelete'))) return;
      await model.deleteComment(id);
      refresh();
    });
    $('[data-cedit]', art).addEventListener('click', () => {
      const c = model.S.comments.get(id);
      const box = $('.c-text', art);
      box.innerHTML = html`<textarea rows="4">${c.text}</textarea>
        <div class="actions"><button type="button" class="btn small primary" data-save>${t('common.save')}</button>
        <button type="button" class="btn small" data-cancel>${t('common.cancel')}</button></div>`.toString();
      $('textarea', box).focus();
      $('[data-cancel]', box).addEventListener('click', refresh);
      $('[data-save]', box).addEventListener('click', async () => { await model.editComment(id, $('textarea', box).value); refresh(); });
    });
  }

  return () => { stopPlayAlong(); stuck.disconnect(); window.removeEventListener('beforeprint', printScores); players.forEach((p) => p.destroy()); };
}

/** ABC text in the colours of the editor, with the range [ms, me) marked as playing. */
const abcHtml = (abc, ms, me) => highlightHtml(abc, ms, me).slice(0, -1);

/** Brings the note being played back on screen, between the header and the player's bar, when it leaves it (as in Cadence). */
function keepInView(el, sec) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
  const bottom = window.innerHeight - ($('.sheet-bar', sec)?.offsetHeight || 0);
  if (r.top >= top && r.bottom <= bottom) return;
  window.scrollBy({ top: r.top + r.height / 2 - (top + bottom) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function gone(main, tune, { setTitle, render }) {
  setTitle(t('gone.title'));
  setNoIndex(true);
  main.innerHTML = html`
    <p class="big-status">410</p>
    <h1>${t('gone.title')}</h1>
    <p>${t('gone.text', { id: tune.tune_id, date: shortDate(tune.status_date, getLang()) })}</p>
    <div class="actions">
      <a class="btn" href="tunes">${t('nav.tunes')}</a>
      <button type="button" class="btn edit-only" id="restore">${t('gone.restore')}</button>
    </div>`.toString();
  $('#restore').addEventListener('click', async () => { await model.restoreTune(tune.tune_id); render(); });
}
