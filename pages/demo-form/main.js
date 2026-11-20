// Form demo: one field of each type, a cross-field rule (normalise), and a
// link into another page that carries a setting across.
import {startPage} from '../../lib/page.js';
import {number, boolean, select, list, text} from '../../lib/fields.js';
import {h, $} from '../../lib/dom.js';
import {href} from '../../lib/nav.js';
import {NOTES} from '../../shared/notes.js';

const COLOURS = ['red', 'green', 'blue'];

startPage({
  id: 'demo-form',
  version: 1,
  fields: [
    select('key', 'C', NOTES),
    number('low', 0, {min: 0, max: 24}),
    number('high', 12, {min: 0, max: 24}),
    select('size', 'medium', ['small', 'medium', 'large']),
    list('colours', ['blue'], COLOURS),
    boolean('marks', true),
    text('label', '', {maxLength: 40}, {live: true}),
  ],
  // Cross-field rule: an inverted range swaps round rather than failing.
  normalise: state => {
    if (state.low > state.high) [state.low, state.high] = [state.high, state.low];
    return state;
  },
  setup() {
    // Options must exist before the first render writes the controls.
    $('#key').replaceChildren(...NOTES.map(note => h('option', {value: note}, note)));
    $('#settings').addEventListener('submit', event => event.preventDefault());
  },
  render(state) {
    const colours = state.colours.length ? state.colours : ['grey'];
    $('#summary').textContent = `${state.label || 'Untitled'}: key ${state.key}, frets ${state.low}–${state.high}, ` +
      `${state.size}, ${state.colours.join(', ') || 'no colours'}.`;
    $('#frets').dataset.size = state.size;
    $('#frets').replaceChildren(...Array.from({length: state.high - state.low + 1}, (_, i) =>
      h('span', {class: 'fret', style: `--colour: ${colours[i % colours.length]}`}, state.marks ? String(state.low + i) : '')));
    $('#transpose-link').href = href('demo-second', {key: state.key});
  },
});
