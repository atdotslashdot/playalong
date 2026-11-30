// The Play page: choose one of your lists, play through its sets, and edit it
// (add tunes, reorder by dragging, move between sets).
//
// Lists are made on the Lists page and kept in this browser (shared/lists.js);
// a list can hold tunes from any library (shared/library.js). After your
// lists come the site's lists (lists.json, read-only) and, for each library,
// "All tunes A–Z": every tune in it, made fresh each time, so new tunes appear
// in it by themselves.
// Every list remembers the last tune played, to carry on from there.
//
// A list's items can be part of a tune and at a practice speed:
//   {tune, from?, to?, loop?, speed?, label?}
// from/to in seconds (with a `to` it loops, unless loop is false), speed as a
// fraction of performance tempo, label your own description of it.
// Changing A, B, the loop or the speed while an item plays saves it to that
// item straight away. In read-only lists (All tunes A–Z, the site's lists) the
// A and B of each tune are remembered in this browser, even with the loop off.
// "+ Practice" adds the playing tune (or its loop) to a list; the same tune
// can be added many times.

import {rememberSettings} from '../../settings.js';
import {loadAll, performanceRate, byTitle, tuneMatches, tuneName} from '../../shared/library.js';
import {allLists, getList, saveList, undo, lastChange, createList, listDate} from '../../shared/lists.js';
import {exportList, printList, shareList, copyList, emptyList, removeList, restoreList, withEdits, loadSiteLists} from '../../shared/list-tools.js';
import {el, tuneTitle} from '../../shared/dom.js';
import {load, save} from '../../shared/storage.js';
import {Player} from '../../shared/player.js';
import {clock, toSeconds, beatsPerBar, pickupBeats} from '../../shared/time.js';

const $ = id => document.getElementById(id);

function button(text, className, label) {
  const node = el('button', className, text);
  node.type = 'button';
  if (label) node.setAttribute('aria-label', label);
  return node;
}

// Every library's tunes: {libraries, tunes, byKey}.
const library = await loadAll();
const libraries = library.libraries.map(l => l.entry);
const siteLists = await loadSiteLists(library.tunes);
const player = new Player(document.querySelector('audio'));

let list = null;        // the list shown
let editing = new URLSearchParams(location.search).has('edit');   // a new list opens ready to fill
let current = null;     // the item playing (an object inside list.sets)
let speed = 1;          // fraction of performance tempo
let loopSet = false;    // whether A and B have been set for the playing item (the loop may be off)
let view = null;        // the zoomed-in part of the bar, {from, to} in seconds, or null
let counting = null;    // the count-in's bar and beat, while it counts
const rowOf = new Map();   // item → its <li>
const LOOPS = 'loops';     // {tuneKey: {from, to}}: A and B last used with a tune in All tunes A–Z

// ---- Choosing a list ----

const form = $('settings');
const select = form.elements.list;
// Your lists (newest date first), the site's lists, then each library's "All tunes".
function fillSelect() {
  const chosen = select.value;
  select.replaceChildren();
  for (const saved of allLists()) select.add(new Option(saved.name, saved.id));
  for (const site of siteLists) select.add(new Option(withEdits(site).name, site.id));
  for (const entry of libraries) {
    select.add(new Option(libraries.length > 1 ? `All tunes A–Z: ${entry.title || entry.name}` : 'All tunes A–Z', 'all:' + entry.name));
  }
  select.value = chosen;
}
fillSelect();

// A list from storage, one of the site's lists (with this browser's edits),
// or a library's "All tunes", which is read-only.
function findList(id) {
  if (id?.startsWith('site:')) {
    const site = siteLists.find(l => l.id === id);
    return site && withEdits(site);
  }
  if (!id?.startsWith('all:')) return getList(id);
  const entry = libraries.find(l => 'all:' + l.name === id);
  if (!entry) return null;
  const tunes = library.tunes.filter(tune => tune.library === entry.name).sort(byTitle);
  return {id, name: 'All tunes A–Z', readOnly: true, sets: [{name: 'A–Z', items: tunes.map(tune => ({tune: tune.key}))}]};
}

const settings = () => ({
  countIn: Number(form.elements.countin.value),   // bars
  click: form.elements.click.checked,
  loopCount: form.elements.loopcount.checked,
  stop: form.elements.stop.checked,
  hide: form.elements.hide.checked,
});

async function openList(id) {
  const chosen = id && findList(id);
  if (!chosen) return showEmpty();
  list = chosen;
  clearPlayer();
  if (list.readOnly) editing = false;
  render();
  const failed = [...library.failed, ...siteLists.failed.map(file => `${file} isn't a list`)];
  if (failed.length) message(`Couldn't load: ${failed.join('; ')}`);
  // Carry on from the last tune played in this list.
  const item = findAgain(load('position:' + list.id, null));
  if (item && library.byKey.get(item.tune)?.src) {
    playItem(item, {autoplay: false});
    message(`Carry on from ${titleOf(item)}: press ▶.`);
  }
}

function showEmpty() {
  list = null;
  $('list-name').textContent = 'Play';
  $('edit').hidden = true;
  const help = el('p', 'empty');
  const link = el('a', '', 'Lists page');
  link.href = '../lists/';
  help.append('You have no lists in this browser yet. Make one on the ', link, '.');
  $('sets').replaceChildren(help);
  showUndo();
}

function message(text) { $('message').textContent = text; }

// ---- Showing the list ----

function render() {
  $('list-name').textContent = list.name;
  $('edit').hidden = !!list.readOnly;
  $('edit').textContent = editing ? 'Done' : 'Edit';
  $('edit').setAttribute('aria-pressed', editing);
  document.body.classList.toggle('editing', editing);
  rowOf.clear();
  $('sets').replaceChildren(...list.sets.map(renderSet));
  $('add-set-row').hidden = !editing;
  $('list-tools').hidden = !editing;
  // The site's lists can't be deleted, but this browser's edits to them can be undone.
  document.querySelector('[data-tool="delete"]').hidden = !!list.siteList;
  document.querySelector('[data-tool="restore"]').hidden = !list.edited;
  if (editing) {
    if (document.activeElement !== $('tool-name')) $('tool-name').value = list.name;
    $('tool-date').value = listDate(list);
  }
  if (select.selectedOptions[0] && !list.readOnly) select.selectedOptions[0].text = list.name;
  showUndo();
  findRows();
}

