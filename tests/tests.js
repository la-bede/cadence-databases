// cadence-databases — AGPL-3.0-or-later — unit tests
import { recognitionBody, extractFields, parseRedirects, parseAbc, keyToMode, modeToKey, modeLabel, splitTunes, buildAbc, exportBody, setHeader, getHeader, defaultUnit } from '../js/abc.js';
import { moveArticle, normalize, stamp, esc } from '../js/util.js';
import { tokenize, highlightHtml } from '../js/editor.js';
import { tracksFromTitles, splitSet, cleanTrackLine, parsePasted, parseBandcampAlbum, parseBandcampList, detectSource, parseSpotifyEmbed, parseVioloneux, albumLinks } from '../js/import-recordings.js';
import { matchAlbum, applyChoices, isGeneric, noteName } from '../js/match-albums.js';
import { agree } from '../js/i18n.js';
import { alignCues, cueAt, noteRange } from '../js/timing.js';
import { csvField, toCsv, toJson } from '../js/export.js';
import * as model from '../js/model.js';
import { publicBackup, publicFiles, contentHash, changeSummary } from '../js/public-data.js';
import { diffBases, diffLines } from '../js/changes.js';
import { planUndo } from '../js/undo.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push([name, true]); } catch (e) { results.push([name, false, e.message]); }
}
const pending = [];
function atest(name, fn) {
  pending.push(Promise.resolve().then(fn).then(() => results.push([name, true]), (e) => results.push([name, false, e.message])));
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a);
  const B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg}\n  got:      ${A}\n  expected: ${B}`);
}

// ------------------------------------------------ ABC
test('keyToMode', () => {
  eq(keyToMode('D'), 'Dmajor');
  eq(keyToMode('Dmaj'), 'Dmajor');
  eq(keyToMode('D major'), 'Dmajor');
  eq(keyToMode('Am'), 'Aminor');
  eq(keyToMode('Amin'), 'Aminor');
  eq(keyToMode('Edor'), 'Edorian');
  eq(keyToMode('E dorian'), 'Edorian');
  eq(keyToMode('G mix'), 'Gmixolydian');
  eq(keyToMode('Gmixolydian'), 'Gmixolydian');
  eq(keyToMode('F#m'), 'F#minor');
  eq(keyToMode('Bb'), 'Bbmajor');
  eq(keyToMode('A lydian'), 'Alydian');
  eq(keyToMode('D clef=bass'), 'Dmajor');
  eq(keyToMode('none'), '');
});

test('modeToKey', () => {
  eq(modeToKey('Gmajor'), 'G');
  eq(modeToKey('Aminor'), 'Am');
  eq(modeToKey('Edorian'), 'Edor');
  eq(modeToKey('F#mixolydian'), 'F#mix');
  eq(keyToMode(modeToKey('Bbminor')), 'Bbminor');
});

test('modeLabel', () => {
  eq(modeLabel('Dmajor', 'fr'), 'D majeur');
  eq(modeLabel('Edorian', 'en'), 'E dorian');
  eq(modeLabel('F#minor', 'fr'), 'F# mineur');
});

test('parseAbc', () => {
  const p = parseAbc('X:3\nT:La bourrée\nT:Autre titre\nR:Bourrée 3 temps\nM:3/4\nL:1/8\nQ:1/4=140\nC:Trad.\nK:G\n|:GAB c2d|e4 d2:|\nw: la la');
  eq(p.x, '3');
  eq(p.titles, ['La bourrée', 'Autre titre']);
  eq(p.rhythm, 'Bourrée 3 temps');
  eq(p.meter, '3/4');
  eq(p.unit, '1/8');
  eq(p.key, 'G');
  eq(p.otherHeaders, ['Q:1/4=140', 'C:Trad.']);
  eq(p.body, '|:GAB c2d|e4 d2:|\nw: la la');
  eq(p.hasKey, true);
});

test('parseAbc without K:', () => {
  const p = parseAbc('X:1\nT:x\nM:2/4\n|abc|');
  eq(p.hasKey, false);
  eq(p.body, '|abc|');
});

test('buildAbc / exportBody', () => {
  const s = { meter: '2/4', unit: '1/16', key: 'D', otherHeaders: ['Q:1/4=100'], body: 'abc|\ndef|' };
  eq(buildAbc({ x: 2, title: 'T', rhythm: 'Polka', ...s }), 'X:2\nT:T\nR:Polka\nM:2/4\nL:1/16\nQ:1/4=100\nK:D\nabc|\ndef|');
  eq(exportBody(s), 'L:1/16\r\nQ:1/4=100\r\nabc|\r\ndef|');
  eq(exportBody({ unit: '1/8', otherHeaders: [], body: 'a|\nb|' }), 'a|\r\nb|');
});

test('splitTunes', () => {
  const src = '%abc-2.1\n\nX:1\nT:A\nK:D\nabc\n\nX:2\nT:B\nK:G\ndef\n';
  const ch = splitTunes(src);
  eq(ch.length, 2);
  eq(parseAbc(ch[1]).titles, ['B']);
  eq(splitTunes('T:A\nK:D\nabc\n\nT:B\nK:G\nd').length, 2);
});

test('setHeader / getHeader', () => {
  let v = 'X:1\nT:\nR:\nM:\nL:\nK:\nabc';
  v = setHeader(v, 'T', 'Titre');
  v = setHeader(v, 'M', '3/4');
  eq(getHeader(v, 'T'), 'Titre');
  eq(getHeader(v, 'M'), '3/4');
  eq(setHeader('X:1\nK:D\nabc', 'T', 'Z'), 'X:1\nT:Z\nK:D\nabc');
  eq(setHeader('X:1\nT:Z\nK:D\nabc', 'M', '2/4'), 'X:1\nT:Z\nM:2/4\nK:D\nabc');
});

test('defaultUnit', () => {
  eq(defaultUnit('2/4'), '1/16');
  eq(defaultUnit('3/4'), '1/8');
  eq(defaultUnit('6/8'), '1/8');
});

// ------------------------------------------------ util
test('moveArticle', () => {
  eq(moveArticle('La bourrée d’Aurillac'), 'Bourrée d’Aurillac, La');
  eq(moveArticle("L'Auvergnate"), "Auvergnate, L'");
  eq(moveArticle('Les filles de Montpellier'), 'Filles de Montpellier, Les');
  eq(moveArticle('Lo boier'), 'Boier, Lo');
  eq(moveArticle('Los tres'), 'Tres, Los');
  eq(moveArticle('Le rossignol'), 'Rossignol, Le');
  eq(moveArticle('Lachaud'), 'Lachaud');
  eq(moveArticle('Laissez-moi'), 'Laissez-moi');
});

test('normalize', () => {
  eq(normalize('  Bourrée  d’Ambrugeat! '), "bourree d'ambrugeat");
});

test('stamp format', () => {
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(stamp())) throw new Error(stamp());
});

// ------------------------------------------------ editor
test('tokenize colours (ABC Transcription Tools rules)', () => {
  const src = 'X:1\nT:Titre\nK:D\n%%MIDI program 1\n|:"Am"A2 !trill!B {c}d|1 ~e:|2 [CEG] (3fga [K:G] z2|]% fin';
  const tk = tokenize(src);
  const of = (cls) => tk.filter(([c]) => c === cls).map(([, s]) => s);
  eq(of('t-tag'), ['X:', 'T:', 'K:', '[K:G]']);
  eq(of('t-hval'), ['1', 'D']);
  eq(of('t-title'), ['Titre']);
  eq(of('t-meta'), ['%%MIDI program 1', '{c}']);
  eq(of('t-str'), ['"Am"']);
  eq(of('t-qual'), ['!trill!']);
  eq(of('t-bar'), ['|:', '|', ':|', '|]']);
  eq(of('t-ending'), ['1', '2']);
  eq(of('t-prefix'), ['~']);
  eq(of('t-builtin'), ['[CEG]']);
  eq(of('t-num'), ['(3']);
  eq(of('t-cmt'), ['% fin']);
  eq(tk.map(([, s]) => s).join(''), src);
});

test('highlight mark', () => {
  const h = highlightHtml('K:D\nabc', 5, 6);
  if (!h.includes('<mark class="play"><span class="t-note">b</span></mark>')) throw new Error(h);
});

// ------------------------------------------------ set splitting (real titles from Bandcamp albums)
test('splitSet', () => {
  eq(splitSet("Bourrée d'Ambrugeat/La sauterelle"), ["Bourrée d'Ambrugeat", 'La sauterelle']);
  eq(splitSet('Polkas polonaises/polka de Lanternaire'), ['Polkas polonaises', 'Polka de Lanternaire']);
  eq(splitSet('Lo dimergue a la vesprada / Mais à présent / Christophe'), ['Lo dimergue a la vesprada', 'Mais à présent', 'Christophe']);
  eq(splitSet("'Quò es los garçons de vers Jornhac/Lo paure Pière plora/Elo papeta trepa"), ["'Quò es los garçons de vers Jornhac", 'Lo paure Pière plora', 'Elo papeta trepa']);
  eq(splitSet('Polka - Mazurka'), ['Polka', 'Mazurka']);
  eq(splitSet('Scottish – Valse — Polka + Marche'), ['Scottish', 'Valse', 'Polka', 'Marche']);
  eq(splitSet('Bourrée de Saint-Flour'), ['Bourrée de Saint-Flour']);
  eq(splitSet('La Cornadela'), ['La Cornadela']);
});

test('track labels are not tunes', () => {
  const list = (...l) => tracksFromTitles(l).map((tr) => tr.tunes.map((x) => x.title).join('|'));
  eq(list('A1 - Tu pars - Marche à Mouret', 'A5 - Rossignolet charmant', 'B2 - Novissima'), ['Tu pars|Marche à Mouret', 'Rossignolet charmant', 'Novissima']);
  eq(list('Mes I - Tri nhac', 'Mes VIII - Quan jo èri filha / Son', 'Mes IX - Òmi'), ['Tri nhac', 'Quan jo èri filha|Son', 'Òmi']);
  eq(list('Polka 1 / Polka 2', 'Bourrée 1 / Valse', 'A / B'), ['Polka 1|Polka 2', 'Bourrée 1|Valse', 'A|B']);
});

test('cleanTrackLine', () => {
  eq(cleanTrackLine('1. Bourrée de Gimel 03:45'), 'Bourrée de Gimel');
  eq(cleanTrackLine('01 - La Cornadela (4:12)'), 'La Cornadela');
  eq(cleanTrackLine('A2 Polka'), 'Polka');
  eq(cleanTrackLine('3) Valse'), 'Valse');
});

test('parsePasted text & bookmarklet JSON', () => {
  const a = parsePasted('1. A/B\n\nbuy track\n2. C 3:00\n');
  eq(a.tracks.map((t) => t.tunes.map((x) => x.title)), [['A', 'B'], ['C']]);
  const b = parsePasted(JSON.stringify({ url: 'https://x.bandcamp.com/album/y', ogTitle: 'Sur le vif, by Duo Artense', tracks: ['X / Y'] }));
  eq([b.title, b.artist, b.tracks[0].tunes.length], ['Sur le vif', 'Duo Artense', 2]);
});

test('parseBandcampAlbum', () => {
  const htmlText = `<html><head><meta property="og:title" content="Duo Artense &quot;Sur le vif&quot;, by Basile Brémaud"></head><body>
    <div id="name-section"><h2 class="trackTitle">Duo Artense "Sur le vif"</h2><h3>by <span><a href="#">Basile Brémaud</a></span></h3></div>
    <table class="track_list track_table" id="track_table">
      <tr><td><span class="track-title">Bourrée d&#39;Ambrugeat/La sauterelle</span></td></tr>
      <tr><td><span class="track-title">La chabra bura</span></td></tr>
    </table></body></html>`;
  const a = parseBandcampAlbum(htmlText, 'https://basilebremaud.bandcamp.com/album/duo-artense-sur-le-vif');
  eq(a.artist, 'Basile Brémaud');
  eq(a.title, 'Duo Artense "Sur le vif"');
  eq(a.tracks.map((t) => t.tunes.map((x) => x.title)), [["Bourrée d'Ambrugeat", 'La sauterelle'], ['La chabra bura']]);
});

test('parseBandcampList', () => {
  const htmlText = `<ol id="music-grid"><li><a href="/album/des-fant-mes"><p class="title">Des Fantômes</p></a></li></ol>
    <ol data-client-items="[{&quot;page_url&quot;:&quot;/album/au-seuil-du-vent&quot;,&quot;title&quot;:&quot;Au seuil du vent&quot;,&quot;artist&quot;:&quot;X&quot;}]"></ol>`;
  const l = parseBandcampList(htmlText, 'https://la-novia.bandcamp.com');
  eq(l.map((c) => c.title), ['Des Fantômes', 'Au seuil du vent']);
});

test('parseSpotifyEmbed', () => {
  const data = { props: { pageProps: { state: { data: { entity: { name: 'Album', subtitle: 'Artiste', trackList: [{ title: 'A / B' }, { title: 'C' }] } } } } } };
  const a = parseSpotifyEmbed(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`, 'u');
  eq([a.title, a.artist, a.tracks.length, a.tracks[0].tunes.length], ['Album', 'Artiste', 2, 2]);
});

