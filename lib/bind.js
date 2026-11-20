// Two-way binding between a page's fields and its form controls, matched by
// name="<field key>". The state object stays the source of truth: controls are
// written from it, and user edits are read back, checked and handed on.
//
// Supported without extra code:
//   boolean  <input type="checkbox">
//   number   <input type="number|range"> or <select>
//   select   <select>, a group of <input type="radio">, or a text-like input
//   list     a group of <input type="checkbox" value="..."> or <select multiple>
//   text     <input> or <textarea>
// Anything else: give the field read() and write(value) hooks.
//
// Typed entry (text, number, textarea…) commits on change (Enter or leaving
// the box), so a cross-field rule never rewrites a value half-way through
// typing. A field with live: true commits on every keystroke instead; the box
// being typed in is then left alone while it has focus.

import {value} from './fields.js';

const TYPED = new Set(['text', 'number', 'search', 'email', 'url', 'tel', 'password', 'textarea']);
const typed = control => TYPED.has(control.type);

const controls = (root, key) => [...root.querySelectorAll(`[name="${CSS.escape(key)}"]`)];

export function writeControls(root, fields, state) {
  for (const field of fields) {
    const v = state[field.key];
    if (field.write) { field.write(v); continue; }
    for (const control of controls(root, field.key)) {
      if (control.type === 'checkbox') control.checked = field.type === 'list' ? v.includes(control.value) : !!v;
      else if (control.type === 'radio') control.checked = control.value === String(v);
      else if (control.multiple) [...control.options].forEach(option => { option.selected = v.includes(option.value); });
      else if (control.value !== String(v) && !(field.live && control === document.activeElement)) control.value = String(v);
    }
  }
}

// Returns the control's value, or undefined when there is nothing valid to read.
export function readControl(root, field) {
  if (field.read) return field.read();
  const group = controls(root, field.key);
  if (!group.length || group.some(control => control.checkValidity && !control.checkValidity())) return undefined;
  const [first] = group;
  if (field.type === 'list')
    return first.multiple ? [...first.selectedOptions].map(option => option.value)
      : group.filter(control => control.checked).map(control => control.value);
  if (first.type === 'checkbox') return first.checked;
  if (first.type === 'radio') return group.find(control => control.checked)?.value;
  return first.value;
}

// Calls onChange({key: value}) with the checked value whenever a bound control
// is edited. Listening on the root means controls added later still work.
export function listen(root, fields, onChange, signal) {
  const byKey = new Map(fields.map(field => [field.key, field]));
  const handle = event => {
    const field = byKey.get(event.target?.name);
    if (!field || event.type === 'input' && typed(event.target) && !field.live) return;
    const raw = readControl(root, field);
    if (raw !== undefined) onChange({[field.key]: value(field, raw)});
  };
  root.addEventListener('input', handle, {signal});
  root.addEventListener('change', handle, {signal});
}
