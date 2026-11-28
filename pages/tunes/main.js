// The Tunes page: look through a library's tunes, change their details (key,
// time signature, tempos, where the music starts), and add new ones.
//
// Changes are kept in this browser and used straight away when playing. To
// make them permanent, download the tunes file and copy it to the server
// (shared/library.js keeps the changes until the server's file has them).

import {rememberSettings} from '../../settings.js';
import {loadLibraries, loadLibrary, loadAll, editTune, addTune, forgetEdits, libraryFileText, libraryFolder, recordingURL, byTitle, tuneMatches, tuneName} from '../../shared/library.js';
import {allLists, getList, saveList, createList} from '../../shared/lists.js';
import {withEdits, loadSiteLists} from '../../shared/list-tools.js';
import {load, save} from '../../shared/storage.js';
import {download} from '../../shared/files.js';
import {Player} from '../../shared/player.js';
import {toSeconds, tenths, beatsPerBar, pickupBeats} from '../../shared/time.js';
import {el, tuneTitle} from '../../shared/dom.js';

const $ = id => document.getElementById(id);

const libraries = await loadLibraries();
const form = $('settings');
for (const entry of libraries) form.elements.library.add(new Option(entry.title || entry.name, entry.name));
$('library-choice').hidden = libraries.length < 2;

let library = null;
const message = text => { $('message').textContent = text; };

// Opened from the Play page's "Edit tune…": ?tune=<key>&back=<../play/...>.
// The tune's editor opens, and closing it goes back there.
const opened = new URLSearchParams(location.search);
let openKey = opened.get('tune');
const back = opened.get('back')?.startsWith('../play/') ? opened.get('back') : null;
if (openKey) history.replaceState(null, '', location.pathname);   // so the saved settings are used

// ---- The list ----

function details(tune) {
  const parts = [];
  if (tune.keySignature) parts.push(tune.keySignature);
  if (tune.time !== '4/4') parts.push(tune.time);
  const recorded = tune.bpm && `${tune.bpmEstimated ? '≈' : ''}${tune.bpm}`;
  if (tune.bpm) parts.push(tune.target && tune.target !== tune.bpm ? `${recorded} → ${tune.target} bpm` : `${recorded} bpm`);
  if (tune.bpmEstimated) parts.push('bpm estimated');
  if (tune.start) parts.push(`starts ${tenths(tune.start)}`);
  if (tune.pickup) parts.push(`pickup ${tune.pickup}`);
  if (!tune.src) parts.push('no recording');
  return parts.join(' · ');
}

function render() {
  const show = form.elements.show.value;
  const words = $('search').value;
  const tunes = [...library.tunes].sort(byTitle).filter(tune =>
    tuneMatches(tune, words)
    && (show === 'all' || (show === 'recorded' && tune.src) || (show === 'unrecorded' && !tune.src)
      || (show === 'estimated' && tune.bpmEstimated)
      || (show === 'changed' && (tune.changed || tune.added))));
  $('tunes').replaceChildren(...tunes.map(tune => {
    const li = el('li');
    const button = el('button', 'tune' + (tune.src ? '' : ' missing'));
    button.type = 'button';
    button.dataset.key = tune.key;
    const title = tuneTitle(tune);
    const badge = tune.added ? 'new' : tune.changed ? 'changed' : '';
    button.append(title, badge ? el('span', 'badge', badge) : el('span'), el('span', 'meta', details(tune)));
    const more = el('button', 'more', '⋯');
    more.type = 'button';
    more.dataset.key = tune.key;
    more.setAttribute('aria-label', `Add ${tune.title} to a list`);
    more.title = 'Add to a list';
    li.append(button, more);
    return li;
  }));
  if (!tunes.length) $('tunes').replaceChildren(el('li', 'note', 'No tunes match.'));

  const count = library.editCount;
  $('edits').hidden = !count;
  $('edits-count').textContent = `${count === 1 ? '1 tune' : `${count} tunes`} changed or added in this browser, not yet on the server.`;
  $('file-name').textContent = libraryFolder(library.entry) + 'tunes.json';
  $('mp3-folder').textContent = libraryFolder(library.entry) + 'mp3/';
}

$('search').addEventListener('input', render);
$('tunes').addEventListener('click', event => {
  const more = event.target.closest('.more')?.dataset.key;
  if (more) return openAddTo(library.byKey.get(more));
  const key = event.target.closest('.tune')?.dataset.key;
  if (key) openEditor(library.byKey.get(key));
});
$('add').addEventListener('click', () => openEditor(null));

$('download').addEventListener('click', () => {
  download('tunes.json', libraryFileText(library));
  message(`Downloaded tunes.json. Copy it to the server as ${libraryFolder(library.entry)}tunes.json, then reload this page.`);
});

