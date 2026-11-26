// The Play page: choose one of your lists, play through its sets, and edit it
// (add tunes, reorder by dragging, move between sets).
//
// Lists are made on the Lists page and kept in this browser (shared/lists.js).
// The tunes come from the library the list belongs to (shared/library.js).
// Each library also appears as "All tunes A–Z": every tune in the library,
// made fresh each time, so new tunes appear in it by themselves.
// Every list remembers the last tune played, to carry on from there.
//
// A practice list's items can be part of a tune and at a practice speed:
//   {tune, from?, to?, speed?, label?}
// from/to in seconds (with a `to`, it loops), speed as a fraction of
// performance tempo. "+ Practice" adds the playing tune (or its loop) to a
// practice list; the same tune can be added many times.

import {rememberSettings} from '../../settings.js';
import {loadConfig, loadLibrary, performanceRate, byTitle} from '../../shared/library.js';
import {allLists, getList, saveList, undo, lastChange, createList} from '../../shared/lists.js';
import {load, save} from '../../shared/storage.js';
import {Player} from '../../shared/player.js';
import {clock, toSeconds, barAt, barTime} from '../../shared/time.js';

const $ = id => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function button(text, className, label) {
  const node = el('button', className, text);
  node.type = 'button';
  if (label) node.setAttribute('aria-label', label);
  return node;
}

const config = await loadConfig();
const libraries = config.playlists || [];
const player = new Player(document.querySelector('audio'));

let list = null;        // the list shown
let library = null;     // its tunes: {tunes, byKey}
let editing = new URLSearchParams(location.search).has('edit');   // a new list opens ready to fill
let current = null;     // the item playing (an object inside list.sets)
let speed = 1;          // fraction of performance tempo
const rowOf = new Map();   // item → its <li>

// ---- Choosing a list ----

const form = $('settings');
const select = form.elements.list;
for (const saved of allLists()) select.add(new Option(saved.name, saved.id));
for (const entry of libraries) {
  select.add(new Option(libraries.length > 1 ? `All tunes A–Z: ${entry.title || entry.name}` : 'All tunes A–Z', 'all:' + entry.name));
}

// A list from storage, or the "All tunes" list of a library (its tunes are
// filled in once the library has loaded).
function findList(id) {
  if (!id?.startsWith('all:')) return getList(id);
  const entry = libraries.find(l => 'all:' + l.name === id);
  return entry && {id, name: 'All tunes A–Z', kind: 'all', library: entry.name, sets: []};
}

const settings = () => ({
  countIn: Number(form.elements.countin.value),
  click: form.elements.click.checked,
  stop: form.elements.stop.checked,
  hide: form.elements.hide.checked,
});

rememberSettings(form, {onChange: () => {
  if (select.value !== (list?.id ?? '')) openList(select.value);
  else if (list) render();
}});

async function openList(id) {
  const chosen = id && findList(id);
  if (!chosen) return showEmpty();
  const entry = libraries.find(l => l.name === chosen.library) || libraries[0];
  try {
    library = await loadLibrary(entry);
  } catch (error) {
    message(`Couldn't load the tunes: ${error.message}`);
    return;
  }
  if (chosen.kind === 'all') {
    chosen.sets = [{name: 'A–Z', items: [...library.tunes].sort(byTitle).map(tune => ({tune: tune.key}))}];
  }
  list = chosen;
  current = null;
  if (list.kind === 'all') editing = false;
  render();
  // Carry on from the last tune played in this list.
  const items = list.sets.flatMap(set => set.items);
  const last = load('position:' + list.id, null);
  const item = last && (items[last.index]?.tune === last.tune ? items[last.index] : items.find(i => i.tune === last.tune));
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
  help.append('You have no lists in this browser yet. Make a gig set list or a practice list on the ', link, '.');
  $('sets').replaceChildren(help);
  showUndo();
}

function message(text) { $('message').textContent = text; }

// ---- Showing the list ----

