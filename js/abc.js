// cadence-databases — AGPL-3.0-or-later
// ABC notation helpers: header parsing, key → mode, multi-tune splitting, reconstruction.

const FIELD_RE = /^([A-Za-z+]):\s?(.*)$/;
/** Header fields managed by the application itself (never kept in "other headers"). */
const MANAGED = new Set(['X', 'T', 'R', 'M', 'L', 'K']);

/**
 * Parses one tune. The header ends with the first K: line (ABC standard).
 * Returns titles (all T: lines), rhythm (R:), meter (M:), unit (L:), key (K:),
 * otherHeaders (all other header lines, verbatim), body (music, after K:).
 */
export function parseAbc(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const res = { x: '', titles: [], rhythm: '', meter: '', unit: '', key: '', otherHeaders: [], body: '', hasKey: false };
  let i = 0;
  // skip leading blank lines
  while (i < lines.length && !lines[i].trim()) i++;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue; // tolerate blank lines inside the header
    if (/^%/.test(line)) { res.otherHeaders.push(line); continue; }
    const m = line.match(FIELD_RE);
    if (!m) break; // music started without K: — invalid but keep body
    const [, f, v] = m;
    const val = v.replace(/\s+%.*$/, '').trim();
    switch (f) {
      case 'X': res.x = val; break;
      case 'T': if (val) res.titles.push(val); break;
      case 'R': if (!res.rhythm) res.rhythm = val; break;
      case 'M': res.meter = val; break;
      case 'L': res.unit = val; break;
      case 'K': res.key = val; res.hasKey = true; break;
      default: res.otherHeaders.push(line.trimEnd());
    }
    if (f === 'K') { i++; break; }
  }
  res.body = lines.slice(i).join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
  return res;
}

const MODE_MAP = {
  '': 'major', maj: 'major', ion: 'major', major: 'major',
  m: 'minor', mi: 'minor', min: 'minor', aeo: 'minor', minor: 'minor',
  dor: 'dorian', phr: 'phrygian', lyd: 'lydian', mix: 'mixolydian', loc: 'locrian',
};

