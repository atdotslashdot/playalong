// The Lists page: make, copy, rename and delete your lists (kept in this
// browser by shared/lists.js), see the site's lists (lists.json) and make a
// new lists file for the site.

import {loadAll, loadLibraries} from '../../shared/library.js';
import {downloadBackup, restoreBackup} from '../../shared/backup.js';
import {chooseFile} from '../../shared/files.js';
import {exportList, printList, shareList, describeList, copyList, emptyList, removeList, loadSiteLists, downloadListsFile} from '../../shared/list-tools.js';
import {el} from '../../shared/dom.js';
import {readList, decodeLink, readShortLink} from '../../shared/share.js';
import {allLists, getList, saveList, createList, undo, lastChange, listDate, dayOf} from '../../shared/lists.js';

const $ = id => document.getElementById(id);
const all = await loadAll();   // every library's tunes
const libraryNames = (await loadLibraries()).map(entry => entry.name);
const siteLists = await loadSiteLists(all.tunes);

function button(text, run) {
  const node = el('button', '', text);
  node.type = 'button';
  node.addEventListener('click', run);
  return node;
}

const message = text => { $('message').textContent = text; };
const playLink = list => `../play/?list=${encodeURIComponent(list.id)}`;
const niceDate = day => new Date(`${day}T12:00`).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'});
const today = () => niceDate(form.elements.date.value || dayOf());

function render() {
  const lists = allLists();
  if (!lists.length) {
    $('lists').replaceChildren(el('p', 'note', 'No lists yet: make one below.'));
  } else {
    $('lists').replaceChildren(...lists.map(renderList));
  }
  $('site-lists').replaceChildren(...(siteLists.length ? siteLists.map(renderSiteList) : [el('p', 'note', 'None yet.')]));
  const last = lastChange();
  $('undo').hidden = !last;
  if (last) $('undo').textContent = `Undo ${last.what}`;
}

const sizeOf = list => {
  const tunes = list.sets.reduce((total, set) => total + set.items.length, 0);
  const sets = list.sets.length === 1 ? '' : ` in ${list.sets.length} sets`;
  return `${tunes === 1 ? '1 tune' : `${tunes} tunes`}${sets}`;
};

// One of the site's lists: play it, or copy it to make your own.
function renderSiteList(list) {
  const card = el('article', 'card');
  const title = el('a', 'name', list.name);
  title.href = playLink(list);
  const details = sizeOf(list) + (list.date ? ` · ${niceDate(list.date)}` : '');
  const actions = el('div', 'actions');
  actions.append(button('Copy to my lists', () => addList({list, unmatched: 0})));
  card.append(title, el('p', 'details', details), actions);
  return card;
}

function renderList(list) {
  const card = el('article', 'card');
  const title = el('a', 'name', list.name);
  title.href = playLink(list);
  const details = sizeOf(list);
  const actions = el('div', 'actions');
  actions.append(
    button('Copy', () => {
      const copy = copyList(list);
      if (copy) { render(); message(`Made ${copy.name}, dated today.`); }
    }),
    button('Rename', () => {
      const name = prompt('New name', list.name)?.trim();
      if (name) { saveList({...getList(list.id), name}, `rename ${name}`); render(); }
    }),
    button('Empty', () => { if (emptyList(list)) render(); }),
    button('Export', async () => message(await exportList(list))),
    button('Print text', async () => message(await printList(list))),
    button('Share link', async () => { const text = await shareList(list); if (text) message(text); }),
    button('Delete', () => { if (removeList(list)) render(); }),
  );
  // The date: for a gig, the gig's; changing it re-sorts the lists.
  const date = el('input');
  Object.assign(date, {type: 'date', value: listDate(list), title: 'The list’s date (for a gig, the gig’s date)'});
  date.setAttribute('aria-label', `Date of ${list.name}`);
  date.addEventListener('change', () => {
    if (!date.value) return void (date.value = listDate(list));
    saveList({...getList(list.id), date: date.value}, `date ${list.name}`);
    render();
  });
  const line = el('p', 'details', details);
  line.prepend(date);
  card.append(title, line, actions);
  return card;
}