// ---- Searching the list ----
// Hides the rows that don't match (by title, catalog number or description); the list's
// order and what plays next are unchanged. Playing a found tune clears it.

function findRows() {
  const words = $('find').value.trim().toLowerCase();
  let shown = 0;
  for (const [item, row] of rowOf) {
    const tune = library.byKey.get(item.tune);
    const found = tune ? tuneMatches(tune, words) : titleOf(item).toLowerCase().includes(words);
    row.hidden = !!words && !found && !(item.label || '').toLowerCase().includes(words);
    if (!row.hidden) shown += 1;
  }
  for (const section of $('sets').querySelectorAll('section.set')) {
    section.hidden = !!words && !section.querySelector('li.item:not([hidden])');
  }
  $('find-count').textContent = words ? (shown ? `${shown} found` : 'none found') : '';
}

$('find').addEventListener('input', () => {
  findRows();
  scrollToFind();
});

// While the search box has the keyboard, hide the player (the box is at the
// top already). Taking it away again waits a moment, so a tap on a result
// isn't caught by the player bar coming back under the finger.
let findTimer;
// Scroll so the row, and the rows before and after it, are in view between
// the top bar and the player bar (centring the row when they aren't).
function showRow(row, behavior = 'smooth') {
  if (!row) return;
  const rows = [...$('sets').querySelectorAll('li.item:not([hidden])')];
  const at = rows.indexOf(row);
  const around = [rows[at - 1], row, rows[at + 1]].filter(Boolean);
  const bar = $('player').getBoundingClientRect();
  const bottom = bar.height ? bar.top : innerHeight;
  const above = $('top').getBoundingClientRect().bottom;
  const first = around[0].getBoundingClientRect().top, end = around.at(-1).getBoundingClientRect().bottom;
  if (first >= above && end <= bottom) return;   // all in view already
  const box = row.getBoundingClientRect();
  scrollTo({top: scrollY + box.top - above - Math.max(0, (bottom - above - box.height) / 2), behavior});
}

// While searching, the results start just under the top bar.
function scrollToFind() {
  if (!document.body.classList.contains('finding')) return;
  const sets = $('sets').getBoundingClientRect().top + scrollY;
  scrollTo({top: Math.max(0, sets - $('top').offsetHeight - 8)});
}
$('find').addEventListener('focus', () => {
  clearTimeout(findTimer);
  document.body.classList.add('finding');
  setTimeout(scrollToFind, 300);   // after the keyboard has opened
});
$('find').addEventListener('blur', () => {
  findTimer = setTimeout(() => document.body.classList.remove('finding'), 400);
});
$('find').addEventListener('keydown', event => {
  if (event.key === 'Escape') { $('find').value = ''; findRows(); }
});

function renderSet(set, s) {
  const section = el('section', 'set');
  section.dataset.set = s;
  const head = el('div', 'set-head');
  head.append(el('h2', '', set.name), el('span', 'count', set.items.length === 1 ? '1 tune' : `${set.items.length} tunes`));
  if (editing) {
    head.append(button('Rename', 'rename-set'));
    if (!set.items.length && list.sets.length > 1) head.append(button('Remove', 'remove-set'));
  }
  const items = el('ol', 'items');
  const shown = settings().hide && !editing ? set.items.filter(item => library.byKey.get(item.tune)?.src) : set.items;
  items.append(...shown.map((item, i) => renderItem(item, i)));
  section.append(head, items);
  if (editing) section.append(button('+ Add tunes', 'add-tunes'));
  else if (!set.items.length) section.append(el('p', 'hint', 'No tunes yet: press Edit to add some.'));
  return section;
}

function renderItem(item, i) {
  const tune = library.byKey.get(item.tune);
  const row = el('li', 'item');
  rowOf.set(item, row);
  if (!tune?.src) row.classList.add('missing');
  if (item === current) row.classList.add('playing');
  if (editing) row.append(el('span', 'handle', '≡'));
  const main = button(null, 'item-main');
  const title = tune ? tuneTitle(tune) : el('span', 'title', `${item.tune} (not in the library)`);
  if (item.label && !wholeTune(item)) title.append(el('span', 'note', item.label));
  main.append(el('span', 'pos', i + 1), title, el('span', 'meta', describe(tune, item)));
  row.append(main);
  if (!list.readOnly) row.append(button('⋯', 'more', `Options for ${tune?.title ?? item.tune}`));
  return row;
}

// A speed as a tempo: "≈150 bpm" when the tune has one (≈ if it's an estimate),
// else a percentage of performance speed.
function tempoText(tune, speed = 1) {
  if (!tune?.target) return `${Math.round(speed * 100)}%`;
  return `${tune.bpmEstimated && tune.target === tune.bpm ? '≈' : ''}${Math.round(tune.target * speed)} bpm`;
}

function describe(tune, item = {}) {
  if (!tune) return '';
  if (!tune.src) return 'no recording';
  const parts = [];
  const section = describeSection(tune, item);
  if (section) parts.push(section);
  parts.push(tempoText(tune, item.speed || 1));
  if (tune.time !== '4/4') parts.unshift(tune.time);
  if (tune.keySignature) parts.unshift(tune.keySignature);
  return parts.join(' · ');
}

// An item with its loop turned off plays the whole tune (its A, B and note are kept).
function wholeTune(item) { return item.to != null && item.loop === false; }

// "1:05–1:32 ⟲", "from 1:05"... or '' for the whole tune.
function describeSection(tune, {from, to, loop} = {}) {
  if ((from == null && to == null) || (to != null && loop === false)) return '';
  const start = from ?? tune.start;
  if (to == null) return `from ${clock(start)}`;
  return `${clock(start)}–${clock(to)} ⟲`;
}

// Which item a click inside the list was on.
function itemAt(node) {
  const row = node.closest('li.item');
  if (!row) return null;
  for (const [item, li] of rowOf) if (li === row) return item;
  return null;
}

