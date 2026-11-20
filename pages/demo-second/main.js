// A second page sharing domain code (shared/notes.js) with the form demo.
import {startPage} from '../../lib/page.js';
import {number, select} from '../../lib/fields.js';
import {h, $} from '../../lib/dom.js';
import {NOTES, transpose} from '../../shared/notes.js';

startPage({
  id: 'demo-second',
  fields: [select('key', 'C', NOTES), number('shift', 0, {min: -12, max: 12})],
  aliases: {semitones: 'shift'},   // an older link name that still works
  setup() {
    $('#key').replaceChildren(...NOTES.map(note => h('option', {value: note}, note)));
  },
  render({key, shift}) {
    const sign = shift > 0 ? '+' : shift < 0 ? '−' : '±';
    $('#result').textContent = `${key} ${sign} ${Math.abs(shift)} semitones = ${transpose(key, shift)}`;
  },
});