test('detectSource', () => {
  eq(detectSource('https://la-novia.bandcamp.com/album/des-fant-mes').kind, 'album');
  eq(detectSource('https://la-novia.bandcamp.com/').kind, 'list');
  eq(detectSource('https://www.discogs.com/label/387625-La_N%C3%B2via').kind, 'label');
  eq(detectSource('https://www.discogs.com/fr/release/123-x').id, '123');
  eq(detectSource('https://www.deezer.com/fr/album/951269021').id, '951269021');
  eq(detectSource('https://open.spotify.com/intl-fr/album/4aawyAB9vmqN3uQ7FjRGTy').id, '4aawyAB9vmqN3uQ7FjRGTy');
  eq(detectSource('https://example.com/x'), null);
});

// ------------------------------------------------ tunebook import
test('extractFields', () => {
  const f = extractFields('X:9\nT:A\nC:Comp\nQ:120\nN:note\nM:2/4\nK:D\nS: un http://a\nP:A\n%%text S: garde\nC:|\nabc|\n%%begintext\nS:paroles\nC:x\n%%endtext\nS:deux\nC: Deux');
  eq(f.abc, 'X:9\nT:A\nM:2/4\nK:D\nP:A\n%%text S: garde\nC:|\nabc|\n%%begintext\nS:paroles\nC:x\n%%endtext');
  eq([f.sources, f.notes, f.composers, f.dropped], [['un http://a', 'deux'], ['note'], ['Comp', 'Deux'], ['Q:120']]);
});