const setIndexAt = node => Number(node.closest('section.set').dataset.set);
function titleOf(item) {
  const tune = library.byKey.get(item.tune);
  return tune ? tuneName(tune) : item.tune;
}

$('sets').addEventListener('click', event => {
  const target = event.target;
  if (target.closest('.item-main')) {
    const item = itemAt(target);
    if (scrubbed) scrubbed = false;   // the end of a sideways drag, not a tap
    else if (editing) openItemMenu(item);
    else if (item === current) player.toggle();   // the playing tune: pause, or carry on
    else {
      playItem(item);
      if ($('find').value) {
        $('find').value = '';
        findRows();
        showRow(rowOf.get(item), 'instant');
      }
    }
  } else if (target.closest('.more')) {
    openItemMenu(itemAt(target));
  } else if (target.closest('.add-tunes')) {
    openPicker(setIndexAt(target));
  } else if (target.closest('.rename-set')) {
    const set = list.sets[setIndexAt(target)];
    const name = prompt('Name of this set', set.name)?.trim();
    if (name) { set.name = name; saveAndKeep(`rename ${name}`); }
  } else if (target.closest('.remove-set')) {
    const s = setIndexAt(target);
    const [removed] = list.sets.splice(s, 1);
    saveAndKeep(`remove ${removed.name}`);
  }
});

// Save, keeping `current` pointing at the playing item (saving reloads the
// list from storage, which makes new objects).
function saveAndKeep(what, options) {
  const place = placeOf(current);
  saveList(list, what, options);
  list = findList(list.id);
  current = findAgain(place);
  render();
}

// The playing item's place in the list, to find it again once the list has
// been reloaded (after a save, Undo or Restore, or when the list reopens):
// the same position if it's still that tune, else the first of that tune.
const placeOf = item => (item ? {tune: item.tune, index: list.sets.flatMap(set => set.items).indexOf(item)} : null);
function findAgain(place) {
  if (!place) return null;
  const items = list.sets.flatMap(set => set.items);
  return items[place.index]?.tune === place.tune ? items[place.index] : items.find(item => item.tune === place.tune) ?? null;
}

function locate(item) {
  for (const [s, set] of list.sets.entries()) {
    const index = set.items.indexOf(item);
    if (index >= 0) return {set: s, index};
  }
  return null;
}

$('edit').addEventListener('click', () => {
  editing = !editing;
  if (editing) player.pause();   // the player is hidden while editing
  render();
});
$('cog').addEventListener('click', () => $('play-options').showModal());

// ---- The whole list (edit mode) ----

$('tool-name').addEventListener('change', () => {
  const name = $('tool-name').value.trim();
  if (!name) { $('tool-name').value = list.name; return; }
  if (name !== list.name) { list.name = name; saveAndKeep(`rename ${name}`); }
});
$('tool-date').addEventListener('change', () => {
  const date = $('tool-date').value;
  if (!date) { $('tool-date').value = listDate(list); return; }
  list.date = date;
  saveAndKeep(`date ${list.name}`);
  fillSelect();   // lists are in date order
});

// Show another list (after a copy or delete), or the first one.
function switchTo(id) {
  fillSelect();
  select.value = id ?? select.options[0]?.value ?? '';
  updateSettings();
}

const tools = {
  copy() {
    const copy = copyList(list);
    if (!copy) return;
    switchTo(copy.id);
    message(`Made ${copy.name}, dated today: change the date above if it's for another day.`);
  },
  empty() {
    if (!emptyList(list)) return;
    list = findList(list.id);
    clearPlayer();
    render();
  },
  async export() { message(await exportList(list)); },
  async print() { message(await printList(list)); },
  async share() { const text = await shareList(list); if (text) message(text); },
  delete() {
    const name = list.name;
    if (!removeList(list)) return;
    player.pause();
    editing = false;
    switchTo(null);
    message(`Deleted ${name}.`);
  },
  restore() {
    const place = placeOf(current);
    if (!restoreList(list)) return;
    list = findList(list.id);
    // The loaded tune takes its loop, speed and note from the site's version.
    const item = findAgain(place);
    if (item) applyItem(item);
    else clearPlayer();
    fillSelect();
    render();
    message(`${list.name} is as it is on the site again.`);
  },
};
$('list-tools').addEventListener('click', event => {
  const tool = event.target.closest('[data-tool]')?.dataset.tool;
  if (tool) tools[tool]();
});

$('add-set').addEventListener('click', () => {
  const name = `Set ${list.sets.length + 1}`;
  list.sets.push({name, items: []});
  saveAndKeep(`add ${name}`);
});

// ---- Undo ----

function showUndo() {
  const last = list?.readOnly ? null : lastChange();
  $('undo').hidden = !last;
  if (last) $('undo').textContent = `Undo ${last.what}`;
}

$('undo').addEventListener('click', () => {
  const last = undo();
  if (!last) return;
  if (!list || last.id !== list.id) { location.reload(); return; }
  const place = placeOf(current);
  list = findList(list.id);
  if (!list) { location.reload(); return; }
  const item = findAgain(place);
  if (item) applyItem(item);
  else clearPlayer();
  render();
  message(`Undone: ${last.what}`);
});

// ---- Item menu (edit mode) ----

function openItemMenu(item) {
  const path = locate(item);
  if (!path) return;
  const set = list.sets[path.set];
  $('item-menu-title').textContent = titleOf(item);
  const actions = [];
  const act = (text, run) => {
    const b = button(text);
    b.addEventListener('click', () => { $('item-menu').close(); run(); });
    actions.push(b);
  };
  act('Clone (practise it twice)', () => {
    set.items.splice(path.index + 1, 0, structuredClone(item));
    saveAndKeep(`clone ${titleOf(item)}`);
  });
  if (path.index > 0) act('Move up', () => move(item, path.set, path.index - 1));
  if (path.index < set.items.length - 1) act('Move down', () => move(item, path.set, path.index + 1));
  list.sets.forEach((other, s) => {
    if (s !== path.set) act(`Move to ${other.name}`, () => move(item, s, other.items.length));
  });
  act('Remove from list', () => {
    set.items.splice(path.index, 1);
    if (item === current) clearPlayer();
    saveAndKeep(`remove ${titleOf(item)}`);
  });
  // The one tune editor is on the Tunes page; it comes back here afterwards.
  if (library.byKey.has(item.tune)) act('Edit tune…', () => {
    save('position:' + list.id, {tune: item.tune, index: list.sets.flatMap(s => s.items).indexOf(item)});
    const back = `../play/?list=${encodeURIComponent(list.id)}`;
    location.href = `../tunes/?tune=${encodeURIComponent(item.tune)}&back=${encodeURIComponent(back)}`;
  });
  $('item-menu-actions').replaceChildren(...actions);
  $('item-menu').showModal();
}