/** "D" → "Dmajor", "Edor" → "Edorian", "Am" → "Aminor", "F#m" → "F#minor", "G mix" → "Gmixolydian". */
export function keyToMode(key) {
  const k = String(key ?? '').trim();
  const m = k.match(/^([A-Ga-g])([#b♯♭]?)\s*([A-Za-z]*)/);
  if (!m) return '';
  const tonic = m[1].toUpperCase() + m[2].replace('♯', '#').replace('♭', 'b');
  const w = m[3].toLowerCase();
  if (w && !/^(m|mi|min|minor|maj|major|ion|aeo|dor|phr|lyd|mix|loc)/.test(w)) {
    // e.g. "D exp", "D clef=bass": the word is not a mode
    if (/^(exp|clef|middle|transpose|octave|stafflines)/.test(w)) return tonic + 'major';
    return '';
  }
  const key3 = w === 'm' || w === 'mi' ? w : w.slice(0, 3);
  const mode = MODE_MAP[w] || MODE_MAP[key3];
  return mode ? tonic + mode : '';
}

/** Inverse of keyToMode, for keys rebuilt from an export: "Gmajor" → "G", "Aminor" → "Am", "Edorian" → "Edor". */
export function modeToKey(mode) {
  const m = String(mode ?? '').match(/^([A-G][#b]?)(major|minor|dorian|phrygian|lydian|mixolydian|locrian)$/);
  if (!m) return String(mode ?? '');
  return m[1] + ({ major: '', minor: 'm' }[m[2]] ?? m[2].slice(0, 3));
}

const MODE_LABELS = {
  fr: { major: 'majeur', minor: 'mineur', dorian: 'dorien', phrygian: 'phrygien', lydian: 'lydien', mixolydian: 'mixolydien', locrian: 'locrien' },
  en: { major: 'major', minor: 'minor', dorian: 'dorian', phrygian: 'phrygian', lydian: 'lydian', mixolydian: 'mixolydian', locrian: 'locrian' },
};

/** "Dmajor" → "D majeur" (fr) / "D major" (en). */
export function modeLabel(mode, lang = 'fr') {
  const m = String(mode ?? '').match(/^([A-G][#b]?)([a-z]+)$/);
  if (!m) return mode || '';
  return `${m[1]} ${(MODE_LABELS[lang] || MODE_LABELS.fr)[m[2]] || m[2]}`;
}

/** Default unit note length per ABC standard when L: is missing. */
export function defaultUnit(meter) {
  const m = String(meter ?? '').trim();
  if (m === 'C' || m === 'C|') return '1/8';
  const f = m.match(/^(\d+)\/(\d+)$/);
  if (!f) return '1/8';
  return Number(f[1]) / Number(f[2]) < 0.75 ? '1/16' : '1/8';
}

/** Rebuilds a complete tune. X/T/R/M/L/(other headers)/K then body. */
export function buildAbc({ x = 1, title = '', rhythm = '', meter = '', unit = '', key = '', otherHeaders = [], body = '' }) {
  const out = [`X:${x}`, `T:${title}`];
  if (rhythm) out.push(`R:${rhythm}`);
  if (meter) out.push(`M:${meter}`);
  if (unit) out.push(`L:${unit}`);
  for (const h of otherHeaders || []) out.push(h);
  out.push(`K:${key}`);
  if (body) out.push(body);
  return out.join('\n');
}

/** Body as exported in TheSession-data: non-default headers moved into the body, CRLF line breaks. */
export function exportBody(setting) {
  const pre = [];
  if (setting.unit && setting.unit !== '1/8') pre.push(`L:${setting.unit}`);
  for (const h of setting.otherHeaders || []) if (!/^%/.test(h)) pre.push(h);
  const body = String(setting.body ?? '').replace(/\r\n?/g, '\n');
  return [...pre, body].filter((s) => s !== '').join('\n').replace(/\n/g, '\r\n');
}

/**
 * Separates the music from the information fields of one tune, as done on import:
 * only X T R M L K P are kept in the ABC. C: (composer), S: (sources) and N: (notes) are
 * returned apart, wherever they are written (before or after K:). Other header fields are
 * dropped and listed. A "%date YYYY-MM-DD" line gives the date of addition. Directives and comments (%…) and %%begintext blocks are left untouched.
 */
export function extractFields(chunk) {
  const out = { abc: '', sources: [], notes: [], composers: [], dropped: [], date: '' };
  const kept = [];
  let inText = false;
  let inHeader = true;
  for (const line of String(chunk ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const d = !inText && line.match(/^%date\s+(\d{4}-\d\d-\d\d)\s*$/);
    if (d) { out.date = d[1]; continue; }
    if (/^%%begintext/.test(line)) inText = true;
    const m = inText || line.startsWith('%') ? null : line.match(/^([A-Za-z]):(?![|:])(.*)$/);
    if (/^%%endtext/.test(line)) inText = false;
    const list = m && { S: out.sources, N: out.notes, C: out.composers }[m[1]];
    if (list) {
      const v = m[2].trim();
      if (v) list.push(v);
    } else if (m && inHeader && !/[XTRMLKP]/.test(m[1])) out.dropped.push(line.trim());
    else kept.push(line);
    if (m && m[1] === 'K') inHeader = false;
  }
  out.abc = kept.join('\n');
  return out;
}

/**
 * Body for Cadence's recognition index, which goes through abc2midi: music only. Lyrics
 * (%%begintext), directives, comments, part names (P:) and blank lines are removed, as they
 * would be read as notes or end the tune. Texts placed around the notes ("_lyrics", "^remark")
 * are removed too; chords are kept.
 */
export function recognitionBody(body) {
  return String(body ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/^%%begintext[\s\S]*?(?:^%%endtext.*$|(?![\s\S]))/gm, '')
    .split('\n')
    .filter((l) => l.trim() && !/^(%|P:)/.test(l))
    .map((l) => l.replace(/"[^"]*"/g, (q) => (/^"[_^<>@]/.test(q) ? '' : q)))
    .join('\n');
}

/** "%redirect 67 5" lines at the top of a tunebook → [[67, 5]]. */
export function parseRedirects(text) {
  const head = String(text ?? '').split(/^X:/m)[0];
  return [...head.matchAll(/^%redirect\s+(\d+)\s+(\d+)\s*$/gm)].map((m) => [Number(m[1]), Number(m[2])]);
}

/**
 * Splits a multi-tune ABC file. Tunes start at X: lines; if the file has none,
 * blank-line separated blocks containing a T: or K: line are used.
 */
export function splitTunes(text) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  const chunks = [];
  if (lines.some((l) => /^X:/.test(l))) {
    let cur = null;
    for (const l of lines) {
      if (/^X:/.test(l)) {
        if (cur) chunks.push(cur.join('\n'));
        cur = [l];
      } else if (cur) cur.push(l);
    }
    if (cur) chunks.push(cur.join('\n'));
  } else {
    for (const block of src.split(/\n\s*\n/)) {
      if (/^(T|K):/m.test(block)) chunks.push(block);
    }
  }
  return chunks.map((c) => c.trim()).filter(Boolean);
}

/**
 * Sets (or inserts) a header field in a full ABC text, inside the header part.
 * Insertion follows the X,T,R,M,L,…,K order.
 */
export function setHeader(text, field, value) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const kIdx = lines.findIndex((l) => /^K:/.test(l));
  const headerEnd = kIdx === -1 ? lines.length : kIdx;
  const re = new RegExp(`^${field}:`);
  const idx = lines.slice(0, headerEnd + 1).findIndex((l) => re.test(l));
  const newLine = `${field}:${value}`;
  if (idx !== -1) {
    lines[idx] = newLine;
    return lines.join('\n');
  }
  const order = ['X', 'T', 'R', 'M', 'L'];
  const pos = order.indexOf(field);
  let insertAt = 0;
  for (let i = 0; i < headerEnd; i++) {
    const m = lines[i].match(/^([A-Za-z]):/);
    if (m && order.indexOf(m[1]) !== -1 && order.indexOf(m[1]) <= pos) insertAt = i + 1;
  }
  lines.splice(insertAt, 0, newLine);
  return lines.join('\n');
}

export function getHeader(text, field) {
  const p = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  for (const l of p) {
    if (/^K:/.test(l) && field !== 'K') return '';
    const m = l.match(FIELD_RE);
    if (m && m[1] === field) return m[2].trim();
  }
  return '';
}

/** Validation for a setting submitted from the editor. Returns a list of error keys. */
export function validateSetting(p) {
  const errors = [];
  if (!p.hasKey || !p.key) errors.push('err.noKey');
  if (!p.meter) errors.push('err.noMeter');
  if (!p.unit) errors.push('err.noUnit');
  if (!p.body.trim()) errors.push('err.noBody');
  return errors;
}

export { MANAGED };
