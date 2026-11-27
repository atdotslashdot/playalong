// shared/lists.js — your gig set lists and practice lists, kept in this browser.
//
// A list is
//   {id, name, kind: 'gig' | 'practice', library, sets: [{name, items: [item]}], date, updated}
// date: the list's day as "2026-11-27" (for a gig, the gig's date; you can change it);
// updated: when it last changed, in ms.
// where `library` is a playlist name from playlists.json and an item is
//   {tune}   (a tune key from that library; more fields come with practice items)
//
// Every change is saved straight away. The version before each change is
// kept so that undo() can put it back.

import {load, save} from './storage.js';

const LISTS = 'lists';
const UNDO = 'lists-undo';
const UNDO_LIMIT = 30;

const readAll = () => load(LISTS, {});

// A day as "2026-11-27", in local time.
export function dayOf(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// A list's date; lists from before dates existed use when they were made or last changed.
export const listDate = list => list.date || ((list.created || list.updated) ? dayOf(list.created || list.updated) : '');

// "2026-11-27", or a date and time starting with one, else null.
export const readDate = text => (/^\d{4}-\d{2}-\d{2}/.test(text ?? '') && !Number.isNaN(Date.parse(text.slice(0, 10))) ? text.slice(0, 10) : null);

// Newest date first; on the same day, the last changed first.
export function allLists() {
  return Object.values(readAll()).sort((a, b) => listDate(b).localeCompare(listDate(a)) || (b.updated || 0) - (a.updated || 0));
}

export const getList = id => readAll()[id] || null;

// Save a list (or delete it, with list = null for that id). `what` describes
// the change for the Undo button, e.g. "move Blue Skies".
// With merge, a change just like the last one (same list, same `what`) joins
// it, so e.g. nudging a loop ten times is undone in one go.
function write(id, list, what, merge = false) {
  const lists = readAll();
  const undo = load(UNDO, []);
  const last = undo[undo.length - 1];
  if (!(merge && last && last.id === id && last.what === what)) {
    undo.push({id, before: lists[id] || null, what});
    save(UNDO, undo.slice(-UNDO_LIMIT));
  }
  if (list) lists[id] = {...list, updated: Date.now()};
  else delete lists[id];
  return save(LISTS, lists);
}

export const saveList = (list, what = 'change', {merge = false} = {}) => write(list.id, list, what, merge);
export const deleteList = (id, what = 'delete list') => write(id, null, what);

// What undo() would undo, or null.
export function lastChange() {
  const undo = load(UNDO, []);
  return undo[undo.length - 1] || null;
}

// Put back the version before the last change; returns that change.
export function undo() {
  const undoList = load(UNDO, []);
  const last = undoList.pop();
  if (!last) return null;
  const lists = readAll();
  if (last.before) lists[last.id] = last.before;
  else delete lists[last.id];
  save(LISTS, lists);
  save(UNDO, undoList);
  return last;
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function createList({name, kind = 'gig', library, sets = 1, date}) {
  const list = {
    id: newId(), name, kind, library, date: readDate(date) || dayOf(),
    sets: Array.from({length: sets}, (_, i) => ({name: kind === 'gig' ? `Set ${i + 1}` : (sets > 1 ? `Part ${i + 1}` : 'Practice'), items: []})),
  };
  saveList(list, `create ${name}`);
  return list;
}

export function duplicateList(id, name) {
  const list = structuredClone(getList(id));
  list.id = newId();
  list.name = name;
  list.date = dayOf();
  delete list.created;
  saveList(list, `copy ${name}`);
  return list;
}

// ---- Importing order numbers from the first version of the player ----

// An order number like "2_05" or "2.05" means set 2, position 5. "9999…" and
// "ZZZZ" mean "not in the set list". Returns {set, position} or null.
export function parseOrder(value) {
  const text = String(value ?? '').trim();
  if (!text || /^z/i.test(text) || /^9999/.test(text)) return null;
  const match = text.match(/^(\d+)\s*[_.\-]\s*(\d+)$/);
  if (match) return {set: Number(match[1]), position: Number(match[2])};
  if (/^\d+$/.test(text)) return {set: 0, position: Number(text)};
  return null;
}

// Build a gig list's sets from tunes and their order numbers
// ({tuneKey: value}). Numbers without a set prefix go in a set of their own.
export function setsFromOrder(tunes, orderOf) {
  const sets = new Map();
  for (const tune of tunes) {
    const order = parseOrder(orderOf(tune));
    if (!order) continue;
    if (!sets.has(order.set)) sets.set(order.set, []);
    sets.get(order.set).push({tune, position: order.position});
  }
  const numbered = [...sets.keys()].filter(n => n > 0).sort((a, b) => a - b);
  const result = numbered.map(n => ({name: `Set ${n}`, entries: sets.get(n)}));
  if (sets.has(0)) result.push({name: numbered.length ? 'Other' : 'Set 1', entries: sets.get(0)});
  return result.map(({name, entries}) => ({
    name,
    items: entries
      .sort((a, b) => a.position - b.position || a.tune.title.localeCompare(b.tune.title))
      .map(({tune}) => ({tune: tune.key})),
  }));
}

// The order numbers the first version saved in this browser for a library,
// falling back to the "order" field in the library file.
export function oldOrder(entry, tunes) {
  const saved = load('order:' + entry.name, null);
  if (saved) return tune => saved[tune.key] ?? tune.order;
  const old = entry.importOldOrder && load('uidValues', null);
  if (Array.isArray(old)) {
    const byIndex = Object.fromEntries(old.map(({uid, value}) => [uid, String(value).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()]));
    return tune => byIndex[tune.index] ?? tune.order;
  }
  return tune => tune.order;
}