function move(item, toSet, toIndex) {
  const from = locate(item);
  list.sets[from.set].items.splice(from.index, 1);
  list.sets[toSet].items.splice(toIndex, 0, item);
  saveAndKeep(`move ${titleOf(item)}`);
}

// ---- Dragging to reorder (edit mode; mouse, touch or pen) ----

// The row moves to where the finger is as it goes. Moving the row out of
// and back into the page makes the browser drop a pointer capture, so the
// drag is followed on the whole window instead.
$('sets').addEventListener('pointerdown', event => {
  const handle = event.target.closest('.handle');
  if (!handle || event.button > 0) return;
  event.preventDefault();
  const row = handle.closest('li.item');
  row.classList.add('dragging');
  document.body.classList.add('dragging-item');
  const pointer = event.pointerId;

  const onMove = moveEvent => {
    if (moveEvent.pointerId !== pointer) return;
    moveEvent.preventDefault();
    const y = moveEvent.clientY;
    if (y < 60) scrollBy(0, -12);
    else if (y > innerHeight - 60 - $('player').offsetHeight) scrollBy(0, 12);
    const under = document.elementFromPoint(moveEvent.clientX, y);
    const target = under?.closest('#sets li.item');
    if (target && target !== row) {
      const box = target.getBoundingClientRect();
      if (y < box.top + box.height / 2) target.before(row);
      else target.after(row);
    } else if (!target) {
      const items = under?.closest('#sets section.set')?.querySelector('ol.items');
      if (items && !items.contains(row)) items.append(row);
    }
  };
  const onUp = upEvent => {
    if (upEvent.pointerId !== pointer) return;
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
    row.classList.remove('dragging');
    document.body.classList.remove('dragging-item');
    applyDragOrder();
  };
  addEventListener('pointermove', onMove, {passive: false});
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
});

// ---- Sliding sideways on the playing tune moves the time ----

// Like dragging on the bar, but from wherever the time is: pressing doesn't
// move it, only the distance slid does (the row's width is the bar's span).
// Up and down still scrolls the list.
let scrubbed = false;   // a slide just ended, so the click that follows isn't a tap
$('sets').addEventListener('pointerdown', event => {
  scrubbed = false;
  const main = event.target.closest('.item-main');
  if (!main || editing || event.button > 0 || !player.duration || itemAt(main) !== current) return;
  const pointer = event.pointerId;
  const startX = event.clientX, startTime = player.time, width = main.offsetWidth;
  const {from, to} = view ?? {from: 0, to: player.duration};
  let sliding = false;
  const onMove = moveEvent => {
    if (moveEvent.pointerId !== pointer) return;
    const dx = moveEvent.clientX - startX;
    if (!sliding) {
      if (Math.abs(dx) < 8) return;
      sliding = true;
      try { main.setPointerCapture(pointer); } catch { /* the pointer has gone */ }
    }
    player.seek(Math.min(Math.max(startTime + dx / width * (to - from), 0), player.duration));
  };
  const onUp = upEvent => {
    if (upEvent.pointerId !== pointer) return;
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
    scrubbed = sliding && upEvent.type === 'pointerup';
  };
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
});

function applyDragOrder() {
  const itemOf = new Map([...rowOf].map(([item, li]) => [li, item]));
  const before = JSON.stringify(list.sets);
  for (const section of $('sets').querySelectorAll('section.set')) {
    const set = list.sets[Number(section.dataset.set)];
    set.items = [...section.querySelectorAll('li.item')].map(li => itemOf.get(li));
  }
  if (JSON.stringify(list.sets) === before) return render();
  saveAndKeep('reorder');
}

// ---- Adding tunes ----

let pickerSet = 0;
let pickerShown = [];   // tunes in the picker not yet in the list

// "From": each library, or all of them. It starts on the library most of
// the list's tunes come from, else the one last used.
const pickerFrom = $('picker-from');
for (const entry of libraries) pickerFrom.add(new Option(entry.title || entry.name, entry.name));
pickerFrom.add(new Option('All libraries', ''));
$('picker-from-label').hidden = libraries.length < 2;
const libraryTitle = name => libraries.find(entry => entry.name === name)?.title || name;

