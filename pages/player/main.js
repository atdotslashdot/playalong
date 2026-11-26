// The Player page: choose a playlist, play its tunes in order at the tempo you
// want to practise at, and loop a section.
//
// The playlists come from playlists.json in the site's root folder (not in
// git: it lists your own playlists), or playlists.example.json if there isn't
// one. See README.md for the file formats.

import {rememberSettings} from '../../settings.js';
import {toSeconds, toTime} from '../../shared/time.js';

const root = new URL('../../', import.meta.url);
const $ = id => document.getElementById(id);

const audio = document.querySelector('audio');
const tbody = document.querySelector('#playlist tbody');
const form = $('settings');
const status = $('status');

// ---- Loading playlists ----

async function loadJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} (${response.status})`);
  return response.json();
}

let playlists;
try {
  playlists = (await loadJSON(new URL('playlists.json', root))).playlists;
} catch {
  playlists = (await loadJSON(new URL('playlists.example.json', root))).playlists;
}

const select = form.elements.list;
for (const entry of playlists) select.add(new Option(entry.title || entry.name, entry.name));

// One entry per row: {track, key, row, order cell}. `playing` is the current one.
let rows = [];
let playing = null;
let playlist = null;   // the chosen entry from playlists.json
let loading = 0;       // stops a slow, older load from overwriting a newer one

async function showPlaylist() {
  const entry = playlists.find(p => p.name === select.value) || playlists[0];
  const ticket = ++loading;
  const url = new URL(entry.file, root);
  let data;
  try {
    data = await loadJSON(url);
  } catch (error) {
    status.textContent = `Couldn't load the playlist: ${error.message}`;
    return;
  }
  if (ticket !== loading) return;
  playlist = entry;
  buildRows(data.playlist || [], url, entry.targetBpmField || 'target_bpm');
  status.textContent = 'Choose a tune to play.';
}

rememberSettings(form, {onChange: showPlaylist});

// ---- The table ----

function cell(text, className) {
  const td = document.createElement('td');
  td.textContent = text ?? '';
  if (className) td.className = className;
  return td;
}

// Each row's key: stays the same if the playlist file is reordered; a repeated
// title gets a number so each row keeps its own order.
function rowKeys(tracks) {
  const seen = {};
  return tracks.map(track => {
    const key = track.file || track.title;
    seen[key] = (seen[key] || 0) + 1;
    return seen[key] > 1 ? key + '#' + seen[key] : key;
  });
}

function buildRows(tracks, playlistUrl, targetField) {
  const keys = rowKeys(tracks);
  const saved = savedOrder(keys);
  rows = tracks.map((track, index) => {
    const key = keys[index];

    const bpm = Number(track.bpm) || null;
    const target = Number(track[targetField]) || null;
    const src = track.file ? new URL(track.file, playlistUrl).href : null;

    const row = document.createElement('tr');
    const title = cell(track.title, src ? 'title' : 'title missing');
    const order = cell(saved[key] ?? track.order);
    try { order.contentEditable = 'plaintext-only'; } catch { order.contentEditable = 'true'; }
    order.className = 'order';
    row.append(title, order, cell(bpm), cell(target ?? bpm, target ? '' : 'missing'));
    return {track, key, src, bpm, target, row, order};
  });
  playing = null;
  sortRows();
  filterRows();
}

// Sorting: click a heading to sort by it, click again to reverse.
let sort = {by: 'order', reverse: false};
const compareText = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), undefined, {numeric: true, sensitivity: 'base'});
const sortValue = {
  title: r => r.track.title,
  order: r => r.order.textContent,
  bpm: r => r.bpm ?? Infinity,
  target: r => r.target ?? r.bpm ?? Infinity,
};
const tieBreak = {title: 'order', order: 'title', bpm: 'title', target: 'title'};

function compare(by, a, b) {
  const x = sortValue[by](a), y = sortValue[by](b);
  if (typeof x === 'number') return x === y ? 0 : x - y;   // (Infinity - Infinity is NaN)
  return compareText(x, y);
}

function sortRows() {
  const sign = sort.reverse ? -1 : 1;
  rows.sort((a, b) => sign * (compare(sort.by, a, b) || compare(tieBreak[sort.by], a, b)));
  tbody.replaceChildren(...rows.map(r => r.row));
  for (const button of document.querySelectorAll('[data-sort]')) {
    const th = button.parentElement;
    if (button.dataset.sort === sort.by) th.setAttribute('aria-sort', sort.reverse ? 'descending' : 'ascending');
    else th.removeAttribute('aria-sort');
  }
}

document.querySelector('#playlist thead').addEventListener('click', event => {
  const by = event.target.closest('[data-sort]')?.dataset.sort;
  if (!by) return;
  sort = {by, reverse: sort.by === by ? !sort.reverse : false};
  sortRows();
});

// Search: show only the rows containing the text.
function filterRows() {
  const words = $('search').value.trim().toLowerCase();
  for (const r of rows) r.row.hidden = !!words && !r.row.textContent.toLowerCase().includes(words);
}
$('search').addEventListener('input', filterRows);

// ---- Playing ----

tbody.addEventListener('click', event => {
  if (!event.target.closest('td.title')) return;
  const r = rows.find(r => r.row.contains(event.target));
  if (r.src) play(r);
  else status.textContent = `No recording yet for ${r.track.title}`;
});

