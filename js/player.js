// cadence-databases — AGPL-3.0-or-later
// Sheet music rendering and audio playback with abcjs: play/pause, progress,
// tempo shown once playback starts (editable), vertical cursor following the music.

/* global ABCJS */
import { t } from './i18n.js';
import { html } from './util.js';
import { defaultTempo } from './model.js';
import { followAudio, cueAt } from './timing.js';

const players = new Set();

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Hides T: and R: (already shown by the page) without moving any character position. */
const withoutTitle = (abc) => {
  const k = abc.search(/^K:/m);
  return k < 0 ? abc : abc.slice(0, k).replace(/^[TR]:/gm, '%:') + abc.slice(k);
};

/** Same proportions as thesession.org: 700 units shown on 840 px at most (see .score in base.css). */
const FORMAT = { gchordfont: 'Helvetica 10', annotationfont: 'Helvetica 10', textfont: '"Times New Roman" 12', partsfont: '"Times New Roman" 12', composerfont: '"Times New Roman" 12', staffsep: 46 };

/** Renders ABC as SVG sheet music. Returns the abcjs visual object. */
export function renderScore(el, abc, opts = {}) {
  // Narrow screens (smartphones): reflow the music so that it stays readable
  // instead of shrinking the whole score to the screen width.
  const w = el.clientWidth || window.innerWidth;
  const narrow = w < 520 ? { staffwidth: Math.max(260, w - 12), wrap: { minSpacing: 1.6, maxSpacing: 2.6, preferredMeasuresPerLine: w < 420 ? 3 : 4 } } : { staffwidth: 700 };
  const res = ABCJS.renderAbc(el, withoutTitle(abc), {
    ...narrow,
    format: FORMAT,
    responsive: 'resize',
    add_classes: true,
    foregroundColor: cssVar('--score') || '#000',
    paddingleft: 0,
    paddingright: 0,
    paddingtop: 4,
    paddingbottom: 4,
    ...opts,
  });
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
  const top = box ? box.getBoundingClientRect().top : document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
  const bottom = box ? top + box.clientHeight : window.innerHeight;
  const delta = r.top + r.height / 2 - (top + bottom) / 2;
  if (Math.abs(delta) < 1) return;
  (box || window).scrollBy({ top: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Attaches a player to a rendered score.
 * controlsEl: element receiving the controls; scoreEl: element containing the SVG.
 * onEvent(ev | null): called for every played note (ev.startChar/endChar) and with null at the end.
 */
export function createPlayer(controlsEl, scoreEl, visualObj, { onEvent } = {}) {
  controlsEl.innerHTML = html`<div class="abcjs-audio"></div>
    <span class="tempo" hidden>
      <label class="inline">${t('tune.tempo')}
        <input type="range" min="20" max="300" step="1">
        <input type="number" min="20" max="400" step="1" aria-label="BPM"> bpm
      </label>
    </span>`.toString();
  const audioEl = controlsEl.querySelector('.abcjs-audio');
  const tempoEl = controlsEl.querySelector('.tempo');
  const range = tempoEl.querySelector('input[type=range]');
  const num = tempoEl.querySelector('input[type=number]');

  if (!ABCJS.synth.supportsAudio()) {
    audioEl.textContent = 'Audio non pris en charge par ce navigateur.';
    return { destroy() {}, stop() {} };
  }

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
  const cursorControl = {
    beatSubdivisions: 2,
    onStart() {
      tempoEl.hidden = false;
      controlsEl.classList.add('playing'); // stays on screen while the page follows the music
      for (const p of players) if (p !== self) p.stop();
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
      controlsEl.classList.remove('playing');
      clearHighlight();
      if (cursor) { cursor.remove(); cursor = null; }
      if (onEvent) onEvent(null);
    },
  };

  const synthControl = new ABCJS.synth.SynthController();
  synthControl.load(audioEl, cursorControl, { displayLoop: false, displayRestart: true, displayPlay: true, displayProgress: true, displayWarp: false });
  const go = synthControl.go;
  synthControl.go = () => go().then((r) => { hookAudio(); return r; });
  const ready = synthControl.setTune(visualObj, false, {}).catch((e) => console.warn('audio', e));
  // seek in seconds: the audio buffer is a little longer than the music (fade-out)
  synthControl.seek = (pos) => {
    if (!synthControl.timer || !synthControl.midiBuffer) return;
    const sec = (pos * visualObj.noteTimings[visualObj.noteTimings.length - 1].milliseconds) / 1000;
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

  self.stop = () => {
    if (!synthControl.isStarted) return;
    synthControl.isStarted = false;
    synthControl.pause();
  };
  self.destroy = () => {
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