function usualLibrary() {
  const counts = new Map();
  for (const item of list.sets.flatMap(set => set.items)) {
    const name = library.byKey.get(item.tune)?.library;
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  const most = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const last = load('picker-from', null);
  return most ?? (libraries.some(entry => entry.name === last) || last === '' ? last : libraries[0]?.name ?? '');
}

pickerFrom.addEventListener('change', () => {
  save('picker-from', pickerFrom.value);
  renderPicker();
  $('picker-search').focus();
});

function openPicker(s) {
  pickerSet = s;
  $('picker-title').textContent = `Add to ${list.sets[s].name}`;
  pickerFrom.value = usualLibrary();
  $('picker-search').value = '';
  renderPicker();
  $('picker').showModal();
  $('picker-search').focus();
}

function renderPicker() {
  const words = $('picker-search').value.trim().toLowerCase();
  const used = new Map();
  list.sets.forEach(set => set.items.forEach(item => used.set(item.tune, set.name)));
  const from = pickerFrom.value;
  const tunes = library.tunes.filter(tune => (!from || tune.library === from) && tuneMatches(tune, words)).sort(byTitle);
  pickerShown = tunes.filter(tune => !used.has(tune.key));
  $('add-all').textContent = `Add all ${pickerShown.length} not in the list`;
  $('add-all').hidden = !pickerShown.length;
  $('picker-list').replaceChildren(...tunes.map(tune => {
    const li = el('li');
    const b = button(null, 'pick');
    b.dataset.key = tune.key;
    const where = !from && libraries.length > 1 ? libraryTitle(tune.library) : '';
    const name = tuneTitle(tune, {library: !where});   // the library is in the details already
    const state = used.has(tune.key) ? `✓ in ${used.get(tune.key)}` : (tune.src ? '' : 'no recording');
    b.append(name, el('span', 'meta', [where, state].filter(Boolean).join(' · ')));
    if (!tune.src) b.classList.add('missing');
    li.append(b);
    return li;
  }));
}

$('picker-search').addEventListener('input', renderPicker);
$('add-all').addEventListener('click', () => {
  const count = pickerShown.length;
  if (count > 10 && !confirm(`Add ${count} tunes to ${list.sets[pickerSet].name}?`)) return;
  list.sets[pickerSet].items.push(...pickerShown.map(tune => ({tune: tune.key})));
  saveAndKeep(`add ${count} tunes`);
  renderPicker();
});
$('picker-list').addEventListener('click', event => {
  const key = event.target.closest('.pick')?.dataset.key;
  if (!key) return;
  list.sets[pickerSet].items.push({tune: key});
  saveAndKeep(`add ${tuneName(library.byKey.get(key))}`);
  renderPicker();
});

// ---- Playing ----

const playable = () => list ? list.sets.flatMap(set => set.items).filter(item => library.byKey.get(item.tune)?.src) : [];

function playItem(item, {autoplay = true} = {}) {
  const tune = library.byKey.get(item.tune);
  if (!tune?.src) {
    message(`No recording yet for ${titleOf(item)}.`);
    return;
  }
  const setup = itemSetup(item, tune);
  const flat = list.sets.flatMap(set => set.items);
  save('position:' + list.id, {tune: item.tune, index: flat.indexOf(item)});
  for (const [other, row] of rowOf) row.classList.toggle('playing', other === item);
  showRow(rowOf.get(item));
  message('');
  $('now-title').textContent = tuneName(tune);
  view = null;
  player.load({src: tune.src, title: tune.title, start: setup.start, loop: setup.loop, rate: performanceRate(tune) * setup.speed});
  showItem(item, setup);
  if (autoplay) player.play();
}

// What an item asks of the player: its loop (in All tunes A–Z, the A and B
// last used with the tune, with the loop off), where it starts, and its speed.
// Used both when it's loaded (playItem) and when it changes (applyItem).
function itemSetup(item, tune) {
  const remembered = list.readOnly && item.to == null && load(LOOPS, {})[item.tune];
  const loop = item.to != null ? {start: item.from ?? tune.start, end: item.to, on: item.loop !== false}
    : remembered ? {start: remembered.from, end: remembered.to, on: false} : null;
  return {loop, start: wholeTune(item) ? tune.start : item.from ?? tune.start, speed: item.speed || 1};
}

// The controls for the item now in the player.
function showItem(item, setup) {
  current = item;
  loopSet = !!setup.loop;
  speed = setup.speed;
  $('label').value = item.label || '';
  showSpeed();
}

// Nothing in the player (the playing item has left the list, or another list opened).
function clearPlayer() {
  player.unload();
  current = null;
  loopSet = false;
  speed = 1;
  view = null;
  $('label').value = '';
  $('now-title').textContent = 'Nothing playing';
  for (const row of rowOf.values()) row.classList.remove('playing');
  showSpeed();
}

function step(direction) {
  const items = playable();
  if (!items.length) return null;
  const here = items.indexOf(current);
  if (here < 0) return items[0];
  return items[here + direction] ?? null;
}

$('next').addEventListener('click', () => {
  const next = step(1);
  if (next) playItem(next, {autoplay: player.playing});
});

$('prev').addEventListener('click', () => {
  // Like a music player: back to the start of this tune first, then the one before.
  if (current && player.time - player.startPoint > 3) return player.seek(player.startPoint);
  const prev = step(-1);
  if (prev) playItem(prev, {autoplay: player.playing});
});

$('play').addEventListener('click', () => {
  if (!current) {
    const first = step(1);
    if (first) playItem(first);
    return;
  }
  player.toggle();
});

$('restart').addEventListener('click', () => {
  if (!current) {
    const first = step(1);
    if (!first) return;
    playItem(first, {autoplay: false});
  }
  player.restart();
});

player.addEventListener('ended', () => {
  const next = step(1);
  if (!next) return message('End of the list.');
  // With "stop after each tune", the next one is ready but waits for Play.
  playItem(next, {autoplay: !settings().stop});
});

// ---- The player bar ----

function showTime() {
  $('label').classList.toggle('off', loopSet && !player.loop.on);
  const duration = player.duration;
  const {from, to} = view ?? {from: 0, to: duration};
  const span = to - from;
  const place = t => (span > 0 ? (t - from) / span * 100 : 0);
  const clampPct = pct => Math.min(Math.max(pct, 0), 100);
  $('bar-fill').style.width = clampPct(place(player.time)) + '%';
  const {on, start, end} = player.loop;
  const show = loopSet && duration > 0;
  $('bar-loop').hidden = !show;
  $('mark-start').hidden = !show || place(start) < 0 || place(start) > 100;
  $('mark-end').hidden = !show || place(end) < 0 || place(end) > 100;
  const left = clampPct(place(start)), right = clampPct(place(end));
  $('bar-loop').style.left = left + '%';
  $('bar-loop').style.width = (right - left) + '%';
  $('mark-start').style.left = place(start) + '%';
  $('mark-end').style.left = place(end) + '%';
  $('bar').classList.toggle('loop-off', !on);
  $('bar').classList.toggle('zoomed', !!view);
  $('loop').setAttribute('aria-pressed', on);
  $('zoom').setAttribute('aria-pressed', !!view);
  $('zoom').textContent = view ? 'Zoom out' : 'Zoom in';
  // The bar's scale, and where A and B are.
  $('scale').classList.toggle('zoomed', !!view);
  $('scale-from').textContent = view ? precise(from) : clock(from);
  $('scale-to').textContent = view ? precise(to) : clock(to);
  $('scale-what').textContent = view ? 'Zoomed in on the loop' : '';
  $('fine').hidden = !show;
  $('fine').classList.toggle('zoomed', !!view);   // on a phone it shows only zoomed in
  for (const [input, value] of [[$('a-time'), start], [$('b-time'), end]]) {
    if (document.activeElement !== input) input.value = precise(value);
  }
  $('loop-length').textContent = show ? `${(end - start).toFixed(1)} s${on ? '' : ' · loop off'}` : '';
  for (const [mark, name, value] of [[$('mark-start'), 'A', start], [$('mark-end'), 'B', end]]) {
    mark.querySelector('.mark-label').textContent = mark.classList.contains('dragging') ? `${name} ${precise(value)}` : name;
  }
  if (!player.counting) $('now-time').textContent = player.loading ? 'Loading…' : `${clock(player.time)} / ${clock(duration)}`;
  const playing = player.playing || player.counting;
  // During the count-in the big button shows where it is: "1·3" is bar 1, beat 3.
  $('play').textContent = counting ? (counting.bars > 1 ? `${counting.bar}·${counting.beat}` : counting.beat) : playing ? '⏸' : '▶';
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  $('bar').setAttribute('aria-valuetext', clock(player.time));
}
player.addEventListener('time', showTime);

// The count-in: bars of the tune's time signature at the speed it's playing.
// A tune's pickup is counted in only when playing from where its music
// starts, not from a loop or part that starts elsewhere.
player.countIn = () => {
  const {countIn, click, loopCount} = settings();
  const tune = current && library.byKey.get(current.tune);
  const perBar = beatsPerBar(tune?.time);
  const bpm = (tune?.target || 120) * speed;
  const fromTop = tune && Math.abs(player.startPoint - tune.start) < 0.05;
  const pickup = fromTop ? pickupBeats(tune.pickup, tune.time) : 0;
  return {beats: countIn * perBar, perBar, interval: 60 / bpm, pickup, click, everyLoop: loopCount};
};

player.addEventListener('count', event => {
  counting = event.detail;
  if (counting) $('now-time').textContent = counting.bars > 1 ? `Count-in: bar ${counting.bar} of ${counting.bars}, beat ${counting.beat}` : `Count-in: beat ${counting.beat}`;
  showTime();
});

// Tap or drag on the bar to move; drag a marker to move the loop.
function timeAt(clientX) {
  const box = $('bar').getBoundingClientRect();
  const {from, to} = view ?? {from: 0, to: player.duration};
  return from + Math.min(Math.max(clientX - box.left, 0), box.width) / box.width * (to - from);
}

$('bar').addEventListener('pointerdown', event => {
  if (!player.duration) return;
  const mark = event.target.closest('.mark')?.id;
  const bar = $('bar');
  bar.setPointerCapture(event.pointerId);
  if (mark) $(mark).classList.add('dragging');
  const update = e => {
    const t = timeAt(e.clientX);
    if (mark === 'mark-start') player.setLoop({start: Math.min(t, player.loop.end - 0.5)});
    else if (mark === 'mark-end') player.setLoop({end: Math.max(t, player.loop.start + 0.5)});
    else player.seek(t);
  };
  update(event);
  bar.addEventListener('pointermove', update);
  const done = () => {
    bar.removeEventListener('pointermove', update);
    if (mark) {
      $(mark).classList.remove('dragging');
      loopMoved(mark === 'mark-start' ? 'start' : 'end');
    }
  };
  bar.addEventListener('pointerup', done, {once: true});
  bar.addEventListener('pointercancel', done, {once: true});
});

$('bar').addEventListener('keydown', event => {
  const jump = {ArrowLeft: -5, ArrowRight: 5}[event.key];
  if (jump) { player.seek(player.time + jump); event.preventDefault(); }
});

// A and B set the loop points; they are kept (and remembered for the tune)
// when the loop is turned off.
$('set-a').addEventListener('click', () => {
  if (!current) return;
  const start = player.time;
  player.setLoop({start, end: loopSet && player.loop.end > start + 0.5 ? player.loop.end : player.duration});
  loopMoved('start');
});
$('set-b').addEventListener('click', () => {
  if (!current) return;
  const end = player.time;
  const tuneStart = library.byKey.get(current.tune)?.start || 0;
  const start = loopSet && player.loop.start < end - 0.5 ? player.loop.start : (tuneStart < end - 0.5 ? tuneStart : 0);
  player.setLoop({start, end, on: true});
  loopMoved('end');
});
// The loop's note ("bars 9–16"): saved with the loop; greyed while the loop is off.
$('label').addEventListener('change', () => storeInItem());

// With no A and B yet, Loop loops the whole tune: A where its music starts,
// B at the end (both can then be moved). It plays on from where it is.
$('loop').addEventListener('click', () => {
  if (!current || !player.duration) return;
  if (!loopSet) {
    player.setLoop({start: library.byKey.get(current.tune)?.start || 0, end: player.duration, on: true});
    loopSet = true;
    return rememberLoop();
  }
  player.setLoop({on: !player.loop.on});
  storeInItem();
});

// Zoom: the bar shows just the loop (or 20 seconds around here), so A and B can
// be dragged exactly; ◀ ▶ then move them a tenth of a second at a time.
$('zoom').addEventListener('click', () => {
  const duration = player.duration;
  if (view || !duration) {
    view = null;
  } else if (loopSet) {
    const {start, end} = player.loop;
    const pad = Math.max(2, (end - start) * 0.2);
    view = {from: Math.max(0, start - pad), to: Math.min(duration, end + pad)};
  } else {
    view = {from: Math.max(0, player.time - 10), to: Math.min(duration, player.time + 10)};
  }
  showTime();
});

// ◀ ▶ move A or B a tenth of a second. Holding one down keeps moving it
// (a second for each second held); the loop is saved, and you hear the new
// point, when you let go.
function nudge(which, by) {
  const value = player.loop[which] + by;
  player.setLoop(which === 'start' ? {start: Math.min(value, player.loop.end - 0.5)} : {end: Math.max(value, player.loop.start + 0.5)});
  loopSet = true;
}

// Whenever A or B changes, however it was moved (dragged, ◀ ▶, typed, or
// the A and B buttons): save it, and go to the new A (or just before the
// new B) to hear it, so ▶ and ↺ start from there.
function loopMoved(which) {
  loopSet = true;
  rememberLoop();
  player.seek(which === 'start' ? player.loop.start : Math.max(player.loop.start, player.loop.end - 2));
}

$('fine').addEventListener('pointerdown', event => {
  const control = event.target.closest('[data-nudge]');
  if (!control || event.button > 0) return;
  event.preventDefault();
  const which = control.dataset.nudge, by = Number(control.dataset.by);
  nudge(which, by);
  let repeat;
  const hold = setTimeout(() => { repeat = setInterval(() => nudge(which, by), 100); }, 400);
  const stop = () => {
    clearTimeout(hold);
    clearInterval(repeat);
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) control.removeEventListener(type, stop);
    loopMoved(which);
  };
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) control.addEventListener(type, stop);
});

