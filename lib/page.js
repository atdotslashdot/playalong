// startPage(): the whole per-page runtime. A page is an ordinary HTML document
// at a real path; this module loads its settings, binds its controls, renders
// it, and provides the snapshot-link and reset toolbar.
//
// Where settings come from, first match wins:
//   1. the query string (a snapshot link) — then the address bar is tidied
//   2. history.state (reload, back/forward)
//   3. remembered settings for this page (localStorage)
//   4. the fields' defaults

import {decode, encode, fromObject, fromParams} from './fields.js';
import {writeControls, listen} from './bind.js';
import * as store from './store.js';
import {h, $} from './dom.js';

export async function startPage(config) {
  const {id, version = 1, fields, normalise, aliases = {}, setup, render} = config;
  const root = config.root || document;
  const controller = new AbortController();
  const queryKeys = new Set([...fields.map(field => field.key), ...Object.keys(aliases)]);
  const options = {normalise, aliases};

  let state;
  const ctx = {
    id, fields, root, signal: controller.signal,
    get state() { return state; },
    set: partial => commit({...state, ...partial}),
    reset,
    snapshotUrl,
    defaults: () => decode(fields, () => undefined, options),
  };

  function commit(next, {remember = true} = {}) {
    // Re-check every value so pages can never hold an invalid setting.
    state = decode(fields, fromObject(next), options);
    writeControls(root, fields, state);
    if (remember) store.save(id, version, state);
    history.replaceState({...(history.state || {}), applib: {id, version, state}}, '', location.href);
    render?.(state, ctx);
    return state;
  }

  function reset() {
    // Nothing is remembered until the next edit, so defaults can change later.
    store.clear(id);
    return commit(ctx.defaults(), {remember: false});
  }

  function snapshotUrl() {
    const url = new URL(location.href);
    for (const key of queryKeys) url.searchParams.delete(key);
    for (const [key, v] of encode(fields, state)) url.searchParams.set(key, v);
    return url.href;
  }

  // Load.
  const params = new URLSearchParams(location.search);
  const linked = [...queryKeys].some(key => params.has(key));
  const saved = history.state?.applib;
  if (linked) state = decode(fields, fromParams(params), options);
  else if (saved?.id === id && saved.version === version) state = decode(fields, fromObject(saved.state), options);
  else state = decode(fields, fromObject(store.load(id, version)), options);
  if (linked) {
    // The settings now live in storage and history; show the clean URL.
    const clean = new URL(location.href);
    for (const key of queryKeys) clean.searchParams.delete(key);
    history.replaceState(history.state, '', clean.href);
  }

  // Shared chrome is optional: a page without these elements still works.
  if ($('[data-site-nav]', root)) import('./nav.js').then(nav => nav.renderNav()).catch(() => {});
  const toolbar = $('[data-page-toolbar]', root);
  if (toolbar) buildToolbar(toolbar, ctx);

  await setup?.(ctx);
  listen(root, fields, partial => commit({...state, ...partial}), controller.signal);
  commit(state, {remember: linked || !!store.load(id, version)});
  document.documentElement.dataset.pageReady = id;   // for tests and tooling
  return ctx;
}

function buildToolbar(toolbar, ctx) {
  const status = h('span', {class: 'toolbar-status', role: 'status'});
  const fallback = h('input', {type: 'text', readOnly: true, hidden: true, class: 'toolbar-link', 'aria-label': 'Snapshot link'});
  const copy = async () => {
    const url = ctx.snapshotUrl();
    fallback.value = url; fallback.hidden = false;
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Snapshot link copied.';
    } catch {
      fallback.focus(); fallback.select();
      status.textContent = 'Copy the selected link.';
    }
  };
  const reset = () => { ctx.reset(); fallback.hidden = true; status.textContent = 'Settings reset to defaults.'; };
  toolbar.replaceChildren(
    h('button', {type: 'button', onclick: copy, 'data-action': 'snapshot'}, 'Copy snapshot link'),
    h('button', {type: 'button', onclick: reset, 'data-action': 'reset'}, 'Reset to defaults'),
    status, fallback);
}
