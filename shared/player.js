// shared/player.js — plays one item at a time through an <audio> element:
// where it starts, an optional loop, the speed, and a count-in before playing.
//
//   const player = new Player(audioElement);
//   player.load({src, title, start, loop, rate});
//     start: seconds where playing begins; loop: optional {start, end, on}
//     (the loop points are kept when the loop is off, to turn it back on)
//   player.play(); player.pause(); player.restart(5, true);
//
// Events (player.addEventListener): 'time' (about 30 times a second while
// playing, and after any change), 'count' (detail: seconds left in the
// count-in, 0 when it ends), 'ended' (the item finished, not looping).
//
// Variable bitrate mp3s: browsers jump to a time in them only roughly (often a
// second or two out), so these are downloaded and turned into a WAV first,
// where every jump is exact. Other recordings play straight from the server.

export class Player extends EventTarget {
  constructor(audio) {
    super();
    this.audio = audio;
    this.item = null;
    this.loop = {on: false, start: 0, end: 0};
    this.timer = null;

    audio.addEventListener('loadedmetadata', () => {
      if (!(this.loop.end > this.loop.start) || this.loop.end > audio.duration) this.loop.end = audio.duration;
      if (this.seekOnLoad != null) audio.currentTime = this.seekOnLoad;
      this.seekOnLoad = null;
      this.emit('time');
    });
    audio.addEventListener('play', () => this.watch());
    audio.addEventListener('pause', () => this.emit('time'));
    audio.addEventListener('ended', () => {
      if (this.loop.on) { audio.currentTime = this.loop.start; audio.play(); }
      else this.emit('ended');
    });
  }

  emit(name, detail) { this.dispatchEvent(new CustomEvent(name, {detail})); }

  get duration() { return this.audio.duration || 0; }
  get time() { return this.audio.readyState < 1 ? (this.seekOnLoad ?? 0) : (this.audio.currentTime || 0); }
  get playing() { return !this.audio.paused || (this.loading && this.wantPlay); }
  get counting() { return this.timer !== null; }

  // Where Restart goes back to: the loop start when looping, else where the music begins.
  get startPoint() { return this.loop.on ? this.loop.start : (this.item?.start || 0); }

  load(item) {
    this.stopCount();
    this.item = item;
    this.loop = item.loop ? {...item.loop} : {on: false, start: item.start || 0, end: 0};
    this.seekOnLoad = item.start || null;
    this.setRate(item.rate || 1);
    this.wantPlay = false;
    const token = this.loadToken = (this.loadToken || 0) + 1;
    this.loading = true;
    this.audio.removeAttribute('src');   // stop the last one while this one loads
    this.audio.load();
    this.emit('time');
    this.ready = exactSource(item.src).catch(() => item.src).then(src => {
      if (token !== this.loadToken) return;   // another item was loaded since
      this.loading = false;
      this.audio.src = src;
      if (this.wantPlay) this.audio.play().catch(() => {});
      this.emit('time');
    });
  }

  play() {
    this.stopCount();
    return this.start();
  }

  // Play now, or as soon as the recording has loaded.
  start() {
    if (this.loading) {
      this.wantPlay = true;
      this.emit('time');
      return Promise.resolve();
    }
    return this.audio.play().catch(() => { /* the browser wants a tap first */ });
  }

  pause() {
    this.stopCount();
    this.wantPlay = false;
    this.audio.pause();
  }

  toggle() {
    if (this.playing || this.counting) this.pause();
    else this.play();
  }

  seek(seconds) {
    seconds = Math.max(seconds, 0);
    if (this.audio.readyState < 1) this.seekOnLoad = seconds;   // not loaded yet: go there once it is
    this.audio.currentTime = Math.min(seconds, this.duration || seconds);
    this.emit('time');
  }

  setRate(rate) {
    this.audio.defaultPlaybackRate = rate;   // kept when a new file loads
    this.audio.playbackRate = rate;
    this.emit('time');
  }