// From the keyboard (Enter or Space on a focused button), one step at a time.
$('fine').addEventListener('click', event => {
  const control = event.target.closest('[data-nudge]');
  if (!control || event.detail !== 0) return;
  nudge(control.dataset.nudge, Number(control.dataset.by));
  loopMoved(control.dataset.nudge);
});
$('fine').addEventListener('contextmenu', event => {
  if (event.target.closest('[data-nudge]')) event.preventDefault();   // no long-press menu on phones
});

// Typing a time for A or B.
$('fine').addEventListener('change', event => {
  const input = event.target.closest('[data-point]');
  if (!input) return;
  const {value, error} = parsePoint(input.value);
  if (error || value == null) {
    message(error || 'Type a time like 1:05.3.');
    showTime();
    return;
  }
  const which = input.dataset.point;
  player.setLoop(which === 'start' ? {start: Math.min(value, player.loop.end - 0.5)} : {end: Math.max(value, player.loop.start + 0.5)});
  input.blur();
  loopMoved(which);
});
$('fine').addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.matches('[data-point]')) event.target.blur();
});


// After A or B moves: save it to the item, or (in a read-only list) remember it for the tune.
function rememberLoop() {
  if (!current) return;
  if (storeInItem()) return showTime();
  const loops = load(LOOPS, {});
  loops[current.tune] = {from: round(player.loop.start), to: round(player.loop.end)};
  save(LOOPS, loops);
  note('A and B remembered for this tune.');
  showTime();
}

