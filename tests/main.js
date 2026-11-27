// Tests for the shared code that can run without audio. Not linked from the
// menu: open tests/ in the browser.

import {toSeconds, toTime, clock, tenths} from '../shared/time.js';
import {tuneKeys, performanceRate, applyEdits, tuneMatches} from '../shared/library.js';
import {parseOrder, setsFromOrder, listDate, readDate} from '../shared/lists.js';

const results = [];
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push({name, ok, detail: ok ? '' : `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`});
}

check('toSeconds hh:mm:ss', toSeconds('01:02:03'), 3723);
check('toSeconds mm:ss', toSeconds('4:05'), 245);
check('toTime', toTime(3723.9), '01:02:03');
check('clock under an hour', clock(185.2), '3:05');
check('clock over an hour', clock(3723), '1:02:03');
check('toSeconds with tenths', toSeconds('1:05.3'), 65.3);
check('tenths', tenths(65.25), '1:05.3');
check('tenths round trip', toSeconds(tenths(7)), 7);

check('tuneKeys: id, file, title, repeats', tuneKeys([
  {id: 'x', title: 'A'}, {file: 'a.mp3', title: 'B'}, {title: 'C'}, {title: 'C'},
]), ['x', 'a.mp3', 'C', 'C#2']);

const tm = (words, catalog = 'V16') => tuneMatches({title: 'Alpha Blues', catalog, arranger: 'Smith'}, words);
check('search: title words, catalog number in any case', [tm('blues'), tm('v16'), tm('V 16'), tm('v1'), tm('v16', ''), tm('smith')], [true, true, true, false, false, true]);
check('performanceRate', performanceRate({bpm: 200, target: 180}), 0.9);
check('performanceRate without bpm', performanceRate({bpm: null, target: null}), 1);

check('list date, else from when it was made or changed', [listDate({date: '2024-05-12', updated: 9}), listDate({updated: Date.parse('2025-03-04T12:00')}), listDate({})], ['2024-05-12', '2025-03-04', '']);
check('readDate', [readDate('2024-05-12'), readDate('2024-05-12T20:00:00Z'), readDate('soon'), readDate(undefined)], ['2024-05-12', '2024-05-12', null, null]);
check('parseOrder set_position', parseOrder('2_05'), {set: 2, position: 5});
check('parseOrder set.position', parseOrder('1.10'), {set: 1, position: 10});
check('parseOrder plain number', parseOrder('03'), {set: 0, position: 3});
check('parseOrder 9999 left out', parseOrder('9999'), null);
check('parseOrder 999907 left out', parseOrder('999907'), null);
check('parseOrder ZZZZ left out', parseOrder('ZZZZ'), null);

const tunes = [
  {key: 'a', title: 'Alpha', order: '2_01'},
  {key: 'b', title: 'Bravo', order: '1_02'},
  {key: 'c', title: 'Charlie', order: '1_01'},
  {key: 'd', title: 'Delta', order: '9999'},
  {key: 'e', title: 'Echo', order: '05'},
];
check('setsFromOrder', setsFromOrder(tunes, tune => tune.order), [
  {name: 'Set 1', items: [{tune: 'c'}, {tune: 'b'}]},
  {name: 'Set 2', items: [{tune: 'a'}]},
  {name: 'Other', items: [{tune: 'e'}]},
]);
check('setsFromOrder, numbers only', setsFromOrder(tunes.slice(3), tune => tune.order), [
  {name: 'Set 1', items: [{tune: 'e'}]},
]);

// Tune edits on top of the server's file.
const server = [{title: 'One', file: 'one.mp3', bpm: 100}, {title: 'Two'}];
check('applyEdits: a change', applyEdits(server, {changes: {'one.mp3': {bpm: 120, start: 4}}}).tracks[0],
  {title: 'One', file: 'one.mp3', bpm: 120, start: 4});
check('applyEdits: drops changes the server has', applyEdits(server, {changes: {'one.mp3': {bpm: 100}}}).edits,
  {changes: {}, added: []});
check('applyEdits: null removes a field', applyEdits(server, {changes: {'one.mp3': {bpm: null}}}).tracks[0],
  {title: 'One', file: 'one.mp3'});
check('applyEdits: an added tune', applyEdits(server, {added: [{title: 'Three', file: ''}]}).tracks.map(t => t.title),
  ['One', 'Two', 'Three']);
check('applyEdits: added tune now on the server is dropped', applyEdits(server, {added: [{title: 'Two'}]}).edits.added, []);
check('applyEdits: renamed tune keeps its key through an id',
  tuneKeys(applyEdits(server, {changes: {Two: {title: 'Two (new)', id: 'Two'}}}).tracks), ['one.mp3', 'Two']);

