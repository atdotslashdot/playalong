// shared/lists.js — your lists (gig set lists, practice lists...), kept in this browser.
//
// A list is
//   {id, name, sets: [{name, items: [item]}], date, updated}
// date: the list's day as "2026-11-27" (for a gig, the gig's date; you can change it);
// updated: when it last changed, in ms. An item is
//   {tune, from?, to?, loop?, speed?, label?}
// where tune is a tune's key ("library/file", see shared/library.js), so a
// list can mix tunes from any library.
//
// Your edits to one of the site's lists are kept here too, under its id
// "site:<name>" (see loadSiteLists in list-tools.js); allLists() leaves them out.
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

export const listDate = list => list.date || '';

// "2026-11-27", or a date and time starting with one, else null.
export const readDate = text => (/^\d{4}-\d{2}-\d{2}/.test(text ?? '') && !Number.isNaN(Date.parse(text.slice(0, 10))) ? text.slice(0, 10) : null);

// Your own lists: newest date first; on the same day, the last changed first.
export function allLists() {
  return Object.values(readAll()).filter(list => !list.siteList).sort((a, b) => listDate(b).localeCompare(listDate(a)) || (b.updated || 0) - (a.updated || 0));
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

export function createList({name, sets = 1, date}) {
  const list = {
    id: newId(), name, date: readDate(date) || dayOf(),
    sets: Array.from({length: sets}, (_, i) => ({name: `Set ${i + 1}`, items: []})),
  };
  saveList(list, `create ${name}`);
  return list;
}

// A copy of any list (yours or one of the site's), dated today.
export function duplicateList(original, name) {
  const {siteList, edited, ...rest} = structuredClone(original);
  const list = {...rest, id: newId(), name, date: dayOf()};
  saveList(list, `copy ${name}`);
  return list;
}
