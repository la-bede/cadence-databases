// cadence-databases — AGPL-3.0-or-later — end-to-end scenario (see e2e.html: erases the DB of this origin)
import * as model from '../js/model.js';
import { clearAll } from '../js/db.js';
import { publicBackup, markPublished, contentHash } from '../js/public-data.js';
import { cadenceIndex, exportFiles, exportZip, backupFromZip } from '../js/export.js';

const frame = document.getElementById('app');
const out = document.getElementById('out');
let pass = 0;
let fail = 0;
const log = (ok, msg) => {
  ok ? pass++ : fail++;
  out.insertAdjacentHTML('beforeend', `<div class="${ok ? 'ok' : 'ko'}">${ok ? '✔' : '✘'} ${msg.replace(/</g, '&lt;')}</div>`);
};
const check = (cond, msg) => log(!!cond, msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = () => frame.contentWindow;
const D = () => frame.contentDocument;
const $ = (s) => D().querySelector(s);
const $$ = (s) => [...D().querySelectorAll(s)];

async function until(fn, ms = 6000, what = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const v = fn(); if (v) return v; } catch { /* retry */ }
    await sleep(50);
  }
  throw new Error('timeout: ' + what);
}

async function open(path) {
  frame.src = '/cadence-databases/' + path;
  await new Promise((r) => frame.addEventListener('load', r, { once: true }));
  await until(() => D().querySelector('#main') && D().querySelector('#main').children.length && D().querySelector('#nav a'), 8000, 'render ' + path);
  W().confirm = () => true;
  await sleep(150);
}

function setVal(el, v, ev = 'input') {
  el.value = v;
  el.dispatchEvent(new Event(ev, { bubbles: true }));
}

const path = () => W().location.pathname.replace('/cadence-databases/', '') + W().location.hash;

