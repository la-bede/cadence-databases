// cadence-databases — AGPL-3.0-or-later
// Coloured ABC editor: a transparent textarea over a highlighted <pre>. Supports a "playing"
// mark synchronised with playback. The colours and the rules are those of the ABC Transcription
// Tools (github.com/seisiuneer/abc-transcription-tools, CodeMirror mode "abc-plus" in app.js,
// classes .cm-abc-* in app.css): see css/editor.css.

import { esc } from './util.js';

// ---------- token rules of the "abc-plus" mode, unchanged
const NOTE_RE = /^(?:\^{1,2}|_{1,2}|=)?[A-Ga-g](?:[,']+)?(?:\d+(?:\/\d+)?|\/\d+|\/\/|\/)?/;
const REST_RE = /^[zx](?:\d+\/?\d*|\/\d+|\/)?/i;
const TUPLET_RE = /^\(\d+/;
const DECO_RE = /^(?:!(?:[^!\n]+)!|\+(?:[^+\n]+)\+)/;
const FONT_RE = /^\s*%%(?:gchordfont|partsfont|tripletfont|vocalfont|textfont|annotationfont|historyfont|infofont|measurefont|repeatfont|wordsfont|composerfont|titlefont|subtitlefont|tempofont|voicefont|headerfont|tablabelfont|tabnumberfont|tabgracefont|barlabelfont|barnumberfont|barnumfont)\b.*$/i;
/** The tool's own %directives (%add_link_to_thesession, %swing…). */
const EXTENDED = new RegExp(`^%(?:${[
  'pdfquality pdf_between_tune_space pdfname pdffont addtitle addsubtitle urladdtitle urladdsubtitle',
  'titlefontsize subtitlefontsize titlelinespacing subtitlelinespacing addtoc addsortedtoc addlinkbacktotoc',
  'tocheader toctopoffset toctitleoffset toctitlefontsize tocfontsize toclinespacing addindex addsortedindex',
  'addlinkbacktoindex indexheader indextopoffset indextitleoffset indextitlefontsize indexfontsize',
  'indexlinespacing no_toc_or_index_links toc_no_page_numbers index_no_page_numbers firstpagenumber',
  'pagenumberhoffset pagenumbervoffset pageheader pagefooter headerfooterfontsize headervoffset footervoffset',
  'urlpageheader urlpagefooter textincipitsfontsize textincipitslinespacing add_all_links_to_thesession',
  'add_all_playback_links add_all_playback_volumes playback_links_are_complete_tunebook add_all_fonts',
  'swing_all_hornpipes noswing_all_hornpipes no_edit_allowed links_open_in_editor qrcode caption_for_qrcode',
  'abcjs_soundfont soundfont hyperlink add_link_to_thesession add_playback_link swing swing_offset noswing',
  'bodhran_tuning bodhran_pitch banjo_style grace_duration_ms roll_2_params roll_3_params',
  'use_original_abcjs_roll_solution abcjs_release_decay_time use_custom_gm_sounds disable_play_highlight',
  'play_highlight_v1_only irish_rolls_on irish_rolls_off voice_tuning_cents tab_first_voice_only',
  'tab_first_voice_exclude reverb ornament_divider ornament_offset tremolo_divider play_flatten_parts',
  'allow_lowercase_chords hide_first_title_on_play hide_vskip_on_play hide_information_labels hide_rhythm_tag',
  'hide_composer_tag hide_part_tags hide_player_part_tags hide_dynamics hide_cautionary_ks left_justify_titles',
  'no_title_reverser whistle_tab_key whistle_tab_octave recorder_tab_key recorder_tab_octave enable_hyperlinks',
  'disable_hyperlinks play_alternate_chords force_power_chords custom_instrument_volume_scale',
  'custom_instrument_[1-8]_volume_scale custom_instrument_fade custom_instrument_[1-8]_fade abcjs_render_params',
  'tocleftoffset tocrightoffset indexleftoffset indexrightoffset pdf_notation_width pdf_left_margin',
  'toc_index_backlink_vpos pdf_notation_percent_width tablature_only',
].join(' ').split(' ').join('|')})\\b.*`, 'i');

/** Class of each style of the mode (abc-bar → t-bar…). */
const CLS = {
  'abc-bar': 't-bar', 'abc-ending': 't-ending', 'abc-header-tag': 't-tag', 'abc-header-val': 't-hval',
  'abc-header-title': 't-title', 'abc-note': 't-note', 'abc-string': 't-str', 'abc-builtin': 't-builtin',
  'abc-qualifier': 't-qual', 'abc-number': 't-num', 'abc-operator': 't-op', 'abc-comment': 't-cmt',
  'abc-meta': 't-meta', 'abc-font-directive': 't-font', 'abc-note-prefix': 't-prefix',
  'abc-extended-directive': 't-ext', 'abc-abccss': 't-css',
};

/** Splits ABC text into [class, text] tokens covering the whole input, as the mode cuts each line. */
export function tokenize(text) {
  const out = [];
  const push = (cls, s) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last && last[0] === cls) last[1] += s;
    else out.push([cls, s]);
  };
  const state = { inCss: false, wantEndingDigits: false, inHeaderVal: false, inTitleVal: false };
  String(text ?? '').split('\n').forEach((line, li) => {
    if (li > 0) push('', '\n');
    // the stream of CodeMirror over one line
    let pos = 0;
    const match = (re) => { const m = line.slice(pos).match(re); if (m) pos += m[0].length; return m; };
    const sol = () => pos === 0;
    const afterBarExpectsDigits = () => { let i = pos; while (i < line.length && /\s/.test(line[i])) i++; return i < line.length && /\d/.test(line[i]); };
    state.wantEndingDigits = false;
    const token = () => {
      if (state.inCss) {
        if (sol() && match(/^\s*%%endcss\b.*$/i)) { state.inCss = false; return 'abc-meta'; }
        pos = line.length; return 'abc-abccss';
      }
      if (sol()) {
        if (match(/^\s*%%begincss\b.*$/i)) { state.inCss = true; return 'abc-meta'; }
        if (match(FONT_RE)) return 'abc-font-directive';
        if (match(/^\s*%%[A-Za-z].*$/)) return 'abc-meta';
      }
      if (sol() && match(EXTENDED)) return 'abc-extended-directive';
      if (line[pos] === '%') { pos = line.length; return 'abc-comment'; }
      if (match(/^\s+/)) return null;
      if (state.inTitleVal) { state.inTitleVal = false; pos = line.length; return 'abc-header-title'; }
      if (state.inHeaderVal) { state.inHeaderVal = false; pos = line.length; return 'abc-header-val'; }
      if (sol() && match(/^\s*T\s*:\s*/)) { state.inTitleVal = true; return 'abc-header-tag'; }
      if (sol() && match(/^\s*(?:[A-Za-z]|[+])\s*:\s*/)) { state.inHeaderVal = true; return 'abc-header-tag'; }
      if (state.wantEndingDigits) {
        match(/^\s*/);
        if (match(/^\d+\b/)) { state.wantEndingDigits = false; return 'abc-ending'; }
        state.wantEndingDigits = false;
      }
      if (match(/^\[[A-Za-z]\s*:[^\]\n]*\]/)) return 'abc-header-tag';
      if (match(/^\[(\d+)\b/)) return 'abc-ending';
      if (match(/^::/)) return 'abc-bar';
      if (match(/^\|\]/)) return 'abc-bar';
      if (match(/^\[\|/)) return 'abc-bar';
      if (match(/^\|:/) || match(/^:\|/) || match(/^\|\|/) || match(/^\|/)) { state.wantEndingDigits = afterBarExpectsDigits(); return 'abc-bar'; }
      if (match(/^"[^"\n]*"/)) return 'abc-string';
      if (match(/^\[(?:\^{1,2}|_{1,2}|=)?[A-Ga-g][^\]\n]*\]/)) return 'abc-builtin';
      if (match(DECO_RE)) return 'abc-qualifier';
      if (match(/^\{[^}\n]*\}/)) return 'abc-meta';
      if (match(TUPLET_RE)) return 'abc-number';
      if (match(REST_RE)) return 'abc-note';
      if (match(/^([.~uvHJjLMOPRSTt]+)(?=(?:\^{1,2}|_{1,2}|=)?[A-Ga-g])/)) return 'abc-note-prefix';
      if (match(NOTE_RE)) return 'abc-note';
      if (match(/^[-()]/)) return 'abc-operator';
      if (match(/^\\$/)) return 'abc-meta';
      pos++;
      return null;
    };
    // a header tag at the end of its line leaves its value pending, as in CodeMirror: it is for this line only
    while (pos < line.length) {
      const start = pos;
      const style = token();
      push(CLS[style] || '', line.slice(start, pos));
    }
    state.inHeaderVal = state.inTitleVal = false;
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
