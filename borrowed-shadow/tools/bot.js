/* Plays a solver path through the real game rules, tick by tick. Shared by the level search and the verifier. */
const E = require('../engine.js');
/* Minutes of sun time during which one can walk from P to Q, around time step i. */
function slack(lv, at, N, i, bits, P, Q) {
  const near = (L, p, r) => { let best = 0, bd = r * r; const n = Math.ceil(r * E.CPU), ci = Math.floor(p[0] * E.CPU), cj = Math.floor(p[1] * E.CPU);
    for (let y = Math.max(0, cj - n); y <= Math.min(lv.gh - 1, cj + n); y++) for (let x = Math.max(0, ci - n); x <= Math.min(lv.gw - 1, ci + n); x++) { const c = L[y * lv.gw + x]; if (!c) continue; const d = ((x + 0.5) / E.CPU - p[0]) ** 2 + ((y + 0.5) / E.CPU - p[1]) ** 2; if (d < bd) { bd = d; best = c; } }
    return best; };
  let n = 1;
  for (const d of [-1, 1]) for (let k = 1; k * 720 / N < 60; k++) { const j = i + d * k; if (j < 0 || j > N) break; const L = at(j, bits).L, r = 0.34 + k * 0.05, a = near(L, P, r); if (!a || a !== near(L, Q, r)) break; n++; }
  return n * 720 / N;
}
function play(def, sol) {
  const run = new E.Run(def), lv = run.lv, { path, N, at } = sol, tp = Math.round(720 / N);
  let walks = 0, turns = 0, dir = 0, tight = 999;
  const stops = [];
  const walkTo = p => { run.target = p.slice(); let n = 0; while (run.walk(0.25) && ++n < 4000); };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    if (b.i === a.i) {
      const p = b.m !== a.m ? def.memory : [lv.sprouts[Math.log2(b.b ^ a.b)].x, lv.sprouts[Math.log2(b.b ^ a.b)].y];
      if (run.bits !== b.b || (b.m && !run.got)) { tight = Math.min(tight, slack(lv, at, N, a.i, a.b, [run.x, run.y], p)); walkTo(p); walks++; stops.push(['touch', +(a.i / N).toFixed(3)]); }
      if (run.bits !== b.b || (b.m && !run.got)) return { ok: false, why: 'touch' };
      continue;
    }
    const d = b.i - a.i;
    if (dir && d !== dir) turns++;
    dir = d;
    const B = at(b.i, b.b).L, mb = lv.mask(b.i / N, b.b);
    const c = lv.cell(run.x, run.y);
    let good = B[c] === b.comp;
    if (!good) { const p = run.nearest(mb, run.x, run.y, E.CPU && 0.3); good = !!p && B[lv.cell(p[0], p[1])] === b.comp; }
    if (!good) {
      const A = at(a.i, a.b).L;
      let best = null, bs = -Infinity;
      for (let q = 0; q < B.length; q++) if (A[q] === a.comp && B[q] === b.comp) {
        let deep = 0;
        for (let s = 1; s <= 12; s++) { const n = path[i + 1 + s]; if (!n || n.b !== b.b || at(n.i, n.b).L[q] !== n.comp) break; deep = s; }
        const z = lv.pos(q), v = deep - Math.hypot(z[0] - run.x, z[1] - run.y) * 0.3;
        if (v > bs) { bs = v; best = z; }
      }
      tight = Math.min(tight, slack(lv, at, N, a.i, a.b, [run.x, run.y], best)); walkTo(best); walks++; stops.push([best.map(v => +v.toFixed(1)).join(), +(a.i / N).toFixed(3)]);
    }
    for (let k = 0; k < tp; k++) if (!run.tick(d / 720)) return { ok: false, why: 'blocked', at: i, t: run.t };
    if (run.won) return { ok: true, walks, turns, tight, stops, hours: run.hours, run };
  }
  const z = path[path.length - 1]; tight = Math.min(tight, slack(lv, at, N, z.i, z.b, [run.x, run.y], def.goal)); walkTo(def.goal); walks++;
  return { ok: run.won, why: run.won ? '' : 'goal', walks, turns, tight, stops, hours: run.hours, run };
}
module.exports = { play };