test('recognitionBody', () => eq(recognitionBody('%%text x\nP:A\n|:"_A-""Dm"A"^fa"B [M:3/4] c:|\n\n%%begintext\nAdieu\n%%\nbelle\n%%endtext\ndef|\n%%begintext\nfin'), '|:"Dm"AB [M:3/4] c:|\ndef|'));

test('parseRedirects', () => eq(parseRedirects('%abc-2.1\n%redirect 67 5\n%redirect 102 52\n\nX:1\n%redirect 1 2'), [[67, 5], [102, 52]]));

test('albumLinks', () => {
  eq(albumLinks(['A https://www.discogs.com/fr/release/12-x', 'B https://www.youtube.com/watch?v=1', 'C http://www.violoneux.fr/wiki/La_For%C3%AAt']).map((l) => l.url),
    ['https://www.discogs.com/release/12', 'http://www.violoneux.fr/wiki/La_For%C3%AAt']);
  eq(noteName('Autre source : Artus (Tri nhac) https://x.y'), 'Artus');
});

test('parseVioloneux', () => {
  const a = parseVioloneux('<h1>Album - X</h1><table class="infobox_album"><tr><td><img src="/w/a.jpg"></td></tr><tr><th>Titre</th><td>Lestrille</td></tr><tr><th>Interprètes</th><td><a>M E</a><br><a>D P</a></td></tr></table><h2><span id="Titres">Titres</span></h2><ol><li><i>Bourrée à <b>Chapon</b></i>  —  transmis par Z<br><i>B</i> — Valse</li></ol><ol><li>C / D — Bourrées</li></ol><h2>Autre</h2><ol><li>non</li></ol>', 'u');
  eq([a.artist, a.title, a.tracks.map((t) => t.tunes.map((x) => x.title))], ['M E, D P', 'Lestrille', [['Bourrée à Chapon', 'B'], ['C', 'D']]]);
});

