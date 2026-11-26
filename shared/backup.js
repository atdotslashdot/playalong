// shared/backup.js — everything this site keeps in the browser (lists, tune
// edits, remembered loops and places, page settings) as one file, and
// putting such a file back. Use it to keep a copy, or to move to another
// browser or device.

import {download} from './files.js';

// The localStorage keys this site uses: exact names, and prefixes ending in ':'.
const KEYS = ['lists', 'practice-target', 'uidValues'];
const PREFIXES = ['tune-edits:', 'loops:', 'position:', 'order:', 'settings:'];
const ours = key => KEYS.includes(key) || PREFIXES.some(prefix => key.startsWith(prefix));

export function backupData() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (ours(key)) data[key] = localStorage.getItem(key);
  }
  return {playalongBackup: 1, saved: new Date().toISOString(), data};
}

export function downloadBackup() {
  const date = new Date().toISOString().slice(0, 10);
  download(`playalong-backup-${date}.json`, JSON.stringify(backupData(), null, 1));
}

// Put back a backup (text of a backup file). Replaces what this browser has
// for the same keys; leaves other keys alone. Returns how many were restored.
export function restoreBackup(text) {
  const backup = JSON.parse(text);
  if (!backup?.playalongBackup || typeof backup.data !== 'object') throw new Error('This isn’t a playalong backup file.');
  let count = 0;
  for (const [key, value] of Object.entries(backup.data)) {
    if (!ours(key) || typeof value !== 'string') continue;
    localStorage.setItem(key, value);
    count += 1;
  }
  localStorage.removeItem('lists-undo');   // undo steps would refer to the old lists
  return count;
}
