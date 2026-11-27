// shared/list-tools.js — what you can do with a whole list, used by the Lists
// page and the Play page's Edit mode: copy, empty or delete it (asking first),
// export it as a file, download it as text for printing, and share a link to
// it; and the lists file for the server. Export, print and share return a
// message to show (or '' when there's nothing to say).

import {loadAll, loadLibraries, loadJSON} from './library.js';
import {download} from './files.js';
import {listFileText, listsFileText, readListsFile, listText, listData, encodeLink, shortLink} from './share.js';
import {getList, saveList, duplicateList, deleteList} from './lists.js';

// Asks for a name; returns the copy (dated today), or null if cancelled.
export function copyList(list) {
  const name = prompt('Name for the copy', `${list.name} (copy)`)?.trim();
  return name ? duplicateList(list.id, name) : null;
}

// Returns true if the list was emptied.
export function emptyList(list) {
  if (!confirm(`Take every tune out of ${list.name}? (Undo can bring them back.)`)) return false;
  const emptied = getList(list.id);
  emptied.sets = emptied.sets.map(set => ({...set, items: []}));
  saveList(emptied, `empty ${list.name}`);
  return true;
}

// Returns true if the list was deleted.
export function removeList(list) {
  if (!confirm(`Delete ${list.name}? (Undo can bring it back.)`)) return false;
  deleteList(list.id, `delete ${list.name}`);
  return true;
}

const listsPage = new URL('../pages/lists/', import.meta.url);
const siteListsFile = new URL('../lists.json', import.meta.url);

// The lists everyone sees (lists.json on the server, if there is one), read-only:
// each gets id "site:<n>" and siteList: true. tunes: every library's tunes.
export async function loadSiteLists(tunes) {
  let data;
  try {
    data = await loadJSON(siteListsFile);
  } catch {
    return [];   // no lists file yet
  }
  return readListsFile(data, tunes).map((list, n) => ({...list, id: `site:${n}`, siteList: true}));
}

// Every library's tunes (if they can't be loaded, files use keys in place of titles).
const tunes = () => loadAll().catch(() => ({tunes: [], byKey: new Map()}));

export const safeName = name => name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'list';

export function describeList(list) {
  const tunes = list.sets.reduce((total, set) => total + set.items.length, 0);
  const sets = list.sets.length > 1 ? `${list.sets.length} sets, ` : '';
  return `${list.name} (${sets}${tunes === 1 ? '1 tune' : `${tunes} tunes`})`;
}

export async function exportList(list) {
  const {byKey} = await tunes();
  download(`${safeName(list.name)}.playalong.json`, listFileText(list, key => byKey.get(key)?.title));
  return `Downloaded ${list.name}. Open the Lists page on another device and use Import to add it there.`;
}

// A plain text file of the list, to print or paste into a message.
export async function printList(list) {
  const {byKey} = await tunes();
  download(`${safeName(list.name)}.txt`, listText(list, key => byKey.get(key)), 'text/plain');
  return `Downloaded ${safeName(list.name)}.txt: open it and print it.`;
}

// The lists file for the server: the lists everyone sees, as lists.json.
export async function downloadListsFile(lists) {
  const {byKey} = await tunes();
  download('lists.json', listsFileText(lists, key => byKey.get(key)?.title));
  return `Downloaded lists.json with ${lists.length === 1 ? '1 list' : `${lists.length} lists`}. `
    + 'Copy it to the top folder of the site (next to libraries.json), replacing the old one.';
}

// The link opens the Lists page, which offers to add the list.
// A short link (sets and tunes; the details come from the server's tunes file)
// unless the list's items have parts, speeds or descriptions, which need the
// longer link that holds them.
export async function shareList(list) {
  const extras = list.sets.some(set => set.items.some(item => Object.keys(item).some(field => field !== 'tune')));
  let code, note = '';
  if (!extras) {
    const all = await tunes();
    const names = (await loadLibraries()).map(entry => entry.name);
    const result = shortLink(list, all.tunes, names);
    code = result.code;
    if (result.left) note = ` ${result.left} tunes aren't in the tunes file, so they're left out of the link.`;
  } else {
    code = await encodeLink(listData(list));
  }
  const url = `${listsPage.href}#list=${code}`;
  if (navigator.share) {
    try {
      await navigator.share({title: list.name, text: describeList(list), url});
      return note.trim();
    } catch (error) {
      if (error.name === 'AbortError') return '';   // the share sheet was closed
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return `Link to ${list.name} copied: paste it into a message or another browser.${note}`;
  } catch {
    prompt('Copy this link:', url);
    return note.trim();
  }
}
