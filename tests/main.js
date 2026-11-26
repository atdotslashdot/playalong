// Tests for the shared code that can run without audio. Not linked from the
// menu: open tests/ in the browser.

import {toSeconds, toTime, clock, barAt, barTime} from '../shared/time.js';
import {tuneKeys, performanceRate} from '../shared/library.js';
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
check('barAt', barAt(70, {start: 10, bpm: 120, beats: 4}), 31);
check('barAt before the music starts', barAt(5, {start: 10, bpm: 120, beats: 4}), 0);
check('barTime', barTime(31, {start: 10, bpm: 120, beats: 4}), 70);
check('barTime round trip, 3 beats', barAt(barTime(17, {start: 2.5, bpm: 96, beats: 3}), {start: 2.5, bpm: 96, beats: 3}), 17);
check('barAt without a bpm', barAt(70, {start: 0, bpm: null}), null);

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

const list = document.getElementById('results');
for (const {name, ok, detail} of results) {
  const li = document.createElement('li');
  li.textContent = `${ok ? '✓' : '✗'} ${name}${detail ? ': ' + detail : ''}`;
  if (!ok) li.style.color = 'crimson';
  list.append(li);
}
const failed = results.filter(r => !r.ok).length;
document.getElementById('summary').textContent = failed ? `${failed} of ${results.length} failed` : `All ${results.length} passed`;