// Show the results (again, after the checks that have to wait).
function show() {
  const list = document.getElementById('results');
  list.replaceChildren?.();
  for (const {name, ok, detail} of results) {
    const li = document.createElement('li');
    li.textContent = `${ok ? '✓' : '✗'} ${name}${detail ? ': ' + detail : ''}`;
    if (!ok) li.style.color = 'crimson';
    list.append(li);
  }
  const failed = results.filter(r => !r.ok).length;
  document.getElementById('summary').textContent = failed ? `${failed} of ${results.length} failed` : `All ${results.length} passed`;
}
show();

// Lists as files and links.
import('../shared/share.js').then(async ({listData, readList, encodeLink, decodeLink, shortLink, readShortLink, shortLinkLibrary, listText}) => {
  const tunes = [{key: 'a.mp3', title: 'Alpha'}, {key: 'b.mp3', title: 'Bravo'}];
  const list = {id: 'x', name: 'Gig', kind: 'gig', library: 'main', date: '2024-05-12', updated: 1, sets: [{name: 'Set 1', items: [{tune: 'a.mp3'}, {tune: 'old-b', from: 5}]}]};
  const data = listData(list, key => ({'a.mp3': 'Alpha', 'old-b': 'Bravo'})[key]);
  const read = readList(JSON.parse(JSON.stringify(data)), tunes);
  check('list file: round trip, renamed tune found by title', read.list.sets[0].items, [{tune: 'a.mp3'}, {tune: 'b.mp3', from: 5}]);
  check('list file: nothing unmatched', read.unmatched, 0);
  check('list file: no id or last change', 'id' in read.list || 'updated' in read.list, false);
  check('list file: keeps the date', read.list.date, '2024-05-12');
  check('list file: tunes given by title only', readList({playalongList: 1, list: {sets: [{items: [{title: 'bravo'}]}]}}, tunes).list.sets[0].items, [{tune: 'b.mp3'}]);
  check('list file: a bad date is ignored', 'date' in readList({playalongList: 1, list: {date: 'soon', sets: []}}).list, false);
  check('list link round trip', await decodeLink(await encodeLink(data)), data);

  // Short links: sets and tunes only, found by place in the file and a title check.
  const lib = [{key: 'a.mp3', title: 'Alpha', index: 0}, {key: 'b.mp3', title: 'Bravo', index: 1}, {key: 'c.mp3', title: 'Charlie', index: 2}];
  const gig = {name: 'Xmas gig_2', kind: 'gig', library: 'main', sets: [
    {name: 'Set 1', items: [{tune: 'c.mp3'}, {tune: 'a.mp3', from: 3, speed: 0.8}]}, {name: 'Set 2', items: [{tune: 'b.mp3'}, {tune: 'gone'}]}]};
  const {code, left} = shortLink(gig, lib);
  check('short link: tunes not in the library are left out', left, 1);
  check('short link: is short', code.length < 60, true);
  check('short link: library', shortLinkLibrary(code.slice(1)), 'main');
  check('short link: round trip (details left out)', readShortLink(code.slice(1), lib).list,
    {name: 'Xmas gig 2', kind: 'gig', library: 'main', sets: [
      {name: 'Set 1', items: [{tune: 'c.mp3'}, {tune: 'a.mp3'}]}, {name: 'Set 2', items: [{tune: 'b.mp3'}]}]});
  const moved = [{key: 'b.mp3', title: 'Bravo', index: 0}, {key: 'c.mp3', title: 'Charlie', index: 1}, {key: 'a.mp3', title: 'Alpha', index: 2}];
  check('short link: file reordered, tunes still found by title check',
    readShortLink(code.slice(1), moved).list.sets.map(set => set.items.map(item => item.tune)), [['c.mp3', 'a.mp3'], ['b.mp3']]);
  check('short link: survives "~" re-encoded by an app', readShortLink(code.slice(1).replace(/~/g, '%7E'), lib).list.sets.length, 2);
  const byKey = {a: {title: 'Alpha', catalog: 'V16', keySignature: 'Bb', time: '4/4'}, b: {title: 'Bravo', arranger: 'Smith', time: '3/4'}};
  check('text for printing', listText({name: 'Gig', sets: [{name: 'Set 1', items: [{tune: 'a'}, {tune: 'b', label: 'bars 9-16'}]}, {name: 'Set 2', items: []}]}, key => byKey[key]),
    'Gig\n===\n\nSet 1\n 1. Alpha (V16)  (Bb)\n 2. Bravo, arr. Smith  (3/4) - bars 9-16\n\nSet 2\n    (no tunes)\n');
  check('text for printing: one set has no heading', listText({name: 'P', sets: [{name: 'Set 1', items: [{tune: 'x'}]}]}), 'P\n=\n\n 1. x\n');
  let refused = false;
  try { readList({something: 'else'}); } catch { refused = true; }
  check('not a list file is refused', refused, true);
  show();
});
