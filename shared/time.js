// shared/time.js — converting between seconds and the ways times are written:
// "hh:mm:ss" (as used by <input type="time" step="1">) and "m:ss" for display.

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

// clock(185.2) → '3:05', for showing times on screen.
export function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(whole / 3600);
  const mm = Math.floor(whole / 60) % 60, ss = String(whole % 60).padStart(2, '0');
  return hours ? `${hours}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

// Bar numbers, worked out from where the music starts, the recording's tempo
// and the beats in a bar, so only roughly right: recordings drift.
// tune: {start, bpm, beats}. Both return null without a bpm.
const barLength = tune => (tune?.bpm ? (tune.beats || 4) * 60 / tune.bpm : null);

// barAt(70, {start: 10, bpm: 120, beats: 4}) → 31 (bar 31 begins at 70s)
export function barAt(seconds, tune) {
  const length = barLength(tune);
  if (!length) return null;
  return Math.max(0, Math.floor((seconds - (tune.start || 0)) / length + 1e-6) + 1);   // 0: before the music
}

// barTime(31, {start: 10, bpm: 120, beats: 4}) → 70
export function barTime(bar, tune) {
  const length = barLength(tune);
  return length ? (tune.start || 0) + (bar - 1) * length : null;
}