const T = (...l) => l.map((x) => ({ tunes: splitSet(x).map((title) => ({ title, tune_id: null })) }));
const R = (tune_id, title, type, note = '', order = tune_id) => ({ tune_id, order, titles: [title], type, note });

test('matchAlbum: titles, abbreviations, hints', () => {
  eq([isGeneric('Rondeau'), isGeneric('Bourrée 3 temps'), isGeneric('Bourrée à Mouret')], [true, true, false]);
  const tr = T('Scottish de Aby / Septentrionale', 'Cercle de Barbastro / Diaz / Des moines', 'Mes I - Tri nhac', 'B - Rain');
  const m = matchAlbum([R(1, 'Cercle de Barbastro', 'Cercle circassien'), R(2, 'Cercle de Diaz', 'Cercle circassien'), R(3, "Rondeau d'après André Trignac", 'Rondeau', 'Artus (Tri nhac) https://x'), R(4, 'Mazurka inconnue', 'Mazurka', 'album (Face B) https://x')], tr);
  eq(m.map((x) => [x.track, x.entry, x.sure]), [[1, 0, true], [1, 1, false], [2, 1, true], [3, 1, true]]);
});

test('matchAlbum: medleys', () => {
  const tr = T('Suite de rondeaux', 'Rondeau de Lestrille / Bourdillan');
  const m = matchAlbum([R(52, "Rondeau d'après Henri Dauba", 'Rondeau', '', 102), R(101, 'Rondeau', 'Rondeau'), R(103, 'Rondeau', 'Rondeau'), R(104, 'Rondeau', 'Rondeau')], tr);
  eq(m.map((x) => [x.ref.tune_id, x.track, x.pos, x.total, x.sure]), [[101, 0, 1, 4, false], [52, 0, 2, 4, false], [103, 0, 3, 4, false], [104, 0, 4, 4, false]]);
  const out = applyChoices(tr, m.map((x) => ({ ...x, tune_id: x.ref.tune_id })));
  eq(out[0].tunes.map((x) => [x.title, x.tune_id]), [['Suite de rondeaux (1/4)', 101], ['Suite de rondeaux (2/4)', 52], ['Suite de rondeaux (3/4)', 103], ['Suite de rondeaux (4/4)', 104]]);
  const n = matchAlbum([R(19, 'Rondeau', 'Rondeau', 'piste 2, Rondeau 3 sur 3'), R(20, 'Rondeau', 'Rondeau', 'piste 2, Rondeau 2 sur 3')], T('A', 'Seguida'));
  eq(applyChoices(T('A', 'Seguida'), n.map((x) => ({ ...x, tune_id: x.ref.tune_id })))[1].tunes.map((x) => x.tune_id), [null, 20, 19]);
});

