// shared/library.js — loading the tunes from the server.
//
// libraries.json in the site's root folder names the libraries (falling back
// to libraries.example.json): {"libraries": [{name, title}]}. Each library is a
// folder, libraries/<name>/, holding
//   tunes.json  {"tunes": [{title, catalog?, arranger?, file?, bpm?, bpm_estimated?, target_bpm?, start?, pickup?, key?, time?, id?}]}
//   mp3/        the recordings ("file" is a name in this folder)
// See README.md for what each field means.
//
// A tune's key is its library's name, "/", then its id, file or title, e.g.
// "example/example-tune-1.mp3", so a list can hold tunes from any library.

import {load, save, remove} from './storage.js';

const root = new URL('../', import.meta.url);

export async function loadJSON(url) {
  // no-cache: check with the server each time (cheap when unchanged), so an
  // edited tunes file shows up on the next reload.
  const response = await fetch(url, {cache: 'no-cache'});
  if (!response.ok) throw new Error(`${url} (${response.status})`);
  return response.json();
}

// The libraries: [{name, title}].
let config;
export function loadLibraries() {
  config ||= loadJSON(new URL('libraries.json', root))
    .catch(() => loadJSON(new URL('libraries.example.json', root)))
    .then(file => file.libraries || []);
  return config;
}

// A tune's key within its library: its id, else its file, else its title; a
// repeat gets "#2", "#3"... It mustn't change when the file is reordered.
export function tuneKeys(tracks) {
  const seen = {};
  return tracks.map(track => {
    const key = track.id || track.file || track.title;
    seen[key] = (seen[key] || 0) + 1;
    return seen[key] > 1 ? key + '#' + seen[key] : key;
  });
}

// ---- Your edits to the tunes ----
// Changes you make on the Tunes page are kept in this browser, on top of the
// server's file, until you download the file and copy it to the server:
//   {changes: {tuneKey: {field: value, ...}}, added: [track, ...]}
// Fields use the file's own names (title, file, bpm, start, key, time...);
// null removes a field. Changes the server's file already has are dropped.

const editsKey = entry => 'tune-edits:' + entry.name;
const blank = value => value == null || value === '';
const sameValue = (a, b) => (blank(a) && blank(b)) || String(a) === String(b);
const withoutBlanks = track => Object.fromEntries(Object.entries(track).filter(([, value]) => !blank(value)));

// The server's tracks with the edits on top, and the edits still needed.
export function applyEdits(serverTracks, edits = {}) {
  const serverKeys = tuneKeys(serverTracks);
  // Changes for tunes the file doesn't have (yet) are kept, unused.
  const changes = Object.fromEntries(Object.entries(edits.changes || {}).filter(([key]) => !serverKeys.includes(key)));
  const merged = serverTracks.map((track, i) => {
    const change = edits.changes?.[serverKeys[i]];
    if (!change) return track;
    const needed = Object.fromEntries(Object.entries(change).filter(([field, value]) => !sameValue(track[field], value)));
    if (!Object.keys(needed).length) return track;
    changes[serverKeys[i]] = needed;
    return withoutBlanks({...track, ...needed});
  });
  const onServer = new Set(serverTracks.map(track => track.file || track.title));
  const added = (edits.added || []).filter(track => !onServer.has(track.file || track.title)).map(withoutBlanks);
  return {tracks: [...merged, ...added], edits: {changes, added}};
}

const cache = new Map();

// The tunes of one library (an entry from libraries.json), with your edits:
// {entry, folder (its URL), tunes: [tune], byKey: Map, edits, editCount, ...}. A tune is
// {key, library, title, catalog, arranger, file, src, bpm, target, start, keySignature, time, index,
//  track (its fields as in the file), changed, added}.
export function loadLibrary(entry, {fresh = false} = {}) {
  if (fresh || !cache.has(entry.name)) cache.set(entry.name, fetchLibrary(entry));
  return cache.get(entry.name);
}

async function fetchLibrary(entry) {
  const folder = new URL(`libraries/${entry.name}/`, root);
  const file = await loadJSON(new URL('tunes.json', folder));
  const serverTracks = file.tunes || [];
  const {tracks, edits} = applyEdits(serverTracks, load(editsKey(entry), {}));
  save(editsKey(entry), edits);   // forget edits the server now has
  const keys = tuneKeys(tracks);
  const serverKeys = tuneKeys(serverTracks);
  const tunes = tracks.map((track, index) => {
    const bpm = Number(track.bpm) || null;
    return {
      key: `${entry.name}/${keys[index]}`,
      library: entry.name,
      index,
      title: track.title || '(untitled)',
      catalog: track.catalog || '',   // the band's number for it, e.g. "V16"
      arranger: track.arranger || '',   // to tell apart two arrangements of a tune
      file: track.file || null,
      src: track.file ? new URL(`mp3/${track.file}`, folder).href : null,   // see recordingURL
      bpm,
      bpmEstimated: !!track.bpm_estimated,   // worked out from the recording, not yet checked by ear
      target: Number(track.target_bpm) || bpm,
      start: Number(track.start) || 0,
      pickup: Number(track.pickup) || 0,   // notes before bar 1, in the time signature's (crotchets in 4/4, quavers in 6/8)
      keySignature: track.key || '',
      time: track.time || '4/4',
      track,
      added: index >= serverTracks.length,
      changed: index < serverTracks.length && !!edits.changes[serverKeys[index]],
    };
  });
  return {
    entry, folder, file, serverTracks, edits, tunes,
    byKey: new Map(tunes.map(tune => [tune.key, tune])),
    editCount: Object.keys(edits.changes).length + edits.added.length,
  };
}

