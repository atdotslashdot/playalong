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
//
//   const update = rememberSettings(form, {onChange, check});
//
// onChange()   runs after every change (and once at the start): show the result.
// check(form)  optional; runs before each save, for rules between settings
//              (e.g. swap "lowest" and "highest" if they're the wrong way round).
// update()     call it after your own code changes a control, to save and show it.
//
// Notes:
// - Call it after adding any <option>s that your code builds.
// - A control outside the <form> can still belong to it: give it form="<form id>".
// - Something that isn't a normal control can be kept in
//   <input type="hidden" name="...">; check that its value makes sense in check().

export function rememberSettings(form, {onChange = () => {}, check = () => {}} = {}) {
  const names = [...new Set([...form.elements].filter(isSetting).map(control => control.name))];
  const defaults = read(form, names);
  const storageKey = 'settings:' + location.pathname.replace(/index\.html$/, '');

  // Settings in the address win; otherwise use the saved ones.
  let saved = location.search;
  if (!saved) try { saved = localStorage.getItem(storageKey) || ''; } catch { /* storage blocked */ }
  write(form, new URLSearchParams(saved));

  function update() {
    check(form);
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

  // Listen on the whole document so controls joined with form="..." count too.
  const ours = event => { if (event.target.form === form) update(); };
  document.addEventListener('input', ours);
  document.addEventListener('change', ours);
  form.addEventListener('reset', () => setTimeout(update));   // after the browser resets the form
  form.addEventListener('submit', event => event.preventDefault());
  update();
  return update;
}

// A named control that holds a value (not a button or a fieldset).
const NOT_SETTINGS = ['button', 'submit', 'reset', 'image', 'file', 'fieldset', 'output'];
const isSetting = control => control.name && !NOT_SETTINGS.includes(control.type);

// {name: [values]} for every setting. A list, because a group of checkboxes
// can have several values. Disabled (greyed-out) controls are included, so
// their settings aren't lost.
function read(form, names) {
  const values = Object.fromEntries(names.map(name => [name, []]));
  for (const control of form.elements) {
    if (!isSetting(control)) continue;
    const list = values[control.name];
    if (control.type === 'checkbox' || control.type === 'radio') {
      if (control.checked) list.push(control.value);
    } else if (control.type === 'select-multiple') {
      list.push(...[...control.selectedOptions].map(option => option.value));
    } else {
      list.push(control.value);
    }
  }
  return values;
}

function write(form, params) {
  for (const control of form.elements) {
    if (!isSetting(control) || !params.has(control.name)) continue;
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
