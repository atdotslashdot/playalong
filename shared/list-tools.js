// shared/list-tools.js — what you can do with a whole list, used by the Lists
// page and the Play page's Edit mode: copy, empty or delete it (asking first),
// export it as a file, download it as text for printing, and share a link to
// it. Export, print and share return a message to show (or '' when there's
// nothing to say).

import {loadConfig, loadLibrary} from './library.js';
import {download} from './files.js';
import {listFileText, listText, listData, encodeLink, shortLink} from './share.js';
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

async function libraryOf(list) {
  const libraries = (await loadConfig()).playlists || [];
  const entry = libraries.find(l => l.name === list.library) || libraries[0];
  try {
    return await loadLibrary(entry);
  } catch {
    return null;   // the file still works, with keys in place of titles
  }
}

export const safeName = name => name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'list';

export function describeList(list) {
  const tunes = list.sets.reduce((total, set) => total + set.items.length, 0);
  const sets = list.sets.length > 1 ? `${list.sets.length} sets, ` : '';
  return `${list.name} (${sets}${tunes === 1 ? '1 tune' : `${tunes} tunes`})`;
}

export async function exportList(list) {
  const library = await libraryOf(list);
  download(`${safeName(list.name)}.playalong.json`, listFileText(list, key => library?.byKey.get(key)?.title));
  return `Downloaded ${list.name}. Open the Lists page on another device and use Import to add it there.`;
}

// A plain text file of the list, to print or paste into a message.
export async function printList(list) {
  const library = await libraryOf(list);
  download(`${safeName(list.name)}.txt`, listText(list, key => library?.byKey.get(key)), 'text/plain');
  return `Downloaded ${safeName(list.name)}.txt: open it and print it.`;
}

// Which kind of link: a short one (sets and tunes; the details come from the
// server's tunes file) unless a practice list's loops, speeds or descriptions
// are wanted too.
function chooseLink(list) {
  const extras = list.sets.some(set => set.items.some(item => Object.keys(item).some(field => field !== 'tune')));
  if (!extras) return Promise.resolve('short');
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<form method="dialog">
      <h2></h2>
      <p>This list has loops, speeds or descriptions.</p>
      <div style="display: flex; flex-direction: column; gap: .5rem">
        <button value="short" class="primary">Just the tunes (short link)</button>
        <button value="full">With loops, speeds and descriptions (long link)</button>
        <button value="cancel">Cancel</button>
      </div>
    </form>`;
  dialog.querySelector('h2').textContent = `Share ${list.name}`;
  document.body.append(dialog);
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => {
    resolve(dialog.returnValue);
    dialog.remove();
  }, {once: true}));
}

// The link opens the Lists page, which offers to add the list.
export async function shareList(list) {
  const kind = await chooseLink(list);
  if (kind !== 'short' && kind !== 'full') return '';
  let code, note = '';
  if (kind === 'short') {
    const library = await libraryOf(list);
    const result = shortLink(list, library?.tunes ?? []);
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