async function run() {
  // this scenario erases the database: never on the public site nor on the usual local port
  if (location.hostname !== 'localhost' || ['', '8000'].includes(location.port)) throw new Error('refused here: run it with "python serve.py 8765" on http://localhost:8765');
  // fresh database
  await clearAll();

  // ---------------------------------------------------------------- new tune
  await open('tunes/new');
  setVal($('#f-title'), 'La bourrée de test');
  setVal($('#f-type'), 'Bourrée 3 temps', 'change');
  const ta = $('#abc-ta');
  check(/M:3\/4/.test(ta.value) && /L:1\/8/.test(ta.value) && /R:Bourrée 3 temps/.test(ta.value) && /T:La bourrée de test/.test(ta.value), 'type fills R:, M:3/4, L:1/8 and title fills T:');
  setVal(ta, ta.value.replace(/K:\n?$/, 'K:G\n|:"G"GAB c2d|e4 d2:|\n|:!trill!g2 f e2 d|{c}B4 A2:|'));
  await until(() => $('#pv-score svg'), 4000, 'preview');
  check($('#pv-score svg'), 'live sheet-music preview');
  check($('.abc-editor pre .t-str') && $('.abc-editor pre .t-bar') && $('.abc-editor pre .t-deco'), 'editor colours: strings, bars, decorations');
  check(await until(() => $('#pv-controls .play')).catch(() => null), 'preview play controls');
  $('#sf').requestSubmit();
  await until(() => /^tunes\/1#setting1$/.test(path()), 6000, 'redirect after create');
  check(true, 'created tune #1 → /tunes/1#setting1');
  await until(() => $('.setting .score svg'));
  check($('h1').textContent === 'La bourrée de test', 'tune page title');
  check($('.tabs button[aria-selected=true]').dataset.tab === 'sheet', 'sheet music tab selected by default');

  // ---------------------------------------------------------------- second setting with a comment
  await open('tunes/1/settings/new');
  const ta2 = $('#abc-ta');
  check(/^X:2\nT:La bourrée de test\nR:Bourrée 3 temps\nM:3\/4\nL:1\/8\nK:/.test(ta2.value), 'add setting: X:2, T:, R:, M:, L: pre-filled');
  setVal(ta2, ta2.value.replace(/K:\n?$/, 'K:D\nd2 fe dc|B4 A2|'));
  setVal($('#f-comment'), 'Version jouée à Ambrugeat');
  $('#sf').requestSubmit();
  await until(() => /^tunes\/1#setting2$/.test(path()), 6000, 'redirect after add setting');
  await until(() => $$('.setting').length === 2);
  check($$('.setting').length === 2, 'two settings on the page');
  const cm = $('.comment');
  check(cm && /Ambrugeat/.test(cm.textContent), 'comment displayed at the bottom');
  check(cm.querySelector('a[href="tunes/1#setting2"]'), 'comment → setting link');
  check($('#setting2 a[href="tunes/1#comment1"]'), 'setting → comment link');

  // ABC tab, T:/R: sync on rename
  $('#setting1 .tabs button[data-tab=abc]').click();
  check(!$('#setting1 .abc-panel').hidden && $('#setting1 [data-download]') && $('#setting1 [data-copy]'), 'ABC tab with Download / Copy');
  $('#manage-toggle').click();
  check(!$('#manage').hidden, 'tune form opened from the top of the page');
  const rf = $('#tune-form');
  setVal(rf.name, 'Le rossignol');
  rf.requestSubmit();
  await until(() => $('h1').textContent === 'Le rossignol');
  check($$('.abc-text').every((p) => /\nT:Le rossignol\n/.test(p.textContent)), 'rename updates T: on every setting');
  const tf = $('#tune-form');
  setVal(tf.type, 'Mazurka', 'change');
  tf.requestSubmit();
  await until(() => /R:Mazurka/.test($('.abc-text').textContent));
  check($$('.abc-text').every((p) => /\nR:Mazurka\n/.test(p.textContent)), 'type change updates R: on every setting');

  // aliases
  const af = $('#tune-form');
  setVal(af.alias, 'Lo rossinhòl');
  af.requestSubmit();
  await until(() => $('[data-promote]'));
  $('[data-promote]').click();
  await until(() => $('h1').textContent === 'Lo rossinhòl');
  check($('.aliases li') && /Le rossignol/.test($('.aliases li').textContent), 'alias promoted to main title, old title kept as alias');

  // composer
  setVal($('#tune-form').composer, 'Jean Test');
  $('#tune-form').requestSubmit();
  await until(() => $('.tune-meta a[href="tunes/composers/1"]'));
  check(true, 'composer set on the tune page');

  // edit + delete comment
  $('.comment [data-cedit]').click();
  const ctext = "Commentaire modifié d'ici\nhttps://example.org/x";
  setVal($('.comment textarea'), ctext);
  $('.comment [data-save]').click();
  await until(() => /Commentaire modifié/.test($('.comment .c-text').textContent));
  check($('.comment .c-text').textContent === ctext && $('.comment .c-text a[href="https://example.org/x"]'), 'comment text intact, link clickable');
  check(/modifié le/.test($('.comment .c-meta').textContent), 'comment edited (with "modifié le")');

  // ---------------------------------------------------------------- "Autre" type: no defaults
  await open('tunes/new');
  setVal($('#f-title'), 'Air divers');
  setVal($('#f-type'), 'Autre', 'change');
  check(/\nM:\n/.test($('#abc-ta').value) && /\nL:\n/.test($('#abc-ta').value), '"Autre": M: and L: left empty');
  $('#sf').requestSubmit();
  await until(() => $('#errors li'));
  check($$('#errors li').length >= 2, 'validation errors when M:/L:/K: missing');
  setVal($('#abc-ta'), 'X:1\nT:Air divers\nR:Autre\nM:6/8\nL:1/8\nK:Am\nABc BAG|');
  $('#sf').requestSubmit();
  await until(() => /^tunes\/2#setting3$/.test(path()), 6000, 'tune 2');
  check(true, 'tune #2 created (setting_id 3 is global)');

  // ---------------------------------------------------------------- merge 2 → 1
  $('#manage-toggle').click();
  const mi = $('#merge-row input');
  setVal(mi, '1');
  mi.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await until(() => /^tunes\/1/.test(path()), 6000, 'merge redirect');
  await until(() => $$('.setting').length === 3);
  check($$('.setting').length === 3, 'merge moved the setting to tune #1');
  check(/Air divers/.test($('.aliases').textContent), 'merged tune title became an alias');
  await open('tunes/2');
  await until(() => /^tunes\/1/.test(path()));
  check(true, '/tunes/2 redirects to /tunes/1 after merge');

  // ---------------------------------------------------------------- delete → 410
  await open('tunes/new');
  setVal($('#f-title'), 'À supprimer');
  setVal($('#f-type'), 'Polka', 'change');
  setVal($('#abc-ta'), $('#abc-ta').value.replace(/K:\n?$/, 'K:G\nGA Bc|d2 d2|'));
  $('#sf').requestSubmit();
  await until(() => /^tunes\/3/.test(path()));
  $('[data-delsetting]').click(); // only setting → deletes the tune
  await until(() => $('.big-status'));
  check($('.big-status').textContent === '410' && D().querySelector('meta[name=robots][content=noindex]'), 'deleting the only setting deletes the tune: 410 Gone + noindex');

  // ---------------------------------------------------------------- recordings: manual entry via paste
  await open('recordings/new');
  setVal($('#paste'), '1. Lo rossinhòl / Bourrée de Gimel\n2. Valse à la chabrette 3:12\n');
  $('#paste-apply').click();
  await until(() => $$('#tracks input[data-j]').length === 3);
  check($$('#tracks input[data-j]').map((i) => i.value).join('|') === 'Lo rossinhòl|Bourrée de Gimel|Valse à la chabrette', 'pasted tracklist split into sets');
  setVal($('#r-artist'), 'Duo Test');
  setVal($('#r-title'), 'Premier album');
  $('#add-track').click();
  setVal($$('#tracks input[data-j]').at(-1), 'Scottish à Virginie');
  $('#rec-form').requestSubmit();
  await until(() => /^recordings\/1$/.test(path()), 6000, 'recording saved');
  await until(() => $('.tracklist > li'));
  check($$('.tracklist > li').length === 3, 'album saved with 3 tracks');
  $('[data-link]').click();
  const pick = await until(() => $('.ttune .ac input'));
  pick.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await until(() => $('.ttune a[href="tunes/1"]'));
  check(true, 'manual pairing track → tune');
  // album titles as alternative titles
  const akas = async () => { await open('tunes/1'); return $$('.aliases li span').map((x) => x.textContent); };
  const n0 = (await akas()).length;
  await open('recordings/1');
  [...$$('.ttune')].find((x) => /Valse à la chabrette/.test(x.textContent)).querySelector('[data-link]').click();
  const pick2 = await until(() => $('.ttune .ac input'));
  setVal(pick2, '1');
  pick2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  pick2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await until(() => $$('.ttune a[href="tunes/1"]').length === 2);
  const a1 = await akas();
  check(a1.length === n0 + 1 && a1.includes('Valse à la chabrette'), 'different album title added as alternative title');
  $('[data-unalias="Valse à la chabrette"]').click();
  await until(() => !$('[data-unalias="Valse à la chabrette"]'));
  await open('recordings/1/edit');
  $('#rec-form').requestSubmit();
  await until(() => /^recordings\/1$/.test(path()));
  check((await akas()).length === n0, 'removed title does not come back when the album is saved again');
  await open('recordings/1');
  $$('[data-unlink]')[1].click();
  await until(() => $$('.ttune a[href="tunes/1"]').length === 1);
  await open('recordings/artists/1');
  check($('h1').textContent === 'Duo Test' && $('a[href="recordings/1"]'), 'artist page lists the album');
  await open('tunes/1');
  check(/1 recording/.test($('.rec-link').textContent), 'tune page shows the recording count');
  await open('tunes/1/recordings');
  check($('a[href="recordings/1"]'), '/tunes/1/recordings lists the album');

  // ---------------------------------------------------------------- import a tunebook
  await open('import');
  setVal($('#imp-text'), 'X:1\nT:Les filles de Montpellier\nR:Branle\nM:2/4\nL:1/8\nK:D\nAB cd|e2 e2|\n\nX:2\nT:La Cornadela\nR:Rondo\nM:2/4\nK:G\nG2 B2|d4|\n\nX:3\nT:Sans clé\nM:2/4\n');
  $('#imp-analyse').click();
  await until(() => $$('.import-table tbody tr').length === 3);
  check($('#use-x').checked && $('#imp-clear') && $('#imp-do').disabled, 'X: = tune_id blocked when numbers are taken');
  $('#use-x').click();
  check($$('.import-table tbody tr.invalid').length === 1, 'tune without K: flagged as invalid');
  check(/Créer le type « Rondo »/.test($('.import-table').textContent), 'unknown R: proposes a new type');
  $('#imp-do').click();
  await until(() => /2 settings importés/.test($('#imp-msg').textContent));
  check(true, '2 tunes imported');

  // ---------------------------------------------------------------- new tune from an album
  await open('recordings/1');
  W().document.querySelector('.ttune[data-i="2"] [data-add]').click();
  await until(() => $('#abc-ta'));
  check($('#f-title').value === 'Scottish à Virginie' && $('#f-type').value === 'Scottish' && /M:2\/4/.test($('#abc-ta').value), 'add as tune: title and type pre-filled');
  setVal($('#abc-ta'), $('#abc-ta').value.replace(/K:\n?$/, 'K:D\nABcd|'));
  $('#sf').requestSubmit();
  await until(() => /^tunes\/6#/.test(path()) && $('.rec-link'));
  check(/1 recording/.test($('.rec-link').textContent), 'add as tune: paired with the album');
  $('[data-delsetting]').click();
  await until(() => $('.big-status'));

  // ---------------------------------------------------------------- types & tempo
  await open('export');
  check(!$('#publish') && $('#backup'), 'publishing hidden without a GitHub token');
  await open('preferences');
  check(!$('#p-github'), 'GitHub token field hidden');
  $('#types-body tr[data-name="Jota"] [data-del]').click();
  await until(() => !$('#types-body tr[data-name="Jota"]'));
  setVal($('#p-tempo'), '90');
  $('#pf').requestSubmit();
  await sleep(300);
  await open('preferences');
  check(!$('#types-body tr[data-name="Jota"]') && !$('#types-body tr[data-name="Mazurka"] [data-del]') && $('#p-tempo').value === '90', 'predefined type deleted for good, used type kept, default tempo saved');
  await open('');
  check($('.type-links a[href="tunes?type=Mazurka"]') && $('#last-rec a[href="recordings/1"]'), 'types and last recording on the home page');
  await open('tunes');
  setVal($('#filter').sort, 'recordings');
  check($('#list li a').getAttribute('href') === 'tunes/1' && /sort=recordings/.test(W().location.search), 'tunes sorted by number of recordings');
  await open('recordings?sort=linked');
  check(/^1 recording/.test($('#rcount').textContent) && $('#rsort').value === 'linked', 'recordings: total and sort');

  // ---------------------------------------------------------------- summary
  await open('synthese');
  const rows = $$('#sbody tr');
  check(rows.length === 5, `summary lists every setting (${rows.length})`);
  check(rows.some((r) => /Filles de Montpellier, Les/.test(r.textContent)), 'summary moves the article to the end');

  // ---------------------------------------------------------------- export format
  await model.init();
  const files = exportFiles();
  check(files['csv/tunes.csv'].startsWith('tune_id,setting_id,name,type,meter,mode,abc,date,username,composer\n'), 'tunes.csv header');
  check(files['csv/aliases.csv'].startsWith('tune_id,alias,name\n'), 'aliases.csv header');
  check(files['csv/recordings.csv'].startsWith('id,artist,recording,track,number,tune,tune_id\n'), 'recordings.csv header');
  const tj = JSON.parse(files['json/tunes.json']);
  check(tj.every((r) => Object.values(r).every((v) => typeof v === 'string')), 'tunes.json values are all strings');
  check(tj.some((r) => r.mode === 'Gmajor' && r.abc.includes('\r\n')), 'mode "Gmajor" and CRLF line breaks in abc');
  check(!tj.some((r) => r.tune_id === '3'), 'deleted tune not exported');
  const rj = JSON.parse(files['json/recordings.json']);
  check(rj.length === 4 && rj[0].tune_id === '1' && rj[1].tune_id === '', 'recordings.json: paired tune_id / empty when unpaired');
  const tomb = JSON.parse(files['extra/json/tombstones.json']);
  check(tomb.some((x) => x.tune_id === '2' && x.status === 'merged' && x.merged_into === '1') && tomb.some((x) => x.tune_id === '3' && x.status === 'gone'), 'tombstones: merged & gone');
  check(JSON.parse(files['extra/json/comments.json']).length === 1, 'comments exported in extra/');

  const ci = cadenceIndex();
  check(ci.settings[1].tune_id === '1' && ci.settings[1].mode === 'Gmajor' && ci.aliases[1][0] === 'Lo rossinhòl' && !ci.aliases[2] && !ci.aliases[3], 'Cadence index: active tunes only, main title first');

  // ---------------------------------------------------------------- backup round trip
  const before = JSON.stringify(exportFiles());
  const backup = JSON.parse(JSON.stringify(model.backupObject()));
  await model.restoreBackup(backup);
  check(JSON.stringify(exportFiles()) === before, 'full backup → restore: identical export');
  const zip = new Uint8Array(await exportZip({ extra: true }).arrayBuffer());
  await model.restoreBackup(backupFromZip(zip));
  const after = exportFiles();
  check(after['json/tunes.json'] === JSON.parse(before)['json/tunes.json'], 'zip export → re-import: identical tunes.json');
  check(after['json/aliases.json'] === JSON.parse(before)['json/aliases.json'], 'zip export → re-import: identical aliases.json');
  check(after['json/recordings.json'] === JSON.parse(before)['json/recordings.json'], 'zip export → re-import: identical recordings.json');
  check(model.S.meta.counters.tune === 7, 'counters restored (deleted ids never reused)');

  // ---------------------------------------------------------------- unpublished changes: check, undo, bring back
  const pub = structuredClone(publicBackup());
  localStorage.setItem('cdb.dataUrl', `data:application/json,${encodeURIComponent(JSON.stringify(pub))}#`); // stands for the published base
  try {
    await markPublished(pub);
    await model.renameTune(1, 'Titre changé');
    await model.addComment(1, null, 'À annuler');
    await open('modifications');
    await until(() => $('.chg'));
    check($$('.chg').length === 1 && $$('.chg li').length === 2, 'unpublished changes: one tune, two changes');
    $('.chg [data-reviewed]').click();
    check($('.chg.reviewed') && /^1 sur 1/.test($('#chg-progress').textContent), 'change marked as checked');
    await open('modifications');
    await until(() => $('.chg.reviewed'));
    check(true, 'still checked after a reload');
    $('.chg li [data-undo]').click();
    await until(() => $$('.chg li').length === 1);
    check(/Lo rossinhòl/.test($('.chg h3').textContent) && !$('.chg.reviewed'), 'title undone alone; what is left has to be checked again');
    $('#chg-redo').click();
    await until(() => /Titre changé/.test($('.chg h3').textContent));
    check($$('.chg li').length === 2, 'undone change brought back');
    $('.chg-head [data-undo]').click();
    await until(() => !$('.chg'));
    await model.init();
    check(await contentHash() === await contentHash(pub), 'everything undone: same content as the published base');
  } finally { localStorage.removeItem('cdb.dataUrl'); }
}

run()
  .catch((e) => log(false, 'EXCEPTION ' + (e.stack || e)))
  .finally(() => {
    document.getElementById('summary').innerHTML = `<span class="${fail ? 'ko' : 'ok'}">${pass} OK, ${fail} KO</span>`;
    document.title = fail ? `KO ${fail}` : `OK ${pass}`;
  });
