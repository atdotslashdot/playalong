// settings.js — remembers the settings on a page. Pages without settings
// don't need it.
//
// Pass it a <form>. Every control in the form that has a name="" is a
// setting. The value written in the HTML is the default, and the HTML limits
// (min, max, step, the <option>s) say which values are allowed.
//
// - The address bar shows every setting that differs from its default
//   (?key=F&size=large). Copying the address shares the settings, and
//   reloading keeps them.
// - The last settings are also saved in the browser (localStorage), so
//   opening the page again later brings them back.
// - A <button type="reset"> in the form puts back the defaults.
//
// A value from the address or from storage that the form doesn't allow is
// ignored, and that control keeps its default.

export function rememberSettings(form, onChange = () => {}) {
  const names = [...new Set([...form.elements].map(control => control.name).filter(Boolean))];
  const defaults = read(form, names);
  const storageKey = 'settings:' + location.pathname.replace(/index\.html$/, '');

  // Settings in the address win; otherwise use the saved ones.
  let saved = location.search;
  if (!saved) try { saved = localStorage.getItem(storageKey) || ''; } catch { /* storage blocked */ }
  write(form, new URLSearchParams(saved));

  function update() {
    const current = read(form, names);
    const changed = new URLSearchParams();
    for (const name of names) {
      if (current[name].join() === defaults[name].join()) continue;
      if (!current[name].length) changed.append(name, '');   // e.g. a checkbox switched off
      for (const value of current[name]) changed.append(name, value);
    }
    const query = changed.toString();
    history.replaceState(null, '', query ? '?' + query : location.pathname);
    try { localStorage.setItem(storageKey, query); } catch { /* storage blocked */ }
    onChange();
  }

  form.addEventListener('input', update);
  form.addEventListener('reset', () => setTimeout(update));   // after the browser resets the form
  form.addEventListener('submit', event => event.preventDefault());
  update();
}

// {name: [values]} for every setting. A list, because a group of checkboxes
// can have several values.
function read(form, names) {
  const data = new FormData(form);
  return Object.fromEntries(names.map(name => [name, data.getAll(name)]));
}

function write(form, params) {
  for (const control of form.elements) {
    if (!control.name || !params.has(control.name)) continue;
    const values = params.getAll(control.name);
    if (control.type === 'checkbox' || control.type === 'radio') {
      control.checked = values.includes(control.value);
    } else if (control.type === 'select-multiple') {
      for (const option of control.options) option.selected = values.includes(option.value);
    } else {
      control.value = values[0];
      // The browser changes a value it doesn't allow (an unknown option, a
      // number out of range...), so a mismatch means "not allowed".
      if (control.value !== values[0] || !control.checkValidity()) control.value = control.defaultValue ?? defaultOption(control);
    }
  }
  // A radio group left with nothing chosen goes back to its default.
  for (const radio of form.querySelectorAll('input[type=radio]')) {
    const group = form.elements.namedItem(radio.name);
    if (!group.value) radio.checked = radio.defaultChecked;
  }
}

function defaultOption(select) {
  const option = [...select.options].find(option => option.defaultSelected) || select.options[0];
  return option?.value ?? '';
}