// ------------------------------------------------ playback
test('noteRange', () => {
  const at = (s) => s.slice(...noteRange(s, 0, s.length));
  eq(['"Dm"A,2 ', ' "Dm"[DA]4 ', '{c}"A7"A', '!trill!^c/', '"^fa""Gm"(3ABc', '~E', 'z4 ', 'LA2'].map(at), ['A,2', '[DA]4', 'A', '^c/', 'ABc', 'E', 'z4', 'A2']);
});

test('cueAt', () => eq([-5, 0, 99, 100, 250, 900].map((ms) => cueAt([0, 100, 200].map((milliseconds) => ({ milliseconds })), ms)), [-1, 0, 0, 1, 2, 2]));

test('singular / plural', () => {
  const f = (l) => [0, 1, 2].map((n) => agree('{n|album enregistré|albums enregistrés}', { n }, l).split(' ')[0]);
  eq([f('fr'), f('en')], [['album', 'album', 'albums'], ['albums', 'album', 'albums']]);
});

test('alignCues', () => {
  const ev = (startChar, milliseconds) => ({ type: 'event', startChar, milliseconds });
  const cues = [ev(0, 0), ev(1, 100), ev(2, 200), ev(3, 300), { type: 'end', milliseconds: 400 }];
  const same = [{ ms: 100, char: 1 }, { ms: 300, char: 3 }];
  eq(alignCues(cues, same, 400) === cues, true);
  // 0: opening rest, 2: tied note; the audio repeats 1-2 once more
  eq(alignCues(cues, [{ ms: 100, char: 1 }, { ms: 300, char: 1 }, { ms: 500, char: 3 }], 600).map((e) => [e.startChar, e.milliseconds]), [[0, 0], [1, 100], [2, 200], [1, 300], [2, 400], [3, 500], [undefined, 600]]);
});

test('%date', () => eq([extractFields('X:1\n%date 2020-12-25\nT:A\nK:D\nabc').date, extractFields('X:1\n%date 2020-12-25\nT:A\nK:D\nabc').abc], ['2020-12-25', 'X:1\nT:A\nK:D\nabc']));

// ------------------------------------------------ export format
test('csvField quoting like TheSession-data', () => {
  eq(csvField("Cooley's"), "Cooley's");
  eq(csvField('Joe Cooley'), '"Joe Cooley"');
  eq(csvField('Bucks Of Oranmore, The'), '"Bucks Of Oranmore, The"');
  eq(csvField('a"b'), '"a""b"');
  eq(csvField('a|\r\nb|'), '"a|\r\nb|"');
  eq(csvField(42), '42');
  eq(csvField(null), '');
});

