// cadence-databases — AGPL-3.0-or-later
// Sheet music rendering and audio playback with abcjs. At rest, a play button alone, as on
// thesession.org; while playing: pause, position, tempo, repeat, and a cursor following the music.

/* global ABCJS */
import { t } from './i18n.js';
import { html, toast } from './util.js';
import { defaultTempo } from './model.js';
import { followAudio, cueAt } from './timing.js';

const players = new Set();

const ICONS = {
  play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h3.6v12H3zM9.4 2H13v12H9.4z"/></svg>',
};

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Hides T: and R: (already shown by the page) without moving any character position. */
const withoutTitle = (abc) => {
  const k = abc.search(/^K:/m);
  return k < 0 ? abc : abc.slice(0, k).replace(/^[TR]:/gm, '%:') + abc.slice(k);
};

/** Same proportions as thesession.org: 700 units shown on 832 px at most (see .score in base.css). */
const FORMAT = { gchordfont: 'Helvetica 12', annotationfont: 'Helvetica 10', textfont: '"Times New Roman" 12', partsfont: '"Times New Roman" 12', composerfont: '"Times New Roman" 12' };

/**
 * Same gap between staves as thesession.org, which draws one image per staff: the height of the
 * music plus a fixed margin, without the minimum distance abcjs imposes by default. abcjs ignores
 * these in its `format` option, and directives in the ABC would move the character positions.
 */
const tightStaves = (tune) => { Object.assign(tune.formatting, { staffsep: 0, stafftopmargin: 11, musicspace: 0 }); };

/** Size of the texts written above the staff ("^…"), as the chords; the others keep annotationfont. */
const ABOVE_SIZE = 12;

/**
 * abcjs has one font for all the annotations. While it engraves, it reads the position of each one,
 * then the font: the font given is the one for that position. Returns the function that puts the
 * plain values back, once the score is drawn.
 */
function sizeByPosition(tune) {
  const plain = (obj, key, value) => Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
  const undo = [];
  let above = false;
  let font = tune.formatting.annotationfont;
  Object.defineProperty(tune.formatting, 'annotationfont', {
    get: () => (above ? { ...font, size: ABOVE_SIZE } : font),
    set: (f) => { font = f; },
    enumerable: true,
    configurable: true,
  });
  undo.push(() => plain(tune.formatting, 'annotationfont', font));
  for (const line of tune.lines) for (const staff of line.staff || []) for (const el of staff.voices.flat()) {
    for (const c of el.chord || []) {
      const position = c.position;
      Object.defineProperty(c, 'position', { get: () => { above = position === 'above'; return position; }, enumerable: true, configurable: true });
      undo.push(() => plain(c, 'position', position));
    }
  }
  return () => undo.forEach((f) => f());
}

/** How far the texts come closer to the staff, at most, and the room left between them and the notes (units of the score). */
const CLOSER = { above: 6.5, below: 3.5 };
const TEXT_ROOM = 3;
/** Usual distance between the staff and the chords, once closer. */
const CHORD_GAP = 13.6;

/**
 * abcjs 6 keeps the chords and the texts further from the staff than thesession.org (abcjs 5).
 * On each staff, those above come down together, and those below come up, unless a note is in the way.
 * The gap between the staves does not change.
 * abcjs also raises all the chords of a staff above its segno or coda: there, the chords keep their
 * usual height, and the sign goes above the chord it stands on.
 */
