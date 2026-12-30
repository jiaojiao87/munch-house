/* Level search: node tools/search.js '<spec json>' seconds seed
   Anneals object placement toward a wanted number of walks and sun reversals, checked by the solver. */
const E = require('../engine.js'), { play } = require('./bot.js');
const spec = JSON.parse(process.argv[2]), secs = +process.argv[3] || 60;
let seed = +process.argv[4] || 1;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = (a, b, q = 0.25) => Math.round((a + rnd() * (b - a)) / q) * q, pick = a => a[Math.floor(rnd() * a.length)];
const { W, H, kinds } = spec;
function make(k) {
  const x = R(1, W - 1), y = R(1, H - 1);
  switch (k) {
    case 'pole': return { k, x, y, h: R(2.5, Math.min(6, H * 0.45), 0.5) };
    case 'house': return { k, x: R(1.5, W - 1.5), y: R(1.5, H - 1.5), w: R(1.75, 3), d: R(1.25, 2), h: R(1, 1.75), r: pick([0.5, 0.75]) };
    case 'wall': return rnd() < 0.5 ? { k, x: R(1.5, W - 1.5), y, w: R(2, 5.5, 0.5), d: 0.25, h: R(0.75, 1.75) } : { k, x, y: R(2, H - 2), w: 0.25, d: R(2, 4.5, 0.5), h: R(0.75, 1.75) };
    case 'tree': return { k, x, y, h: R(1.75, 3.25), r: R(0.7, 1.1, 0.1) };
    case 'sprout': return { k, x, y, h: R(2, 3.5), r: R(0.8, 1.1, 0.1) };
    case 'ball': return { k, x, y: R(-1, H - 3), z: R(4, 8, 0.5), r: R(0.7, 1, 0.1) };
    case 'lamp': return { k, x, y, h: 2.25, r: R(1.75, 3), on: pick([[[0, 0.3]], [[0.7, 1]], [[0, 0.25], [0.75, 1]], [[0, 0.35]], [[0.65, 1]]]) };
    case 'umb': return { k, x, y, h: R(1.25, 2), r: R(1, 1.4, 0.1), on: pick([[0.3, 0.7], [0.35, 0.65], [0.25, 0.6], [0.4, 0.75]]) };
    case 'tram': { const f = rnd() < 0.5; return { k, y: R(3, H - 3), x0: f ? -1.5 : W + 1.5, x1: f ? W + 1.5 : -1.5, w: 2.5, d: 1, h: 1.25 }; }
  }
}
const foot = o => o.k === 'house' || o.k === 'wall' ? [o.x - o.w / 2, o.y - o.d / 2, o.x + o.w / 2, o.y + o.d / 2] : o.k === 'tram' ? [-9, o.y - 0.5, 99, o.y + 0.5] : [o.x - 0.3, o.y - 0.3, o.x + 0.3, o.y + 0.3];
const spotOK = (p, objs) => p[0] > 0.7 && p[0] < W - 0.7 && p[1] > 0.7 && p[1] < H - 0.7 && objs.every(o => {
  if (o.k === 'ball') return Math.hypot(p[0] - o.x, p[1] - o.y + o.z * 0.5) > o.r * 1.3 + 0.4;                        // nor under a balloon
  if (o.k === 'tree' || o.k === 'sprout' && p !== o) { if (Math.hypot(p[0] - o.x, p[1] - o.y + o.h * 0.5) < o.r + 0.5) return false; }
  if (o.k === 'umb' && Math.hypot(p[0] - o.x, p[1] - o.y + o.h * 0.5) < o.r + 0.3) return false;
  const f = foot(o), up = o.k === 'house' ? (o.h + o.r) * 0.5 : o.k === 'wall' ? o.h * 0.5 : 0;   // not hidden behind a building
  return p[0] < f[0] - 0.75 || p[0] > f[2] + 0.75 || p[1] < f[1] - up - 0.6 || p[1] > f[3] + 0.75;
});
function valid(d) {
  for (let i = 0; i < d.objs.length; i++) {
    const a = foot(d.objs[i]), A = d.objs[i];
    if (A.k !== 'tram' && A.k !== 'ball' && (a[0] < 0 || a[2] > W || a[1] < 0.2 || a[3] > H)) return false;
    if (A.k === 'ball' && A.y - A.z * 0.5 - A.r < -2.6) return false;                        // balloon must be on the screen
    if (A.k === 'ball') continue;
    for (let j = 0; j < i; j++) {
      const B = d.objs[j]; if (B.k === 'ball') continue;
      const b = foot(B), g = A.k === 'house' && B.k === 'house' ? 0.6 : 0.35;
      if (a[0] < b[2] + g && b[0] < a[2] + g && a[1] < b[3] + g && b[1] < a[3] + g) return false;
    }
  }
  if (Math.hypot(d.start[0] - d.goal[0], d.start[1] - d.goal[1]) < spec.apart) return false;
  if (d.memory && (Math.hypot(d.start[0] - d.memory[0], d.start[1] - d.memory[1]) < 2.5 || Math.hypot(d.goal[0] - d.memory[0], d.goal[1] - d.memory[1]) < 2.5)) return false;
  return [d.start, d.goal].concat(d.memory ? [d.memory] : [], d.nooks || []).every(p => spotOK(p, d.objs));
}
const spot = () => [R(0.75, W - 0.75), R(0.75, H - 0.75)];
function fresh() {
  for (;;) {
    const d = { W, H, t0: pick(spec.t0 || [0, 0.5, 1]), start: spot(), goal: spot(), memory: spot(), objs: kinds.map(make) };
    if (spec.nooks) d.nooks = Array.from({ length: spec.nooks }, spot);
    if (valid(d)) return d;
  }
}
function mutate(d) {
  for (let n = 0; n < 60; n++) {
    const e = JSON.parse(JSON.stringify(d)), q = rnd();
    if (q < 0.45) { const o = pick(e.objs), k = o.k; if (k !== 'tram') o.x = +(o.x + R(-1, 1)).toFixed(2); o.y = +(o.y + R(-1, 1)).toFixed(2); }
    else if (q < 0.7) { const i = Math.floor(rnd() * e.objs.length); e.objs[i] = make(e.objs[i].k); }
    else if (q < 0.8) e.start = spot(); else if (q < 0.9) e.goal = spot(); else if (q < 0.97) e.memory = spot();
    else if (e.nooks) e.nooks[Math.floor(rnd() * e.nooks.length)] = spot(); else e.t0 = pick(spec.t0 || [0, 0.5, 1]);
    if (valid(e)) return e;
  }
  return d;
}
function score(d, full) {
  const lv = new E.Level(d), N = full ? 240 : 120, s = lv.solve({ steps: N });
  if (!s) return { v: -50 };
  const b = play(d, s);
  if (!b.ok) return { v: -20 };
  const near = (x, r) => x < r[0] ? r[0] - x : x > r[1] ? x - r[1] : 0;
  let v = 30 - 3 * near(b.walks, spec.walks) - 5 * near(b.turns, spec.turns) - 0.6 * near(s.hours, spec.hours);
  v -= Math.max(0, 27 - b.tight) * 0.8;                                                       // crossings must not be fiddly
  let used = 0;
  if (v > 12) {
    // an object earns its place when removing it breaks the level or changes the best route
    for (let i = 0; i < d.objs.length; i++) {
      const e = Object.assign({}, d, { objs: d.objs.filter((_, j) => j !== i) }), q = new E.Level(e).solve({ steps: N });
      if (!q) used += 1; else if (Math.abs(q.hours - s.hours) > 0.3) used += 0.4;
    }
    v += 14 * used / d.objs.length;
    const must = spec.must || [];
    for (const k of must) { const e = Object.assign({}, d, { objs: d.objs.filter(o => o.k !== k) }), q = new E.Level(e).solve({ steps: N }); if (q) v -= 8; }
    if (spec.light) {                                                                           // lamplight has to be in the way
      const q = new E.Level(Object.assign({}, d, { objs: d.objs.map(o => o.k === 'lamp' ? Object.assign({}, o, { on: [] }) : o) })).solve({ steps: N });
      const gain = s.hours - q.hours; v += gain < 0.6 ? -10 : Math.min(8, 2 + gain);
    }
    const mem = lv.solve({ steps: N, memory: true });
    if (!mem) v -= 12; else { const extra = mem.hours - s.hours; v += extra > 1 ? 4 : extra > 0.2 ? 2 : 0; b.mem = mem.hours; }
    if (mem) { const q = play(d, mem); if (!q.ok || q.tight < 18) v -= 4; }
  }
  return { v, walks: b.walks, turns: b.turns, tight: b.tight, hours: +s.hours.toFixed(2), mem: b.mem && +b.mem.toFixed(2), used, n: d.objs.length };
}
const end = Date.now() + secs * 1000, best = [];
while (Date.now() < end) {
  let d = fresh(), s = score(d), T = 6, stale = 0;
  while (Date.now() < end && stale < 260) {
    const e = mutate(d), z = score(e);
    if (z.v > s.v || rnd() < Math.exp((z.v - s.v) / T)) { if (z.v > s.v + 0.01) stale = 0; d = e; s = z; }
    stale++; T = Math.max(0.3, T * 0.985);
    if (s.v > 36 && (!best.length || !best.some(b => b.d === d))) best.push({ s, d });
  }
}
const uniq = []; best.sort((a, b) => b.s.v - a.s.v);
for (const b of best) { if (uniq.length >= 3) break; if (uniq.every(u => Math.hypot(u.d.start[0] - b.d.start[0], u.d.start[1] - b.d.start[1]) + Math.hypot(u.d.goal[0] - b.d.goal[0], u.d.goal[1] - b.d.goal[1]) > 2)) { b.s = score(b.d, true); if (b.s.v > 30) uniq.push(b); } }
for (const u of uniq) console.log(JSON.stringify(u));
