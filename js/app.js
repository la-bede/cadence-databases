// cadence-databases — AGPL-3.0-or-later
// Application shell: client-side router, navigation, footer, theme & language.

import * as model from './model.js';
import { t, tErr, getLang, setLang, LANGS } from './i18n.js';
import { html, $, toast, shortDate, copyText } from './util.js';
import { BASE_PATH, url } from './paths.js';
import { chosenBase, chooseBase, loadPublished, hasUnpublished, publish, publishedIndexUrl, newerPublished, markPublished, REPO, publishRepo, publishesLabede, canPublish } from './public-data.js';
import { downloadBackup } from './components.js';

export { url };

export const THEMES = ['default', 'cadence-light', 'cadence-dark', 'cadence-green'];

const routes = [
  ['', () => import('./views/home.js')],
  ['tunes', () => import('./views/tunes.js')],
  ['tunes/new', () => import('./views/setting-form.js')],
  ['tunes/composers', () => import('./views/composers.js')],
  ['tunes/composers/:cid', () => import('./views/composer.js')],
  ['tunes/:id', () => import('./views/tune.js')],
  ['tunes/:id/recordings', () => import('./views/tune-recordings.js')],
  ['tunes/:id/settings/new', () => import('./views/setting-form.js')],
  ['tunes/:id/settings/:sid/edit', () => import('./views/setting-form.js')],
  ['recordings', () => import('./views/recordings.js')],
  ['recordings/new', () => import('./views/recording-edit.js')],
  ['recordings/artists', () => import('./views/artists.js')],
  ['recordings/artists/:aid', () => import('./views/artist.js')],
  ['recordings/:rid', () => import('./views/recording.js')],
  ['recordings/:rid/edit', () => import('./views/recording-edit.js')],
  ['synthese', () => import('./views/summary.js')],
  ['import', () => import('./views/import-abc.js')],
  ['import/albums', () => import('./views/import-albums.js')],
  ['export', () => import('./views/export.js')],
  ['modifications', () => import('./views/changes.js')],
  ['preferences', () => import('./views/preferences.js')],
  ['confidentialite', () => import('./views/privacy.js')],
  ['spotify-callback', () => import('./views/spotify-callback.js')],
].map(([pattern, load]) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (m, k) => { keys.push(k); return '(\\d+)'; }) + '/?$');
  return { pattern, re, keys, load };
});

// Pages that change the base: Base La Bède (read-only) shows a notice instead.
const EDIT_ROUTES = new Set(['tunes/new', 'tunes/:id/settings/new', 'tunes/:id/settings/:sid/edit', 'recordings/new', 'recordings/:rid/edit', 'import', 'import/albums', 'modifications', 'preferences']);

let cleanup = null;
let renderSeq = 0;
/** Date of the Base La Bède publication shown (read-only view). */
let publishedAt = null;

/** Shows the other base: the whole page is reloaded on it. */
export function switchBase(base) {
  chooseBase(base);
  location.reload();
}

export function currentPath() {
  let p = decodeURI(location.pathname);
  if (p.startsWith(BASE_PATH)) p = p.slice(BASE_PATH.length);
  else if (p + '/' === BASE_PATH) p = '';
  return p.replace(/\/+$/, '');
}


export function navigate(path, { replace = false } = {}) {
  const target = url(path);
  if (replace) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  render();
}

export function setTitle(title) {
  document.title = title ? `${title} — cadence-databases` : 'cadence-databases';
}

export function setNoIndex(on) {
  let m = document.querySelector('meta[name="robots"]');
  if (on) {
    if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.appendChild(m); }
    m.content = 'noindex';
  } else if (m) m.remove();
}

export function setCanonical(path) {
  let l = document.querySelector('link[rel="canonical"]');
  if (path === null) { if (l) l.remove(); return; }
  if (!l) { l = document.createElement('link'); l.rel = 'canonical'; document.head.appendChild(l); }
  l.href = new URL(url(path), location.origin).href;
}

export function applyTheme(name) {
  if (!THEMES.includes(name)) name = 'default';
  document.documentElement.dataset.theme = name;
  localStorage.setItem('cdb.theme', name);
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && bg) meta.content = bg;
}

export const getTheme = () => document.documentElement.dataset.theme || 'default';

function renderNav(path) {
  const items = [
    ['tunes', 'nav.tunes'],
    ['tunes/new', 'nav.add'],
    ['recordings', 'nav.recordings'],
    ['synthese', 'nav.summary'],
    ['import', 'nav.import'],
    ['export', model.readOnly() ? 'nav.data' : 'nav.export'],
    ['preferences', 'nav.prefs'],
  ].filter(([p]) => !model.readOnly() || !EDIT_ROUTES.has(p));
  const nav = $('#nav');
  nav.innerHTML = html`${items.map(([p, k]) => {
    const active = path === p || (p === 'tunes' && /^tunes\/(\d|composers)/.test(path)) || (p === 'recordings' && path.startsWith('recordings')) || (p === 'import' && path.startsWith('import/'));
    return html`<a href="${p}" class="${active ? 'active' : ''}">${t(k)}</a>`;
  })}`;
  nav.classList.remove('open');
  $('.menu-toggle').setAttribute('aria-expanded', 'false');
  $('.menu-toggle').setAttribute('aria-label', t('nav.menu'));
}

