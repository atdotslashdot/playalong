// Tests for the shared code that can run without audio. Not linked from the
// menu: open tests/ in the browser.

import {toSeconds, toTime, clock, tenths} from '../shared/time.js';
import {tuneKeys, performanceRate, applyEdits} from '../shared/library.js';
import {parseOrder, setsFromOrder} from '../shared/lists.js';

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

check('performanceRate', performanceRate({bpm: 200, target: 180}), 0.9);
check('performanceRate without bpm', performanceRate({bpm: null, target: null}), 1);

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
import('../shared/share.js').then(async ({listData, readList, encodeLink, decodeLink}) => {
  const tunes = [{key: 'a.mp3', title: 'Alpha'}, {key: 'b.mp3', title: 'Bravo'}];
  const list = {id: 'x', name: 'Gig', kind: 'gig', library: 'main', updated: 1, sets: [{name: 'Set 1', items: [{tune: 'a.mp3'}, {tune: 'old-b', from: 5}]}]};
  const data = listData(list, key => ({'a.mp3': 'Alpha', 'old-b': 'Bravo'})[key]);
  const read = readList(JSON.parse(JSON.stringify(data)), tunes);
  check('list file: round trip, renamed tune found by title', read.list.sets[0].items, [{tune: 'a.mp3'}, {tune: 'b.mp3', from: 5}]);
  check('list file: nothing unmatched', read.unmatched, 0);
  check('list file: no id or date', 'id' in read.list || 'updated' in read.list, false);
  check('list link round trip', await decodeLink(await encodeLink(data)), data);
  let refused = false;
  try { readList({something: 'else'}); } catch { refused = true; }
  check('not a list file is refused', refused, true);
  show();
});