test('toCsv / toJson', () => {
  const rows = [{ tune_id: 1, alias: "Cooley's", name: "Cooley's" }, { tune_id: 1, alias: 'Joe Cooley', name: "Cooley's" }];
  eq(toCsv(rows, ['tune_id', 'alias', 'name']), 'tune_id,alias,name\n1,Cooley\'s,Cooley\'s\n1,"Joe Cooley",Cooley\'s\n');
  eq(toJson(rows, ['tune_id', 'alias', 'name']), '[\n{"tune_id":"1","alias":"Cooley\'s","name":"Cooley\'s"},\n{"tune_id":"1","alias":"Joe Cooley","name":"Cooley\'s"}\n]\n');
});

// ------------------------------------------------ Base La Bède (published, read-only)
// Last: initPublic switches the in-memory model to read-only for the rest of this page.
const SAMPLE = {
  format: 'cadence-databases-backup', version: 1, exported: '2026-12-11 10:00:00',
  meta: { key: 'main', user_uuid: 'secret-uuid', username: 'La Bède', discogs_token: 'dtok', github_token: 'gtok', spotify_client_id: 'sp', pending_albums: [{ url: 'x' }], default_tempo: 180, counters: { tune: 3, setting: 4, record: 2, artist: 2, comment: 2, composer: 1 }, removed_types: [] },
  tunes: [
    { tune_id: 1, name: 'Filles de Montpellier, Les', type: 'Bourrée 3 temps', aliases: [], status: 'active', merged_into: null, status_date: null, date: '2026-12-01 10:00:00' },
    { tune_id: 2, name: 'Drowsy Maggie', type: 'Reel', aliases: [{ alias: 'Maggie', date: '2026-12-02 10:00:00' }], status: 'active', merged_into: null, status_date: null, date: '2026-12-02 10:00:00' },
  ],
  settings: [
    { setting_id: 1, tune_id: 1, meter: '3/4', unit: '1/8', key: 'G', mode: 'Gmajor', otherHeaders: [], body: '|:GAB c2d:|', date: '2026-12-01 10:00:00', updated: null, username: 'La Bède' },
    { setting_id: 3, tune_id: 2, meter: '4/4', unit: '1/8', key: 'Edor', mode: 'Edorian', otherHeaders: [], body: '|:E2BE dEBE:|', date: '2026-12-02 10:00:00', updated: null, username: 'La Bède' },
  ],
  comments: [{ comment_id: 1, tune_id: 1, setting_id: 1, text: 'Belle', date: '2026-12-01 11:00:00', edited: null, username: 'La Bède' }],
  artists: [{ artist_id: 1, name: 'Duo X', date: '2026-12-01 10:00:00' }],
  composers: [],
  recordings: [{ record_id: 1, artist_id: 1, title: 'Album', links: ['https://example.org/a'], date: '2026-12-01 10:00:00', tracks: [{ tunes: [{ title: 'Drowsy Maggie', tune_id: 2 }] }] }],
  types: [{ name: 'Reel', meter: '4/4', unit: '1/8', builtin: true }, { name: 'Bourrée 3 temps', meter: '3/4', unit: '1/8', builtin: true }],
};

atest('Base La Bède: published without anything personal, lossless', async () => {
  model.initPublic(structuredClone(SAMPLE));
  eq(model.readOnly(), true);
  const b = publicBackup();
  eq(Object.keys(b.meta).sort(), ['counters', 'default_tempo', 'removed_types', 'username']);
  eq(b.meta.counters, SAMPLE.meta.counters, 'counters kept: an id is never given twice');
  for (const k of ['tunes', 'settings', 'comments', 'artists', 'recordings', 'types']) eq(b[k], SAMPLE[k], k);
  const files = publicFiles(b);
  for (const [path, text] of Object.entries(files)) {
    for (const secret of ['secret-uuid', 'dtok', 'gtok', 'pending_albums', 'spotify_client_id']) if (text.includes(secret)) throw new Error(`${secret} in ${path}`);
  }
  const byKey = (o) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  eq(byKey(JSON.parse(files['cadence-databases.json'])), byKey(b), 'cadence-databases.json reads back as published');
  eq(Object.keys(JSON.parse(files['cadence-index.json']).settings), ['1', '3']);
});

atest('Base La Bède: every write is refused', async () => {
  model.initPublic(structuredClone(SAMPLE));
  let refused = '';
  try { await model.setMetaValue('username', 'x'); } catch (e) { refused = e.message; }
  eq(refused, 'err.readOnly');
});