function bringTextsCloser(tune) {
  const extent = (e) => { const { x, y, width, height } = e.getBBox(); return { left: x, right: x + width, top: y, bottom: y + height, height }; };
  for (const line of tune.lines) for (const [n, staff] of (line.staff || []).entries()) {
    const texts = staff.voices.flat().flatMap((el) => el.abselem?.children || [])
      .filter((c) => (c.type === 'chord' || c.type === 'text') && CLOSER[c.position] && c.graphelem?.getBBox);
    const wrapper = texts[0]?.graphelem.closest('.abcjs-staff-wrapper');
    if (!wrapper) continue;
    const own = new Set(texts.map((c) => c.graphelem));
    const signs = [...wrapper.querySelectorAll('[data-name="scripts.segno"], [data-name="scripts.coda"]')];
    const staffLines = wrapper.querySelectorAll('.abcjs-staff')[n];
    const ink = [...wrapper.querySelectorAll('path, text')]
      .filter((e) => !own.has(e) && !signs.includes(e) && !e.closest('.abcjs-staff, .abcjs-ending, .abcjs-chord, .abcjs-annotation')).map(extent).filter((b) => b.height > 0);
    const endings = [...wrapper.querySelectorAll('.abcjs-ending')].flatMap((e) => (e.matches('path, text') ? [e] : [...e.querySelectorAll('path, text')]))
      .map((e) => ({ number: e.matches('text'), ...extent(e) }));
    const right = wrapper.ownerSVGElement.viewBox.baseVal.width;
    for (const position of ['above', 'below']) {
      // an empty text, or a score that is not displayed, has no height
      const group = texts.filter((c) => c.position === position).map((c) => ({ chord: c.type === 'chord', el: c.graphelem, dx: 0, dy: 0, ...extent(c.graphelem) })).filter((b) => b.height);
      if (!group.length) continue;
      const move = (b, dx, dy) => { b.dx += dx; b.left += dx; b.right += dx; b.dy += dy; b.top += dy; b.bottom += dy; };
      const meet = (b, c) => b !== c && b.left < c.right && b.right > c.left;
      const sameLine = (b, c) => Math.abs(b.bottom - c.bottom) < b.height / 2;
      if (position === 'above') stackChordsFirst(group, move, meet, sameLine);
      keepInside(group, right, position, endings, move, meet, sameLine);

      let shift = CLOSER[position];
      const raised = position === 'above' && signs.length > 0 && staffLines;
      if (raised) shift = staffLines.getBBox().y - CHORD_GAP - Math.max(...group.map((b) => b.top + b.height * 0.79));
      for (const b of group) {
        const baseline = b.top + b.height * 0.79;
        const capitals = b.top + b.height * 0.17;
        for (const i of ink) {
          if (i.right < b.left || i.left > b.right) continue;
          if (position === 'above' && i.bottom > baseline) shift = Math.min(shift, i.top - baseline - TEXT_ROOM);
          if (position === 'below' && i.top < capitals) shift = Math.min(shift, capitals - i.bottom - TEXT_ROOM);
        }
      }
      shift = Math.max(0, shift);
      for (const b of group) {
        move(b, 0, position === 'above' ? shift : -shift);
        if (b.dx || b.dy) b.el.setAttribute('transform', `translate(${b.dx.toFixed(2)} ${b.dy.toFixed(2)})`);
      }
      if (raised && shift) for (const sign of signs) {
        const s = extent(sign);
        const tops = group.filter((b) => b.left < s.right + 2 && b.right > s.left - 2).map((b) => b.top + b.height * 0.17);
        const up = s.bottom + TEXT_ROOM - Math.min(...tops);
        if (up > 0) sign.setAttribute('transform', `translate(0 ${(-up).toFixed(2)})`);
      }
    }
  }
}

/** A text on the same note as a chord ("x3", "CHANT :") goes above it: the chord stays in line with the others. */
function stackChordsFirst(group, move, meet, sameLine) {
  for (const chord of group.filter((b) => b.chord)) {
    const text = group.find((b) => !b.chord && meet(b, chord) && b.bottom > chord.bottom + 1);
    if (!text) continue;
    const gap = text.bottom - chord.bottom;
    move(chord, 0, gap);
    move(text, 0, -gap);
    if (group.some((b) => [chord, text].some((m) => meet(b, m) && sameLine(b, m)))) { move(chord, 0, -gap); move(text, 0, gap); }
  }
}

