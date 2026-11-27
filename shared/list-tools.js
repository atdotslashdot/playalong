// shared/list-tools.js — what you can do with a whole list, used by the Lists
// page and the Play page's Edit mode: copy, empty or delete it (asking first),
// export it as a file, download it as text for printing, and share a link to
// it; and the site's lists. Export, print and share return a message to show
// (or '' when there's nothing to say).

import {loadAll, loadLibraries, loadJSON} from './library.js';
import {download} from './files.js';
import {listFileText, listFileName, siteName, readList, listText, listData, encodeLink, shortLink} from './share.js';
import {getList, saveList, duplicateList, deleteList} from './lists.js';

// Asks for a name; returns the copy (dated today), or null if cancelled.
export function copyList(list) {
  const name = prompt('Name for the copy', `${list.name} (copy)`)?.trim();
  return name ? duplicateList(list, name) : null;
}

// Returns true if the list was emptied.
export function emptyList(list) {
  if (!confirm(`Take every tune out of ${list.name}? (Undo can bring them back.)`)) return false;
  const emptied = structuredClone(list);
  emptied.sets = emptied.sets.map(set => ({...set, items: []}));
  saveList(emptied, `empty ${list.name}`);
  return true;
}

// One of the site's lists: drop this browser's edits to it. Returns true if done.
export function restoreList(list) {
  if (!confirm(`Put ${list.name} back as it is on the site, losing the changes made in this browser? (Undo can bring them back.)`)) return false;
  deleteList(list.id, `restore ${list.name}`);
  return true;
}

// The site's list with this browser's edits, if it has any (edited: true).
export const withEdits = site => (getList(site.id) ? {...getList(site.id), edited: true} : structuredClone(site));

// Returns true if the list was deleted.
export function removeList(list) {
  if (!confirm(`Delete ${list.name}? (Undo can bring it back.)`)) return false;
  deleteList(list.id, `delete ${list.name}`);
  return true;
}

const listsPage = new URL('../pages/lists/', import.meta.url);
const site = new URL('../', import.meta.url);

// The site's lists: lists.json names them in the order shown,
//   {"lists": [{"name": "summer-gig-2026", "title": "Summer gig (2026)"}, ...]}
// and each is a list file (as Export makes) in lists/<name>.json; title, if
// given, is shown in place of the list's own name. Each gets id "site:<name>"
// and siteList: true. They can be edited: the edits stay in this browser
// (withEdits, restoreList) until the list is exported and its file replaced
// on the site. tunes: every library's tunes. Lists that couldn't be
// read are named in the result's `failed`.
export async function loadSiteLists(tunes) {
  let index;
  try {
    index = (await loadJSON(new URL('lists.json', site))).lists || [];
  } catch {
    return Object.assign([], {failed: []});   // no site lists yet
  }
  const results = await Promise.allSettled(index.map(({name}) => loadJSON(new URL(`lists/${name}.json`, site))));
  const lists = [], failed = [];
  results.forEach((result, i) => {
    const {name, title} = index[i];
    try {
      if (result.status === 'rejected') throw result.reason;
      const {list} = readList(result.value, tunes);
      lists.push({...list, name: title || list.name, id: `site:${name}`, siteList: true});
    } catch {
      failed.push(`lists/${name}.json`);
    }
  });
  return Object.assign(lists, {failed});
}

// Every library's tunes (if they can't be loaded, files use keys in place of titles).
const tunes = () => loadAll().catch(() => ({tunes: [], byKey: new Map()}));

const safeName = name => name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'list';

export function describeList(list) {
  const tunes = list.sets.reduce((total, set) => total + set.items.length, 0);
  const sets = list.sets.length > 1 ? `${list.sets.length} sets, ` : '';
  return `${list.name} (${sets}${tunes === 1 ? '1 tune' : `${tunes} tunes`})`;
}

export async function exportList(list) {
  const {byKey} = await tunes();
  // One of the site's lists (or a copy of one) goes back under the site's
  // name, so its file can replace the one on the site.
  const name = siteName(list.name);
  const file = list.siteList ? `${list.id.slice('site:'.length)}.json` : listFileName(list.name);
  download(file, listFileText({...list, name}, key => byKey.get(key)?.title));
  if (list.siteList) return `Downloaded ${file}. To put your changes on the site, replace lists/${file} there with it; then use Restore from site here.`;
  return `Downloaded ${file}. To add it on another device use Import there; to put it on the site, copy it to lists/ and add `
    + `{"name": "${file.slice(0, -5)}", "title": ${JSON.stringify(name)}} to lists.json (if it isn't there already).`;
}

// A plain text file of the list, to print or paste into a message.
export async function printList(list) {
  const {byKey} = await tunes();
  download(`${safeName(list.name)}.txt`, listText(list, key => byKey.get(key)), 'text/plain');
  return `Downloaded ${safeName(list.name)}.txt: open it and print it.`;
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
