// cadence-databases — AGPL-3.0-or-later
// Keeps the playback cursor in step with the sound. abcjs computes the order of the notes
// twice, once for the audio and once for the cursor, and the two may disagree (codas,
// multi-bar endings, meter changes, grace notes). Here the audio sequence is the reference.

const TOLERANCE = 30; // ms

/**
 * cues: cursor events of abcjs ({ type, milliseconds, startChar, … }).
 * notes: melody notes of the audio sequence, [{ ms, char }] sorted by time. total: duration in ms.
 * Returns the cues unchanged when they agree with the audio, otherwise a rebuilt list.
 */
export function alignCues(cues, notes, total) {
  const events = cues.filter((e) => e.type === 'event' && e.startChar != null);
  const end = cues[cues.length - 1];
  if (!events.length || !notes.length) return cues;

  const times = new Map();
  for (const e of events) {
    if (!times.has(e.startChar)) times.set(e.startChar, []);
    times.get(e.startChar).push(e.milliseconds);
  }
  const agree = Math.abs(end.milliseconds - total) <= TOLERANCE
    && notes.every((n) => !times.has(n.char) || times.get(n.char).some((ms) => Math.abs(ms - n.ms) <= TOLERANCE));
  if (agree) return cues;

  // one model event per place in the score, with its own duration
  const model = new Map();
  events.forEach((e) => {
    if (model.has(e.startChar)) return;
    const next = cues.find((x) => x.milliseconds > e.milliseconds);
    model.set(e.startChar, { e, length: (next || end).milliseconds - e.milliseconds });
  });
  const order = [...model.keys()].sort((a, b) => a - b);
  const sounding = new Set(notes.map((n) => n.char));
  const out = [];
  const push = (char, ms) => out.push({ ...model.get(char).e, milliseconds: ms });

  const played = notes.filter((n) => model.has(n.char));
  // opening rests
  let t = 0;
  for (const c of order) {
    if (sounding.has(c) || !played.length || t >= played[0].ms - TOLERANCE) break;
    push(c, t);
    t += model.get(c).length;
  }
  played.forEach((n, i) => {
    if (i && n.ms === played[i - 1].ms) return; // chord or second voice
    push(n.char, n.ms);
    // rests and tied notes make no new sound: they follow the note in the score
    const until = played.slice(i + 1).find((x) => x.ms > n.ms)?.ms ?? total;
    let ms = n.ms + model.get(n.char).length;
    for (let k = order.indexOf(n.char) + 1; k < order.length && !sounding.has(order[k]) && ms < until - TOLERANCE; k++) {
      push(order[k], ms);
      ms += model.get(order[k]).length;
    }
  });
  out.push({ ...end, milliseconds: total });
  return out;
}

/** Index of the cue showing at `ms`: the last one already started, -1 before the first. */
export function cueAt(cues, ms) {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].milliseconds <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Melody notes of an abcjs tune as [{ ms, char }], and the total duration in ms. */
export function audioNotes(visualObj, msPerWhole) {
  const audio = visualObj.setUpAudio({});
  const notes = audio.tracks
    .flatMap((tr) => tr.filter((n) => n.cmd === 'note' && n.startChar != null).map((n) => ({ ms: n.start * msPerWhole, char: n.startChar })))
    .sort((a, b) => a.ms - b.ms);
  return { notes, total: audio.totalDuration * msPerWhole };
}

/** Makes every timing computed for this tune follow the audio sequence. */
export function followAudio(visualObj) {
  const original = visualObj.setTiming.bind(visualObj);
  // a tempo change inside the tune is not in the plain note positions: leave abcjs alone
  const tempoChange = visualObj.lines.some((l) => l.staff?.some((s) => s.voices?.some((v) => v.some((x) => x.el_type === 'tempo'))));
  visualObj.setTiming = (bpm, delay) => {
    const cues = original(bpm, delay);
    if (tempoChange || delay || !cues.length) return cues;
    const msPerWhole = 60000 / (bpm || visualObj.getBpm()) / visualObj.getBeatLength();
    const { notes, total } = audioNotes(visualObj, msPerWhole);
    visualObj.noteTimings = alignCues(cues, notes, total);
    visualObj.totalTime = visualObj.noteTimings[visualObj.noteTimings.length - 1].milliseconds / 1000;
    visualObj.totalBeats = (visualObj.totalTime * (bpm || visualObj.getBpm())) / 60;
    return visualObj.noteTimings;
  };
}

/**
 * abcjs attaches chords, texts, grace notes and decorations to the note they precede:
 * '"Dm"{c}!trill!A2 '. Returns the range of the note itself ('A2').
 */
export function noteRange(text, start, end) {
  let a = start;
  let m;
  while (a < end && (m = text.slice(a, end).match(/^(\s+|"[^"]*"|\{[^}]*\}|![^!]*!|\(\d(?::\d*){0,2}|[(.~]|[H-Wu-v](?=[\^_=A-Ga-g["!{~.]))/))) a += m[0].length;
  const b = a + text.slice(a, end).trimEnd().length;
  return b > a ? [a, b] : [start, end];
}
