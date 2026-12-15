// cadence-databases — AGPL-3.0-or-later — /modifications: what Ma base has that is not published yet,
// to check one by one, and to undo when needed
import * as model from '../model.js';
import { t, tErr, getLang } from '../i18n.js';
import { html, $, shortDate, toast } from '../util.js';
import { publicBackup, publishedNow, hasUnpublished, contentHash, canPublish } from '../public-data.js';
import { diffBases } from '../changes.js';
import { planUndo } from '../undo.js';
import { renderBanner, publishFrom } from '../app.js';

// ---------------------------------------------------------------- « Vérifié », kept in this browser
// { key of the change: its content }: a change made again after being checked has to be checked again.
const REVIEWED = 'cdb.reviewed';
const readReviewed = () => { try { return JSON.parse(localStorage.getItem(REVIEWED)) || {}; } catch { return {}; } };
const saveReviewed = (r) => { try { localStorage.setItem(REVIEWED, JSON.stringify(r)); } catch { /* private mode */ } };
function digest(e) {
  let h = 5381;
  for (const c of JSON.stringify([e.status, e.name, e.items])) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

// ---------------------------------------------------------------- display

const item = (i, n, own) => html`<li><span class="chg-label">${t(i.label, i.vars)}</span>${'from' in i
  ? html` <span class="chg-field">${i.from !== '' ? html`<del>${i.from}</del>` : ''}${i.from !== '' && i.to !== '' ? ' → ' : ''}${i.to !== '' ? html`<ins>${i.to}</ins>` : ''}</span>` : ''}
  ${own && i.undo ? html`<button type="button" class="linkbtn" data-undo="${n}" aria-label="${t('chg.undo')} — ${t(i.label, i.vars)}">${t('chg.undo')}</button>` : ''}
  ${i.lines?.length ? html`<pre class="chg-lines">${i.lines.map((l) => (l.op === '+' ? html`<ins>${l.text || ' '}</ins>` : html`<del>${l.text || ' '}</del>`))}</pre>` : ''}</li>`;

/** The button that undoes the whole entry, or nothing when that of its only item does it. */
function whole(e) {
  if (e.undo) return t(e.undo.unmerge ? 'chg.undoMerge' : e.status === 'added' ? 'chg.undoAdded' : 'chg.undoRemoved');
  return e.items.filter((i) => i.undo).length > 1 ? t('chg.undoAll') : '';
}

const entry = (e, canUndo) => html`<article class="chg ${e.status} ${e.reviewed ? 'reviewed' : ''}" data-key="${e.key}">
  <div class="chg-head">
    <h3><span class="badge">${t(`chg.${e.status}`)}</span> ${e.kind ? html`<span class="muted">${t(`chg.kind.${e.kind}`)}</span> ` : ''}${e.link && e.status !== 'removed' ? html`<a href="${e.link}/${e.id}">${e.name}</a>` : e.name}</h3>
    ${canUndo && whole(e) ? html`<button type="button" class="linkbtn" data-undo="all" aria-label="${whole(e)} — ${e.name}">${whole(e)}</button>` : ''}
    <label class="inline"><input type="checkbox" data-reviewed ${e.reviewed ? 'checked' : ''}> ${t('chg.reviewed')}</label>
  </div>
  ${e.items.length ? html`<ul>${e.items.map((i, n) => item(i, n, canUndo && !e.undo))}</ul>` : ''}
</article>`;

export default async function changesPage(main, params, { setTitle }) {
  setTitle(t('chg.title'));
  main.innerHTML = html`<h1>${t('chg.title')}</h1><div id="chg"><p class="muted">${t('common.loading')}</p></div>`.toString();
  const out = $('#chg', main);
  const { github_token: token, published_at: at, published_exported: known } = model.S.meta;
  if (!token && !at) { out.innerHTML = html`<p>${t('pub.never')}</p>`.toString(); return; }
  let published;
  try { published = await publishedNow(); } catch (e) { out.innerHTML = html`<p class="error">${tErr(e)}</p>`.toString(); return; }
  const { base, live } = published;
  const undone = []; // what brings back each undone change, last one at the end: { name, ops }
  let entries = [];

  async function draw() {
    const d = diffBases(base || {}, JSON.parse(JSON.stringify(publicBackup())));
    const sections = [['chg.tunes', d.tunes, 'tunes'], ['chg.recordings', d.recordings, 'recordings'], ['chg.others', d.others, '']].filter(([, list]) => list.length);
    const reviewed = readReviewed();
    entries = sections.flatMap(([title, list, link]) => list.map((e) => {
      e.link = link;
      e.key = `${e.kind || title.slice(4)}:${e.id}`;
      e.reviewed = reviewed[e.key] === digest(e);
      return e;
    }));
    // the published base is not the one this browser knows
    const same = base && base.exported === known;
    const note = base && known && !same ? t(live ? 'chg.elsewhere' : 'chg.maybeOld', { date: shortDate(base.exported, getLang()) }) : '';
    // all undone: only the traces of what was added then deleted remain, the notice can go
    if (!entries.length && same && await hasUnpublished()) await model.setMetaValue('published_hash', await contentHash());
    const last = undone.at(-1);
    out.innerHTML = html`
      ${last ? html`<p class="notice chg-undone" role="status">${t('chg.undone', { name: last.name })} <button type="button" class="linkbtn" id="chg-redo">${t('chg.redo')}</button></p>` : ''}
      <p class="muted">${base ? t('chg.since', { date: shortDate(base.exported, getLang()) }) : t('chg.first')}${base && entries.length ? ' ' + t('chg.intro') : ''}</p>
      ${note ? html`<p class="notice">${note}</p>` : ''}
      ${entries.length
        ? html`<div class="actions">${canPublish() && !(live && base && !same) ? html`<button type="button" class="btn primary" id="chg-publish">${t('pub.button')}</button>` : ''}<span class="muted" id="chg-progress" role="status"></span></div><p id="chg-status" role="status"></p>`
        : html`<p>${t('pub.unchanged')}</p>`}
      ${sections.map(([title, list]) => html`<h2>${t(title)} <span class="dim">${list.length}</span></h2>${list.map((e) => entry(e, !!base))}`)}`.toString();
    progress();
    void renderBanner();
  }

  function progress() {
    const el = $('#chg-progress', out);
    if (el) el.textContent = t('chg.progress', { n: entries.filter((e) => e.reviewed).length, total: entries.length });
  }

  /** Writes, then shows the page again where it was. */
  async function apply(ops) {
    const y = window.scrollY;
    await model.applyOps(ops);
    await draw();
    window.scrollTo(0, y);
  }

  out.addEventListener('change', (ev) => {
    if (!ev.target.matches('[data-reviewed]')) return;
    const art = ev.target.closest('.chg');
    const e = entries.find((x) => x.key === art.dataset.key);
    e.reviewed = ev.target.checked;
    art.classList.toggle('reviewed', e.reviewed);
    saveReviewed(Object.fromEntries(entries.filter((x) => x.reviewed).map((x) => [x.key, digest(x)])));
    progress();
  });

  out.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    try {
      if (b.id === 'chg-publish') { await publishFrom(b, $('#chg-status', out)); return; }
      if (b.id === 'chg-redo') {
        const { ops } = undone.pop();
        await apply(ops);
        return;
      }
      const e = entries.find((x) => x.key === b.closest('.chg')?.dataset.key);
      if (!e) return;
      const undos = b.dataset.undo === 'all' ? (e.undo ? [e.undo] : e.items.map((i) => i.undo).filter(Boolean)) : [e.items[b.dataset.undo].undo];
      const name = e.name || t(`chg.kind.${e.kind}`);
      const { ops, inverse } = planUndo(model.S, base, undos);
      if (e.undo?.remove && !confirm(t('chg.undoAddedConfirm', { name }))) return;
      undone.push({ name, ops: inverse });
      try { await apply(ops); } catch (err) { undone.pop(); throw err; }
    } catch (err) { toast(tErr(err)); }
  });

  await draw();
}