// Clear A–B: no loop any more, and no note for it; the item is the whole tune
// again, from the tune's own start (Undo brings it back). The music plays on.
function clearLoop() {
  if (!current || !loopSet) return;
  loopSet = false;
  view = null;
  player.setLoop({on: false});
  player.setStart(library.byKey.get(current.tune)?.start || 0);
  $('label').value = '';
  if (list.readOnly) {
    const loops = load(LOOPS, {});
    delete loops[current.tune];
    save(LOOPS, loops);
    note('A and B cleared.');
  } else {
    // Without its old from, to and loop first, as partFromPlayer keeps current.from.
    const path = locate(current);
    const {from, to, loop, ...rest} = current;
    if (path) list.sets[path.set].items[path.index] = rest;
    current = rest;
    storeInItem();
  }
  showTime();
}
$('clear-loop').addEventListener('click', clearLoop);

// Speed, as a fraction of performance tempo, shown as a tempo.
function showSpeed() {
  const tune = current && library.byKey.get(current.tune);
  $('speed').textContent = tempoText(tune, speed);
  $('speed').title = `${Math.round(speed * 100)}% of performance speed: tap to go back to 100%`;
}

function setSpeed(value) {
  speed = Math.min(Math.max(Math.round(value * 10000) / 10000, 0.5), 1.25);
  const tune = current && library.byKey.get(current.tune);
  player.setRate(performanceRate(tune) * speed);
  showSpeed();
  storeInItem();
}