  setLoop(changes) {
    Object.assign(this.loop, changes);
    if (this.duration) {
      this.loop.start = Math.min(Math.max(this.loop.start, 0), this.duration);
      this.loop.end = Math.min(Math.max(this.loop.end, this.loop.start + 0.5), this.duration);
    }
    this.emit('time');
  }

  // Back to the start point, count in, then play. seconds = 0 plays at once.
  restart(seconds = 0, click = false) {
    this.pause();
    this.seek(this.startPoint);
    if (seconds <= 0) return this.play();
    let left = seconds;
    const tick = () => {
      this.emit('count', left);
      if (click) beep(left === 1);
      left -= 1;
    };
    tick();
    this.timer = setInterval(() => {
      if (left > 0) return tick();
      this.stopCount();
      this.start();
    }, 1000);
  }

  stopCount() {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
    this.emit('count', 0);
  }

  // While playing: keep to the loop and tell the page where we are.
  watch() {
    const frame = () => {
      if (this.audio.paused) return;
      if (this.loop.on && (this.time >= this.loop.end || this.time < this.loop.start - 0.25)) {
        this.audio.currentTime = this.loop.start;
      }
      this.emit('time');
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}

// A short click for the count-in; the last one is higher.
let context;
function beep(last) {
  try {
    context ||= new AudioContext();
    const tone = context.createOscillator();
    const volume = context.createGain();
    const now = context.currentTime;
    tone.frequency.value = last ? 1760 : 880;
    volume.gain.setValueAtTime(0.4, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    tone.connect(volume).connect(context.destination);
    tone.start(now);
    tone.stop(now + 0.1);
  } catch { /* no Web Audio */ }
}

// ---- Exact jumps in variable bitrate mp3s ----

// The source to play for a recording: a WAV made from it (a blob: address) if
// it's a variable bitrate mp3, else its own address. The last two are kept.
const sources = new Map();   // address → Promise of the source

function exactSource(url) {
  let source = sources.get(url);
  sources.delete(url);
  source ||= makeSource(url);
  sources.set(url, source);   // now the most recent
  while (sources.size > 2) {
    const [oldest, old] = sources.entries().next().value;
    sources.delete(oldest);
    old.then(src => { if (src.startsWith('blob:')) URL.revokeObjectURL(src); }, () => {});
  }
  return source;
}

async function makeSource(url) {
  const response = await fetch(url);
  if (!response.ok) return url;
  const bytes = await response.arrayBuffer();
  if (!isVariableBitrate(new Uint8Array(bytes))) return url;
  context ||= new AudioContext();
  const audio = await context.decodeAudioData(bytes);
  return URL.createObjectURL(wav(audio));
}

// An mp3 with a "Xing" or "VBRI" header in its first frame (after any ID3 tag).
function isVariableBitrate(bytes) {
  let at = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {   // "ID3"
    at = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]) + (bytes[5] & 0x10 ? 10 : 0);
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(at, at + 4200));
  return /Xing|VBRI/.test(head);
}

// 16-bit WAV of decoded audio (at most two channels).
function wav(audio) {
  const channels = Math.min(audio.numberOfChannels, 2);
  const frames = audio.length;
  const data = channels * frames * 2;
  const buffer = new ArrayBuffer(44 + data);
  const view = new DataView(buffer);
  const text = (at, string) => { for (let i = 0; i < string.length; i++) view.setUint8(at + i, string.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + data, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, audio.sampleRate, true); view.setUint32(28, audio.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, data, true);
  const samples = new Int16Array(buffer, 44);
  for (let c = 0; c < channels; c++) {
    const input = audio.getChannelData(c);
    for (let i = 0, j = c; i < frames; i++, j += channels) {
      const v = Math.max(-1, Math.min(1, input[i]));
      samples[j] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
  }
  return new Blob([buffer], {type: 'audio/wav'});
}
