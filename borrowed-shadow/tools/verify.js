/* Checks every level: node tools/verify.js [level id]
   1. solvable, and the stored par is the solver's answer   2. the best route works under the real rules
   3. a player who only follows hints gets home, with and without the paper boat
   4. every kind of device on the level matters, and no crossing is too brief for a finger
   5. random play never leaves the shadow in the light and never reaches a state with no way home */
const E = require('../engine.js'), { LEVELS } = require('../levels.js'), { play } = require('./bot.js'), { windows } = require('./windows.js');
let bad = 0;
const fail = (d, m) => { bad++; console.log('FAIL', d.id, d.name, m); };
const DEVICES = { tree: 'trees', ball: 'balloon', sprout: 'sprout', lamp: 'lamplight', umb: 'umbrella', tram: 'tram' };
function useless(d) {
  return Object.keys(DEVICES).filter(k => d.objs.some(o => o.k === k)).filter(k => {
    const objs = k === 'lamp' ? d.objs.map(o => o.k === k ? Object.assign({}, o, { on: [] }) : o) : d.objs.filter(o => o.k !== k);
    const s = new E.Level(Object.assign({}, d, { objs })).solve();
    return s && Math.abs(s.hours - d.par) < 0.3;
  }).map(k => DEVICES[k]);
}
const walk = r => { let n = 0; while (r.walk(0.1) && ++n < 4000); };
const safe = r => r.won || r.m[r.lv.cell(r.x, r.y)];

function byHints(d, memory) {
  const r = new E.Run(d);
  for (let i = 0; i < 60 && !r.won; i++) {
    const h = r.hint(memory && !r.got);
    if (!h) return { ok: false, why: 'no hint' };
    r.turn(h.t, 1);
    r.target = h.pos.slice(); walk(r);
    if (!safe(r)) return { ok: false, why: 'in the light' };
    r.n = i + 1;
  }
  return { ok: r.won && (!memory || r.got), hours: r.hours, n: r.n, why: r.won ? 'boat missed' : 'never arrived' };
}
function fuzz(d, seed) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, r = new E.Run(d);
  for (let i = 0; i < 250 && !r.won; i++) {
    if (rnd() < 0.6) r.turn(rnd(), 0.05 + rnd() * 0.6);
    else { r.target = [rnd() * d.W, rnd() * d.H]; let n = Math.ceil(rnd() * 60); while (n-- && r.walk(0.07)); }
    if (!safe(r)) return 'in the light at step ' + i;
    if (i % 50 === 49 && !r.won && !r.lv.solve({ t: r.t, pos: [r.x, r.y], bits: r.bits, steps: 240 })) return 'stuck at step ' + i;
  }
  return '';
}
for (const d of LEVELS) {
  if (process.argv[2] && process.argv[2] !== d.id) continue;
  if (d.night) {
    const r = new E.Run(d); r.turn(1, 1); if (r.t < 0.998) fail(d, 'sun cannot set, stopped at ' + r.t);
    r.sunset(); r.target = d.goal.slice(); walk(r);
    if (!r.won) fail(d, 'cannot reach the child'); else console.log('ok  ', d.id, d.name, 'night');
    continue;
  }
  const s = new E.Level(d).solve();
  if (!s) { fail(d, 'no solution'); continue; }
  if (Math.abs(s.hours - d.par) > 0.02) fail(d, `par ${d.par}, solver says ${s.hours}`);
  const b = play(d, s), h = byHints(d, false), m = byHints(d, true), f = [3, 77].map(q => fuzz(d, q)).find(Boolean);
  const w = Math.min(...windows(d, false), ...windows(d, true)), u = useless(d);
  if (w < 18) fail(d, `a crossing is open for only ${w} minutes`);
  if (u.length) fail(d, 'does nothing: ' + u.join(', '));
  if (!b.ok) fail(d, 'best route blocked: ' + b.why);
  if (!h.ok) fail(d, 'hints: ' + h.why); if (!m.ok) fail(d, 'hints with boat: ' + m.why); if (f) fail(d, 'random play: ' + f);
  console.log('ok  ', d.id, d.name, `par ${d.par}h, hints ${h.hours && h.hours.toFixed(1)}h in ${h.n}, with boat ${m.hours && m.hours.toFixed(1)}h in ${m.n}, narrowest crossing ${w} min`);
}
console.log(bad ? bad + ' problems' : 'all good');
process.exit(bad ? 1 : 0);
