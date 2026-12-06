// cadence-databases — AGPL-3.0-or-later
// Reusable UI pieces.

import * as model from './model.js';
import { t, getLang } from './i18n.js';
import { html, esc, raw, normalize, download } from './util.js';
import { modeLabel } from './abc.js';

/** Key and source of a tune, to tell homonyms apart ("Rondeau", "Rondeau"…). */
export function tuneHint(tune) {
  const s = model.settingsOf(tune.tune_id)[0];
  const c = model.commentsOf(tune.tune_id)[0]?.text.split('\n')[0].replace(/https?:\/\/\S+/g, '').trim() || '';
  return [s && (modeLabel(s.mode, getLang()) || s.key), c.length > 60 ? c.slice(0, 60) + '…' : c].filter(Boolean).join(' · ');
}

const TOP_TYPES = 8;

/** Links to the list of each type, most used first; the least used are folded. See bindTypeLinks(). */
export function typeLinks() {
  const types = model.typeCounts();
  const link = ({ name, n }) => html`<a href="tunes?type=${encodeURIComponent(name)}">${name} <span class="dim">${n}</span></a> `;
  return html`<h2>${t('home.types')}</h2>
    <p class="type-links">${types.slice(0, TOP_TYPES).map(link)}${types.length > TOP_TYPES
      ? html`<span id="more-types" hidden>${types.slice(TOP_TYPES).map(link)}</span><button type="button" class="linkbtn" id="show-types" aria-expanded="false">${t('home.more')}</button>` : ''}</p>`;
}

export function bindTypeLinks(root) {
  root.querySelector('#show-types')?.addEventListener('click', (e) => {
    const more = root.querySelector('#more-types');
    more.hidden = !more.hidden;
    e.target.textContent = t(more.hidden ? 'home.more' : 'home.less');
    e.target.setAttribute('aria-expanded', String(!more.hidden));
  });
}

/** One album of a list: title, artist, tracks and paired tunes. */
export function recordingLine(r) {
  const a = model.getArtist(r.artist_id);
  return html`<li><a href="recordings/${r.record_id}">${r.title}</a>
    <span class="meta">${t('rec.by')} <a href="recordings/artists/${a?.artist_id}">${a?.name || '?'}</a></span>
    <span class="meta">${t('rec.tracks', { n: r.tracks.length })} · ${t('rec.linked', model.linkStats(r))}</span></li>`;
}

export function tuneLine(tune, { showAliases = true, homonyms = null, extra = '' } = {}) {
  const aka = tune.aliases.map((a) => a.alias);
  return html`<li>
    <a href="tunes/${tune.tune_id}">${tune.name}</a>
    <span class="meta">${tune.type} · #${tune.tune_id}${extra ? ` · ${extra}` : ''}${homonyms?.has(normalize(tune.name)) ? ` · ${tuneHint(tune)}` : ''}</span>
    ${showAliases && aka.length ? html`<span class="aka">${aka.join(' · ')}</span>` : ''}
  </li>`;
}

export function typeOptions(selected, { withNew = false } = {}) {
  return html`${model.typeList().map((ty) => html`<option value="${ty.name}" ${ty.name === selected ? 'selected' : ''}>${ty.name}</option>`)}
    ${withNew ? html`<option value="__new__">${t('form.newType')}</option>` : ''}`;
}

/** Resolves "12", "#12" or an exact title/alias to a tune id. */
export function resolveTuneInput(v) {
  const s = String(v || '').trim();
  const m = s.match(/^#?(\d+)$/) || s.match(/\(#(\d+)\)\s*$/);
  if (m) {
    const tu = model.getTune(m[1]);
    return tu && tu.status === 'active' ? tu.tune_id : null;
  }
  const found = model.findTunesByTitle(s);
  return found.length === 1 ? found[0].tune_id : null;
}

/**
 * Autocomplete input for choosing a tune. onPick(tuneId) is called on selection.
 * Returns the wrapper element.
 */
export function tunePicker({ placeholder = '', initial = '', onPick, exclude = null }) {
  const wrap = document.createElement('div');
  wrap.className = 'ac';
  wrap.innerHTML = html`<input type="search" placeholder="${placeholder}" value="${initial}" autocomplete="off" role="combobox" aria-expanded="false"><ul class="ac-list" role="listbox" hidden></ul>`.toString();
  const input = wrap.querySelector('input');
  const list = wrap.querySelector('ul');
  let items = [];
  let sel = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); sel = -1; };
  const pick = (id) => { close(); if (onPick) onPick(id); };
  const show = () => {
    const q = input.value.trim();
    if (!q) { close(); return; }
    const byId = q.match(/^#?(\d+)$/) ? model.getTune(q.replace('#', '')) : null;
    items = model.searchTunes(q).filter((tu) => tu.tune_id !== exclude).slice(0, 12);
    if (byId && byId.status === 'active' && byId.tune_id !== exclude && !items.includes(byId)) items.unshift(byId);
    const same = model.homonyms();
    list.innerHTML = items.map((tu, i) => `<li role="option" data-i="${i}">${esc(tu.name)} <span class="dim">#${tu.tune_id} · ${esc(tu.type)}${same.has(normalize(tu.name)) ? ' · ' + esc(tuneHint(tu)) : ''}</span></li>`).join('');
    list.hidden = !items.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
    sel = -1;
  };
  input.addEventListener('input', show);
  input.addEventListener('keydown', (e) => {
    if (list.hidden) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const id = resolveTuneInput(input.value);
        if (id) pick(id);
      }
      return;
    }
    const lis = [...list.children];
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, lis.length - 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); }
    else if (e.key === 'Enter') { e.preventDefault(); if (sel >= 0) pick(items[sel].tune_id); else if (items.length === 1) pick(items[0].tune_id); }
    else if (e.key === 'Escape') close();
    lis.forEach((li, i) => li.setAttribute('aria-selected', String(i === sel)));
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (li) { e.preventDefault(); pick(items[Number(li.dataset.i)].tune_id); }
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  wrap.input = input;
  return wrap;
}

export function downloadBackup() {
  download(`cadence-databases-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(model.backupObject(), null, 1), 'application/json;charset=utf-8');
}

/** Escaped multi-line text → HTML, with clickable links. */
export function textToHtml(s) {
  return raw(String(s ?? '').split(/(https?:\/\/[^\s<>"]+)/).map((p, i) => (i % 2 ? `<a href="${esc(p)}" target="_blank" rel="noopener">${esc(p)}</a>` : esc(p))).join(''));
}
