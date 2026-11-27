// shared/library.js — loading the tunes from the server.
//
// playlists.json in the site's root folder lists the libraries (falling back to
// playlists.example.json). Each library is a JSON file of tunes:
//   {"playlist": [{title, catalog?, arranger?, file?, bpm?, bpm_estimated?, target_bpm?, start?, key?, time?, id?, order?}]}
// See README.md for what each field means.

import {load, save, remove} from './storage.js';

const root = new URL('../', import.meta.url);

export async function loadJSON(url) {
  // no-cache: check with the server each time (cheap when unchanged), so an
  // edited tunes file shows up on the next reload.
  const response = await fetch(url, {cache: 'no-cache'});
  if (!response.ok) throw new Error(`${url} (${response.status})`);
  return response.json();
}

// The site's configuration: {playlists: [{name, title, file, ...}]}.
export async function loadConfig() {
  try {
    return await loadJSON(new URL('playlists.json', root));
  } catch {
    return loadJSON(new URL('playlists.example.json', root));
  }
}

// Each tune's key: its id, else its file, else its title; a repeat gets "#2", "#3"...
// Lists refer to tunes by this key, so it mustn't change when the file is reordered.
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
  const changes = {};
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

// The tunes of one library (an entry from playlists.json), with your edits:
// {entry, tunes: [tune], byKey: Map, edits, editCount, ...}. A tune is
// {key, title, catalog, arranger, file, src, bpm, target, start, keySignature, time, order, index,
//  track (its fields as in the file), changed, added}.
export function loadLibrary(entry, {fresh = false} = {}) {
  if (fresh || !cache.has(entry.name)) cache.set(entry.name, fetchLibrary(entry));
  return cache.get(entry.name);
}

async function fetchLibrary(entry) {
  const url = new URL(entry.file, root);
  const file = await loadJSON(url);
  const serverTracks = file.playlist || [];
  const {tracks, edits} = applyEdits(serverTracks, load(editsKey(entry), {}));
  save(editsKey(entry), edits);   // forget edits the server now has
  const keys = tuneKeys(tracks);
  const serverKeys = tuneKeys(serverTracks);
  const targetField = entry.targetBpmField || 'target_bpm';
  const tunes = tracks.map((track, index) => {
    const bpm = Number(track.bpm) || null;
    return {
      key: keys[index],
      index,
      title: track.title || '(untitled)',
      catalog: track.catalog || '',   // the band's number for it, e.g. "V16"
      arranger: track.arranger || '',   // to tell apart two arrangements of a tune
      file: track.file || null,
      src: track.file ? new URL(track.file, url).href : null,
      bpm,
      bpmEstimated: !!track.bpm_estimated,   // worked out from the recording, not yet checked by ear
      target: Number(track[targetField]) || bpm,
      start: Number(track.start) || 0,
      keySignature: track.key || '',
      time: track.time || '4/4',
      order: track.order ?? '',
      track,
      added: index >= serverTracks.length,
      changed: index < serverTracks.length && !!edits.changes[serverKeys[index]],
    };
  });
  return {
    entry, url, file, serverTracks, edits, tunes, targetField,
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

// The whole tunes file with your edits, ready to copy to the server.
export function libraryFileText(library) {
  return JSON.stringify({...library.file, playlist: library.tunes.map(tune => tune.track)}, null, 2) + '\n';
}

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