function render() {
  $('list-name').textContent = list.name;
  $('edit').hidden = list.kind === 'all';
  $('edit').textContent = editing ? 'Done' : 'Edit';
  $('edit').setAttribute('aria-pressed', editing);
  document.body.classList.toggle('editing', editing);
  rowOf.clear();
  $('sets').replaceChildren(...list.sets.map(renderSet));
  $('add-set-row').hidden = !editing;
  showUndo();
}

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
  const title = el('span', 'title', tune?.title ?? `${item.tune} (not in the library)`);
  if (item.label) title.append(el('span', 'note', item.label));
  main.append(el('span', 'pos', i + 1), title, el('span', 'meta', describe(tune, item)));
  row.append(main);
  if (editing || list.kind === 'practice') row.append(button('⋯', 'more', `Options for ${tune?.title ?? item.tune}`));
  return row;
}

function describe(tune, item = {}) {
  if (!tune) return '';
  if (!tune.src) return 'no recording';
  const parts = [];
  const section = describeSection(tune, item);
  if (section) parts.push(section);
  if (item.speed && item.speed !== 1) parts.push(`${Math.round(item.speed * 100)}%`);
  else if (tune.target && !section) parts.push(`${tune.target} bpm`);
  return parts.join(' · ');
}

// "bars ≈17–24", "1:05–1:32", "from bar ≈17"... or '' for the whole tune.
// A loop to the start of bar 25 is described as ending with bar 24.
function describeSection(tune, {from, to} = {}) {
  if (from == null && to == null) return '';
  const start = from ?? tune.start;
  if (tune.bpm) return to == null ? `from bar ≈${barAt(start, tune)}` : `bars ≈${barAt(start, tune)}–${barAt(to - 0.05, tune)}`;
  return to == null ? `from ${clock(start)}` : `${clock(start)}–${clock(to)}`;
}

// Which item a click inside the list was on.
function itemAt(node) {
  const row = node.closest('li.item');
  if (!row) return null;
  for (const [item, li] of rowOf) if (li === row) return item;
  return null;
}

const setIndexAt = node => Number(node.closest('section.set').dataset.set);
const titleOf = item => library.byKey.get(item.tune)?.title ?? item.tune;