function play(r) {
  playing = r;
  for (const other of rows) other.row.classList.toggle('playing', other === r);
  r.row.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  status.textContent = `Playing: ${r.track.title}`;

  // Play at the target tempo: e.g. recorded at 200 bpm, target 180 → 0.90.
  // defaultPlaybackRate survives the reset that loading a new file does.
  const rate = r.bpm && r.target ? Number((r.target / r.bpm).toFixed(2)) : 1;
  setRate(rate);
  audio.src = r.src;
  audio.play().catch(() => { /* the browser may need a click first */ });
}

// The next row with a recording, in the order shown (skipping hidden rows).
function playNext() {
  const shown = rows.filter(r => !r.row.hidden);
  const from = shown.indexOf(playing);
  const next = shown.slice(from + 1).find(r => r.src);
  if (next) play(next);
}
audio.addEventListener('ended', playNext);
audio.addEventListener('error', () => {
  if (playing) status.textContent = `Couldn't play ${playing.track.title}: is ${playing.track.file} on the server?`;
});

// ---- Speed ----

function setRate(rate) {
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  $('rate').value = rate;
  $('rate-value').value = rate.toFixed(2);
}
$('rate').addEventListener('input', event => setRate(Number(event.target.value)));

// ---- Order numbers ----
// Edited order numbers are kept in this browser, per playlist, when you press
// Save. Sorting by Order uses what's in the table.

const orderKey = () => 'order:' + playlist.name;

// keys: each row's key, in the playlist file's order.
function savedOrder(keys) {
  try {
    const saved = localStorage.getItem(orderKey());
    if (saved) return JSON.parse(saved);
    // Optional: bring over order numbers saved by an older version of this
    // page, which stored them by row number under "uidValues".
    const old = playlist.importOldOrder && localStorage.getItem('uidValues');
    if (old) {
      const text = html => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
      return Object.fromEntries(JSON.parse(old).filter(({uid}) => keys[uid]).map(({uid, value}) => [keys[uid], text(value)]));
    }
  } catch { /* storage blocked or unreadable */ }
  return {};
}

$('save').addEventListener('click', () => {
  const values = Object.fromEntries(rows.map(r => [r.key, r.order.textContent.trim()]));
  try {
    localStorage.setItem(orderKey(), JSON.stringify(values));
    status.textContent = 'Order saved.';
  } catch {
    status.textContent = "Couldn't save: this browser is blocking storage.";
  }
  sortRows();
});

$('reset').addEventListener('click', () => {
  if (!confirm('Forget the saved order numbers for this playlist?')) return;
  try { localStorage.removeItem(orderKey()); } catch { /* storage blocked */ }
  for (const r of rows) r.order.textContent = r.track.order ?? '';
  sortRows();
});

$('set-all').addEventListener('click', () => {
  for (const r of rows) r.order.textContent = 'ZZZZ';
});

// Enter finishes editing an order number instead of adding a line.
tbody.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.classList.contains('order')) {
    event.preventDefault();
    event.target.blur();
  }
});

// ---- Loop ----

let loopStart = 0, loopEnd = 0;
const highlight = $('loop-highlight');
const handles = {start: $('handle-start'), end: $('handle-end')};

function showLoop() {
  $('start').value = toTime(loopStart);
  $('end').value = toTime(loopEnd);
  const duration = audio.duration;
  const show = duration > 0 && loopStart < loopEnd;
  highlight.hidden = handles.start.hidden = handles.end.hidden = !show;
  if (!show) return;
  const width = audio.clientWidth;
  const left = loopStart / duration * width;
  const right = loopEnd / duration * width;
  highlight.style.left = left + 'px';
  highlight.style.width = (right - left) + 'px';
  handles.start.style.left = left + 'px';
  handles.end.style.left = right + 'px';
}

audio.addEventListener('loadedmetadata', () => {
  loopStart = 0;
  loopEnd = audio.duration;
  showLoop();
});

audio.addEventListener('timeupdate', () => {
  if ($('loop').checked && (audio.currentTime < loopStart || audio.currentTime >= loopEnd)) {
    audio.currentTime = loopStart;
  }
});

$('set-start').addEventListener('click', () => { loopStart = audio.currentTime; showLoop(); });
$('set-end').addEventListener('click', () => { loopEnd = audio.currentTime; $('loop').checked = true; showLoop(); });
$('start').addEventListener('change', event => { loopStart = toSeconds(event.target.value); showLoop(); });
$('end').addEventListener('change', event => { loopEnd = toSeconds(event.target.value); showLoop(); });
window.addEventListener('resize', showLoop);

// Dragging the handles (mouse, touch or pen).
for (const [which, handle] of Object.entries(handles)) {
  handle.addEventListener('pointerdown', event => {
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  handle.addEventListener('pointermove', event => {
    if (!handle.hasPointerCapture(event.pointerId) || !audio.duration) return;
    const box = audio.getBoundingClientRect();
    const time = Math.min(Math.max(event.clientX - box.left, 0), box.width) / box.width * audio.duration;
    if (which === 'start') loopStart = Math.min(time, loopEnd - 1);
    else loopEnd = Math.max(time, loopStart + 1);
    showLoop();
  });
}

// Restart: back to the loop start, then a 5 second count-in before playing.
$('restart').addEventListener('click', event => {
  const button = event.currentTarget;
  audio.pause();
  audio.currentTime = loopStart;
  let left = 5;
  button.disabled = true;
  button.textContent = left;
  const timer = setInterval(() => {
    left -= 1;
    button.textContent = left;
    if (left > 0) return;
    clearInterval(timer);
    button.textContent = 'Restart';
    button.disabled = false;
    audio.play();
  }, 1000);
});
