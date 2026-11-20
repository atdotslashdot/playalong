// The Form page's own code: show the current settings.

import {rememberSettings} from '../../settings.js';
import {plural} from '../../shared/format.js';

const form = document.getElementById('settings');
const result = document.getElementById('result');

function show() {
  const key = form.elements.key.value;
  const count = Number(form.elements.count.value);
  const size = form.elements.size.value;
  const bold = form.elements.bold.checked;
  const label = form.elements.label.value || 'Untitled';

  result.textContent = `${label}: ${Array(count).fill(key).join(' ')} (${plural(count, 'note')})`;
  result.style.fontSize = size === 'large' ? '1.5rem' : '1rem';
  result.style.fontWeight = bold ? 'bold' : 'normal';
}

rememberSettings(form, {onChange: show});
