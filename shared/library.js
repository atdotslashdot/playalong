// shared/library.js — loading the tunes from the server.
//
// playlists.json in the site's root folder lists the libraries (falling back to
// playlists.example.json). Each library is a JSON file of tunes:
//   {"playlist": [{title, file?, bpm?, target_bpm?, start?, id?, order?}]}
// See README.md for what each field means.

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

const cache = new Map();

// The tunes of one library (an entry from playlists.json):
// {tunes: [tune], byKey: Map}. A tune is
// {key, title, file, src, bpm, target, start, order, index}.
export function loadLibrary(entry) {
  if (!cache.has(entry.name)) cache.set(entry.name, fetchLibrary(entry));
  return cache.get(entry.name);
}

async function fetchLibrary(entry) {
  const url = new URL(entry.file, root);
  const tracks = (await loadJSON(url)).playlist || [];
  const keys = tuneKeys(tracks);
  const targetField = entry.targetBpmField || 'target_bpm';
  const tunes = tracks.map((track, index) => {
    const bpm = Number(track.bpm) || null;
    return {
      key: keys[index],
      index,
      title: track.title || '(untitled)',
      file: track.file || null,
      src: track.file ? new URL(track.file, url).href : null,
      bpm,
      target: Number(track[targetField]) || bpm,
      start: Number(track.start) || 0,
      order: track.order ?? '',
    };
  });
  return {tunes, byKey: new Map(tunes.map(tune => [tune.key, tune]))};
}

// The playback rate for performance tempo: e.g. recorded at 200 bpm, played at 180 → 0.9.
export const performanceRate = tune => (tune?.bpm && tune.target ? tune.target / tune.bpm : 1);

// Sorting tunes by title, ignoring case, with numbers in numeric order.
export const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, {numeric: true, sensitivity: 'base'});
