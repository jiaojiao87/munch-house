/* How long each shadow-to-shadow crossing stays open, in minutes of sun time.
   On a phone one minute is about half a pixel of drag, so under 12 minutes is too fiddly.  node tools/windows.js [id] */
const E = require('../engine.js'), { LEVELS } = require('../levels.js');
function windows(d, memory) {
  const r = new E.Run(d), out = [];
  for (let i = 0; i < 60 && !r.won; i++) {
    const h = r.hint(memory && !r.got); if (!h) break;
    r.turn(h.t, 1);
    const from = [r.x, r.y], bits = r.bits, t = r.t;
    let n = 1;
    if (Math.hypot(h.pos[0] - r.x, h.pos[1] - r.y) > 0.3) {
      for (const dir of [-1, 1]) for (let k = 1; k < 240; k++) {
        const q = t + dir * k / 720; if (q < 0 || q > 1) break;
        const m = r.lv.mask(q, bits), a = r.nearest(m, from[0], from[1], 0.12 + k * 0.03), b = r.nearest(m, h.pos[0], h.pos[1], Math.max(E.TOUCH * 0.8, 0.12 + k * 0.03));
        if (!a || !b) break;
        const L = r.lv.label(m).L; if (L[r.lv.cell(...a)] !== L[r.lv.cell(...b)]) break;
        n++;
      }
      out.push(n);
    }
    r.target = h.pos.slice(); let g = 0; while (r.walk(0.1) && ++g < 4000);
  }
  return out;
}
module.exports = { windows };
if (require.main === module) for (const d of LEVELS) if (!d.night && (!process.argv[2] || process.argv[2] === d.id)) { const a = windows(d, false), b = windows(d, true); console.log(d.id, d.name, 'home', Math.min(...a), '(' + a.join() + ')', 'boat', Math.min(...b), '(' + b.join() + ')'); }
