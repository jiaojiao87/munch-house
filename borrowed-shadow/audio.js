/* 借影 sound, synthesised in Web Audio. The sun is the crank of a music box:
   every twenty minutes of its path is one note, and turning back plays the tune backwards. */
const Sound = (() => {
  'use strict';
  const _ = null;
  const TUNES = [      // 36 notes a day, as steps of the scale
    { root: 67, scale: [0, 2, 4, 7, 9], n: [0, _, 2, 3, 4, 3, 2, _, 1, _, 2, 4, 5, _, 4, 3, 2, 3, 4, _, 5, 7, 6, 5, 4, _, 3, 2, 1, 2, 3, _, 2, 1, 0, _] },
    { root: 65, scale: [0, 2, 4, 7, 9], n: [4, 3, 4, _, 5, 4, 2, _, 3, 2, 3, _, 4, 2, 0, _, 1, 2, 3, 4, 5, _, 7, 5, 6, _, 5, 4, 3, _, 4, 3, 1, _, 0, _] },
    { root: 62, scale: [0, 2, 4, 5, 7, 9, 11], n: [0, 2, 4, _, 7, _, 6, 4, 5, _, 3, _, 1, 3, 5, _, 8, _, 7, 5, 6, _, 4, _, 2, 4, 7, 6, 5, 4, 3, _, 1, 2, 0, _] },
    { root: 69, scale: [0, 3, 5, 7, 10], n: [0, _, 1, 2, 3, _, 5, 4, 3, _, 2, 3, 1, _, 0, _, 2, 3, 4, _, 5, 6, 5, _, 4, 3, 2, _, 3, 2, 1, _, 0, 1, 0, _] },
    { root: 64, scale: [0, 2, 4, 7, 9], n: [0, 2, 4, 5, 4, _, 3, 4, 2, _, 1, 2, 3, 5, 7, _, 6, 5, 4, _, 5, 4, 3, 2, 3, _, 4, 2, 1, _, 2, 1, 0, _, 0, _] }
  ];
  let ac, out, box, pad, tune = TUNES[0], muted = false, last = 0, chord = -1;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    try { ac = new A(); } catch (e) { return; }
    out = ac.createGain(); out.gain.value = muted ? 0 : 0.9; out.connect(ac.destination);
    box = ac.createGain(); box.gain.value = 1; box.connect(out);
    const d = ac.createDelay(1), f = ac.createGain(), lp = ac.createBiquadFilter();
    d.delayTime.value = 0.27; f.gain.value = 0.3; lp.type = 'lowpass'; lp.frequency.value = 2200;
    box.connect(d); d.connect(lp); lp.connect(f); f.connect(d); lp.connect(out);
    pad = [0, 7, 16].map((s, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = i ? 'sine' : 'triangle'; g.gain.value = 0; o.connect(g); g.connect(out); o.start();
      g.gain.linearRampToValueAtTime([0.035, 0.026, 0.014][i], ac.currentTime + 4);
      return { o, s };
    });
    tint(0.5);
  }
  function pluck(m, vol = 0.12, when = 0, len = 1.1) {
    if (!ac || muted) return;
    const t = ac.currentTime + when, g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len); g.connect(box);
    for (const [k, v] of [[1, 1], [3.01, 0.22], [6.2, 0.07]]) { const o = ac.createOscillator(), q = ac.createGain(); o.frequency.value = hz(m) * k; q.gain.value = v; o.connect(q); q.connect(g); o.start(t); o.stop(t + len); }
  }
  const step = i => tune.root + 12 + tune.scale[((i % tune.scale.length) + tune.scale.length) % tune.scale.length] + 12 * Math.floor(i / tune.scale.length);
  // the sun went from t0 to t1
  function crank(t0, t1) {
    if (!ac) return;
    const a = Math.floor(Math.min(t0, t1) * 36), b = Math.floor(Math.max(t0, t1) * 36);
    if (a === b) return;
    const i = Math.min(35, t1 > t0 ? b : b - 1), n = tune.n[i], now = ac.currentTime;
    if (n !== null && now - last > 0.045) { last = now; pluck(step(n), 0.1); if (i % 6 === 0) pluck(step(n) - 12, 0.06); }
  }
  // the drone follows the time of day
  function tint(t) {
    if (!pad) return;
    const q = Math.min(3, Math.floor(t * 4)), id = tune.root * 4 + q;
    if (id === chord) return;           // called every frame; only a new chord needs scheduling
    chord = id;
    const c = [[0, 7, 16], [-3, 4, 12], [5, 9, 12], [0, 7, 14]][q];
    pad.forEach((p, i) => p.o.frequency.setTargetAtTime(hz(tune.root - 24 + c[i]), ac.currentTime, 0.7));
  }
  const run = (list, gap, vol) => list.forEach((n, i) => pluck(step(n), vol, i * gap, 1.6));
  function thud() {
    if (!ac || muted) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.16); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.24);
  }
  function lullaby(on) { clearInterval(lullaby.id); if (!on) return; let i = 0; tune = TUNES[0]; lullaby.id = setInterval(() => { const n = tune.n[i++ % 36]; if (n !== null) pluck(step(n) - 12, 0.09, 0, 2.2); }, 360); }
  return {
    start, crank, tint, thud, lullaby,
    theme(i) { tune = TUNES[i] || TUNES[0]; },
    grow: () => run([0, 2, 3, 4, 5, 7, 9], 0.07, 0.09), memory: () => run([4, 7, 9], 0.13, 0.12), win: () => run([0, 2, 4, 5, 7, 10], 0.11, 0.12),
    tap: () => pluck(step(0) - 12, 0.045, 0, 0.3),
    mute(m) { muted = m; if (out) out.gain.setTargetAtTime(m ? 0 : 0.9, ac.currentTime, 0.03); },
    pause(p) { if (ac) p ? ac.suspend() : ac.resume(); }
  };
})();