// Change some fields of a tune (names as in the file). Returns the library
// reloaded with the change.
export function editTune(library, tune, fields) {
  const edits = structuredClone(library.edits);
  if (tune.added) {
    const index = tune.index - library.serverTracks.length;
    edits.added[index] = withoutBlanks({...edits.added[index], ...fields});
  } else {
    const key = tuneKeys(library.serverTracks)[tune.index];
    const change = {...edits.changes[key], ...fields};
    // Lists refer to a tune by its file or title: if those change, keep the
    // old one as the tune's id so the lists still find it.
    const server = library.serverTracks[tune.index];
    if (('title' in fields || 'file' in fields) && !server.id && key !== (change.file ?? server.file ?? change.title ?? server.title)) {
      change.id = key;
    }
    edits.changes[key] = change;
  }
  save(editsKey(library.entry), edits);
  return loadLibrary(library.entry, {fresh: true});
}

export function addTune(library, track) {
  const edits = structuredClone(library.edits);
  edits.added.push(withoutBlanks(track));
  save(editsKey(library.entry), edits);
  return loadLibrary(library.entry, {fresh: true});
}

export function forgetEdits(library) {
  remove(editsKey(library.entry));
  return loadLibrary(library.entry, {fresh: true});
}

// Every library's tunes: {libraries: [library], tunes: [tune], byKey: Map}.
// A library that can't be loaded is left out (its error is in `failed`).
export async function loadAll() {
  const entries = await loadLibraries();
  const results = await Promise.allSettled(entries.map(entry => loadLibrary(entry)));
  const libraries = results.filter(r => r.status === 'fulfilled').map(r => r.value);
  const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [`${entries[i].title || entries[i].name}: ${r.reason.message}`] : []));
  const tunes = libraries.flatMap(library => library.tunes);
  const titles = new Map(libraries.map(l => [l.entry.name, l.entry.title || l.entry.name]));
  markClashes(tunes, name => titles.get(name));
  return {libraries, tunes, byKey: new Map(tunes.map(tune => [tune.key, tune])), failed};
}

// Tunes another library also has (the same title and arranger, ignoring case)
// get `from`, their library's title, so you can tell them apart. Two of one
// library's tunes don't clash: their catalog numbers or arrangers do that.
// libraryTitle: library name → its title.
export function markClashes(tunes, libraryTitle) {
  const same = tune => `${tune.title.trim().toLowerCase()}|${tune.arranger.trim().toLowerCase()}`;
  const libs = new Map();
  for (const tune of tunes) {
    if (!libs.has(same(tune))) libs.set(same(tune), new Set());
    libs.get(same(tune)).add(tune.library);
  }
  for (const tune of tunes) tune.from = libs.get(same(tune)).size > 1 ? libraryTitle(tune.library) : '';
  return tunes;
}

// A tune's name as text: "Title (V16), arr. Smith · Library", each part only
// when there is one (the library only when another library has the tune too).
// The one place a name is put together (shared/dom.js tuneTitle builds the same, as elements).
export const tuneName = tune => tune.title + (tune.catalog ? ` (${tune.catalog})` : '')
  + (tune.arranger ? `, arr. ${tune.arranger}` : '') + (tune.from ? ` · ${tune.from}` : '');

// The whole tunes file with your edits, ready to copy to the server.
export function libraryFileText(library) {
  return JSON.stringify({...library.file, tunes: library.tunes.map(tune => tune.track)}, null, 2) + '\n';
}

// Where a library's files go on the server, and a recording's address.
export const libraryFolder = entry => `libraries/${entry.name}/`;
export const recordingURL = (library, file) => new URL(`mp3/${file}`, library.folder).href;

// The playback rate for performance tempo: e.g. recorded at 200 bpm, played at 180 → 0.9.
export const performanceRate = tune => (tune?.bpm && tune.target ? tune.target / tune.bpm : 1);

// Does a search match the tune? Words in its title or arranger, or its catalog number
// ("v16", "V 16").
export function tuneMatches(tune, words) {
  words = words.trim().toLowerCase();
  if (!words || tune.title.toLowerCase().includes(words)) return true;
  if (tune.arranger?.toLowerCase().includes(words)) return true;
  return !!tune.catalog && tune.catalog.toLowerCase() === words.replace(/[\s_-]/g, '');
}

// Sorting tunes by title, ignoring case, with numbers in numeric order.
export const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, {numeric: true, sensitivity: 'base'});
