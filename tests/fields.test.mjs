// Codec checks for lib/fields.js. Run: node tests/fields.test.mjs
// (plain node:assert, so it needs no test framework or Node 18+).
import assert from 'node:assert/strict';
import {number, boolean, select, list, text, value, decode, encode, fromParams, fromObject} from '../lib/fields.js';

const results = [];
const test = (name, fn) => { try { fn(); results.push(['PASS', name]); } catch (error) { results.push(['FAIL', name, error.message]); } };

const low = number('low', 0, {min: 0, max: 24});
const half = number('gap', 1, {min: 0, max: 10, step: 0.5});
const key = select('key', 'C', ['C', 'F', 'G']);
const colours = list('colours', ['blue'], ['red', 'green', 'blue']);
const marks = boolean('marks', true);
const label = text('label', '', {maxLength: 5});
const fields = [low, half, key, colours, marks, label];

test('numbers: in range and on step', () => {
  assert.equal(value(low, '7'), 7);
  assert.equal(value(low, 7), 7);
  assert.equal(value(half, '2.5'), 2.5);
});
test('numbers: out of range, off step, empty or junk fall back', () => {
  for (const raw of ['25', '-1', '1.5', '', 'abc', 'Infinity']) assert.equal(value(low, raw), 0, raw);
  assert.equal(value(half, '2.25'), 1);
});
test('booleans accept 1/0 and true/false only', () => {
  assert.equal(value(marks, '0'), false);
  assert.equal(value(marks, false), false);
  assert.equal(value(marks, 'yes'), true);
});
test('selects accept listed values only', () => {
  assert.equal(value(key, 'F'), 'F');
  assert.equal(value(key, 'X'), 'C');
});
test('lists keep valid items in catalogue order; all-invalid falls back; empty is allowed', () => {
  assert.deepEqual(value(colours, 'blue,red,purple'), ['red', 'blue']);
  assert.deepEqual(value(colours, 'purple'), ['blue']);
  assert.deepEqual(value(colours, ''), []);
});
test('text length is limited', () => {
  assert.equal(value(label, 'abc'), 'abc');
  assert.equal(value(label, 'abcdef'), '');
});
test('function defaults and values are evaluated, defaults are copied', () => {
  const dynamic = select('choice', () => 'b', () => ['a', 'b']);
  assert.equal(value(dynamic, undefined), 'b');
  assert.equal(value(dynamic, 'a'), 'a');
  const state = decode([colours], () => undefined);
  state.colours.push('red');
  assert.deepEqual(colours.default, ['blue']);
});
test('custom parse', () => {
  const upper = text('code', 'A', {}, {parse: raw => /^[a-z]$/i.test(raw) ? raw.toUpperCase() : null});
  assert.equal(value(upper, 'q'), 'Q');
  assert.equal(value(upper, '!!'), 'A');
});
test('encode leaves out defaults', () => {
  const state = decode(fields, () => undefined);
  assert.equal(encode(fields, state).toString(), '');
  assert.equal(encode(fields, {...state, low: 3, marks: false, colours: ['red', 'green']}).toString(),
    'low=3&colours=red%2Cgreen&marks=0');
});
test('encode/decode round trip', () => {
  const state = {low: 5, gap: 3.5, key: 'G', colours: [], marks: false, label: 'hi'};
  assert.deepEqual(decode(fields, fromParams(encode(fields, state))), state);
});
test('aliases read an old key when the new one is absent', () => {
  const params = new URLSearchParams('lowest=4');
  assert.equal(decode(fields, fromParams(params), {aliases: {lowest: 'low'}}).low, 4);
  assert.equal(decode(fields, fromParams(new URLSearchParams('lowest=4&low=6')), {aliases: {lowest: 'low'}}).low, 6);
});
test('normalise runs after values are checked', () => {
  const range = [number('a', 0, {min: 0, max: 9}), number('b', 9, {min: 0, max: 9})];
  const swap = state => { if (state.a > state.b) [state.a, state.b] = [state.b, state.a]; return state; };
  assert.deepEqual(decode(range, fromObject({a: 7, b: 2}), {normalise: swap}), {a: 2, b: 7});
});
test('stored objects decode safely, ignoring unknown keys', () => {
  assert.equal(decode(fields, fromObject(null)).key, 'C');
  assert.equal(decode(fields, fromObject({key: 'F', extra: 1})).key, 'F');
});

for (const [status, name, message] of results) console.log(`${status} ${name}${message ? '\n    ' + message : ''}`);
const failed = results.filter(([status]) => status === 'FAIL').length;
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
