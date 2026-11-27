// The Lists page: make, copy, rename and delete your gig set lists and
// practice lists (kept in this browser by shared/lists.js).

import {loadConfig, loadLibrary} from '../../shared/library.js';
import {downloadBackup, restoreBackup} from '../../shared/backup.js';
import {chooseFile} from '../../shared/files.js';
import {exportList, printList, shareList, describeList} from '../../shared/list-tools.js';
import {readList, decodeLink, readShortLink, shortLinkLibrary} from '../../shared/share.js';
import {allLists, getList, saveList, deleteList, createList, duplicateList, undo, lastChange,
  setsFromOrder, oldOrder, listDate, dayOf} from '../../shared/lists.js';

const $ = id => document.getElementById(id);
const config = await loadConfig();
const libraries = config.playlists || [];
const libraryTitle = name => libraries.find(l => l.name === name)?.title || name;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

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

for (const select of document.querySelectorAll('select[name=library]')) {
  for (const entry of libraries) select.add(new Option(entry.title || entry.name, entry.name));
}
// With only one library there's nothing to choose.
$('library-choice').hidden = libraries.length < 2;

function render() {
  const lists = allLists();
  if (!lists.length) {
    $('lists').replaceChildren(el('p', 'note', 'No lists yet: make one below.'));
  } else {
    $('lists').replaceChildren(...lists.map(renderList));
  }
  const last = lastChange();
  $('undo').hidden = !last;
  if (last) $('undo').textContent = `Undo ${last.what}`;
}

function renderList(list) {
  const card = el('article', 'card');
  const title = el('a', 'name', list.name);
  title.href = playLink(list);
  const tunes = list.sets.reduce((total, set) => total + set.items.length, 0);
  const sets = list.sets.length === 1 ? '' : ` in ${list.sets.length} sets`;
  const details = `${list.kind === 'gig' ? 'Gig' : 'Practice'} · ${tunes === 1 ? '1 tune' : `${tunes} tunes`}${sets}`
    + (libraries.length > 1 ? ` · ${libraryTitle(list.library)}` : '');
  const actions = el('div', 'actions');
  actions.append(
    button('Copy', () => {
      const name = prompt('Name for the copy', `${list.name} (copy)`)?.trim();
      if (name) { duplicateList(list.id, name); render(); message(`Made ${name}.`); }
    }),
    button('Rename', () => {
      const name = prompt('New name', list.name)?.trim();
      if (name) { saveList({...getList(list.id), name}, `rename ${name}`); render(); }
    }),
    button('Empty', () => {
      if (!confirm(`Take every tune out of ${list.name}? (Undo can bring them back.)`)) return;
      const emptied = getList(list.id);
      emptied.sets = emptied.sets.map(set => ({...set, items: []}));
      saveList(emptied, `empty ${list.name}`);
      render();
    }),
    button('Export', async () => message(await exportList(list))),
    button('Print text', async () => message(await printList(list))),
    button('Share link', async () => { const text = await shareList(list); if (text) message(text); }),
    button('Delete', () => {
      if (!confirm(`Delete ${list.name}? (Undo can bring it back.)`)) return;
      deleteList(list.id, `delete ${list.name}`);
      render();
    }),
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

// Gig lists usually have 2 or 3 sets; practice lists usually one.
const form = $('new');
form.elements.date.value = dayOf();
form.elements.name.placeholder = `Gig ${today()}`;
form.addEventListener('change', event => {
  if (event.target.name !== 'kind' && event.target.name !== 'date') return;
  const gig = form.elements.kind.value === 'gig';
  if (event.target.name === 'kind') form.elements.sets.value = gig ? '2' : '1';
  form.elements.name.placeholder = gig ? `Gig ${today()}` : 'Practice';
});
form.elements.name.required = false;
form.addEventListener('submit', event => {
  event.preventDefault();
  const name = form.elements.name.value.trim() || form.elements.name.placeholder;
  const list = createList({
    name,
    kind: form.elements.kind.value,
    sets: Number(form.elements.sets.value),
    library: form.elements.library.value || libraries[0]?.name,
    date: form.elements.date.value,
  });
  location.href = playLink(list) + '&edit=1';
});

$('import').addEventListener('submit', async event => {
  event.preventDefault();
  const entry = libraries.find(l => l.name === event.target.elements.library.value) || libraries[0];
  const {tunes} = await loadLibrary(entry);
  const sets = setsFromOrder(tunes, oldOrder(entry, tunes));
  if (!sets.length) return message('No order numbers found to bring in.');
  const list = createList({name: `${entry.title || entry.name} (old order)`, kind: 'gig', library: entry.name, sets: 0});
  list.sets = sets;
  saveList(list, `fill ${list.name}`);
  render();
  message(`Made ${list.name} with ${sets.map(set => `${set.name}: ${set.items.length}`).join(', ')}.`);
});

$('undo').addEventListener('click', () => {
  const last = undo();
  if (last) message(`Undone: ${last.what}`);
  render();
});

// ---- Export, share and import ----

// Add a list from an exported file or a link. A list with the same name
// gets "(2)" added, so nothing is overwritten.
const libraryFor = name => libraries.find(l => l.name === name) || libraries[0];

async function importData(data) {
  const entry = libraryFor(data?.list?.library);
  const {tunes} = await loadLibrary(entry);
  addList(readList(data, tunes), entry);
}

function addList({list, unmatched}, entry) {
  const names = new Set(allLists().map(l => l.name));
  let name = list.name;
  for (let n = 2; names.has(name); n++) name = `${list.name} (${n})`;
  const created = createList({name, kind: list.kind, library: entry.name, sets: 0, date: list.date});
  created.sets = list.sets;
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
      // A short link: its tunes are found in the server's tunes file.
      const entry = libraryFor(shortLinkLibrary(code.slice(1)));
      const found = readShortLink(code.slice(1), (await loadLibrary(entry)).tunes);
      if (confirm(`Add the list “${describeList(found.list)}” to this browser?`)) addList(found, entry);
      return;
    }
    const data = await decodeLink(code);
    const count = (data.list?.sets || []).reduce((total, set) => total + (set.items?.length || 0), 0);
    if (confirm(`Add the list “${data.list?.name}” (${count} tunes) to this browser?`)) await importData(data);
  } catch (error) {
    message(`Couldn't open that link: ${error.message}`);
  }
}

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