/** A text on the last notes or bar of a line is cut by the edge of the score: it moves left, and away from the texts and the 1st/2nd endings it meets there. */
function keepInside(group, right, position, endings, move, meet, sameLine) {
  for (const b of group) {
    const dx = b.right > right ? Math.max(right - b.right, -b.left) : Math.max(0, -b.left);
    if (!dx) continue;
    move(b, dx, 0);
    const away = 1.25 * b.height * (position === 'above' ? -1 : 1); // as abcjs stacks them
    const onEnding = (e) => meet(b, e) && b.top < (e.number ? e.bottom : e.top) && b.bottom > e.top; // its number, or its line
    while (group.some((c) => meet(b, c) && sameLine(b, c)) || endings.some(onEnding)) move(b, 0, away);
  }
}

/**
 * Renders ABC as SVG sheet music. Returns the abcjs visual object.
 * The lines of music are those of the ABC on every screen: a smartphone shows the same score, smaller.
 */
export function renderScore(el, abc, opts = {}) {
  const undo = [];
  const res = ABCJS.renderAbc(el, withoutTitle(abc), {
    staffwidth: 700,
    format: FORMAT,
    afterParsing: (tune) => { tightStaves(tune); undo.push(sizeByPosition(tune)); },
    responsive: 'resize',
    add_classes: true,
    foregroundColor: cssVar('--score') || '#000',
    paddingleft: 0,
    paddingright: 0,
    paddingtop: 0,
    paddingbottom: 4,
    ...opts,
  });
  undo.forEach((f) => f());
  if (res[0]) bringTextsCloser(res[0]);
  return res[0];
}

/** Audio time reaching the ears right now, in seconds (output latency deducted). */
function heardTime(ctx) {
  const ts = ctx.getOutputTimestamp?.();
  const now = ts?.contextTime > 0 ? ts.contextTime + (performance.now() - ts.performanceTime) / 1000 : ctx.currentTime - (ctx.outputLatency || 0);
  return Math.min(now, ctx.currentTime);
}

