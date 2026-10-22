// Sprig's little sounds, made on the fly with Web Audio so there are no
// sound files: a soft pat for each footfall (three slightly different ones,
// like the goose's Pat1 to Pat3) and a short rising chirp when he starts
// something new (where the goose honks). Both are quiet on purpose.

export function createSounds() {
  let ctx = null;
  let on = true;
  let lastPat = 0;

  const audio = () => {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };

  // A short burst of filtered noise: a padded foot on a desk.
  function pat() {
    if (!on) return;
    const a = audio();
    const t = a.currentTime;
    if (t - lastPat < 0.05) return; // both feet in one frame: one sound
    lastPat = t;
    const len = Math.floor(a.sampleRate * 0.05);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = a.createBufferSource();
    src.buffer = buf;
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = [520, 640, 760][Math.floor(Math.random() * 3)];
    const g = a.createGain();
    g.gain.value = 0.22;
    src.connect(lp).connect(g).connect(a.destination);
    src.start(t);
  }

  // Two quick rising notes.
  function chirp() {
    if (!on) return;
    const a = audio();
    const t = a.currentTime;
    for (const [start, f0, f1] of [[0, 900, 1250], [0.09, 1100, 1600]]) {
      const o = a.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f0, t + start);
      o.frequency.exponentialRampToValueAtTime(f1, t + start + 0.07);
      const g = a.createGain();
      g.gain.setValueAtTime(0, t + start);
      g.gain.linearRampToValueAtTime(0.07, t + start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + 0.08);
      o.connect(g).connect(a.destination);
      o.start(t + start);
      o.stop(t + start + 0.1);
    }
  }

  return { pat, chirp, setOn: (v) => (on = Boolean(v)) };
}