// Left empty, the name is the list's date.
const form = $('new');
form.elements.date.value = dayOf();
form.elements.name.placeholder = today();
form.addEventListener('change', event => {
  if (event.target.name === 'date') form.elements.name.placeholder = today();
});
form.elements.name.required = false;
form.addEventListener('submit', event => {
  event.preventDefault();
  const name = form.elements.name.value.trim() || form.elements.name.placeholder;
  const list = createList({
    name,
    sets: Number(form.elements.sets.value),
    date: form.elements.date.value,
  });
  location.href = playLink(list) + '&edit=1';
});

$('undo').addEventListener('click', () => {
  const last = undo();
  if (last) message(`Undone: ${last.what}`);
  render();
});

// ---- Export, share and import ----

// Add a list from an exported file, a link or the site. A name the site's
// lists already use gets "(local copy)", and one of yours "(2)", so names
// stay different and nothing is overwritten.
const importData = data => addList(readList(data, all.tunes));

function addList({list, unmatched}) {
  const names = new Set(allLists().map(l => l.name));
  const base = siteLists.some(site => site.name === list.name) ? `${list.name} (local copy)` : list.name;
  let name = base;
  for (let n = 2; names.has(name) || siteLists.some(site => site.name === name); n++) name = `${base} (${n})`;
  const created = createList({name, sets: 0, date: list.date});
  created.sets = structuredClone(list.sets);
  saveList(created, `import ${name}`);
  render();
  const count = list.sets.reduce((total, set) => total + set.items.length, 0);
  message(`Added ${name} (${count === 1 ? '1 tune' : `${count} tunes`}).`
    + (unmatched ? ` ${unmatched === 1 ? '1 tune' : `${unmatched} tunes`} couldn't be found in this site's tunes.` : ''));
}

$('import-file').addEventListener('click', async () => {
  const text = await chooseFile();
  if (!text) return;
  try {
    await importData(JSON.parse(text));
  } catch (error) {
    message(`Couldn't import: ${error.message}`);
  }
});

// Opened from a shared link: offer to add the list.
async function importFromLink() {
  const match = location.hash.match(/^#list=(.+)$/);
  if (!match) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const code = match[1];
    if (code[0] === 'c') {
      // A short link: its tunes are found in the server's tunes files.
      const found = readShortLink(code.slice(1), all.tunes, libraryNames);
      if (confirm(`Add the list “${describeList(found.list)}” to this browser?`)) addList(found);
      return;
    }
    const data = await decodeLink(code);
    const count = (data.list?.sets || []).reduce((total, set) => total + (set.items?.length || 0), 0);
    if (confirm(`Add the list “${data.list?.name}” (${count} tunes) to this browser?`)) await importData(data);
  } catch (error) {
    message(`Couldn't open that link: ${error.message}`);
  }
}

// ---- The lists file for the site ----
// Ticked: the site's lists now, then any of yours. Each becomes a list on the site.

$('publish').addEventListener('click', () => {
  const choices = [...siteLists.map(list => ({list, on: true, where: 'on the site'})),
    ...allLists().map(list => ({list, on: false, where: 'yours'}))];
  $('publish-choices').replaceChildren(...choices.map(({list, on, where}, i) => {
    const label = el('label', 'inline');
    const box = Object.assign(el('input'), {type: 'checkbox', checked: on, value: i});
    label.append(box, ` ${list.name} `, el('span', 'note', `(${where}, ${sizeOf(list)})`));
    return label;
  }));
  const dialog = $('publish-dialog');
  dialog.returnValue = '';
  dialog.showModal();
  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'ok') return;
    const picked = [...$('publish-choices').querySelectorAll('input:checked')].map(box => choices[box.value].list);
    message(await downloadListsFile(picked));
  }, {once: true});
});

// ---- Backup ----

$('backup').addEventListener('click', () => {
  downloadBackup();
  message('Backup downloaded.');
});

$('restore').addEventListener('click', async () => {
  const text = await chooseFile();
  if (!text) return;
  if (!confirm('Replace the lists and settings in this browser with the ones in the backup?')) return;
  try {
    const count = restoreBackup(text);
    render();
    message(`Restored ${count} items from the backup.`);
  } catch (error) {
    message(`Couldn't restore: ${error.message}`);
  }
});

render();
importFromLink();
