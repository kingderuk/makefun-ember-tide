// Synthesized sound, no audio files: a kick is a pitched-down thump, the
// whistle is a warbling tone, and a crowd cheer is a swell of filtered
// noise. The context wakes on the first key press or click, as browsers
// require; every call is safe before that (it just stays silent).

let ctx = null;
let master = null;

function wake() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return true;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', wake, { once: false });
  window.addEventListener('pointerdown', wake, { once: false });
}

function thump(when, freq, dur, gain) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, when);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.4), when + dur);
  g.gain.setValueAtTime(gain, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + dur);
  osc.connect(g).connect(master);
  osc.start(when);
  osc.stop(when + dur + 0.02);
}

export const sfx = {
  /** A boot meeting the ball; power 0..1 scales the thump. */
  kick(power = 0.6) {
    if (!ctx) return;
    thump(ctx.currentTime, 130 + power * 60, 0.12 + power * 0.06, 0.25 + power * 0.4);
  },
  /** The ball knocking off a post or a keeper's gloves. */
  knock() {
    if (!ctx) return;
    thump(ctx.currentTime, 320, 0.07, 0.18);
  },
  /** One long blast for kickoff, two for full time. */
  whistle(long = false) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const blasts = long ? [0, 0.35] : [0];
    for (const off of blasts) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 2350;
      lfo.frequency.value = 28;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain).connect(osc.frequency);
      g.gain.setValueAtTime(0.0001, t0 + off);
      g.gain.exponentialRampToValueAtTime(0.06, t0 + off + 0.03);
      g.gain.setValueAtTime(0.06, t0 + off + (long ? 0.26 : 0.3));
      g.gain.exponentialRampToValueAtTime(0.001, t0 + off + (long ? 0.32 : 0.38));
      osc.connect(g).connect(master);
      osc.start(t0 + off);
      osc.stop(t0 + off + 0.45);
      lfo.start(t0 + off);
      lfo.stop(t0 + off + 0.45);
    }
  },
  /** The crowd erupting: band-passed noise that swells and settles. */
  cheer() {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const dur = 1.8;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(g).connect(master);
    src.start(t0);
  },
};
