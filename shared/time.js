// shared/time.js — converting between seconds and "hh:mm:ss", the format
// used by <input type="time" step="1">.

// toSeconds('01:02:03') → 3723. Also accepts 'mm:ss' and plain seconds.
export function toSeconds(text) {
  return text.split(':').map(Number).reduce((total, part) => total * 60 + (part || 0), 0);
}

// toTime(3723.4) → '01:02:03'
export function toTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  const pad = n => String(n).padStart(2, '0');
  return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}`;
}
