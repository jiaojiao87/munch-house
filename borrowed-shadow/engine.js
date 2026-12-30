/* 借影 engine: shadow geometry, rules and solver. No DOM, so it runs in the browser and in Node.

   Ground plane is (x, y) in units, y grows toward the viewer; z is height.
   The sun sits at the top of the screen and travels left to right as t goes 0..1.
   Light is parallel, so a point at height z lands at (x + z*sx(t), y + z*SY):
   shadow tips slide along horizontal lines, exactly like an equinox sundial. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CPU = 8;                      // grid cells per unit
  const SPAN = 74 * Math.PI / 180;    // sun swings this far either side of noon
  const SY = 0.62;                    // shadow drop per unit of height
  const HOURS = 12;                   // t 0..1 is 6:00..18:00
  const NOOK_R = 0.56;                // radius of an always-dark hole
  const TOUCH = 0.42;                 // pick-up distance
  const POLE = 0.2;                   // half width of a pole
  const PUSH = 0.5;                   // how far a moving shadow can carry you in one tick

  const sx = t => -SY * Math.tan((t - 0.5) * 2 * SPAN);

  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) {
      while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
      lo.push(p);
    }
    for (const p of pts.reverse()) {
      while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
      up.push(p);
    }
    lo.pop(); up.pop();
    return lo.concat(up);
  }

  const boxPts = (x, y, hw, hd, z0, z1) => {
    const out = [];
    for (const z of [z0, z1]) for (const a of [-hw, hw]) for (const b of [-hd, hd]) out.push([x + a, y + b, z]);
    return out;
  };

  const within = (t, r) => t >= r[0] - 1e-6 && t <= r[1] + 1e-6;   // rounding must not decide whether an umbrella is open
  const isLit = (o, t) => o.on.some(r => within(t, r));      // lamps: o.on = [[from,to],...]
  const isOpen = (o, t) => within(t, o.on);                  // umbrellas: o.on = [from,to]
  const tramX = (o, t) => o.x0 + (o.x1 - o.x0) * t;

  /* Every caster is a few convex solids ("poly") and vertical capsules ("cap").
     g (0..1) scales a growing tree for the animation; rules only ever use 0 or 1. */
  function solids(o, t, g) {
    switch (o.k) {
      case 'pole': return [{ poly: boxPts(o.x, o.y, POLE, POLE, 0, o.h) }];
      case 'wall': return [{ poly: boxPts(o.x, o.y, o.w / 2, o.d / 2, 0, o.h) }];
      case 'house': return [{
        poly: boxPts(o.x, o.y, o.w / 2, o.d / 2, 0, o.h)
          .concat([[o.x - o.w / 2, o.y, o.h + o.r], [o.x + o.w / 2, o.y, o.h + o.r]])
      }];
      case 'sprout':
        if (!g) return [];
      // falls through: a grown sprout is a tree
      case 'tree': {
        const s = o.k === 'sprout' ? g : 1, h = o.h * s, r = o.r * s;
        return [
          { poly: boxPts(o.x, o.y, 0.17, 0.17, 0, h) },
          { cap: [o.x, o.y, h - r * 0.5, h + r * 0.5, r] }
        ];
      }
      case 'ball': return [{ cap: [o.x, o.y, o.z - o.r * 0.4, o.z + o.r * 0.6, o.r] }];
      case 'lamp': return [{ poly: boxPts(o.x, o.y, 0.13, 0.13, 0, o.h) }];
      case 'umb': {
        const a = [{ poly: boxPts(o.x, o.y, 0.13, 0.13, 0, o.h) }];
        if (isOpen(o, t)) a.push({ cap: [o.x, o.y, o.h - 0.1, o.h + 0.1, o.r] });
        return a;
      }
      case 'tram': return [{ poly: boxPts(tramX(o, t), o.y, o.w / 2, o.d / 2, 0, o.h) }];
    }
    return [];
  }

  /* Shadow outlines on the ground: {poly:[[x,y]..]} or {cap:[x0,y0,x1,y1,r]} */
  function shades(o, t, g) {
    const X = sx(t);
    return solids(o, t, g).map(s => s.poly
      ? { poly: hull(s.poly.map(p => [p[0] + p[2] * X, p[1] + p[2] * SY])) }
      : { cap: [s.cap[0] + s.cap[2] * X, s.cap[1] + s.cap[2] * SY, s.cap[0] + s.cap[3] * X, s.cap[1] + s.cap[3] * SY, s.cap[4]] });
  }

  class Level {
    constructor(def) {
      this.def = def;
      this.W = def.W; this.H = def.H;
      this.gw = def.W * CPU; this.gh = def.H * CPU;
      this.objs = def.objs;
      this.sprouts = def.objs.filter(o => o.k === 'sprout');
      this.nooks = [def.start, def.goal].concat(def.nooks || []);
      this.solid = new Uint8Array(this.gw * this.gh);
      for (const o of def.objs) if (o.k === 'house' || o.k === 'wall')
        this._poly(this.solid, [[o.x - o.w / 2, o.y - o.d / 2], [o.x + o.w / 2, o.y - o.d / 2], [o.x + o.w / 2, o.y + o.d / 2], [o.x - o.w / 2, o.y + o.d / 2]], 1);
      this.dark = new Uint8Array(this.gw * this.gh);
      for (const n of this.nooks) this._disc(this.dark, n[0], n[1], NOOK_R, 1);
    }
    _poly(m, p, v) {
      const { gw, gh } = this;
      let y0 = Infinity, y1 = -Infinity;
      for (const q of p) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      for (let j = Math.max(0, Math.ceil(y0 * CPU - 0.5)); j < gh && (j + 0.5) / CPU <= y1; j++) {
        const y = (j + 0.5) / CPU;
        let a = Infinity, b = -Infinity;
        for (let i = 0; i < p.length; i++) {
          const q = p[i], r = p[(i + 1) % p.length];
          if ((q[1] <= y) === (r[1] <= y)) continue;
          const x = q[0] + (r[0] - q[0]) * (y - q[1]) / (r[1] - q[1]);
          if (x < a) a = x; if (x > b) b = x;
        }
        for (let i = Math.max(0, Math.ceil(a * CPU - 0.5)); i < gw && (i + 0.5) / CPU <= b; i++) m[j * gw + i] = v;
      }
    }
    _disc(m, x, y, r, v) { this._cap(m, x, y, x, y, r, v); }
    _cap(m, x0, y0, x1, y1, r, v) {
      const { gw, gh } = this, dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1;
      const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - r) * CPU)), i1 = Math.min(gw - 1, Math.ceil((Math.max(x0, x1) + r) * CPU));
      const j0 = Math.max(0, Math.floor((Math.min(y0, y1) - r) * CPU)), j1 = Math.min(gh - 1, Math.ceil((Math.max(y0, y1) + r) * CPU));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) / CPU, y = (j + 0.5) / CPU;
        let s = ((x - x0) * dx + (y - y0) * dy) / L; s = s < 0 ? 0 : s > 1 ? 1 : s;
        const ex = x - x0 - s * dx, ey = y - y0 - s * dy;
        if (ex * ex + ey * ey <= r * r) m[j * gw + i] = v;
      }
    }
    /* Walkable-shade grid. bits: which sprouts have grown. */
    mask(t, bits, out) {
      const m = out || new Uint8Array(this.gw * this.gh);
      m.fill(0);
      let k = 0;
      for (const o of this.objs) {
        const g = o.k === 'sprout' ? (bits >> k++) & 1 : 1;
        for (const s of shades(o, t, g)) s.poly ? this._poly(m, s.poly, 1) : this._cap(m, ...s.cap, 1);
      }
      for (const o of this.objs) if (o.k === 'lamp' && isLit(o, t)) this._disc(m, o.x, o.y, o.r, 0);
      for (let i = 0; i < m.length; i++) m[i] = this.dark[i] || (m[i] && !this.solid[i]) ? 1 : 0;
      return m;
    }
    /* After sunset everything is shadow, except the lantern light round the child. */
    nightMask() {
      const m = new Uint8Array(this.gw * this.gh).fill(1), g = this.def.goal;
      this._disc(m, g[0], g[1], 2.1, 0);
      for (let i = 0; i < m.length; i++) if (this.solid[i]) m[i] = 0;
      return m;
    }
    cell(x, y) {
      const i = Math.min(this.gw - 1, Math.max(0, Math.floor(x * CPU))), j = Math.min(this.gh - 1, Math.max(0, Math.floor(y * CPU)));
      return j * this.gw + i;
    }
    pos(c) { return [(c % this.gw + 0.5) / CPU, (Math.floor(c / this.gw) + 0.5) / CPU]; }
    label(m) {
      const { gw, gh } = this, L = new Int16Array(m.length), st = [];
      let n = 0;
      for (let c = 0; c < m.length; c++) {
        if (!m[c] || L[c]) continue;
        L[c] = ++n; st.push(c);
        while (st.length) {
          const a = st.pop(), x = a % gw;
          if (x > 0 && m[a - 1] && !L[a - 1]) { L[a - 1] = n; st.push(a - 1); }
          if (x < gw - 1 && m[a + 1] && !L[a + 1]) { L[a + 1] = n; st.push(a + 1); }
          if (a >= gw && m[a - gw] && !L[a - gw]) { L[a - gw] = n; st.push(a - gw); }
          if (a < gw * (gh - 1) && m[a + gw] && !L[a + gw]) { L[a + gw] = n; st.push(a + gw); }
        }
      }
      return { L, n };
    }
    near(p) {      // cells close enough to touch point p
      const out = [];
      for (let c = 0; c < this.gw * this.gh; c++) { const q = this.pos(c); if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= TOUCH * 0.8) out.push(c); }
      return out;
    }

    /* Fewest sun-hours from a state to the goal. A state is (time step, shadow region, grown sprouts, memory).
       Everything in the game can be undone, so nobody can get stuck; this finds the cheapest way. */
    solve(opt) {
      opt = opt || {};
      const N = opt.steps || 240, needMem = !!opt.memory, S = this.sprouts.length;
      const t0 = opt.t != null ? opt.t : this.def.t0 || 0, from = opt.pos || this.def.start;
      const cache = new Map(), key = (i, b) => i * 64 + b;
      const at = (i, b) => {
        const k = key(i, b);
        let v = cache.get(k);
        if (!v) { v = this.label(this.mask(i / N, b)); cache.set(k, v); }
        return v;
      };
      const sproutCells = this.sprouts.map(o => this.near([o.x, o.y]));
      const memCells = this.def.memory ? this.near(this.def.memory) : [];
      const goalCell = this.cell(...this.def.goal);
      const enc = (i, comp, b, m) => ((i * 4096 + comp) * 64 + b) * 2 + m;
      const prev = new Map();
      let cur = [], cost = 0;
      const b0 = opt.bits || 0, m0 = opt.got ? 1 : 0;
      // the state may lie between two time steps: enter through every region that overlaps the current one
      const now = this.label(this.mask(t0, b0)).L, c0 = now[this.cell(from[0], from[1])], entry = [];
      if (!c0) return null;
      for (const i of new Set([Math.floor(t0 * N + 1e-6), Math.ceil(t0 * N - 1e-6)])) {
        const L = at(i, b0).L, seen = new Set();
        for (let c = 0; c < L.length; c++) if (now[c] === c0 && L[c] && !seen.has(L[c])) { seen.add(L[c]); entry.push([i, L[c]]); }
      }
      const done = [];
      const visit = (list, i, comp, b, m, p) => {
        // absorb everything reachable at this instant for free
        for (let again = true; again;) {
          const s = enc(i, comp, b, m);
          if (prev.has(s)) return;
          prev.set(s, p);
          again = false;
          const L = at(i, b).L;
          if (!m && memCells.some(c => L[c] === comp)) { p = s; m = 1; again = true; continue; }
          for (let k = 0; k < S; k++) if (!((b >> k) & 1) && sproutCells[k].some(c => L[c] === comp)) {
            const c = sproutCells[k].find(c => L[c] === comp), b2 = b | (1 << k);
            const comp2 = at(i, b2).L[c];
            p = s; b = b2; comp = comp2; again = true; break;
          }
          if (!again) { list.push([i, comp, b, m]); if (L[goalCell] === comp && (!needMem || m)) done.push(s); }
        }
      };
      for (const [i, c] of entry) if (!prev.has(enc(i, c, b0, m0))) visit(cur, i, c, b0, m0, -1);
      while (cur.length && !done.length) {
        const next = [];
        for (const [i, comp, b, m] of cur) {
          const A = at(i, b).L, s = enc(i, comp, b, m);
          for (const d of [-1, 1]) {
            const j = i + d;
            if (j < 0 || j > N) continue;
            const B = at(j, b).L, seen = new Set();
            for (let c = 0; c < A.length; c++) if (A[c] === comp && B[c] && !seen.has(B[c])) { seen.add(B[c]); visit(next, j, B[c], b, m, s); }
          }
        }
        cur = next; cost++;
      }
      if (!done.length) return null;
      const path = [];
      for (let s = done[0]; s !== -1; s = prev.get(s)) {
        const m = s % 2, r = (s - m) / 2, b = r % 64, q = (r - b) / 64, comp = q % 4096;
        path.push({ i: (q - comp) / 4096, comp, b, m });
      }
      path.reverse();
      return { hours: cost / N * HOURS, path, N, states: prev.size, at };
    }
  }

  /* One play-through. The page draws it; the verifier drives it headlessly. */
  class Run {
    constructor(def) {
      this.lv = new Level(def);
      this.t = def.t0 || 0;
      this.x = def.start[0]; this.y = def.start[1];
      this.bits = 0; this.got = false; this.won = false;
      this.hours = 0; this.target = null; this.blocked = 0; this.events = [];
      this.m = this.lv.mask(this.t, 0); this.m2 = new Uint8Array(this.m.length);
    }
    /* Move the sun by dt (already small). The sun refuses to strand you in the light. */
    tick(dt) {
      const t = Math.min(1, Math.max(0, this.t + dt));
      if (t === this.t || this.night) return false;
      const m = this.lv.mask(t, this.bits, this.m2);
      if (!m[this.lv.cell(this.x, this.y)]) {
        const p = this.nearest(m, this.x, this.y, PUSH);
        if (!p) { this.blocked = 1; return false; }
        this.x = p[0]; this.y = p[1];
      }
      this.hours += Math.abs(t - this.t) * HOURS;
      this.t = t; this.m2 = this.m; this.m = m;
      this.touch();
      return true;
    }
    sunset() { this.night = true; this.m = this.lv.nightMask(); this.target = null; }
    turn(to, max) {       // toward time `to`, at most `max`, in one-minute ticks
      const STEP = 1 / 720;
      let left = Math.min(Math.abs(to - this.t), max);
      const s = Math.sign(to - this.t);
      while (left > 1e-9 && !this.won) { const d = Math.min(STEP, left); if (!this.tick(s * d)) return false; left -= d; }
      return true;
    }
    nearest(m, x, y, r) {
      const { gw, gh } = this.lv, n = Math.ceil(r * CPU), ci = Math.floor(x * CPU), cj = Math.floor(y * CPU);
      let best = null, bd = r * r;
      for (let j = Math.max(0, cj - n); j <= Math.min(gh - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(gw - 1, ci + n); i++) {
        if (!m[j * gw + i]) continue;
        const px = (i + 0.5) / CPU, py = (j + 0.5) / CPU, d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bd) { bd = d; best = [px, py]; }
      }
      return best;
    }
    /* Path through the current shadow to the reachable cell closest to the target. */
    route(tx, ty) {
      const { gw, gh } = this.lv, m = this.m, n = m.length, s = this.lv.cell(this.x, this.y);
      const from = this._from || (this._from = new Int32Array(n)), q = this._q || (this._q = new Int32Array(n));
      from.fill(-1);
      let a = 0, b = 0, best = s, bd = Infinity;
      q[b++] = s; from[s] = s;
      while (a < b) {
        const c = q[a++], x = c % gw, y = (c - x) / gw;
        const d = ((x + 0.5) / CPU - tx) ** 2 + ((y + 0.5) / CPU - ty) ** 2;
        if (d < bd - 1e-9) { bd = d; best = c; }
        const L = x > 0 && m[c - 1], R = x < gw - 1 && m[c + 1], U = y > 0 && m[c - gw], D = y < gh - 1 && m[c + gw];
        const go = e => { if (from[e] < 0) { from[e] = c; q[b++] = e; } };
        if (L) go(c - 1); if (R) go(c + 1); if (U) go(c - gw); if (D) go(c + gw);
        if (L && U && m[c - gw - 1]) go(c - gw - 1); if (R && U && m[c - gw + 1]) go(c - gw + 1);
        if (L && D && m[c + gw - 1]) go(c + gw - 1); if (R && D && m[c + gw + 1]) go(c + gw + 1);
      }
      const path = [];
      for (let c = best; c !== s; c = from[c]) path.push(c);
      return path.reverse();
    }
    clear(ax, ay, bx, by) {
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) * CPU * 6);
      for (let i = 1; i <= n; i++) if (!this.m[this.lv.cell(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)]) return false;
      return true;
    }
    /* Walk up to `dist` toward the target. Returns true while still moving. */
    walk(dist) {
      if (!this.target || this.won) return false;
      while (dist > 1e-6) {
        const path = this.route(this.target[0], this.target[1]);
        if (!path.length) { this.target = null; return false; }
        let k = 0;
        for (let i = Math.min(path.length - 1, 40); i > 0; i--) { const p = this.lv.pos(path[i]); if (this.clear(this.x, this.y, p[0], p[1])) { k = i; break; } }
        const p = this.lv.pos(path[k]), d = Math.hypot(p[0] - this.x, p[1] - this.y), s = Math.min(1, dist / (d || 1));
        this.x += (p[0] - this.x) * s; this.y += (p[1] - this.y) * s;
        if (!this.m[this.lv.cell(this.x, this.y)]) {      // clipped a lit corner: fall in on the nearest cell of the path
          let near = null, nd = Infinity;
          for (let i = 0; i <= k; i++) { const c = this.lv.pos(path[i]), e = Math.hypot(c[0] - this.x, c[1] - this.y); if (e < nd) { nd = e; near = c; } }
          [this.x, this.y] = near;
        }
        dist -= Math.max(d * s, 0.01);
        if (this.touch()) return false;
      }
      return true;
    }
    touch() {
      const d = this.lv.def, hit = (x, y, r) => Math.hypot(this.x - x, this.y - y) <= r;
      let k = 0;
      for (const o of this.lv.objs) if (o.k === 'sprout') {
        if (!((this.bits >> k) & 1) && hit(o.x, o.y, TOUCH)) {
          this.bits |= 1 << k; this.m = this.lv.mask(this.t, this.bits, this.m); this.events.push({ e: 'grow', o });
        }
        k++;
      }
      if (d.memory && !this.got && hit(d.memory[0], d.memory[1], TOUCH)) { this.got = true; this.events.push({ e: 'memory' }); }
      if (d.night) {
        if (this.night && !this.won && hit(d.goal[0], d.goal[1], 2.5)) { this.won = true; this.target = null; this.events.push({ e: 'dark' }); return true; }
        return false;
      }
      if (!this.won && hit(d.goal[0], d.goal[1], TOUCH)) { this.won = true; this.target = null; this.events.push({ e: 'win' }); return true; }
      return false;
    }
    /* Next useful move: a time for the sun and a place to stand.
       Plays the best route with the real rules until pushing alone is no longer enough. */
    hint(memory) {
      const lv = this.lv, sol = lv.solve({ t: this.t, pos: [this.x, this.y], bits: this.bits, got: this.got, memory });
      if (!sol) return null;
      const { path, N, at } = sol, sim = new Run(lv.def);
      Object.assign(sim, { t: this.t, x: this.x, y: this.y, bits: this.bits, got: this.got });
      sim.m = lv.mask(sim.t, sim.bits);
      const nowL = lv.label(sim.m).L;
      let A = nowL, aComp = nowL[lv.cell(sim.x, sim.y)], a = null;
      for (let i = 0; i < path.length; i++) {
        const b = path[i];
        if (a && b.i === a.i) {                                         // something to touch here
          if (sim.bits === b.b && (sim.got || !b.m)) { a = b; aComp = b.comp; A = at(b.i, b.b).L; continue; }
          const k = Math.log2(b.b ^ a.b), p = b.m !== a.m ? lv.def.memory : [lv.sprouts[k].x, lv.sprouts[k].y];
          return { t: sim.t, pos: p };
        }
        const old = [sim.t, sim.x, sim.y, sim.bits, sim.got], to = b.i / N, B = at(b.i, b.b).L;
        const moved = sim.turn(to, 1), c = B[lv.cell(sim.x, sim.y)];
        if ((moved || Math.abs(sim.t - to) < 1e-6) && c === b.comp) { a = b; aComp = b.comp; A = B; continue; }
        // the shadow would carry us the wrong way: first walk to where both regions overlap, as deep inside as possible
        [sim.t, sim.x, sim.y, sim.bits, sim.got] = old;
        let best = null, bs = -Infinity;
        for (let q = 0; q < B.length; q++) if (A[q] === aComp && B[q] === b.comp) {
          let deep = 0;
          for (let s = 1; s <= 14; s++) { const n = path[i + s]; if (!n || n.b !== b.b || at(n.i, n.b).L[q] !== n.comp) break; deep = s; }
          const z = lv.pos(q), v = deep - Math.hypot(z[0] - sim.x, z[1] - sim.y) * 0.3;
          if (v > bs) { bs = v; best = z; }
        }
        return best && { t: old[0], pos: best };
      }
      return { t: sim.t, pos: lv.def.goal };
    }
  }

  return { CPU, SPAN, SY, HOURS, NOOK_R, TOUCH, POLE, sx, hull, solids, shades, isLit, isOpen, tramX, Level, Run };
});
