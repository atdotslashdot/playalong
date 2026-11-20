// The Hello page's own code.

import {plural} from '../../shared/format.js';

let count = 0;

document.getElementById('hello').addEventListener('click', () => {
  count += 1;
  document.getElementById('message').textContent = `Hello! (said ${plural(count, 'time')})`;
});
