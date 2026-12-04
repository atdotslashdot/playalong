// shared/player.js — plays one item at a time through an <audio> element:
// where it starts, an optional loop, the speed, and a count-in before playing.
//
//   const player = new Player(audioElement);
//   player.load({src, title, start, loop, rate});
//     start: seconds where playing begins; loop: optional {start, end, on}
//     (the loop points are kept when the loop is off, to turn it back on)
//   player.countIn = () => ({beats: 8, perBar: 4, interval: 0.5, pickup: 1, click: true, everyLoop: false});
//   player.metronome = () => ({beat: 0.5, anchor: 7, perBar: 4});   // or null: no clicks
//   player.play(); player.pause(); player.restart();   // both count in from the start point
//
// Events (player.addEventListener): 'time' (about 30 times a second while
// playing, and after any change), 'count' (detail: {left, beat, bar, bars}
// on each beat of the count-in, null when it ends), 'ended' (the item
// finished, not looping).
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

    // A new recording is ready only once it has gone to its start point (even
    // 0): on phones, playing one that has just loaded, without that jump,
    // can lose its first second or two (Restart, which jumps first, doesn't).
    audio.addEventListener('loadedmetadata', () => {
      if (!(this.loop.end > this.loop.start) || this.loop.end > audio.duration) this.loop.end = audio.duration;
      const token = this.loadToken;
      audio.addEventListener('seeked', () => this.loaded(token), {once: true});
      audio.currentTime = this.seekOnLoad ?? 0;
      this.seekOnLoad = null;
      this.emit('time');
    });
    audio.addEventListener('error', () => this.loaded(this.loadToken));
    audio.addEventListener('play', () => this.watch());
    audio.addEventListener('playing', () => this.tick());
    audio.addEventListener('timeupdate', () => this.keepToLoop());
    audio.addEventListener('pause', () => { this.silence(); this.emit('time'); });
    audio.addEventListener('seeking', () => this.silence());
    audio.addEventListener('ratechange', () => this.silence());
    audio.addEventListener('ended', () => {
      if (this.loop.on) this.goRound();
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
    this.seekOnLoad = item.start || 0;
    this.setRate(item.rate || 1);
    this.wantPlay = false;
    const token = this.loadToken = (this.loadToken || 0) + 1;
    this.loading = true;
    this.audio.removeAttribute('src');   // stop the last one while this one loads
    this.audio.load();
    this.emit('time');
    exactSource(item.src).catch(() => item.src).then(src => {
      if (token === this.loadToken) this.audio.src = src;   // unless another item was loaded since
    });
  }

  // The recording is loaded and at its start point (or failed to load): play if asked to meanwhile.
  loaded(token) {
    if (token !== this.loadToken || !this.loading) return;
    this.loading = false;
    if (this.wantPlay) this.audio.play().catch(() => {});
    this.emit('time');
  }

  // From the start point (the start of the music, or of the loop) it counts
  // in first; carrying on from anywhere else plays straight away.
  // Change where it starts (and Restart goes) without reloading the recording.
  setStart(seconds) {
    if (this.item) this.item.start = seconds;
    this.emit('time');
  }

  // Stop and forget the recording (nothing is loaded afterwards).
  unload() {
    this.stopCount();
    this.loadToken = (this.loadToken || 0) + 1;   // a recording still loading is dropped
    this.item = null;
    this.loading = false;
    this.wantPlay = false;
    this.loop = {on: false, start: 0, end: 0};
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.emit('time');
  }

  play() {
    this.stopCount();
    if (this.metronome()) audioContext()?.resume();   // while the tap allows it
    if (Math.abs(this.time - this.startPoint) < 0.1) return this.countThenPlay();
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

  // Back to the start point, count in (see countIn), then play.
  restart() {
    this.pause();
    this.seek(this.startPoint);
    this.countThenPlay();
  }

  // The count-in, asked for each time one starts: {beats, perBar, interval
  // (seconds per beat), pickup, click, everyLoop} or null for none. Set by
  // the page. pickup: beats (maybe a fraction) of the tune before its first
  // bar; the music comes in that much before the count ends, and the count
  // stops there.
  countIn = () => null;

  countThenPlay() {
    this.stopCount();
    const {beats = 0, perBar = 4, interval = 0.5, pickup = 0, click = false} = this.countIn() || {};
    if (!(beats > 0)) return this.start();
    const musicAt = beats - Math.min(Math.max(pickup, 0), beats - 1);   // in beats from the first click
    const began = performance.now() + 50;   // the clicks start 50 ms from now too
    if (click) this.clicks = scheduleClicks(Math.ceil(musicAt), perBar, interval);
    let beat = 0;
    const tick = () => {
      if (beat >= musicAt) {
        this.timer = null;
        this.clicks = null;
        this.emit('count', null);
        return this.start();
      }
      this.emit('count', {left: beats - beat, beat: beat % perBar + 1, bar: Math.floor(beat / perBar) + 1, bars: Math.ceil(beats / perBar)});
      beat = Math.min(beat + 1, musicAt);
      // Against the clock, so the beats don't drift.
      this.timer = setTimeout(tick, Math.max(0, began + beat * interval * 1000 - performance.now()));
    };
    this.timer = setTimeout(tick, 50);
  }

  stopCount() {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    for (const tone of this.clicks || []) try { tone.stop(); } catch { /* already done */ }
    this.clicks = null;
    this.emit('count', null);
  }

  // The metronome, asked while playing: {beat (seconds of the recording per
  // beat, so it follows the speed), anchor (a time in the recording on the
  // first beat of a bar), perBar} or null for none. Set by the page.
  metronome = () => null;

  // While playing: click the beats due in the next moment, timed by the audio
  // clock. Where the recording is on that clock is measured each time and
  // smoothed; a jump (seek, loop, speed change) starts the measuring again.
  tick() {
    clearTimeout(this.ticker);
    if (this.audio.paused) return;
    this.ticker = setTimeout(() => this.tick(), 25);
    const beats = this.metronome();
    const context = audioContext();
    if (!beats || !(beats.beat > 0) || !context || context.state !== 'running') { context?.resume(); return this.silence(); }
    const rate = this.audio.playbackRate || 1;
    const now = this.audio.currentTime;
    const offset = context.currentTime - now / rate;   // audio clock time of the recording's 0
    if (this.offset == null || Math.abs(offset - this.offset) > 0.05) { this.silence(); this.offset = offset; }
    else this.offset += (offset - this.offset) * 0.1;
    const ahead = 0.15 * rate;   // seconds of the recording
    const end = this.loop.on ? Math.min(now + ahead, this.loop.end) : now + ahead;
    this.tones = this.tones.slice(-8);   // the rest have sounded
    let k = Math.max(Math.ceil((now - beats.anchor) / beats.beat - 1e-6), this.nextBeat ?? -Infinity);
    for (; beats.anchor + k * beats.beat < end; k++) {
      const at = this.offset + (beats.anchor + k * beats.beat) / rate;
      if (at > context.currentTime) this.tones.push(clickAt(context, at, ((k % beats.perBar) + beats.perBar) % beats.perBar === 0));
    }
    this.nextBeat = k;
  }

  // Stop the metronome's clicks still to come (they're worked out again).
  silence() {
    for (const tone of this.tones || []) try { tone.stop(); } catch { /* already done */ }
    this.tones = [];
    this.offset = null;
    this.nextBeat = null;
  }

  // At the end of the loop: back to A, with a count-in if it's wanted every time.
  // If the recording itself ended (B at its very end), it plays again only once
  // it is back at A: playing while it is still getting there can lose the
  // first notes.
  goRound() {
    if (this.countIn()?.everyLoop) {
      this.audio.pause();
      this.seek(this.loop.start);
      this.countThenPlay();
    } else if (this.audio.ended || this.audio.paused) {
      this.audio.addEventListener('seeked', () => this.audio.play().catch(() => {}), {once: true});
      this.audio.currentTime = this.loop.start;
    } else {
      this.audio.currentTime = this.loop.start;
    }
  }

  // While playing: back to A at (or past) B, or if it's before A. A loop to the
  // end of the recording goes round just before it, so the recording never stops.
  keepToLoop() {
    if (this.audio.paused || !this.loop.on) return;
    if (this.time >= Math.min(this.loop.end, this.duration - 0.1)) this.goRound();
    else if (this.time < this.loop.start - 0.25) this.audio.currentTime = this.loop.start;
  }

  // While playing: keep to the loop and tell the page where we are, each
  // frame. The next frame is asked for first, so a slip on the page can't
  // stop it. Browsers stop frames when the page is hidden or the screen is
  // off, so 'timeupdate' (which goes on) keeps to the loop too.
  watch() {
    cancelAnimationFrame(this.frame);
    const frame = () => {
      if (this.audio.paused) return;
      this.frame = requestAnimationFrame(frame);
      this.keepToLoop();
      this.emit('time');
    };
    this.frame = requestAnimationFrame(frame);
  }
}

// Clicks, timed by the audio clock: the first beat of each bar is higher.
let context;
function audioContext() {
  try {
    context ||= new AudioContext();
    return context;
  } catch {
    return null;   // no Web Audio
  }
}

function clickAt(context, at, high) {
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.frequency.value = high ? 1760 : 880;
  volume.gain.setValueAtTime(0.4, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + 0.08);
  tone.connect(volume).connect(context.destination);
  tone.start(at);
  tone.stop(at + 0.1);
  return tone;
}

// The count-in's clicks. Returns the tones (to stop them if the count-in is stopped).
function scheduleClicks(beats, perBar, interval) {
  const context = audioContext();
  if (!context) return [];
  context.resume();
  const begin = context.currentTime + 0.05;
  return Array.from({length: beats}, (_, beat) => clickAt(context, begin + beat * interval, beat % perBar === 0));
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