// − and + move 1 bpm (1% for a tune without a tempo); holding one down repeats.
function nudgeSpeed(direction) {
  const tune = current && library.byKey.get(current.tune);
  if (!tune?.target) return setSpeed(speed + direction * 0.01);
  setSpeed((Math.round(tune.target * speed) + direction) / tune.target);
}
for (const [id, direction] of [['slower', -1], ['faster', 1]]) {
  const b = $(id);
  let timer = null;
  const stop = () => { clearTimeout(timer); timer = null; };
  const repeat = delay => { nudgeSpeed(direction); timer = setTimeout(() => repeat(Math.max(40, delay * 0.85)), delay); };
  b.addEventListener('pointerdown', event => {
    event.preventDefault();
    try { b.setPointerCapture(event.pointerId); } catch { /* the pointer has gone */ }
    nudgeSpeed(direction);
    timer = setTimeout(() => repeat(150), 450);   // held: keep going, a little faster
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(name, stop);
  b.addEventListener('contextmenu', event => event.preventDefault());   // a long press isn't a menu
  b.addEventListener('click', event => { if (event.detail === 0) nudgeSpeed(direction); });   // keyboard
}
$('speed').addEventListener('click', () => setSpeed(1));

// ---- Practice parts: "+ Practice" ----

let partBase = null;   // the item the dialog is about

const partForm = $('part-form');
for (let percent = 50; percent <= 125; percent += 5) {
  partForm.elements.speed.add(new Option(percent === 100 ? '100% (performance)' : `${percent}%`, percent / 100));
}

// 65.25 → "1:05.3": precise enough for a loop, and readable.
const precise = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const round = t => Math.round(t * 10) / 10;

// "1:05", "1:05.3" or "65" → seconds.
function parsePoint(text) {
  const value = text.trim();
  if (!value) return {value: null};
  if (/^[\d:.]+$/.test(value)) return {value: toSeconds(value)};
  return {error: `“${text}” isn’t a time like 1:05.`};
}

function openPart() {
  partBase = current;
  if (!partBase) return message('Play a tune first.');
  const tune = library.byKey.get(partBase.tune);
  const f = partForm.elements;
  $('part-title').textContent = `Practise ${tune ? tuneName(tune) : partBase.tune}`;
  const lists = [...allLists(), ...siteLists.map(withEdits)];
  f.target.replaceChildren(...lists.map(l => new Option(l.name, l.id)), new Option('New list…', 'new'));
  const last = load('practice-target', null);
  f.target.value = lists.some(l => l.id === last) ? last : (lists[0]?.id ?? 'new');
  // The A and B in use (even with the loop off).
  f.from.value = loopSet ? precise(player.loop.start) : '';
  f.to.value = loopSet ? precise(player.loop.end) : '';
  // The speed playing now (set with − and +) is offered too, if it isn't a 5% step.
  f.speed.querySelector('.now')?.remove();
  if (![...f.speed.options].some(option => Number(option.value) === speed)) {
    const now = new Option('', String(speed));
    now.className = 'now';
    f.speed.add(now, [...f.speed.options].find(option => Number(option.value) > speed) ?? null);
  }
  // The speeds as tempos for this tune: "≈120 bpm (80%)".
  for (const option of f.speed.options) {
    const percent = Math.round(Number(option.value) * 100);
    const name = percent === 100 ? '100%, performance' : `${percent}%`;
    option.text = tune?.target ? `${tempoText(tune, Number(option.value))} (${name})` : (percent === 100 ? '100% (performance)' : name);
  }
  f.speed.value = String(speed);
  f.newname.value = '';
  $('part-error').textContent = '';
  showNewName();
  $('part').showModal();
}

function showNewName() {
  $('part-new-name').hidden = partForm.elements.target.value !== 'new';
}
partForm.elements.target.addEventListener('change', showNewName);

$('part-whole').addEventListener('click', () => {
  partForm.elements.from.value = partForm.elements.to.value = '';
});
$('part-loop').addEventListener('click', () => {
  if (!loopSet || current?.tune !== partBase.tune) {
    $('part-error').textContent = 'Set a loop first: play the tune and press A and B.';
    return;
  }
  partForm.elements.from.value = precise(player.loop.start);
  partForm.elements.to.value = precise(player.loop.end);
});

partForm.addEventListener('submit', event => {
  if (event.submitter?.value !== 'ok') return;
  const tune = library.byKey.get(partBase.tune);
  const f = partForm.elements;
  const from = parsePoint(f.from.value);
  const to = parsePoint(f.to.value);
  const error = from.error || to.error
    || (to.value != null && to.value <= (from.value ?? tune.start) ? 'To must be after From.' : '');
  if (error) {
    event.preventDefault();   // keep the dialog open
    $('part-error').textContent = error;
    return;
  }
  const part = {tune: partBase.tune};
  if (from.value != null) part.from = round(from.value);
  if (to.value != null) part.to = round(to.value);
  if (Number(f.speed.value) !== 1) part.speed = Number(f.speed.value);
  const label = $('label').value.trim();   // the note in the player
  if (label) part.label = label;

  let target;
  if (f.target.value === 'new') {
    target = createList({name: f.newname.value.trim() || 'Practice', sets: 1});
    const firstAll = [...select.options].find(option => option.value.startsWith('all:'));
    select.add(new Option(target.name, target.id), firstAll);
  } else {
    target = findList(f.target.value);
  }
  save('practice-target', target.id);
  if (target.id === list.id) {
    list.sets[list.sets.length - 1].items.push(part);
    saveAndKeep(`practise ${tuneName(tune)}`);
  } else {
    target.sets[target.sets.length - 1].items.push(part);
    saveList(target, `practise ${tuneName(tune)}`);
    showUndo();
  }
  message(`Added to ${target.name}: ${tuneName(tune)}${describeSection(tune, part) ? ', ' + describeSection(tune, part) : ''}.`);
});

$('practise').addEventListener('click', () => openPart());

// An item is whatever you set while it plays: this saves the loop and
// speed in use to it. Repeated changes of the same item share one Undo step.
function partFromPlayer() {
  const part = {};
  if (loopSet) {
    part.from = round(player.loop.start);
    part.to = round(player.loop.end);
    if (!player.loop.on) part.loop = false;
  } else if (current.from != null) {
    part.from = current.from;
  }
  if (speed !== 1) part.speed = speed;
  return part;
}

function storeInItem() {
  if (!list || list.readOnly || !current) return false;
  const path = locate(current);
  if (!path) return false;
  const {tune} = current;
  const label = $('label').value.trim();
  const part = {tune, ...partFromPlayer(), ...(label ? {label} : {})};
  list.sets[path.set].items[path.index] = part;
  current = part;
  saveAndKeep(`change ${titleOf(part)}`, {merge: true});
  note(`Saved to this item: ${describeSection(library.byKey.get(tune), part) || 'whole tune'}${part.speed ? ` · ${tempoText(library.byKey.get(tune), part.speed)}` : ''}.`);
  return true;
}

// Put an item's loop, start and speed into the player without reloading it.
function applyItem(item) {
  const tune = library.byKey.get(item.tune);
  const setup = itemSetup(item, tune);
  player.setLoop(setup.loop ? {...setup.loop} : {on: false});
  player.setStart(setup.start);
  player.setRate(performanceRate(tune) * setup.speed);
  showItem(item, setup);
}

// A short note under the player about what just happened.
let noteTimer;
function note(text) {
  $('player-note').textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { $('player-note').textContent = ''; }, 6000);
}

// Space bar plays and pauses (except while typing).
document.addEventListener('keydown', event => {
  if (editing || event.key !== ' ' || event.target.closest('input, select, textarea, button, [contenteditable], dialog')) return;
  event.preventDefault();
  $('play').click();
});

// Leave room at the bottom of the page for the player bar.
new ResizeObserver(() => document.body.style.setProperty('--player-height', $('player').offsetHeight + 'px')).observe($('player'));
showTime();

// ---- Start ----
// Last, so that everything above is ready before the first list opens.
const updateSettings = rememberSettings(form, {onChange: () => {
  if (select.value !== (list?.id ?? '')) openList(select.value);
  else if (list) render();
}});
