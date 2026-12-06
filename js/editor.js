// cadence-databases — AGPL-3.0-or-later
// Coloured ABC editor (colours after michaeleskin.com/abc): a transparent textarea
// over a highlighted <pre>. Supports a "playing" mark synchronised with playback.

import { esc } from './util.js';

const BAR_RE = /^(?::*\|[|\]:]*|::+)(\d+(?:[,-]\d+)*)?/;

/** Splits ABC text into [class, text] tokens covering the whole input. */
export function tokenize(text) {
  const out = [];
  const push = (cls, s) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last && last[0] === cls) last[1] += s;
    else out.push([cls, s]);
  };
  const lines = String(text ?? '').split('\n');
  let inHeader = true;
  lines.forEach((line, li) => {
    if (li > 0) push('', '\n');
    if (/^\s*$/.test(line)) { push('', line); return; }
    if (/^X:/.test(line)) inHeader = true;
    if (line.startsWith('%')) { push('t-cmt', line); return; }
    const fm = line.match(/^([A-Za-z+]:)(.*)$/);
    if (fm && (inHeader || /^[A-Za-z]:/.test(line))) {
      push('t-field', fm[1]);
      const v = fm[2];
      const ci = v.indexOf('%');
      if (ci >= 0) { push('t-value', v.slice(0, ci)); push('t-cmt', v.slice(ci)); } else push('t-value', v);
      if (fm[1] === 'K:') inHeader = false;
      return;
    }
    inHeader = false;
    let i = 0;
    const n = line.length;
    while (i < n) {
      const c = line[i];
      const rest = line.slice(i);
      if (c === '%') { push('t-cmt', rest); break; }
      if (c === '"') {
        let j = line.indexOf('"', i + 1);
        if (j < 0) j = n - 1;
        push('t-str', line.slice(i, j + 1)); i = j + 1; continue;
      }
      if (c === '!') {
        const j = line.indexOf('!', i + 1);
        if (j > i) { push('t-deco', line.slice(i, j + 1)); i = j + 1; continue; }
      }
      if (c === '{') {
        let j = line.indexOf('}', i + 1);
        if (j < 0) j = n - 1;
        push('t-grace', line.slice(i, j + 1)); i = j + 1; continue;
      }
      if (c === '[') {
        let m = rest.match(/^\[[A-Za-z]:[^\]]*\]?/);
        if (m) { push('t-inline', m[0]); i += m[0].length; continue; }
        m = rest.match(/^\[\d+(?:[,-]\d+)*/);
        if (m) { push('t-bar', m[0]); i += m[0].length; continue; }
        m = rest.match(/^\[\|[|:\]]*/);
        if (m) { push('t-bar', m[0]); i += m[0].length; continue; }
      }
      if (c === '|' || (c === ':' && (line[i + 1] === '|' || line[i + 1] === ':'))) {
        const m = rest.match(BAR_RE);
        if (m) { push('t-bar', m[0]); i += m[0].length; continue; }
      }
      if (c === '(' && /\d/.test(line[i + 1] || '')) {
        const m = rest.match(/^\(\d(?::\d*){0,2}/);
        push('t-num', m[0]); i += m[0].length; continue;
      }
      if (/[\d/<>]/.test(c)) {
        const m = rest.match(/^[\d/]+|^[<>]+/);
        push('t-num', m[0]); i += m[0].length; continue;
      }
      push('', c);
      i++;
    }
  });
  return out;
}

/** Renders tokens as HTML, wrapping the [ms, me) range in <mark class="play">. */
export function highlightHtml(text, ms = -1, me = -1) {
  let pos = 0;
  let out = '';
  for (const [cls, s] of tokenize(text)) {
    const start = pos;
    const end = pos + s.length;
    pos = end;
    const wrap = (str) => (cls ? `<span class="${cls}">${esc(str)}</span>` : esc(str));
    if (ms < 0 || me <= start || ms >= end) { out += wrap(s); continue; }
    const a = Math.max(ms, start) - start;
    const b = Math.min(me, end) - start;
    out += wrap(s.slice(0, a)) + `<mark class="play">${wrap(s.slice(a, b))}</mark>` + wrap(s.slice(b));
  }
  return out + '\n';
}

/**
 * Builds the editor inside `container`.
 * Returns { textarea, get value(), set value(v), mark(start, end), select(start, end) }.
 */
export function createEditor(container, { value = '', onInput, label = 'ABC' } = {}) {
  container.classList.add('abc-editor');
  container.innerHTML = '<pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea>';
  const pre = container.querySelector('pre');
  const ta = container.querySelector('textarea');
  ta.setAttribute('aria-label', label);
  ta.value = value;
  let markRange = [-1, -1];

  const paint = () => { pre.innerHTML = highlightHtml(ta.value, markRange[0], markRange[1]); };
  const fit = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.max(ta.scrollHeight + 2, 220) + 'px';
  };
  ta.addEventListener('input', () => {
    markRange = [-1, -1];
    paint();
    fit();
    if (onInput) onInput(ta.value);
  });
  window.addEventListener('resize', fit);
  paint();
  requestAnimationFrame(fit);

  return {
    textarea: ta,
    get value() { return ta.value; },
    set value(v) { ta.value = v; paint(); fit(); },
    mark(start, end) {
      markRange = [start ?? -1, end ?? -1];
      paint();
      // two columns: the score has its own scrolling, so the page can follow the text.
      // As in Cadence, only when the note leaves the screen.
      const el = matchMedia('(min-width: 1100px)').matches && pre.querySelector('mark.play');
      if (!el) return;
      const r = el.getBoundingClientRect();
      const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
      if (r.top < top || r.bottom > window.innerHeight) window.scrollBy({ top: r.top + r.height / 2 - (top + window.innerHeight) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },
    select(start, end) { ta.focus({ preventScroll: true }); ta.setSelectionRange(start, end); },
    destroy() { window.removeEventListener('resize', fit); },
  };
}
