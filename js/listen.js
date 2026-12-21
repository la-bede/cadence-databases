// cadence-databases — AGPL-3.0-or-later
// « Écouter » : Cadence's tune recognition widget, recognising the tunes of this database only.
//
// The widget is a modified build of Cadence's thesession-embed (vendor/cadence-embed/, see SOURCE.md
// there), served from this same site. With `index=parent` it searches no index of its own: this page
// sends it cadenceIndex(), made from the database in memory, so a tune just added is recognised —
// no file to export. Messages, same origin only, both ways:
//   widget → page  { type: 'cadence-embed-ready' }           → page answers with its theme, then the index
//   page → widget  { type: 'cadence-theme', theme }          the current theme's colours, font, radius
//   page → widget  { type: 'cadence-index', index, hint }   hint: the widget's line at rest
//   widget → page  { type: 'cadence-embed-runs', count }      → the frame grows to show the analyses
import { cadenceIndex } from './export.js';
import { readOnly } from './model.js';
import { getLang, t } from './i18n.js';

const EMBED = 'vendor/cadence-embed/TuneAnalyser/thesession-embed/';

/** The current theme (css/themes.css), as the widget's keys (Cadence's parentIndex.ts HOST_THEME_KEYS;
 *  the Play-along, js/play-along.js, also reads danger, cursor and play). */
export function currentTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  return {
    bg: v('--bg'), surface: v('--surface'), elevated: v('--elevated'), border: v('--border'),
    text: v('--text'), muted: v('--muted'), dim: v('--dim'),
    accent: v('--accent'), accentHover: v('--accent-hover'), accentText: v('--accent-text'),
    highlight: v('--highlight'), success: v('--success'), warn: v('--warn'), danger: v('--danger'),
    // the playback cursor and the notes played, as « Lire » draws them (the Play-along takes them)
    cursor: v('--cursor'), play: v('--score-play'),
    font: v('--font'), radius: v('--radius'),
    scheme: cs.colorScheme.includes('dark') ? 'dark' : 'light',
  };
}

/** The widget in `container`; returns what removes it. `index`: a fixed index instead of the
 *  database's (tests/listen-widget.html). */
export function mountListen(container, { title = '', index = null } = {}) {
  const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
  const params = new URLSearchParams({ index: 'parent', links: 'same', sources: 'mic,file', theme: dark ? 'dark' : 'light', lang: getLang() === 'fr' ? 'fr' : 'en' });
  const frame = document.createElement('iframe');
  frame.className = 'listen-frame';
  frame.src = `${EMBED}?${params}`;
  frame.title = title;
  frame.allow = 'microphone';
  // Links to tunes leave the frame for this page (links=same → target _top).
  const site = new URL('./', document.baseURI).href;

  const onMessage = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
    const msg = e.data || {};
    if (msg.type === 'cadence-embed-ready') {
      frame.contentWindow.postMessage({ type: 'cadence-theme', theme: currentTheme() }, location.origin);
      frame.contentWindow.postMessage({ type: 'cadence-index', index: index ?? cadenceIndex(site), hint: t(readOnly() ? 'home.listenHintLabede' : 'home.listenHint') }, location.origin);
    } else if (msg.type === 'cadence-embed-runs') {
      frame.classList.toggle('has-runs', msg.count > 0);
    }
  };
  window.addEventListener('message', onMessage);
  container.append(frame);
  return () => { window.removeEventListener('message', onMessage); frame.remove(); };
}
