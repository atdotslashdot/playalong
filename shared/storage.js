// shared/storage.js — saving things in this browser (localStorage) without
// worrying about private windows or blocked storage: reads fall back to a
// default, and writes report whether they worked.

export function load(key, fallback) {
  try {
    const text = localStorage.getItem(key);
    return text === null ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key) {
  try { localStorage.removeItem(key); } catch { /* storage blocked */ }
}
