// Typed settings fields and the codec that turns them into and out of URLs
// and stored settings. Ported from the bass project's exercise-links.js: every
// value is checked, and anything invalid falls back to the field's default.
//
// A field is {key, type, default, ...}. Types: number (min, max, step),
// boolean, select (values), list (values; several of them), text (maxLength).
// Optional on any field:
//   default  a value, or a function returning one (e.g. the first option)
//   values   an array, or a function returning one (options built at runtime)
//   parse    raw => value | null/undefined, for custom text formats
//   read / write  custom control access (see bind.js)

export const number = (key, initial, {min = -Infinity, max = Infinity, step = 1} = {}, extra = {}) =>
  ({key, type: 'number', default: initial, min, max, step, ...extra});
export const boolean = (key, initial, extra = {}) => ({key, type: 'boolean', default: initial, ...extra});
export const select = (key, initial, values, extra = {}) => ({key, type: 'select', default: initial, values, ...extra});
export const list = (key, initial, values, extra = {}) => ({key, type: 'list', default: initial, values, ...extra});
export const text = (key, initial = '', {maxLength = 200} = {}, extra = {}) =>
  ({key, type: 'text', default: initial, maxLength, ...extra});

export const options = field => typeof field.values === 'function' ? field.values() : field.values || [];
export const fallback = field => {
  const value = typeof field.default === 'function' ? field.default() : field.default;
  return Array.isArray(value) ? [...value] : value;
};

// raw: a string from a URL, or an already-typed value from storage/controls.
export function value(field, raw) {
  const base = fallback(field);
  if (raw === null || raw === undefined) return base;
  if (field.parse) return field.parse(raw) ?? base;
  switch (field.type) {
    case 'boolean':
      return raw === '1' || raw === true ? true : raw === '0' || raw === false ? false : base;
    case 'number': {
      const n = typeof raw === 'number' ? raw : raw === '' ? NaN : Number(raw);
      const origin = Number.isFinite(field.min) ? field.min : 0, steps = (n - origin) / (field.step || 1);
      return Number.isFinite(n) && n >= field.min && n <= field.max &&
        Math.abs(steps - Math.round(steps)) < 1e-7 ? n : base;
    }
    case 'list': {
      const items = Array.isArray(raw) ? raw.map(String) : raw === '' ? [] : String(raw).split(',');
      // Keep the catalogue's order; an all-invalid list falls back.
      const valid = options(field).filter(item => items.includes(item));
      return valid.length || !items.length ? valid : base;
    }
    case 'text':
      return typeof raw === 'string' && raw.length <= field.maxLength ? raw : base;
    default:
      return options(field).includes(String(raw)) ? String(raw) : base;
  }
}

const same = (a, b) => Array.isArray(a) && Array.isArray(b) ? a.join(',') === b.join(',') : a === b;
export const isDefault = (field, v) => same(v, fallback(field));

// get: key => raw value or undefined. aliases: {oldKey: newKey} for renamed keys.
export function decode(fields, get, {normalise, aliases = {}} = {}) {
  const state = {};
  for (const field of fields) {
    let raw = get(field.key);
    if (raw === undefined || raw === null)
      for (const [old, key] of Object.entries(aliases)) if (key === field.key && (raw = get(old)) != null) break;
    state[field.key] = value(field, raw ?? undefined);
  }
  return normalise ? normalise(state) : state;
}

export const fromParams = params => key => params.has(key) ? params.get(key) : undefined;
export const fromObject = object => key => object && Object.hasOwn(object, key) ? object[key] : undefined;

// Only settings that differ from their defaults, so snapshot links stay short.
export function encode(fields, state) {
  const params = new URLSearchParams();
  for (const field of fields) {
    const v = state[field.key];
    if (isDefault(field, v)) continue;
    params.set(field.key, field.type === 'boolean' ? (v ? '1' : '0') : Array.isArray(v) ? v.join(',') : String(v));
  }
  return params;
}