$('sets').addEventListener('click', event => {
  const target = event.target;
  if (target.closest('.item-main')) {
    const item = itemAt(target);
    if (editing) openItemMenu(item);
    else playItem(item);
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
function saveAndKeep(what) {
  const path = current && locate(current);
  saveList(list, what);
  list = getList(list.id);
  current = path ? list.sets[path.set]?.items[path.index] ?? null : null;
  render();
}

function locate(item) {
  for (const [s, set] of list.sets.entries()) {
    const index = set.items.indexOf(item);
    if (index >= 0) return {set: s, index};
  }
  return null;
}

$('edit').addEventListener('click', () => { editing = !editing; render(); });

$('add-set').addEventListener('click', () => {
  const name = list.kind === 'gig' ? `Set ${list.sets.length + 1}` : `Part ${list.sets.length + 1}`;
  list.sets.push({name, items: []});
  saveAndKeep(`add ${name}`);
});

// ---- Undo ----

function showUndo() {
  const last = list?.kind === 'all' ? null : lastChange();
  $('undo').hidden = !last;
  if (last) $('undo').textContent = `Undo ${last.what}`;
}

$('undo').addEventListener('click', () => {
  const last = undo();
  if (!last) return;
  if (!list || last.id !== list.id) { location.reload(); return; }
  const key = current?.tune;
  list = getList(list.id);
  if (!list) { location.reload(); return; }
  current = key ? list.sets.flatMap(set => set.items).find(item => item.tune === key) ?? null : null;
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
  act('Change part and speed…', () => openPart({item}));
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
    if (item === current) current = null;
    saveAndKeep(`remove ${titleOf(item)}`);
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

$('sets').addEventListener('pointerdown', event => {
  const handle = event.target.closest('.handle');
  if (!handle) return;
  event.preventDefault();
  const row = handle.closest('li.item');
  row.classList.add('dragging');
  handle.setPointerCapture(event.pointerId);

  const onMove = moveEvent => {
    const y = moveEvent.clientY;
    if (y < 60) scrollBy(0, -12);
    else if (y > innerHeight - 60 - $('player').offsetHeight) scrollBy(0, 12);
    const under = document.elementFromPoint(moveEvent.clientX, y);
    const target = under?.closest('li.item');
    if (target && target !== row) {
      const box = target.getBoundingClientRect();
      if (y < box.top + box.height / 2) target.before(row);
      else target.after(row);
    } else if (!target) {
      const items = under?.closest('section.set')?.querySelector('ol.items');
      if (items && !items.contains(row)) items.append(row);
    }
  };
  const onUp = () => {
    handle.removeEventListener('pointermove', onMove);
    row.classList.remove('dragging');
    applyDragOrder();
  };
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp, {once: true});
  handle.addEventListener('pointercancel', onUp, {once: true});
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

function openPicker(s) {
  pickerSet = s;
  $('picker-title').textContent = `Add to ${list.sets[s].name}`;
  $('picker-search').value = '';
  renderPicker();
  $('picker').showModal();
  $('picker-search').focus();
}

function renderPicker() {
  const words = $('picker-search').value.trim().toLowerCase();
  const used = new Map();
  list.sets.forEach(set => set.items.forEach(item => used.set(item.tune, set.name)));
  const tunes = [...library.tunes].sort(byTitle).filter(tune => !words || tune.title.toLowerCase().includes(words));
  pickerShown = tunes.filter(tune => !used.has(tune.key));
  $('add-all').textContent = `Add all ${pickerShown.length} not in the list`;
  $('add-all').hidden = !pickerShown.length;
  $('picker-list').replaceChildren(...tunes.map(tune => {
    const li = el('li');
    const b = button(null, 'pick');
    b.dataset.key = tune.key;
    b.append(el('span', 'title', tune.title), el('span', 'meta', used.has(tune.key) ? `✓ in ${used.get(tune.key)}` : (tune.src ? '' : 'no recording')));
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
  saveAndKeep(`add ${library.byKey.get(key).title}`);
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
  current = item;
  speed = item.speed || 1;
  const flat = list.sets.flatMap(set => set.items);
  save('position:' + list.id, {tune: item.tune, index: flat.indexOf(item)});
  for (const [other, row] of rowOf) row.classList.toggle('playing', other === item);
  rowOf.get(item)?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  message('');
  $('now-title').textContent = tune.title;
  player.load({src: tune.src, title: tune.title, start: item.from ?? tune.start, loopEnd: item.to ?? null, rate: performanceRate(tune) * speed});
  showSpeed();
  if (autoplay) player.play();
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
  const {countIn, click} = settings();
  player.restart(countIn, click);
});

player.addEventListener('ended', () => {
  const next = step(1);
  if (!next) return message('End of the list.');
  // With "stop after each tune", the next one is ready but waits for Play.
  playItem(next, {autoplay: !settings().stop});
});

// ---- The player bar ----

function showTime() {
  const duration = player.duration;
  const fraction = t => duration ? Math.min(t / duration, 1) * 100 + '%' : '0%';
  $('bar-fill').style.width = fraction(player.time);
  const {on, start, end} = player.loop;
  for (const node of [$('bar-loop'), $('mark-start'), $('mark-end')]) node.hidden = !on || !duration;
  $('bar-loop').style.left = $('mark-start').style.left = fraction(start);
  $('bar-loop').style.width = duration ? (end - start) / duration * 100 + '%' : '0';
  $('mark-end').style.left = fraction(end);
  $('loop').setAttribute('aria-pressed', on);
  const tune = current && library.byKey.get(current.tune);
  const bar = tune?.bpm && barAt(player.time, tune);
  if (!player.counting) $('now-time').textContent = `${bar ? `bar ≈${bar} · ` : ''}${clock(player.time)} / ${clock(duration)}`;
  showSaveItem();
  const playing = player.playing || player.counting;
  $('play').textContent = playing ? '⏸' : '▶';
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  $('bar').setAttribute('aria-valuetext', clock(player.time));
}
player.addEventListener('time', showTime);

player.addEventListener('count', event => {
  const left = event.detail;
  $('restart').textContent = left ? left : '↺';
  if (left) $('now-time').textContent = `Starting in ${left}…`;
  showTime();
});

// Tap or drag on the bar to move; drag a marker to move the loop.
function timeAt(clientX) {
  const box = $('bar').getBoundingClientRect();
  return Math.min(Math.max(clientX - box.left, 0), box.width) / box.width * player.duration;
}

$('bar').addEventListener('pointerdown', event => {
  if (!player.duration) return;
  const mark = event.target.closest('.mark')?.id;
  const bar = $('bar');
  bar.setPointerCapture(event.pointerId);
  const update = e => {
    const t = timeAt(e.clientX);
    if (mark === 'mark-start') player.setLoop({start: Math.min(t, player.loop.end - 0.5)});
    else if (mark === 'mark-end') player.setLoop({end: Math.max(t, player.loop.start + 0.5)});
    else player.seek(t);
  };
  update(event);
  bar.addEventListener('pointermove', update);
  bar.addEventListener('pointerup', () => bar.removeEventListener('pointermove', update), {once: true});
});

$('bar').addEventListener('keydown', event => {
  const jump = {ArrowLeft: -5, ArrowRight: 5}[event.key];
  if (jump) { player.seek(player.time + jump); event.preventDefault(); }
});

$('set-a').addEventListener('click', () => {
  const start = player.time;
  player.setLoop({start, end: player.loop.end > start ? player.loop.end : player.duration});
});
$('set-b').addEventListener('click', () => player.setLoop({end: player.time, on: true}));
$('loop').addEventListener('click', () => player.setLoop({on: !player.loop.on}));

// Speed, as a percentage of performance tempo.
function showSpeed() {
  const tune = current && library.byKey.get(current.tune);
  const bpm = tune?.target ? ` · ${Math.round(tune.target * speed)}` : '';
  $('speed').textContent = `${Math.round(speed * 100)}%${bpm}`;
}

function setSpeed(value) {
  speed = Math.min(Math.max(Math.round(value * 100) / 100, 0.5), 1.25);
  const tune = current && library.byKey.get(current.tune);
  player.setRate(performanceRate(tune) * speed);
  showSpeed();
  showSaveItem();
}
$('slower').addEventListener('click', () => setSpeed(speed - 0.05));
$('faster').addEventListener('click', () => setSpeed(speed + 0.05));
$('speed').addEventListener('click', () => setSpeed(1));

// ---- Practice parts: "+ Practice", "Change part and speed…", Save ----

let partItem = null;   // the item being changed, or null when adding a new one
let partBase = null;   // the item the dialog is about

const partForm = $('part-form');
for (let percent = 50; percent <= 125; percent += 5) {
  partForm.elements.speed.add(new Option(percent === 100 ? '100% (performance)' : `${percent}%`, percent / 100));
}

// 65.25 → "1:05.3": precise enough for a loop, and readable.
const precise = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const round = t => Math.round(t * 10) / 10;

// "1:05", "65", "b17" or "bar 17" → seconds. A bar as the end means the end of that bar.
function parsePoint(text, tune, isEnd) {
  const value = text.trim().toLowerCase();
  if (!value) return {value: null};
  const bar = value.match(/^b(?:ar)?\s*(\d+)$/);
  if (bar) {
    if (!tune.bpm) return {error: 'Bars need the tune’s bpm in the tunes file.'};
    return {value: barTime(Number(bar[1]) + (isEnd ? 1 : 0), tune)};
  }
  if (/^[\d:.]+$/.test(value)) return {value: toSeconds(value)};
  return {error: `“${text}” isn’t a time (1:05) or a bar (b17).`};
}

function openPart({item = null} = {}) {
  partBase = item ?? current;
  if (!partBase) return message('Play a tune first.');
  partItem = item;
  const tune = library.byKey.get(partBase.tune);
  const f = partForm.elements;
  $('part-title').textContent = `${item ? 'Change' : 'Practise'} ${tune?.title ?? partBase.tune}`;
  $('part-ok').textContent = item ? 'Save' : 'Add';
  $('part-target').hidden = !!item;

  if (!item) {
    const practice = allLists().filter(l => l.kind === 'practice' && l.library === list.library);
    f.target.replaceChildren(...practice.map(l => new Option(l.name, l.id)), new Option('New practice list…', 'new'));
    const last = load('practice-target', null);
    f.target.value = practice.some(l => l.id === last) ? last : (practice[0]?.id ?? 'new');
  }
  const looping = !item && player.loop.on;
  const from = item ? item.from : (looping ? player.loop.start : null);
  const to = item ? item.to : (looping ? player.loop.end : null);
  f.from.value = from == null ? '' : precise(from);
  f.to.value = to == null ? '' : precise(to);
  f.speed.value = String(item ? (item.speed || 1) : speed);
  if (!f.speed.value) f.speed.value = '1';
  f.label.value = item?.label || '';
  f.newname.value = '';
  $('part-bars').textContent = tune?.bpm
    ? `Bar 1 is at ${precise(tune.start)} (${tune.bpm} bpm, ${tune.beats} beats a bar).`
    : 'Bars can be used once the tune has a bpm.';
  $('part-error').textContent = '';
  showNewName();
  $('part').showModal();
}

function showNewName() {
  $('part-new-name').hidden = !!partItem || partForm.elements.target.value !== 'new';
}
partForm.elements.target.addEventListener('change', showNewName);

$('part-whole').addEventListener('click', () => {
  partForm.elements.from.value = partForm.elements.to.value = '';
});
$('part-loop').addEventListener('click', () => {
  if (!player.loop.on || current?.tune !== partBase.tune) {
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
  const from = parsePoint(f.from.value, tune, false);
  const to = parsePoint(f.to.value, tune, true);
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
  if (f.label.value.trim()) part.label = f.label.value.trim();

  if (partItem) {
    const path = locate(partItem);
    if (!path) return;
    list.sets[path.set].items[path.index] = part;
    const wasPlaying = partItem === current;
    if (wasPlaying) current = part;
    saveAndKeep(`change ${tune.title}`);
    if (wasPlaying) playItem(current, {autoplay: player.playing});
    return;
  }

  let target;
  if (f.target.value === 'new') {
    target = createList({name: f.newname.value.trim() || 'Practice', kind: 'practice', library: list.library, sets: 1});
    const firstAll = [...select.options].find(option => option.value.startsWith('all:'));
    select.add(new Option(target.name, target.id), firstAll);
  } else {
    target = getList(f.target.value);
  }
  save('practice-target', target.id);
  if (target.id === list.id) {
    list.sets[list.sets.length - 1].items.push(part);
    saveAndKeep(`practise ${tune.title}`);
  } else {
    target.sets[target.sets.length - 1].items.push(part);
    saveList(target, `practise ${tune.title}`);
    showUndo();
  }
  message(`Added to ${target.name}: ${tune.title}${describeSection(tune, part) ? ', ' + describeSection(tune, part) : ''}.`);
});

$('practise').addEventListener('click', () => openPart());

// "Save" on a practice item: keep the loop and speed you're using now.
function partFromPlayer() {
  const part = {};
  if (player.loop.on) {
    part.from = round(player.loop.start);
    part.to = round(player.loop.end);
  } else if (current.from != null) {
    part.from = current.from;
  }
  if (speed !== 1) part.speed = speed;
  return part;
}

function showSaveItem() {
  let show = list?.kind === 'practice' && !!current && player.duration > 0;
  if (show) {
    const now = partFromPlayer();
    const same = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.05);
    show = !(same(now.from, current.from) && same(now.to, current.to) && same(now.speed ?? 1, current.speed ?? 1));
  }
  $('save-item').hidden = !show;
}

$('save-item').addEventListener('click', () => {
  const path = locate(current);
  if (!path) return;
  const {tune, label} = current;
  const part = {tune, ...partFromPlayer(), ...(label ? {label} : {})};
  list.sets[path.set].items[path.index] = part;
  current = part;
  saveAndKeep(`save ${titleOf(part)}`);
  showSaveItem();
});

// Space bar plays and pauses (except while typing).
document.addEventListener('keydown', event => {
  if (event.key !== ' ' || event.target.closest('input, select, textarea, button, [contenteditable], dialog')) return;
  event.preventDefault();
  $('play').click();
});

// Leave room at the bottom of the page for the player bar.
new ResizeObserver(() => document.body.style.setProperty('--player-height', $('player').offsetHeight + 'px')).observe($('player'));
showTime();