$('forget').addEventListener('click', async () => {
  if (!confirm(`Forget the changes to ${library.editCount} tunes in this browser? The server's file stays as it is.`)) return;
  library = await forgetEdits(library);
  render();
  message('Changes forgotten.');
});

// ---- Adding a tune to a list (the ⋯ on each tune) ----

// Like the Play page's "+ Practice": one of your lists or the site's, or a
// new one; the tune goes at the end of its last set, as the whole tune (its
// loop and speed are set while playing it). The list chosen is offered first
// next time, here and there.
const addForm = $('add-form');
const LAST_LIST = 'practice-target';   // the Play page's "+ Practice" uses it too
let adding = null;   // the tune being added
let siteLists = null;   // loaded the first time (they need every library's tunes)

async function openAddTo(tune) {
  adding = tune;
  siteLists ??= await loadAll().then(all => loadSiteLists(all.tunes)).catch(() => []);
  const lists = [...allLists(), ...siteLists.map(withEdits)];
  const f = addForm.elements;
  $('add-title').textContent = `Add ${tuneName(tune)} to a list`;
  f.target.replaceChildren(...lists.map(l => new Option(l.name, l.id)), new Option('New list…', 'new'));
  const last = load(LAST_LIST, null);
  f.target.value = lists.some(l => l.id === last) ? last : (lists[0]?.id ?? 'new');
  f.newname.value = '';
  showNewName();
  $('add-to').showModal();
}

const showNewName = () => { $('add-new-name').hidden = addForm.elements.target.value !== 'new'; };
addForm.elements.target.addEventListener('change', showNewName);

addForm.addEventListener('submit', event => {
  if (event.submitter?.value !== 'ok') return;
  const f = addForm.elements;
  const target = f.target.value === 'new'
    ? createList({name: f.newname.value.trim() || 'Practice', sets: 1})
    : f.target.value.startsWith('site:') ? withEdits(siteLists.find(l => l.id === f.target.value)) : getList(f.target.value);
  save(LAST_LIST, target.id);
  const already = target.sets.some(set => set.items.some(item => item.tune === adding.key));
  target.sets[target.sets.length - 1].items.push({tune: adding.key});
  saveList(target, `add ${tuneName(adding)}`);
  const open = el('a', '', 'Open it');
  open.href = `../play/?list=${encodeURIComponent(target.id)}`;
  $('message').replaceChildren(`Added ${tuneName(adding)} to ${target.name}${already ? ' (it was in there already, so now it’s in twice)' : ''}. `, open);
});

// ---- The editor ----

const tuneForm = $('tune-form');
const player = new Player(document.querySelector('#editor audio'));
let editing = null;   // the tune being changed, or null when adding

function openEditor(tune) {
  editing = tune;
  const f = tuneForm.elements;
  const track = tune?.track ?? {};
  $('editor-title').textContent = tune ? 'Change tune' : 'Add a tune';
  $('editor-ok').textContent = tune ? 'Save' : 'Add';
  f.title.value = track.title ?? '';
  f.catalog.value = track.catalog ?? '';
  f.arranger.value = track.arranger ?? '';
  f.file.value = track.file ?? '';
  f.key.value = track.key ?? '';
  f.time.value = track.time ?? '';
  f.bpm.value = track.bpm ?? '';
  f.estimated.checked = !!track.bpm_estimated;
  taps = [];
  $('tap').textContent = 'Tap';
  f.target.value = track.target_bpm ?? '';
  f.target.placeholder = 'same as recording';
  f.start.value = track.start ? tenths(Number(track.start)) : '';
  f.pickup.value = track.pickup ?? '';
  $('editor-error').textContent = '';
  loadListen();
  $('editor').showModal();
}

// The small player: plays the recording named in the form.
function loadListen() {
  player.pause();
  const file = tuneForm.elements.file.value.trim();
  $('listen').hidden = $('listen-help').hidden = !file;
  if (!file) return;
  const start = startValue();
  player.load({src: recordingURL(library, file), start: Number.isNaN(start) ? 0 : start ?? 0});
}

function startValue() {
  const text = tuneForm.elements.start.value.trim();
  if (!text) return null;
  return /^[\d:.]+$/.test(text) ? toSeconds(text) : NaN;
}

tuneForm.elements.file.addEventListener('change', loadListen);
// A new start time: open the recording again there, so ▶ plays from it and
// you can hear whether it's right. (Reopening, as when the editor opens, lands
// on the time exactly; moving the playing recording can land seconds out.)
tuneForm.elements.start.addEventListener('input', () => {
  const start = startValue();
  if (start == null || Number.isNaN(start)) return;
  loadListen();
});
$('listen-play').addEventListener('click', () => player.toggle());

