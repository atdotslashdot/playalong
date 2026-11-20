// Remembered settings per page, in localStorage (not cookies: only the page
// needs them, and cookies would be sent to the server on every request).
// Storage can be unavailable (private windows, blocked site data), so every
// access is guarded and failure simply means "nothing remembered".

const keyFor = id => 'applib:' + id;

export function load(id, version) {
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(id)) || 'null');
    return saved && saved.v === version ? saved.state : null;
  } catch { return null; }
}

export function save(id, version, state) {
  try { localStorage.setItem(keyFor(id), JSON.stringify({v: version, state})); } catch { /* not remembered */ }
}

export function clear(id) {
  try { localStorage.removeItem(keyFor(id)); } catch { /* nothing to clear */ }
}