function renderFooter() {
  const f = $('#footer');
  f.innerHTML = html`<div class="wrap">
    <span>${t(model.readOnly() ? 'footer.labede' : 'footer.local')}</span>
    <a href="confidentialite">${t('footer.privacy')}</a>
    <a href="https://www.gnu.org/licenses/agpl-3.0.html" rel="license noopener" target="_blank">${t('footer.license')}</a>
    <span class="footer-right">
      <select id="f-base" aria-label="${t('base.choose')}">
        <option value="local" ${model.readOnly() ? '' : 'selected'}>${t('base.local')}</option>
        <option value="labede" ${model.readOnly() ? 'selected' : ''}>${t('base.labede')}</option>
      </select>
      <select id="f-lang" aria-label="${t('prefs.lang')}">
        ${LANGS.map((l) => html`<option value="${l}" ${l === getLang() ? 'selected' : ''}>${l === 'fr' ? 'Français' : 'English'}</option>`)}
      </select>
      <select id="f-theme" aria-label="${t('prefs.theme')}">
        ${THEMES.map((th) => html`<option value="${th}" ${th === getTheme() ? 'selected' : ''}>${t('theme.' + th)}</option>`)}
      </select>
    </span>
  </div>`;
  $('#f-base').onchange = (e) => switchBase(e.target.value);
  $('#f-lang').onchange = (e) => { setLang(e.target.value); render(); };
  $('#f-theme').onchange = (e) => { applyTheme(e.target.value); render(); };
}

export async function render() {
  const seq = ++renderSeq;
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  const path = currentPath();
  renderNav(path);
  renderFooter();
  void renderBanner();
  setNoIndex(false);
  setCanonical(null);
  document.body.classList.remove('print-one');
  const main = $('#main');
  main.classList.remove('wide');
  let match = null;
  let params = {};
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) {
      match = r;
      r.keys.forEach((k, i) => { params[k] = Number(m[i + 1]); });
      break;
    }
  }
  try {
    const mod = !match ? await import('./views/not-found.js')
      : model.readOnly() && EDIT_ROUTES.has(match.pattern) ? { default: readOnlyNotice } : await match.load();
    if (seq !== renderSeq) return;
    main.innerHTML = '';
    const ret = await mod.default(main, params, { navigate, render, setTitle, path });
    if (seq !== renderSeq) return;
    if (typeof ret === 'function') cleanup = ret;
  } catch (e) {
    console.error(e);
    main.innerHTML = html`<h1>Erreur</h1><pre class="abc-text">${String(e?.stack || e)}</pre>`.toString();
  }
  scrollToHash(true);
}

/** The line under the header: which base is shown, and what is not published yet. */
/** The published base in the messages: « la Base La Bède », or « la base du dépôt owner/name » (name, Name). */
export function pubVars(extra = {}) {
  const name = !publishRepo() || publishesLabede() ? t('pub.nameLabede') : t('pub.nameRepo', { repo: publishRepo() });
  return { name, Name: name[0].toUpperCase() + name.slice(1), repo: publishRepo(), ...extra };
}