// The metronome, from what's in the form now, so a changed bpm is heard at once.
player.metronome = () => {
  const f = tuneForm.elements;
  const bpm = Number(f.bpm.value);
  const start = startValue();
  if (!$('listen-click').checked || !(bpm > 0) || Number.isNaN(start)) return null;
  const time = f.time.value.trim() || '4/4';
  const beat = 60 / bpm;
  return {beat, anchor: (start ?? 0) + pickupBeats(f.pickup.value, time) * beat, perBar: beatsPerBar(time)};
};
for (const name of ['bpm', 'time', 'pickup']) tuneForm.elements[name].addEventListener('input', () => player.silence());
$('listen-click').addEventListener('change', () => player.silence());
$('listen-back').addEventListener('click', loadListen);   // back to the start time, opened afresh
// Mark start and Tap fill in their boxes as typing would, so the same
// follow-up runs (reopening at the start, the metronome, the estimate box).
const typeInto = (input, value) => {
  input.value = value;
  input.dispatchEvent(new Event('input', {bubbles: true}));
};
$('mark-start').addEventListener('click', () => typeInto(tuneForm.elements.start, tenths(player.time)));
player.addEventListener('time', () => {
  $('listen-time').textContent = player.loading ? 'Loading…' : tenths(player.time);
  $('listen-play').textContent = player.playing ? '⏸' : '▶';
  $('listen-play').setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
});
$('editor').addEventListener('close', () => {
  player.pause();
  if (back) location.href = back;
});

const numberOrNull = text => (text.trim() === '' ? null : Number(text));

// Tap tempo: the bpm from the gaps between the last few taps (a pause of
// more than 2 seconds starts again). Typing or tapping a bpm means it's been
// checked, so the "estimate" box is cleared.
let taps = [];
$('tap').addEventListener('pointerdown', event => {
  event.preventDefault();
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  taps = taps.slice(-9);
  const tap = $('tap');
  tap.classList.add('tapping');
  setTimeout(() => tap.classList.remove('tapping'), 100);
  if (taps.length < 4) {
    tap.textContent = `Tap ${4 - taps.length}…`;
    return;
  }
  const gaps = taps.slice(1).map((t, i) => t - taps[i]).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  typeInto(tuneForm.elements.bpm, Math.round(60000 / median));   // also clears "estimate"
  tap.textContent = 'Tap';
});
tuneForm.elements.bpm.addEventListener('input', () => { tuneForm.elements.estimated.checked = false; });

tuneForm.addEventListener('submit', async event => {
  if (event.submitter?.value !== 'ok') return;
  event.preventDefault();   // close only once it's saved
  const f = tuneForm.elements;
  const start = startValue();
  if (Number.isNaN(start)) return void ($('editor-error').textContent = 'Music starts at: type a time like 0:07.5 or 7.5.');
  const time = f.time.value.trim();
  const fields = {
    title: f.title.value.trim(),
    catalog: f.catalog.value.trim().toUpperCase() || null,
    arranger: f.arranger.value.trim() || null,
    file: f.file.value.trim() || null,
    key: f.key.value.trim() || null,
    time: time && time !== '4/4' ? time : (editing?.track.time === '4/4' ? '4/4' : null),
    bpm: numberOrNull(f.bpm.value),
    bpm_estimated: f.estimated.checked && f.bpm.value.trim() ? true : null,
    target_bpm: numberOrNull(f.target.value),
    start: start ? Math.round(start * 10) / 10 : null,
    pickup: numberOrNull(f.pickup.value) || null,
  };
  if (!fields.title) return void ($('editor-error').textContent = 'A tune needs a title.');
  const barNotes = Number((time || '4/4').split('/')[0]);
  if (fields.pickup && fields.pickup >= barNotes) return void ($('editor-error').textContent = `Pickup: less than a bar (under ${barNotes}).`);

  // Check the recording is there, so a typo is caught now.
  if (fields.file && fields.file !== editing?.track.file) {
    const found = await fetch(recordingURL(library, fields.file), {method: 'HEAD'}).then(r => r.ok, () => false);
    if (!found && !confirm(`There's no ${libraryFolder(library.entry)}mp3/${fields.file} on the server yet. Save anyway?`)) return;
  }

  library = editing ? await editTune(library, editing, fields) : await addTune(library, fields);
  $('editor').close();
  render();
  message(`${editing ? 'Saved' : 'Added'} ${fields.title}. ${library.editCount ? 'Download the tunes file to keep it on the server.' : ''}`);
});

// ---- Start ----
// Last, so that everything above is ready before the library loads.
rememberSettings(form, {check: () => {
  const name = openKey?.split('/')[0];
  if (libraries.some(l => l.name === name)) form.elements.library.value = name;
}, onChange: async () => {
  const entry = libraries.find(l => l.name === form.elements.library.value) || libraries[0];
  if (library?.entry !== entry) {
    try {
      library = await loadLibrary(entry);
    } catch (error) {
      return message(`Couldn't load the tunes: ${error.message}`);
    }
  }
  render();
  if (openKey && library.byKey.has(openKey)) openEditor(library.byKey.get(openKey));
  openKey = null;
}});