atest('Base La Bède: the fingerprint ignores order and date', async () => {
  const a = structuredClone(SAMPLE);
  const b = { ...structuredClone(SAMPLE), exported: '2030-01-01 00:00:00' };
  b.tunes.reverse(); b.types.reverse(); b.meta = Object.fromEntries(Object.entries(b.meta).reverse());
  eq(await contentHash(a), await contentHash(b));
  b.tunes[0].name = 'Autre';
  if (await contentHash(a) === await contentHash(b)) throw new Error('a change must change the fingerprint');
});

test('diffLines', () => {
  eq(diffLines('a\nb\nc', 'a\nx\nc\nd').map((l) => l.op + l.text), ['-b', '+x', '+d']);
  eq(diffLines(undefined, 'a').map((l) => l.op + l.text), ['+a']);
});

test('diffBases', () => {
  const names = (list) => list.map((e) => `${e.status} ${e.name}: ${e.items.map((i) => i.label.replace('chg.', '')).join(',')}`);
  const none = diffBases(SAMPLE, Object.fromEntries(Object.entries(structuredClone(SAMPLE)).reverse()));
  eq([none.tunes, none.recordings, none.others], [[], [], []], 'same base');
  const b = structuredClone(SAMPLE);
  b.tunes[0].name = 'Filles';
  b.tunes[0].aliases.push({ alias: 'Montpellier', date: 'x' });
  b.settings[0].body = '|:GAB c3:|';
  b.comments[0].text = 'Très belle';
  b.tunes[1].status = 'gone';
  b.tunes.push({ ...SAMPLE.tunes[0], tune_id: 3, name: 'Nouvelle' });
  b.settings.push({ ...SAMPLE.settings[0], setting_id: 4, tune_id: 3 });
  b.recordings[0].tracks[0].tunes[0].tune_id = null;
  b.composers.push({ composer_id: 1, name: 'X' });
  b.meta.username = 'Autre';
  const d = diffBases(SAMPLE, b);
  eq(names(d.tunes), ['removed Drowsy Maggie: ', 'changed Filles: name,aliases,settingAbc,commentEdited', 'added Nouvelle: type,settingAdded']);
  eq(d.tunes[1].items[2].lines, [{ op: '-', text: '|:GAB c2d:|' }, { op: '+', text: '|:GAB c3:|' }]);
  eq(names(d.recordings), ['changed Album: tracks']);
  eq(names(d.others), ['added X: ', 'changed : username']);
  const m = structuredClone(SAMPLE);
  Object.assign(m.tunes[1], { status: 'merged', merged_into: 1 });
  m.settings[1].tune_id = 1;
  eq(names(diffBases(SAMPLE, m).tunes), ['removed Drowsy Maggie: merged', 'changed Filles de Montpellier, Les: settingMoved']);
});

const KEY = { tunes: 'tune_id', settings: 'setting_id', comments: 'comment_id', artists: 'artist_id', composers: 'composer_id', recordings: 'record_id', types: 'name' };
const toMaps = (b) => ({ meta: b.meta, ...Object.fromEntries(Object.keys(KEY).map((s) => [s, new Map(b[s].map((o) => [o[KEY[s]], o]))])) });
const fromMaps = (m) => ({ meta: m.meta, ...Object.fromEntries(Object.keys(KEY).map((s) => [s, [...m[s].values()]])) });
function write(m, ops) {
  for (const op of ops) if (op.store === 'meta') m.meta = op.put; else if (op.put) m[op.store].set(op.put[KEY[op.store]], op.put); else m[op.store].delete(op.del);
}
const count = (d) => d.tunes.length + d.recordings.length + d.others.length;
const sortKeys = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

