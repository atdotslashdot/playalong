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


// tenths(65.25) → '1:05.3', for times that need to be exact (loops, start points).
export const tenths = seconds => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

// Counting a time signature: compound times (6/8, 9/8, 12/8) count the
// dotted crotchets, so their notes (quavers) are a third of a counted beat.
const compound = time => {
  const [top, bottom] = String(time).split('/').map(Number);
  return bottom === 8 && top > 3 && top % 3 === 0;
};
export function beatsPerBar(time) {
  const top = Number(String(time).split('/')[0]);
  if (!(top > 0)) return 4;
  return compound(time) ? top / 3 : top;
}
// A pickup (in the time signature's notes) in counted beats.
export const pickupBeats = (pickup, time) => (Number(pickup) || 0) / (compound(time) ? 3 : 1);