/** Centres `el` in what scrolls around the score: a parent element, or the page. */
function centre(el, scoreEl) {
  let box = null;
  for (let p = scoreEl.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight) { box = p; break; }
    if (s.position === 'sticky') return; // always on screen, the page cannot move it
  }
  const r = el.getBoundingClientRect();
  if (!r.height) return; // the ABC view is shown instead of the score
  const top = box ? box.getBoundingClientRect().top : document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
  const bar = scoreEl.closest('.setting')?.querySelector('.sheet-bar'); // stays at the bottom of the screen
  const bottom = (box ? top + box.clientHeight : window.innerHeight) - (bar?.offsetHeight || 0);
  const delta = r.top + r.height / 2 - (top + bottom) / 2;
  if (Math.abs(delta) < 1) return;
  (box || window).scrollBy({ top: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Attaches a player to a rendered score.
 * controlsEl: element receiving the controls; scoreEl: element containing the SVG.
 * onEvent(ev | null): called for every played note (ev.startChar/endChar) and with null at the end.
 */
/**
 * segment: a button set beside « Lire » as the other half of one control, the other source of the
 * score (« Jouer avec », js/play-along.js). onPlay: called when the music starts.
 */
export function createPlayer(controlsEl, scoreEl, visualObj, { onEvent, segment, onPlay } = {}) {
  if (!ABCJS.synth.supportsAudio()) {
    controlsEl.textContent = t('player.unsupported');
    if (segment) controlsEl.prepend(segment);
    return { destroy() {}, stop() {} };
  }
  controlsEl.innerHTML = html`<button type="button" class="btn primary play"></button>
    <label class="inline tempo" hidden>${t('tune.tempo')}
      <input type="range" min="20" max="300" step="1">
      <input type="number" min="20" max="400" step="1" aria-label="${t('tune.tempo')} (bpm)">
    </label>
    <label class="inline position" hidden><input type="range" min="0" max="1000" value="0" aria-label="${t('player.position')}"><output>0:00</output></label>
    <label class="inline repeat" hidden><input type="checkbox"> ${t('player.repeat')}</label>`.toString();
  const button = controlsEl.querySelector('.play');
  if (segment) {
    const group = document.createElement('span');
    group.className = 'source-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('player.source'));
    button.replaceWith(group);
    group.append(button, segment);
  }
  const tempoEl = controlsEl.querySelector('.tempo');
  const position = controlsEl.querySelector('.position input');
  const time = controlsEl.querySelector('.position output');
  const repeat = controlsEl.querySelector('.repeat input');
  const range = tempoEl.querySelector('input[type=range]');
  const num = tempoEl.querySelector('input[type=number]');

  /** state: 'rest' (the button alone), 'loading' (the sounds) or 'playing' (with the settings). */
  function display(state) {
    const playing = state === 'playing';
    button.innerHTML = state === 'loading' ? t('common.loading') : `${playing ? ICONS.pause : ICONS.play}${t(playing ? 'player.pause' : 'player.play')}`;
    button.disabled = state === 'loading';
    button.setAttribute('aria-expanded', String(playing));
    controlsEl.classList.toggle('playing', playing); // stays on screen while the page follows the music
    for (const el of controlsEl.querySelectorAll('label')) el.hidden = !playing;
  }
  display('rest');

  // Q: wins; otherwise the default tempo of the preferences, in quarter notes per minute.
  // bpm counts beats (dotted quarter notes in 6/8).
  const baseBpm = Math.round(visualObj.metaText?.tempo ? visualObj.getBpm() : defaultTempo() / (visualObj.getBeatLength() * 4));
  let bpm = baseBpm;
  visualObj.getBpm = () => bpm; // sound and cursor both read the tempo here
  followAudio(visualObj);
  range.min = Math.max(20, Math.round(baseBpm * 0.3));
  range.max = Math.round(baseBpm * 2);
  range.value = num.value = baseBpm;

  let cursor = null;
  let lastEls = [];
  const clearHighlight = () => { lastEls.forEach((e) => e.classList.remove('abcjs-highlight')); lastEls = []; };

  // abcjs moves its cursor with the clock of the page, which drifts from the sound (slow
  // start, busy page, Bluetooth…). Here the cursor is computed from the audio clock.
  let clock = null; // { ctx: audio time when the sound started, at: position in the music } in seconds
  let shown = -1;
  let line = null;

  /** Length of the music, in ms (the tempo changes it). */
  const total = () => visualObj.noteTimings?.at(-1)?.milliseconds || 0;
  let seeking = false; // the user holds the position slider
  function showPosition(ms) {
    if (!total()) return; // the sounds are still being prepared: no timings yet
    const sec = Math.floor(Math.min(ms, total()) / 1000);
    position.value = Math.round((ms / total()) * 1000);
    time.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  }

  function show(ev) {
    if (ev.type !== 'event' || ev.left === null) return;
    clearHighlight();
    for (const set of ev.elements || []) for (const e of set) { e.classList.add('abcjs-highlight'); lastEls.push(e); }
    if (cursor) {
      cursor.setAttribute('x1', ev.left - 2); cursor.setAttribute('x2', ev.left - 2);
      cursor.setAttribute('y1', ev.top); cursor.setAttribute('y2', ev.top + ev.height);
      // as in Cadence: the line being played is centred each time the line changes
      if (ev.top !== line) { line = ev.top; centre(cursor, scoreEl); }
    }
    if (onEvent) onEvent(ev);
  }

  function frame(stamp) {
    if (!clock || !synthControl.isStarted || !synthControl.midiBuffer.getIsRunning()) return;
    const ms = (clock.at + Math.max(0, heardTime(ABCJS.synth.activeAudioContext()) - clock.ctx)) * 1000;
    const i = cueAt(visualObj.noteTimings, ms);
    if (i !== shown && i >= 0) { shown = i; show(visualObj.noteTimings[i]); }
    if (!seeking) showPosition(ms);
    // the timer of abcjs still drives the progress bar and the end of the tune
    const { timer } = synthControl;
    if (timer.startTime && timer.isRunning && Math.abs(stamp - timer.startTime - ms) > 40) timer.startTime = stamp - ms;
    requestAnimationFrame(frame);
  }

  /** Notes when and where the sound starts: play, resume, jump, change of tempo. */
  function hookAudio() {
    const audio = synthControl.midiBuffer;
    if (!audio || audio.hooked) return;
    audio.hooked = true;
    const start = audio._kickOffSound;
    audio._kickOffSound = (sec) => {
      const running = !!clock;
      clock = { ctx: ABCJS.synth.activeAudioContext().currentTime, at: sec || 0 };
      start(sec);
      audio.startTimeSec = clock.ctx - clock.at; // abcjs forgets it after a jump, then resumes elsewhere
      shown = -1;
      line = null;
      if (!running) requestAnimationFrame(frame);
    };
    const stop = audio.stop;
    audio.stop = () => { clock = null; return stop(); };
  }

  const self = {};
  let destroyed = false;
  const cursorControl = {
    beatSubdivisions: 2,
    onStart() {
      display('playing');
      for (const p of players) if (p !== self) p.stop();
      if (onPlay) onPlay();
      const svg = scoreEl.querySelector('svg');
      if (svg && !cursor) {
        cursor = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        cursor.setAttribute('class', 'abcjs-cursor');
        cursor.setAttributeNS(null, 'x1', 0); cursor.setAttributeNS(null, 'y1', 0);
        cursor.setAttributeNS(null, 'x2', 0); cursor.setAttributeNS(null, 'y2', 0);
        svg.appendChild(cursor);
      }
    },
    onFinished() {
      clock = null;
      showPosition(0);
      display('rest');
      clearHighlight();
      if (cursor) { cursor.remove(); cursor = null; }
      if (onEvent) onEvent(null);
    },
  };

  const synthControl = new ABCJS.synth.SynthController();
  synthControl.cursorControl = cursorControl; // without load(), which draws the controls of abcjs: ours are above
  const go = synthControl.go;
  synthControl.go = () => go().then((r) => { hookAudio(); return r; });
  const ready = synthControl.setTune(visualObj, false, {}).catch((e) => console.warn('audio', e));
  // seek in seconds: the audio buffer is a little longer than the music (fade-out)
  synthControl.seek = (pos) => {
    if (!synthControl.timer || !synthControl.midiBuffer) return;
    const sec = (pos * total()) / 1000;
    synthControl.timer.setProgress(sec, 'seconds');
    synthControl.midiBuffer.seek(sec, 'seconds');
    synthControl.percent = pos;
    if (!synthControl.isStarted && cursor) show(visualObj.noteTimings[Math.max(0, cueAt(visualObj.noteTimings, sec * 1000))]);
  };

  const applyTempo = async (v) => {
    v = Math.max(20, Math.min(400, Number(v) || baseBpm));
    bpm = v;
    range.value = num.value = v;
    await ready;
    if (!synthControl.timer) return;
    const playing = synthControl.isStarted;
    const pos = synthControl.percent;
    synthControl.destroy();
    synthControl.isStarted = false;
    await synthControl.go();
    synthControl.seek(pos);
    if (playing) await synthControl.play();
  };
  range.addEventListener('input', () => { num.value = range.value; });
  range.addEventListener('change', () => applyTempo(range.value));
  num.addEventListener('change', () => applyTempo(num.value));
  position.addEventListener('input', () => { seeking = true; showPosition((position.value / 1000) * total()); });
  position.addEventListener('change', () => { seeking = false; synthControl.seek(position.value / 1000); });
  repeat.addEventListener('change', () => { synthControl.isLooping = repeat.checked; });

  // a second press pauses and closes the settings; the next one resumes where the music was
  button.addEventListener('click', async () => {
    if (synthControl.isStarted) { self.stop(); return; }
    display('loading');
    try {
      await ready;
      await synthControl.play();
      if (destroyed) self.stop(); // the page was left while the sounds were loading
      else button.focus({ preventScroll: true }); // a disabled button loses the focus
    } catch (e) {
      console.warn('audio', e);
      display('rest');
      toast(t('player.error'));
    }
  });

  self.stop = () => {
    if (!synthControl.isStarted) return;
    synthControl.isStarted = false;
    synthControl.pause();
    display('rest');
  };
  self.destroy = () => {
    destroyed = true;
    self.stop();
    try { synthControl.destroy?.(); } catch { /* ignore */ }
    cursorControl.onFinished();
    players.delete(self);
  };
  players.add(self);
  return self;
}

export function stopAll() {
  for (const p of players) p.stop();
}