export async function renderBanner() {
  const el = $('#base-banner');
  let newer = null;
  if (model.readOnly()) {
    el.innerHTML = html`<span>${t('base.labedeBanner', { date: publishedAt ? shortDate(publishedAt, getLang()) : '—' })}</span>
      <button type="button" class="linkbtn" data-copy-index title="${publishedIndexUrl()}">${t('base.copyIndex')}</button>
      <button type="button" class="linkbtn" data-base="local">${t('base.toLocal')}</button>`.toString();
  } else if (canPublish() && (newer = await newerPublished())) {
    // published from another device since this one last published or loaded Base La Bède
    const when = pubVars({ date: shortDate(newer.exported, getLang()), time: String(newer.exported).slice(11, 16) });
    const empty = !model.S.tunes.size && !model.S.recordings.size;
    el.innerHTML = !empty && await hasUnpublished()
      ? html`<span>${t('base.newerAndLocal', when)}</span> <a href="modifications">${t('base.seeDiff')}</a> <button type="button" class="linkbtn" data-replace>${t('base.replace')}</button>`.toString()
      : html`<span>${t('base.newer', when)}</span> <button type="button" class="linkbtn" data-update>${t('base.update')}</button>`.toString();
  } else if (canPublish() && await hasUnpublished()) {
    el.innerHTML = html`<span>${t('base.unpublished')}</span> <a href="modifications">${t('chg.see')}</a> <button type="button" class="linkbtn" data-publish>${t('pub.button')}</button>`.toString();
  } else {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.querySelector('[data-publish]')?.addEventListener('click', (e) => publishFrom(e.target, el.querySelector('span')));
  // nothing to lose: Ma base is what was last published here, the update needs no confirmation
  el.querySelector('[data-update]')?.addEventListener('click', (e) => updateFromPublished(newer, e.target, el.querySelector('span'), false));
  el.querySelector('[data-replace]')?.addEventListener('click', (e) => {
    if (confirm(t('base.replaceConfirm', pubVars()))) updateFromPublished(newer, e.target, el.querySelector('span'), true);
  });
  el.querySelector('[data-base]')?.addEventListener('click', (e) => switchBase(e.target.dataset.base));
  el.querySelector('[data-copy-index]')?.addEventListener('click', async () => { if (await copyText(publishedIndexUrl())) toast(t('exp.linkCopied')); });
}

/** Ma base becomes the published base `b` (after a backup of it, when it holds unpublished changes). */
async function updateFromPublished(b, button, status, backup) {
  button.disabled = true;
  try {
    if (backup) downloadBackup();
    await model.restoreBackup(b);
    await markPublished(b);
    await render();
    toast(t('base.updated'));
  } catch (err) {
    status.textContent = tErr(err);
    status.classList.add('error');
    button.disabled = false;
  }
}

/**
 * « Publier »: publishes Ma base once confirmed, whatever the page. The progress, then the error if any,
 * are written in `status`; the page is shown again afterwards.
 */
export async function publishFrom(button, status) {
  if (!confirm(t('pub.confirm', pubVars()))) return;
  button.disabled = true;
  status.classList.remove('error');
  status.textContent = t('pub.running');
  try {
    const r = await publish();
    if (r.conflict) {
      // published from another device meanwhile: publishing from here would erase it
      status.textContent = t('pub.blocked', pubVars({ date: shortDate(r.publishedAt, getLang()), time: String(r.publishedAt).slice(11, 16) }));
      status.classList.add('error');
      void renderBanner();
      return;
    }
    await render();
    toast(r.unchanged ? t('pub.unchanged') : t('pub.done', pubVars()));
  } catch (err) {
    status.textContent = tErr(err);
    status.classList.add('error');
    button.disabled = false;
  }
}

/** In Base La Bède, in place of a page that changes the base. */
function readOnlyNotice(main, params, { setTitle }) {
  setTitle(t('base.readOnlyTitle'));
  main.innerHTML = html`<h1>${t('base.readOnlyTitle')}</h1>
    <p>${t('base.readOnlyText')}</p>
    <div class="actions"><button type="button" class="btn primary" id="to-local">${t('base.toLocal')}</button></div>`.toString();
  $('#to-local').addEventListener('click', () => switchBase('local'));
}

/** opening: the page has just been displayed (as opposed to a link inside the page). */
export function scrollToHash(opening = false) {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h) {
    const el = document.getElementById(h);
    // a link to the first setting opens the tune from the top, where its title is
    const first = opening && el && el === document.querySelector('.setting');
    if (el && !first) { el.scrollIntoView({ block: 'start' }); return; }
  }
  window.scrollTo(0, 0);
}

function onClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download') || a.getAttribute('href').startsWith('javascript:')) return;
  const u = new URL(a.href, document.baseURI);
  if (u.origin !== location.origin || !u.pathname.startsWith(BASE_PATH)) return;
  if (/\.(abc|json|csv|zip|html|txt)$/i.test(u.pathname) && !u.pathname.endsWith('index.html')) return;
  e.preventDefault();
  if (u.pathname === location.pathname && u.search === location.search) {
    if (u.hash !== location.hash) {
      history.pushState(null, '', u.pathname + u.search + u.hash);
      scrollToHash();
    } else if (u.hash) scrollToHash(); // already in the address, but the page may have been scrolled since
    return;
  }
  history.pushState(null, '', u.pathname + u.search + u.hash);
  render();
}

async function start() {
  document.documentElement.lang = getLang();
  applyTheme(getTheme());
  const redirect = sessionStorage.getItem('cdb.redirect');
  if (redirect !== null) {
    sessionStorage.removeItem('cdb.redirect');
    history.replaceState(null, '', BASE_PATH + redirect);
  }
  // Ma base (IndexedDB) by default; Base La Bède (published, read-only) when chosen
  if (chosenBase() === 'labede') {
    try {
      const published = await loadPublished();
      model.initPublic(published);
      publishedAt = published.exported;
    } catch (e) {
      toast(tErr(e));
      chooseBase('local');
    }
  }
  if (!model.readOnly()) {
    try {
      await model.init();
    } catch (e) {
      $('#main').textContent = 'IndexedDB indisponible : ' + (e?.message || e);
      return;
    }
  }
  // a device that published before the repository could be chosen: its token is that of Base La Bède
  if (!model.readOnly() && model.S.meta?.github_token && model.S.meta.github_repo === undefined) await model.setMetaValue('github_repo', REPO);
  document.documentElement.classList.toggle('read-only', model.readOnly());
  document.addEventListener('click', onClick);
  window.addEventListener('popstate', render);
  $('.menu-toggle').addEventListener('click', () => {
    const open = $('#nav').classList.toggle('open');
    $('.menu-toggle').setAttribute('aria-expanded', String(open));
  });
  await render();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !model.readOnly()) void renderBanner(); });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register(url('sw.js'), { scope: BASE_PATH }).catch(() => {});
  }
}

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast(String(e.reason?.message || e.reason));
});

start();