test('planUndo: every change can be undone, one by one, then brought back', () => {
  const b = structuredClone(SAMPLE);
  b.tunes[0].name = 'Filles'; b.tunes[0].composer_id = 1; b.tunes[0].type = 'Neuf';
  b.composers.push({ composer_id: 1, name: 'X' });
  b.types.push({ name: 'Neuf', meter: '2/4', unit: '1/8' });
  b.settings[0].body = '|:GAB c3:|';
  b.settings.push({ ...SAMPLE.settings[0], setting_id: 4 });
  b.comments = [{ ...SAMPLE.comments[0], comment_id: 2, setting_id: 4, text: 'Neuf' }];
  b.tunes[1].status = 'deleted';
  b.tunes.push({ ...SAMPLE.tunes[0], tune_id: 3, name: 'Nouvelle' });
  b.settings.push({ ...SAMPLE.settings[0], setting_id: 5, tune_id: 3 });
  b.recordings[0].tracks[0].tunes[0].tune_id = 3;
  b.recordings[0].title = 'Autre';
  b.meta.username = 'Autre'; b.meta.default_tempo = 90;
  const m = toMaps(b);
  const start = sortKeys(fromMaps(m));
  const back = [];
  for (let left = 99, guard = 0; left; guard++) {
    if (guard > 60) throw new Error('never ends: ' + JSON.stringify(diffBases(SAMPLE, fromMaps(m))));
    const d = diffBases(SAMPLE, fromMaps(m));
    left = count(d);
    const undos = [...d.tunes, ...d.recordings, ...d.others].flatMap((e) => (e.undo ? [e.undo] : e.items.map((i) => i.undo)));
    for (const u of undos) {
      let plan;
      try { plan = planUndo(m, SAMPLE, [u]); } catch (e) { if (!/^chg\.err/.test(e.message)) throw e; continue; }
      write(m, plan.ops);
      back.push(plan.inverse);
      break;
    }
  }
  eq(sortKeys(fromMaps(m).tunes), sortKeys(SAMPLE.tunes));
  eq(sortKeys(fromMaps(m).recordings), sortKeys(SAMPLE.recordings));
  while (back.length) write(m, back.pop());
  const order = (s) => { const o = JSON.parse(s); for (const k of Object.keys(KEY)) o[k].sort((x, y) => (x[KEY[k]] < y[KEY[k]] ? -1 : 1)); return sortKeys(o); };
  eq(order(sortKeys(fromMaps(m))), order(start), 'all brought back');
});

test('planUndo: merge, and refusals', () => {
  const b = structuredClone(SAMPLE);
  Object.assign(b.tunes[1], { status: 'merged', merged_into: 1 });
  b.tunes[0].aliases = [{ alias: 'Drowsy Maggie' }, { alias: 'Maggie' }, { alias: 'Gardé' }];
  b.settings[1].tune_id = 1;
  b.recordings[0].tracks[0].tunes[0].tune_id = 1;
  const m = toMaps(b);
  const merged = diffBases(SAMPLE, b).tunes.find((e) => e.undo?.unmerge);
  write(m, planUndo(m, SAMPLE, [merged.undo]).ops);
  const d = diffBases(SAMPLE, fromMaps(m));
  eq([d.tunes.length, d.recordings.length, d.tunes[0].items[0].lines], [1, 0, [{ op: '+', text: 'Gardé' }]], 'only the title added by hand is left');
  const fails = (undo) => { try { planUndo(toMaps(c), SAMPLE, [undo]); return ''; } catch (e) { return e.message; } };
  const c = structuredClone(SAMPLE);
  c.settings[0] = { ...c.settings[0], setting_id: 9 };
  eq(fails({ remove: ['settings', 9] }), 'chg.errLastSetting');
  c.composers.push({ composer_id: 1, name: 'X' }); c.tunes[0].composer_id = 1;
  eq(fails({ remove: ['composers', 1] }), 'chg.errUsed');
  c.tunes.push({ ...SAMPLE.tunes[0], tune_id: 3 }); c.settings[1].tune_id = 3;
  eq(fails({ remove: ['tunes', 3] }), 'chg.errMergedIn');
});

test('changeSummary', () => {
  eq(changeSummary(null, SAMPLE), 'Première publication');
  const after = structuredClone(SAMPLE);
  after.tunes.push({ ...after.tunes[0], tune_id: 3 });
  after.settings[0].body = '|:GAB c3:|';
  after.recordings = [];
  eq(changeSummary(SAMPLE, after), 'Publication — tunes : 1 ajouté ; settings : 1 modifié ; recordings : 1 retiré');
});

// ------------------------------------------------ report
await Promise.all(pending);
const ok = results.filter((r) => r[1]).length;
document.getElementById('summary').innerHTML = `<span class="${ok === results.length ? 'ok' : 'ko'}">${ok}/${results.length} tests OK</span>`;
document.getElementById('out').innerHTML = results
  .map(([n, pass, msg]) => `<div class="${pass ? 'ok' : 'ko'}">${pass ? '✔' : '✘'} ${esc(n)}${msg ? `<pre>${esc(msg)}</pre>` : ''}</div>`)
  .join('');
document.title = `${ok}/${results.length}`;
