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

export class Player extends EventTarget {
  constructor(audio) {
    super();
    this.audio = audio;
    this.item = null;
    this.loop = {on: false, start: 0, end: 0};
    this.timer = null;
    this.target = null;   // where a jump back is heading (see jump)

    audio.addEventListener('loadedmetadata', () => {
      if (!(this.loop.end > this.loop.start) || this.loop.end > audio.duration) this.loop.end = audio.duration;
      if (this.seekOnLoad != null) audio.currentTime = this.seekOnLoad;
      this.seekOnLoad = null;
      this.emit('time');
    });
    audio.addEventListener('play', () => this.watch());
    audio.addEventListener('pause', () => this.emit('time'));
    audio.addEventListener('ended', () => {
      if (this.loop.on) { this.jump(this.loop.start); audio.play(); }
      else this.emit('ended');
    });
  }

  emit(name, detail) { this.dispatchEvent(new CustomEvent(name, {detail})); }

  get duration() { return this.audio.duration || 0; }
  get time() { return this.target ?? (this.audio.currentTime || 0); }
  get playing() { return !this.audio.paused; }
  get counting() { return this.timer !== null; }

  // Where Restart goes back to: the loop start when looping, else where the music begins.
  get startPoint() { return this.loop.on ? this.loop.start : (this.item?.start || 0); }

  load(item) {
    this.stopCount();
    this.item = item;
    this.loop = item.loop ? {...item.loop} : {on: false, start: item.start || 0, end: 0};
    this.seekOnLoad = item.start || null;
    this.setRate(item.rate || 1);
    this.audio.src = item.src;
    this.emit('time');
  }

  play() {
    this.stopCount();
    return this.audio.play().catch(() => { /* the browser wants a tap first */ });
  }

  pause() {
    this.stopCount();
    this.audio.pause();
  }

  toggle() {
    if (this.playing || this.counting) this.pause();
    else this.play();
  }

  seek(seconds) {
    seconds = Math.max(seconds, 0);
    if (this.audio.readyState < 1) this.seekOnLoad = seconds;   // not loaded yet: go there once it is
    this.jump(Math.min(seconds, this.duration || seconds));
    this.emit('time');
  }

  // Go to a time. Jumping straight there, browsers can land seconds away from
  // it in some mp3s; going to 0 first and then on to the time lands where it should.
  jump(seconds) {
    const audio = this.audio;
    if (seconds <= 0) {
      this.target = null;
      audio.currentTime = seconds;
      return;
    }
    this.target = seconds;
    audio.currentTime = 0;
    audio.addEventListener('seeked', () => {
      if (this.target !== seconds) return;   // another jump since
      this.target = null;
      audio.currentTime = seconds;
    }, {once: true});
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
      this.audio.play().catch(() => {});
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
        this.jump(this.loop.start);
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
