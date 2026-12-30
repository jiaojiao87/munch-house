/* 借影 drawing. Everything is painted by code: no image files.
   Ground is seen straight from above; heights are lifted up the screen by LIFT,
   and the sun is at the top, so every shadow falls toward the viewer. */
const Draw = (() => {
  'use strict';
  const E = Engine, LIFT = 0.5, TAU = Math.PI * 2;

  // colour of the day: seven stops from 6:00 to 18:00
  const STOPS = [0, 0.2, 0.35, 0.5, 0.65, 0.8, 1];
  const DAY = {
    shade: ['#4a4a9e', '#5360b4', '#475eb6', '#3d5bb3', '#4b50ac', '#5a449e', '#4b2a76'],
    skyTop: ['#6d6bc4', '#7fb0e6', '#66b4ea', '#58b4e8', '#a9a6d8', '#e98a6a', '#6b3a8c'],
    skyLow: ['#f6b7b4', '#fbe0c0', '#e6eedd', '#d4f0ee', '#fbe6c0', '#ffd488', '#ff8a5c'],
    hillFar: ['#9a8ccd', '#c9b4d2', '#b0c6dc', '#9fd3cf', '#d9c2c4', '#eba177', '#a8548a'],
    hillNear: ['#7a6fb9', '#a994c4', '#8aaac8', '#77bcae', '#b39fb0', '#d07a63', '#7d3d7c'],
    sun: ['#fff0dc', '#fff6d8', '#fffbea', '#ffffff', '#fff8dc', '#fff0b0', '#ffe08a'],
    light: ['#ffd9dc', '#fff0e0', '#fff8f0', '#ffffff', '#fff3dc', '#ffe3b4', '#ffb58e'],
    dim: ['#8b84c9', '#a9a0d6', '#a6a6da', '#a3aede', '#a59aca', '#a783bd', '#7f5398']
  };
  const GROUND = [
    ['#b8a4dc', '#f7c6b4', '#fbd38e', '#fbdc7e', '#fdc967', '#fbb05f', '#ee705c'],   // playground
    ['#c9a9dc', '#f6cfa0', '#e6de87', '#c4df7f', '#e6d264', '#f5b74e', '#e8774f'],   // orchard
    ['#bda9e0', '#f8c3c0', '#fbc3a0', '#f9c08d', '#f9ae78', '#f79f67', '#e2607a'],   // nursery
    ['#a9a2e2', '#f4bfcb', '#f8b9b4', '#f6b3a2', '#f6a288', '#f48f70', '#cf5188'],   // old street
    ['#a3a9ea', '#f2c9dc', '#c5dff0', '#9fdcd2', '#d3e3a0', '#f7c272', '#e9726c']    // tramway
  ];
  const ROOFS = [['#e4543f', '#2f8f9d'], ['#c94f3a', '#e08a2c'], ['#3a8f86', '#d9577a'], ['#7a4fb0', '#e2553f'], ['#2f7fb5', '#e8694a']];

  const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const css = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const mul = (a, b) => [a[0] * b[0] / 255, a[1] * b[1] / 255, a[2] * b[2] / 255];
  const at = (list, t) => {
    let i = 0;
    while (i < STOPS.length - 2 && t > STOPS[i + 1]) i++;
    return mix(hex(list[i]), hex(list[i + 1]), Math.min(1, Math.max(0, (t - STOPS[i]) / (STOPS[i + 1] - STOPS[i]))));
  };
  const rng = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  const shadeCv = document.createElement('canvas'), sc = shadeCv.getContext('2d');
  const decorCv = document.createElement('canvas'), dc = decorCv.getContext('2d');
  let decorKey = '';

  function view(cssW, cssH, dpr, def, top, bottom) {
    const short = cssH < 480 && cssW > cssH;              // a phone on its side: words go beside the yard
    const sky = short ? 92 : Math.max(top + 72, Math.min(200, cssH * 0.21));
    const room = cssH - sky - bottom;
    const S = Math.min((cssW - 12) / def.W, room / (def.H + 0.3), 74);
    return { cssW, cssH, dpr, sky, S, ox: cssW * (short && def.id === 'title' ? 0.3 : 0.5) - def.W * S / 2, oy: sky + Math.max(4, (room - def.H * S) / 2), top };
  }
  // where the sun is drawn for time t, and the inverse
  function sunAt(v, t) {
    const m = Math.min(v.cssW, 620) / 2 - 34, a = (t - 0.5) * 2;
    const base = v.sky - 8, up = Math.max(20, v.sky - v.top - 34);
    return [v.cssW / 2 + a * m, base - up * (1 - a * a * 0.82)];
  }
  const timeAt = (v, x) => 0.5 + (x - v.cssW / 2) / (Math.min(v.cssW, 620) - 68);

  function pathPoly(c, p) { c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); }
  function pathCap(c, [x0, y0, x1, y1, r]) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    c.beginPath(); c.arc(x0, y0, r, a + Math.PI / 2, a - Math.PI / 2); c.arc(x1, y1, r, a - Math.PI / 2, a + Math.PI / 2); c.closePath();
  }
  const rr = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };

  /* ---- ground markings, painted once per level ---- */
  function decor(def, v) {
    const key = [def.id, v.cssW, v.cssH, v.dpr].join();
    if (key === decorKey) return;
    decorKey = key;
    decorCv.width = v.cssW * v.dpr; decorCv.height = v.cssH * v.dpr;
    const c = dc, R = rng(def.id.length * 977 + def.id.charCodeAt(0) * 31 + def.id.charCodeAt(def.id.length - 1) * 7), ch = def.ch;
    c.setTransform(v.dpr * v.S, 0, 0, v.dpr * v.S, v.ox * v.dpr, v.oy * v.dpr);
    const X0 = -v.ox / v.S, X1 = X0 + v.cssW / v.S, Y0 = -(v.oy - v.sky) / v.S, Y1 = Y0 + (v.cssH - v.sky) / v.S;
    const W = def.W, H = def.H, lite = a => `rgba(255,255,255,${a})`, dark = a => `rgba(60,30,90,${a})`;
    c.lineCap = 'round'; c.lineJoin = 'round';
    // speckle everywhere, so the flat colour has a paper tooth
    for (let i = 0, n = (X1 - X0) * (Y1 - Y0) * 2.2; i < n; i++) {
      c.fillStyle = R() < 0.5 ? lite(0.22) : dark(0.07);
      c.beginPath(); c.arc(X0 + R() * (X1 - X0), Y0 + R() * (Y1 - Y0), 0.015 + R() * 0.03, 0, TAU); c.fill();
    }
    if (def.id === 'title') return;
    c.save();
    rr(c, 0, 0, W, H, 0.35); c.clip();
    if (ch === 0) {            // running lanes and a hopscotch
      c.strokeStyle = lite(0.5); c.lineWidth = 0.07;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(W * 0.12, H * 1.02, H * 0.42 + i * 0.75, -Math.PI / 2 - 0.4, 0.2); c.stroke(); }
      if (def.H > 8) {
        c.lineWidth = 0.05; c.save(); c.translate(W * 0.74, H * 0.8); c.rotate(-0.25);
        [[0, 0], [0, -0.62], [-0.31, -1.24], [0.31, -1.24], [0, -1.86]].forEach(p => c.strokeRect(p[0] - 0.31, p[1] - 0.31, 0.62, 0.62));
        c.restore();
      }
    } else if (ch === 1) {     // grass
      for (let i = 0; i < W * H * 1.1; i++) {
        const x = R() * W, y = R() * H, s = 0.1 + R() * 0.1;
        c.strokeStyle = R() < 0.4 ? lite(0.45) : 'rgba(60,110,60,.28)'; c.lineWidth = 0.035;
        c.beginPath(); c.moveTo(x - s * 0.6, y - s); c.lineTo(x, y); c.lineTo(x + s * 0.5, y - s * 1.1); c.stroke();
        if (R() < 0.07) { c.fillStyle = lite(0.75); for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + 0.3 + Math.cos(k * TAU / 5) * 0.06, y + Math.sin(k * TAU / 5) * 0.06, 0.045, 0, TAU); c.fill(); } }
      }
    } else if (ch === 2) {     // furrows
      for (let y = 0.5; y < H; y += 0.62) {
        c.strokeStyle = dark(0.085); c.lineWidth = 0.2; c.beginPath(); c.moveTo(-0.2, y);
        for (let x = 0; x <= W + 1; x += 1) c.quadraticCurveTo(x + 0.5, y + (Math.round(x) % 2 ? 0.06 : -0.06), x + 1, y);
        c.stroke();
      }
    } else if (ch === 3) {     // paving
      c.strokeStyle = lite(0.33); c.lineWidth = 0.045;
      for (let j = 0, y = 0; y < H; y += 0.7, j++) {
        c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
        for (let x = (j % 2) * 0.6; x < W; x += 1.2) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 0.7); c.stroke(); if (R() < 0.1) { c.fillStyle = R() < 0.5 ? lite(0.16) : dark(0.05); c.fillRect(x, y, 1.2, 0.7); } }
      }
    } else {                   // sand ripples
      c.strokeStyle = lite(0.4); c.lineWidth = 0.05;
      for (let i = 0; i < W * H * 0.28; i++) { const x = R() * W, y = R() * H, l = 0.3 + R() * 0.6; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 0.09, x + l, y); c.stroke(); }
    }
    c.restore();
    for (const o of def.objs) if (o.k === 'tram') {       // rails
      for (let x = Math.floor(X0); x < X1; x += 0.55) { c.fillStyle = dark(0.2); c.fillRect(x, o.y - 0.48, 0.2, 0.96); }
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 0.07;
      for (const d of [-0.3, 0.3]) { c.beginPath(); c.moveTo(X0, o.y + d); c.lineTo(X1, o.y + d); c.stroke(); }
    }
    c.strokeStyle = lite(0.8); c.lineWidth = 0.06; c.setLineDash([0.02, 0.2]); rr(c, 0, 0, W, H, 0.35); c.stroke(); c.setLineDash([]);
  }

  /* ---- standing things ---- */
  let P;      // palette for this frame
  const lit = c => css(mul(typeof c === 'string' ? hex(c) : c, P.light));
  const dim = c => css(mul(typeof c === 'string' ? hex(c) : c, P.dim));

  function house(c, o, i, ch) {
    const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, yb = o.y + o.d / 2, hz = o.h * LIFT, rz = (o.h + o.r) * LIFT, e = 0.1;
    const roof = ROOFS[ch][i % 2];
    c.fillStyle = dim('#fff3df'); c.fillRect(x0, yb - hz, o.w, hz);
    const n = Math.max(1, Math.round(o.w / 0.8));
    for (let k = 0; k < n; k++) {
      const x = x0 + (k + 0.5) * o.w / n, door = k === (i % n);
      const glow = P.lamp;
      c.fillStyle = door ? dim('#a0604a') : css(mix(mul(hex('#7a86b8'), P.dim), hex('#ffd873'), glow));
      const h = door ? hz * 0.72 : hz * 0.42;
      c.fillRect(x - 0.15, door ? yb - h : yb - hz * 0.78, 0.3, h);
    }
    const ridge = o.y - rz, back = o.y - o.d / 2 - hz, front = yb - hz;
    c.fillStyle = lit(roof); c.fillRect(x0 - e, back - e * 0.5, o.w + 2 * e, ridge - back + e * 0.5 + 0.01);
    c.fillStyle = css(mix(mul(hex(roof), P.dim), mul(hex(roof), P.light), 0.35)); c.fillRect(x0 - e, ridge, o.w + 2 * e, front - ridge + e * 0.6);
    c.strokeStyle = 'rgba(40,10,60,.16)'; c.lineWidth = 0.04; c.beginPath();
    for (let x = x0 + 0.2; x < x1; x += 0.3) { c.moveTo(x, back); c.lineTo(x, front + e * 0.6); }
    c.stroke();
    c.strokeStyle = lit('#ffffff'); c.lineWidth = 0.07; c.beginPath(); c.moveTo(x0 - e, ridge); c.lineTo(x1 + e, ridge); c.stroke();
    if (o.w > 2) { const cx = x1 - 0.45; c.fillStyle = dim('#f2b79a'); c.fillRect(cx - 0.14, ridge - 0.32, 0.28, 0.36); c.fillStyle = lit('#fff3df'); c.fillRect(cx - 0.17, ridge - 0.38, 0.34, 0.1); }
  }
  function wall(c, o) {
    const x0 = o.x - o.w / 2, y0 = o.y - o.d / 2, z = o.h * LIFT;
    c.fillStyle = dim('#ffe9d2'); c.fillRect(x0, y0 + o.d - z, o.w, z);
    c.strokeStyle = 'rgba(40,10,60,.18)'; c.lineWidth = 0.03; c.beginPath();
    for (let j = 1, y = y0 + o.d - z + 0.18; y < y0 + o.d; y += 0.18, j++) { c.moveTo(x0, y); c.lineTo(x0 + o.w, y); for (let x = x0 + (j % 2) * 0.2 + 0.2; x < x0 + o.w; x += 0.4) { c.moveTo(x, y); c.lineTo(x, Math.max(y - 0.18, y0 + o.d - z)); } }
    c.stroke();
    c.fillStyle = lit('#fff8ea'); c.fillRect(x0 - 0.05, y0 - z - 0.02, o.w + 0.1, o.d + 0.04);
  }
  function pole(c, o, ch, time) {
    const y1 = o.y - o.h * LIFT;
    c.lineCap = 'butt';
    c.fillStyle = dim('#c9b6d6'); c.beginPath(); c.arc(o.x, o.y, 0.24, 0, TAU); c.fill();
    c.fillStyle = dim('#f6efe6'); c.fillRect(o.x - 0.11, y1, 0.22, o.y - y1);
    c.fillStyle = lit('#ffffff'); c.fillRect(o.x - 0.11 + (P.sunX > 0 ? 0.14 : 0), y1, 0.08, o.y - y1);
    if (ch === 0 || o.flag) {                                       // flag
      const f = Math.sin(time * 2 + o.x) * 0.05;
      c.fillStyle = lit('#e4432f'); c.beginPath(); c.moveTo(o.x + 0.1, y1 + 0.02); c.quadraticCurveTo(o.x + 0.5, y1 - 0.12 + f, o.x + 0.95, y1 + 0.08 - f);
      c.lineTo(o.x + 0.93, y1 + 0.52 - f); c.quadraticCurveTo(o.x + 0.5, y1 + 0.36 + f, o.x + 0.1, y1 + 0.5); c.closePath(); c.fill();
    } else {                                                       // telegraph arms
      c.fillStyle = dim('#8a6a7e'); c.fillRect(o.x - 0.42, y1 + 0.14, 0.84, 0.09); c.fillRect(o.x - 0.32, y1 + 0.36, 0.64, 0.08);
      c.fillStyle = lit('#ffffff'); for (const d of [-0.36, 0.36]) { c.beginPath(); c.arc(o.x + d, y1 + 0.1, 0.06, 0, TAU); c.fill(); }
    }
    c.fillStyle = lit('#ffd34d'); c.beginPath(); c.arc(o.x, y1 - 0.02, 0.15, 0, TAU); c.fill();
  }
  function tree(c, o, g, ch, time) {
    const y = o.y - o.h * g * LIFT, r = o.r * g, leaf = ch === 2 ? '#ef8fae' : ch === 3 ? '#4fa38c' : '#55a862', s = Math.sin(time * 0.9 + o.x * 2) * 0.03;
    c.fillStyle = dim('#9a6a58'); c.beginPath(); c.moveTo(o.x - 0.13, o.y + 0.05); c.lineTo(o.x + 0.13, o.y + 0.05); c.lineTo(o.x + 0.07 + s, y); c.lineTo(o.x - 0.07 + s, y); c.fill();
    const lobes = 9, ph = o.x * 3 + o.y;
    const blob = (k, dx, dy) => { c.beginPath(); for (let i = 0; i < lobes; i++) { const a = i * TAU / lobes + ph, R = r * k; c.moveTo(o.x, y); c.arc(o.x + s + dx + Math.cos(a) * R * 0.66, y + dy + Math.sin(a) * R * 0.66, R * 0.36, 0, TAU); } c.arc(o.x + s + dx, y + dy, r * k * 0.78, 0, TAU); c.fill(); };
    c.fillStyle = dim(leaf); blob(1, 0, 0);
    c.fillStyle = lit(leaf); blob(0.76, P.sunX * r * 0.16, -r * 0.18);
    c.fillStyle = lit(ch === 2 ? '#ffd3df' : '#9fdc8a'); blob(0.38, P.sunX * r * 0.34, -r * 0.4);
    if (ch === 1) { c.fillStyle = lit('#e4432f'); for (let i = 0; i < 5; i++) { const a = i * 2.4 + ph; c.beginPath(); c.arc(o.x + s + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.52 + 0.08, 0.095 * g, 0, TAU); c.fill(); } }
  }
  function ball(c, o, i, time) {
    const y = o.y - o.z * LIFT + Math.sin(time * 0.8 + o.x) * 0.05, r = o.r, cols = [['#e4432f', '#fff4e0'], ['#2f8f9d', '#ffe08a']][i % 2];
    c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 0.035; c.setLineDash([0.12, 0.1]); c.beginPath(); c.moveTo(o.x, y + r * 1.5); c.lineTo(o.x, o.y); c.stroke(); c.setLineDash([]);
    c.save(); c.beginPath(); c.arc(o.x, y, r, Math.PI, 0); c.bezierCurveTo(o.x + r, y + r * 0.6, o.x + r * 0.35, y + r * 0.95, o.x + r * 0.22, y + r * 1.15); c.lineTo(o.x - r * 0.22, y + r * 1.15); c.bezierCurveTo(o.x - r * 0.35, y + r * 0.95, o.x - r, y + r * 0.6, o.x - r, y); c.closePath(); c.clip();
    c.fillStyle = css(mix(mul(hex(cols[0]), P.dim), mul(hex(cols[0]), P.light), 0.65)); c.fillRect(o.x - r, y - r, 2 * r, 2.3 * r);
    c.fillStyle = css(mix(mul(hex(cols[1]), P.dim), mul(hex(cols[1]), P.light), 0.75));
    for (const [a, b] of [[-0.72, -0.34], [0.34, 0.72]]) { c.beginPath(); c.moveTo(o.x, y - r); c.quadraticCurveTo(o.x + a * r * 1.5, y, o.x + a * 0.25 * r, y + r * 1.2); c.lineTo(o.x + b * 0.25 * r, y + r * 1.2); c.quadraticCurveTo(o.x + b * r * 1.5, y, o.x, y - r); c.fill(); }
    c.fillStyle = 'rgba(40,10,70,.18)'; c.beginPath(); c.arc(o.x - P.sunX * r * 0.5, y + r * 0.45, r * 1.05, 0, TAU); c.arc(o.x, y - r * 0.15, r * 1.2, 0, TAU, true); c.fill('evenodd');
    c.restore();
    c.fillStyle = dim('#a5643f'); rr(c, o.x - r * 0.2, y + r * 1.25, r * 0.4, r * 0.28, 0.04); c.fill();
    c.fillStyle = dim('#c9b6d6'); c.beginPath(); c.arc(o.x, o.y, 0.09, 0, TAU); c.fill();
  }
  function umbrella(c, o, k) {
    const y = o.y - o.h * LIFT;
    c.fillStyle = dim('#efe6f2'); c.fillRect(o.x - 0.06, y, 0.12, o.y - y); c.beginPath(); c.arc(o.x, o.y, 0.2, 0, TAU); c.fill();
    const r = 0.22 + (o.r - 0.22) * k, n = 8;
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n + 0.2, m = a + TAU / n / 2, up = Math.max(0, -Math.sin(m)) * 0.6 + 0.4 * Math.max(0, Math.cos(m) * P.sunX);
      const base = mul(hex(i % 2 ? '#fff6ea' : '#ef4f6b'), mix(P.dim, P.light, 0.45 + 0.55 * Math.min(1, up)));
      c.fillStyle = css(base); c.beginPath(); c.moveTo(o.x, y - 0.12 * k); c.lineTo(o.x + Math.cos(a) * r, y + Math.sin(a) * r);
      c.quadraticCurveTo(o.x + Math.cos(m) * r * 0.98, y + Math.sin(m) * r * 0.98, o.x + Math.cos(a + TAU / n) * r, y + Math.sin(a + TAU / n) * r); c.closePath(); c.fill();
    }
    c.fillStyle = lit('#ffffff'); c.beginPath(); c.arc(o.x, y - 0.12 * k, 0.08, 0, TAU); c.fill();
  }
  function lamp(c, o, k) {
    const y = o.y - o.h * LIFT;
    c.fillStyle = dim('#5b4a86'); c.fillRect(o.x - 0.07, y, 0.14, o.y - y); c.beginPath(); c.arc(o.x, o.y, 0.18, 0, TAU); c.fill();
    if (k > 0) { const g = c.createRadialGradient(o.x, y, 0.05, o.x, y, 0.9); g.addColorStop(0, `rgba(255,236,150,${0.9 * k})`); g.addColorStop(1, 'rgba(255,236,150,0)'); c.fillStyle = g; c.beginPath(); c.arc(o.x, y, 0.9, 0, TAU); c.fill(); }
    c.fillStyle = css(mix(mul(hex('#cfc4e6'), P.dim), hex('#fff3b0'), k)); c.beginPath(); c.arc(o.x, y - 0.02, 0.24, 0, TAU); c.fill();
    c.fillStyle = dim('#5b4a86'); c.beginPath(); c.moveTo(o.x - 0.3, y - 0.16); c.lineTo(o.x + 0.3, y - 0.16); c.lineTo(o.x, y - 0.42); c.fill();
  }
  function tram(c, o, t) {
    const x = E.tramX(o, t), x0 = x - o.w / 2, yb = o.y + o.d / 2, z = o.h * LIFT, top = o.y - o.d / 2 - z;
    c.fillStyle = dim('#2f9e8f'); rr(c, x0, yb - z, o.w, z, 0.08); c.fill();
    c.fillStyle = dim('#fff1cf'); c.fillRect(x0, yb - z, o.w, z * 0.62);
    for (let i = 0; i < 5; i++) { c.fillStyle = css(mix(mul(hex('#6c7fc0'), P.dim), hex('#ffd873'), P.lamp)); c.fillRect(x0 + 0.14 + i * (o.w - 0.2) / 5, yb - z * 0.86, (o.w - 0.2) / 5 - 0.12, z * 0.4); }
    c.fillStyle = lit('#fff8e6'); rr(c, x0 - 0.04, top, o.w + 0.08, o.d + 0.02, 0.16); c.fill();
    c.fillStyle = lit('#e8694a'); rr(c, x0 + 0.35, top + 0.28, o.w - 0.7, o.d - 0.56, 0.08); c.fill();
    c.strokeStyle = dim('#5b4a86'); c.lineWidth = 0.05; c.beginPath(); c.moveTo(x - 0.35, top + 0.5); c.lineTo(x, top - 0.05); c.lineTo(x + 0.35, top + 0.5); c.moveTo(x - 0.3, top - 0.05); c.lineTo(x + 0.3, top - 0.05); c.stroke();
  }
  function sprout(c, o, time) {
    const p = (time * 0.6) % 1;
    c.strokeStyle = `rgba(255,255,255,${0.9 * (1 - p)})`; c.lineWidth = 0.06; c.beginPath(); c.arc(o.x, o.y, 0.22 + p * 0.45, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(80,40,60,.5)'; c.beginPath(); c.ellipse(o.x, o.y + 0.05, 0.22, 0.1, 0, 0, TAU); c.fill();
    const s = Math.sin(time * 2) * 0.06;
    c.strokeStyle = '#3f9a55'; c.lineWidth = 0.07; c.beginPath(); c.moveTo(o.x, o.y + 0.04); c.quadraticCurveTo(o.x, o.y - 0.2, o.x + s, o.y - 0.3); c.stroke();
    for (const d of [-1, 1]) { c.fillStyle = d < 0 ? '#5fbf6a' : '#8fdc7a'; c.beginPath(); c.moveTo(o.x + s, o.y - 0.28); c.quadraticCurveTo(o.x + s + d * 0.12, o.y - 0.52, o.x + s + d * 0.36, o.y - 0.44); c.quadraticCurveTo(o.x + s + d * 0.26, o.y - 0.2, o.x + s, o.y - 0.28); c.fill(); }
  }
  // a folded paper boat: the thing you may pick up on the way
  function boat(c, x, y, time) {
    y -= 0.12 + Math.sin(time * 2) * 0.05;
    const p = (time * 0.5) % 1;
    c.strokeStyle = `rgba(255,255,255,${0.7 * (1 - p)})`; c.lineWidth = 0.05; c.beginPath(); c.arc(x, y + 0.1, 0.3 + p * 0.4, 0, TAU); c.stroke();
    const f = (col, ...q) => { c.fillStyle = col; pathPoly(c, q.map(a => [x + a[0], y + a[1]])); c.fill(); };
    f('#ffffff', [-0.02, -0.34], [-0.26, 0.04], [0.02, 0.04]); f('#ffd9d0', [-0.02, -0.34], [0.24, 0.04], [0.02, 0.04]);
    f('#ff6f5b', [-0.46, -0.04], [0.02, 0.06], [0.02, 0.28], [-0.26, 0.28]); f('#d94a45', [0.46, -0.04], [0.02, 0.06], [0.02, 0.28], [0.26, 0.28]);
  }
  function hole(c, p, kind, time) {
    const r = E.NOOK_R;
    if (kind === 'goal') for (let i = 0; i < 2; i++) { const k = (time * 0.35 + i / 2) % 1; c.strokeStyle = `rgba(255,255,255,${0.95 * (1 - k)})`; c.lineWidth = 0.09 * (1 - k) + 0.02; c.beginPath(); c.arc(p[0], p[1], r + k * 0.75, 0, TAU); c.stroke(); }
    c.fillStyle = kind === 'goal' ? '#ffffff' : lit('#d9c9e4'); c.beginPath(); c.arc(p[0], p[1], r + 0.09, 0, TAU); c.fill();
    const g = c.createRadialGradient(p[0], p[1] - 0.1, 0.05, p[0], p[1], r); g.addColorStop(0, '#3a317c'); g.addColorStop(1, '#5346a6');
    c.fillStyle = g; c.beginPath(); c.arc(p[0], p[1], r, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = 0.05; for (const d of [-0.22, 0, 0.22]) { const w = Math.sqrt(r * r - d * d) - 0.13; c.beginPath(); c.moveTo(p[0] - w, p[1] + d); c.lineTo(p[0] + w, p[1] + d); c.stroke(); }
  }

  /* the player: a small pool of ink with two eyes */
  function spirit(c, s, time, ghost) {
    const n = 18, sp = Math.min(1, Math.hypot(s.vx, s.vy) / 4), a0 = Math.atan2(s.vy, s.vx), r = 0.32 * s.size;
    if (r < 0.01) return;
    c.save();
    if (ghost) c.globalAlpha = 0.6;
    if (!ghost) for (let i = 0; i < s.trail.length; i++) { const q = s.trail[i], k = 1 - (i + 1) / (s.trail.length + 1); c.fillStyle = `rgba(18,14,44,${0.5 * k})`; c.beginPath(); c.arc(q[0], q[1], r * 0.75 * k, 0, TAU); c.fill(); }
    const shake = s.scare > 0 ? Math.sin(time * 70) * 0.05 * s.scare : 0;
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, w = 1 + 0.05 * Math.sin(a * 3 + time * 3) + 0.035 * Math.sin(a * 5 - time * 4.3), st = 1 + sp * 0.32 * Math.cos(2 * (a - a0));
      const x = s.x + shake + Math.cos(a) * r * w * st, y = s.y + Math.sin(a) * r * w * st;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath(); c.fillStyle = '#120e2c'; c.fill();
    c.strokeStyle = `rgba(255,255,255,${ghost ? 0.9 : 0.55})`; c.lineWidth = 0.045; c.stroke();
    // a tuft of hair, like the child's
    c.fillStyle = '#120e2c'; c.beginPath(); c.moveTo(s.x + shake - 0.09 * s.size, s.y - r * 0.85); c.quadraticCurveTo(s.x + shake + 0.02, s.y - r * 1.6, s.x + shake + 0.17 * s.size, s.y - r * 1.5); c.quadraticCurveTo(s.x + shake + 0.07, s.y - r * 1.15, s.x + shake + 0.1 * s.size, s.y - r * 0.8); c.fill();
    const open = s.scare > 0.2 ? 1.25 : s.blink > 0 ? 0.12 : 1, lx = s.look[0] * 0.07, ly = s.look[1] * 0.05;
    for (const d of [-1, 1]) { c.fillStyle = '#fff'; c.beginPath(); c.ellipse(s.x + shake + d * 0.105 * s.size + lx, s.y - 0.02 + ly, 0.06 * s.size, 0.082 * open * s.size, 0, 0, TAU); c.fill(); if (open > 0.5) { c.fillStyle = '#120e2c'; c.beginPath(); c.arc(s.x + shake + d * 0.105 * s.size + lx * 1.5, s.y - 0.01 + ly * 1.7, 0.032 * s.size, 0, TAU); c.fill(); } }
    c.restore();
  }

  /* the child on the doorstep; has no shadow until the very end */
  function child(c, x, y, time, k, wave) {
    // lit by the lantern when it burns, by the sky when it does not
    const b = Math.sin(time * 1.6) * 0.015, warm = [255, 240, 214], q = Math.min(1, k), dim = v => css(mul(hex(v), mix(P.dim, warm, q * 0.75)));
    const tint = (v, a) => css(mul(hex(v), mix(mix(P.dim, P.light, a), warm, q)));
    c.fillStyle = dim('#3a4a8c'); c.fillRect(x - 0.17, y - 0.3, 0.13, 0.3); c.fillRect(x + 0.04, y - 0.3, 0.13, 0.3);
    c.fillStyle = tint('#ffcf3f', 0.6); rr(c, x - 0.25, y - 0.78 + b, 0.5, 0.54, 0.14); c.fill();
    c.strokeStyle = tint('#f2b92c', 0.5); c.lineWidth = 0.13; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - 0.22, y - 0.64 + b); c.lineTo(x - 0.36, y - 0.36 + b); c.stroke();
    c.beginPath(); c.moveTo(x + 0.22, y - 0.64 + b); if (wave) c.lineTo(x + 0.46, y - 0.98 + Math.sin(time * 7) * 0.08); else c.lineTo(x + 0.36, y - 0.36 + b); c.stroke();
    c.fillStyle = tint('#ffd9b8', 0.7); c.beginPath(); c.arc(x, y - 0.98 + b, 0.25, 0, TAU); c.fill();
    c.fillStyle = dim('#3b2540'); c.beginPath(); c.arc(x, y - 1.03 + b, 0.26, Math.PI * 0.98, Math.PI * 2.02); c.fill();
    c.beginPath(); c.moveTo(x - 0.06, y - 1.24 + b); c.quadraticCurveTo(x + 0.02, y - 1.48, x + 0.17, y - 1.45); c.quadraticCurveTo(x + 0.07, y - 1.34, x + 0.09, y - 1.22 + b); c.fill();
    c.fillStyle = '#2b1838'; for (const d of [-0.09, 0.09]) { c.beginPath(); c.arc(x + d, y - 0.95 + b, 0.03, 0, TAU); c.fill(); }
  }
  // the same outline laid on the ground, light coming from behind
  function childShade(c, x, y, k, time) {
    c.save(); c.transform(1, 0, -0.35 * k, -1.7 * k, x, y); c.fillStyle = '#120e2c';
    c.fillRect(-0.17, -0.3, 0.13, 0.32); c.fillRect(0.04, -0.3, 0.13, 0.32); rr(c, -0.25, -0.78, 0.5, 0.54, 0.14); c.fill();
    c.strokeStyle = '#120e2c'; c.lineWidth = 0.13; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.22, -0.64); c.lineTo(-0.36, -0.36); c.moveTo(0.22, -0.64); c.lineTo(0.46, -0.98 + Math.sin(time * 7) * 0.08); c.stroke();
    c.beginPath(); c.arc(0, -1, 0.26, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-0.06, -1.22); c.quadraticCurveTo(0.02, -1.48, 0.17, -1.45); c.quadraticCurveTo(0.07, -1.34, 0.09, -1.2); c.fill();
    c.fillStyle = '#fff'; for (const d of [-0.09, 0.09]) { c.beginPath(); c.ellipse(d, -1, 0.045, 0.05, 0, 0, TAU); c.fill(); }
    c.restore();
  }

  /* ---- sky, hills, sun and its track ---- */
  function sky(c, v, st) {
    const { cssW: w, sky: h } = v, N = st.night;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, css(mix(at(DAY.skyTop, st.t), hex('#0d0b2b'), N))); g.addColorStop(1, css(mix(at(DAY.skyLow, st.t), hex('#3a2f72'), N)));
    c.fillStyle = g; c.fillRect(0, 0, w, h + 2);
    if (N > 0) { const R = rng(5); for (let i = 0; i < 70; i++) { const a = R(), b = R(), k = R(); c.fillStyle = `rgba(255,255,255,${N * (0.35 + 0.5 * k) * (0.75 + 0.25 * Math.sin(st.time * 2 + i))})`; c.beginPath(); c.arc(a * w, b * h * 0.8, 0.6 + k, 0, TAU); c.fill(); } }
    const [x, y] = sunAt(v, st.t);
    if (!st.title) track(c, v, st);
    if (N < 1) {
      const yy = y + N * 90, halo = c.createRadialGradient(x, yy, 10, x, yy, 110), s = at(DAY.sun, st.t);
      halo.addColorStop(0, `rgba(${s.map(Math.round)},.75)`); halo.addColorStop(1, `rgba(${s.map(Math.round)},0)`);
      c.fillStyle = halo; c.beginPath(); c.arc(x, yy, 110, 0, TAU); c.fill();
      const r = 21 + (st.grab || 0) * 4;
      c.save(); c.translate(x, yy); c.rotate(st.t * 9);
      c.strokeStyle = css(s); c.lineWidth = 3; c.lineCap = 'round'; for (let i = 0; i < 12; i++) { const a = i * TAU / 12, q = i % 2 ? 6 : 9; c.beginPath(); c.moveTo(Math.cos(a) * (r + 6), Math.sin(a) * (r + 6)); c.lineTo(Math.cos(a) * (r + 6 + q), Math.sin(a) * (r + 6 + q)); c.stroke(); }
      c.restore();
      c.fillStyle = css(s); c.beginPath(); c.arc(x, yy, r, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,190,90,.35)'; c.beginPath(); c.arc(x, yy, r, 0, TAU); c.arc(x - 5, yy - 5, r, 0, TAU, true); c.fill('evenodd');
    }
    if (N > 0) { const mx = w / 2 + Math.min(w, 620) * 0.24, my = v.top + 34 + (1 - N) * 60; c.globalAlpha = N; c.fillStyle = '#fff6d8'; c.beginPath(); c.arc(mx, my, 20, 0.6, 0.6 + Math.PI * 1.25); c.arc(mx + 8, my - 6, 17, 0.6 + Math.PI * 1.2, 0.75, true); c.fill(); c.globalAlpha = 1; }
    const hills = (list, amp, base, f, ph) => { c.fillStyle = css(mix(at(list, st.t), hex('#241d52'), N * 0.85)); c.beginPath(); c.moveTo(0, h + 2); for (let i = 0; i <= 40; i++) { const u = i / 40 * w; c.lineTo(u, h - base - amp * (0.5 + 0.5 * Math.sin(u / f + ph)) - amp * 0.35 * Math.sin(u / f * 2.3 + ph)); } c.lineTo(w, h + 2); c.fill(); };
    hills(DAY.hillFar, 16, 9, 74, 1 + (st.ch || 0)); hills(DAY.hillNear, 10, 3, 47, 4 + (st.ch || 0) * 2);
  }
  function track(c, v, st) {
    const a = 1 - st.night; if (a <= 0) return;
    c.save(); c.globalAlpha = a; c.lineCap = 'round';
    const arc = (t0, t1, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let i = 0; i <= 30; i++) { const p = sunAt(v, t0 + (t1 - t0) * i / 30); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); } c.stroke(); };
    arc(0, 1, 'rgba(255,255,255,.5)', 2.5);
    // when lamps burn and umbrellas are open, marked on the sun's own path
    for (const o of st.def.objs) { if (o.k === 'lamp') o.on.forEach(r => arc(r[0], r[1], '#fff0a0', 7)); if (o.k === 'umb') arc(o.on[0], o.on[1], '#ef4f6b', 5); }
    for (let i = 0; i <= 12; i++) { const p = sunAt(v, i / 12); c.fillStyle = '#fff'; c.beginPath(); c.arc(p[0], p[1], i % 3 ? 2 : 3.6, 0, TAU); c.fill(); }
    if (st.hint) { const p = sunAt(v, st.hint.t), k = 0.5 + 0.5 * Math.sin(st.time * 5); c.strokeStyle = '#fff'; c.lineWidth = 3.5; c.setLineDash([5, 5]); c.beginPath(); c.arc(p[0], p[1], 27 + k * 3, 0, TAU); c.stroke(); c.setLineDash([]); }
    c.restore();
  }

  /* ---- whole frame ---- */
  function frame(c, v, st) {
    const { def, t } = st, ch = def.ch, N = st.night, dpr = v.dpr, S = v.S;
    P = {
      light: mix(at(DAY.light, t), hex('#6a68b8'), N), dim: mix(at(DAY.dim, t), hex('#3d3a80'), N),
      shade: mix(at(DAY.shade, t), hex('#231d56'), N), ground: at(GROUND[ch], t),
      sunX: Math.max(-1, Math.min(1, (t - 0.5) * 2)), lamp: Math.max(N, Math.min(1, Math.max(0, (Math.abs(t - 0.5) - 0.3) * 6)))
    };
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    sky(c, v, Object.assign({ ch }, st));
    const outer = st.title ? P.ground : mix(P.ground, P.shade, 0.13);
    c.fillStyle = css(mix(outer, [34, 29, 80], N * 0.95)); c.fillRect(0, v.sky, v.cssW, v.cssH - v.sky);
    const world = k => k.setTransform(dpr * S, 0, 0, dpr * S, v.ox * dpr, v.oy * dpr);
    world(c);
    c.save(); c.beginPath(); c.rect(-v.ox / S, (v.sky - v.oy) / S, v.cssW / S, (v.cssH - v.sky) / S); c.clip();
    if (!st.title) { c.fillStyle = css(mix(P.ground, [43, 38, 98], N * 0.94)); rr(c, 0, 0, def.W, def.H, 0.35); c.fill(); }
    decor(def, v);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1 - N * 0.8; c.drawImage(decorCv, 0, 0); c.restore();

    // shadows: one flat layer, so overlaps do not get darker
    if (shadeCv.width !== c.canvas.width || shadeCv.height !== c.canvas.height) { shadeCv.width = c.canvas.width; shadeCv.height = c.canvas.height; }
    sc.setTransform(1, 0, 0, 1, 0, 0); sc.globalCompositeOperation = 'source-over'; sc.clearRect(0, 0, shadeCv.width, shadeCv.height); world(sc);
    sc.fillStyle = css(P.shade);
    let k = 0;
    for (const o of def.objs) { const g = o.k === 'sprout' ? st.grow[k++] : 1; for (const s of E.shades(o, t, g)) { s.poly ? pathPoly(sc, s.poly) : pathCap(sc, s.cap); sc.fill(); } }
    if (st.title) st.title.shade(sc, E.sx(t), E.SY);
    sc.globalCompositeOperation = 'destination-out';
    def.objs.forEach((o, i) => { if (o.k === 'lamp' && st.on[i] > 0.01) { sc.beginPath(); sc.arc(o.x, o.y, o.r * st.on[i], 0, TAU); sc.fill(); } });
    // full strength inside the yard, faint outside it where nobody can walk
    const lay = a => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a * (1 - N); c.drawImage(shadeCv, 0, 0); c.restore(); };
    if (st.title) lay(0.86);
    else { lay(0.34); c.save(); rr(c, 0, 0, def.W, def.H, 0.35); c.clip(); lay(0.79); c.restore(); }

    def.objs.forEach((o, i) => {
      if (o.k !== 'lamp') return;
      const q = st.on[i];
      if (q > 0.01) { const g = c.createRadialGradient(o.x, o.y, 0.1, o.x, o.y, o.r); g.addColorStop(0, 'rgba(255,246,190,.85)'); g.addColorStop(0.75, 'rgba(255,238,160,.5)'); g.addColorStop(1, 'rgba(255,238,160,.38)'); c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, o.r * q, 0, TAU); c.fill(); }
      c.strokeStyle = `rgba(255,250,210,${0.55 + 0.4 * q})`; c.lineWidth = 0.05; c.setLineDash([0.16, 0.14]); c.beginPath(); c.arc(o.x, o.y, o.r, 0, TAU); c.stroke(); c.setLineDash([]);
    });
    if (st.lantern > 0) { const [gx, gy] = def.goal, R = 2.3 * st.lantern, g = c.createRadialGradient(gx, gy, 0.1, gx, gy, R); g.addColorStop(0, 'rgba(255,226,130,.95)'); g.addColorStop(0.7, 'rgba(255,200,100,.55)'); g.addColorStop(1, 'rgba(255,190,90,.2)'); c.fillStyle = g; c.beginPath(); c.arc(gx, gy, R, 0, TAU); c.fill(); }

    if (!st.title) {
      hole(c, def.start, 'start', st.time);
      (def.nooks || []).forEach(p => hole(c, p, 'nook', st.time));
      if (!def.night) hole(c, def.goal, 'goal', st.time);
    }
    if (st.hint) { const p = st.hint.pos, q = 0.5 + 0.5 * Math.sin(st.time * 5); c.strokeStyle = '#fff'; c.lineWidth = 0.08; c.setLineDash([0.18, 0.14]); c.beginPath(); c.arc(p[0], p[1], 0.42 + q * 0.06, 0, TAU); c.stroke(); c.setLineDash([]); }
    if (st.mark) { const q = st.mark.life; c.strokeStyle = `rgba(255,255,255,${q})`; c.lineWidth = 0.06; c.beginPath(); c.arc(st.mark.x, st.mark.y, 0.12 + (1 - q) * 0.3, 0, TAU); c.stroke(); }
    for (const o of def.objs) if (o.k === 'sprout' && st.grow[def.objs.filter(q => q.k === 'sprout').indexOf(o)] === 0) sprout(c, o, st.time);
    if (st.shadeBack > 0) childShade(c, def.goal[0], def.goal[1], st.shadeBack, st.time);
    if (st.spirit) spirit(c, st.spirit, st.time, false);
    if (def.memory && !st.got) boat(c, def.memory[0], def.memory[1], st.time);
    c.restore();

    k = 0;
    const items = def.objs.map((o, i) => ({ o, i, g: o.k === 'sprout' ? st.grow[k++] : 1, y: o.k === 'ball' ? 999 + o.y : o.y + (o.d || 0) / 2 }));
    if (def.night) items.push({ o: { k: 'child', x: def.goal[0], y: def.goal[1] - 0.05 }, y: def.goal[1] });
    if (st.title) items.push({ o: { k: 'title' }, y: st.title.y });
    items.sort((a, b) => a.y - b.y);
    for (const { o, i, g } of items) switch (o.k) {
      case 'house': house(c, o, i, ch); break;
      case 'wall': wall(c, o); break;
      case 'pole': pole(c, o, ch, st.time); break;
      case 'tree': tree(c, o, 1, ch, st.time); break;
      case 'sprout': if (g > 0) tree(c, o, g, ch, st.time); break;
      case 'ball': ball(c, o, i, st.time); break;
      case 'umb': umbrella(c, o, st.on[i]); break;
      case 'lamp': lamp(c, o, st.on[i]); break;
      case 'tram': tram(c, o, t); break;
      case 'child': child(c, o.x, o.y, st.time, st.lantern || 0, st.wave); break;
      case 'title': st.title.stand(c, css(P.light), P); break;
    }
    if (st.spirit && covered(def, st, t)) spirit(c, st.spirit, st.time, true);
    if (st.parts) for (const p of st.parts) { c.fillStyle = p.c; c.globalAlpha = Math.max(0, p.life); c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); }
    c.globalAlpha = 1;
    
  }
  function covered(def, st, t) {
    const { x, y } = st.spirit; let k = 0;
    return def.objs.some(o => {
      if (o.k === 'house') return Math.abs(x - o.x) < o.w / 2 + 0.2 && y < o.y + o.d / 2 && y > o.y - o.d / 2 - (o.h + o.r) * LIFT - 0.2;
      if (o.k === 'wall') return Math.abs(x - o.x) < o.w / 2 + 0.2 && y < o.y + o.d / 2 && y > o.y - o.d / 2 - o.h * LIFT - 0.2;
      if (o.k === 'tram') return Math.abs(x - E.tramX(o, t)) < o.w / 2 + 0.2 && y < o.y + o.d / 2 + 0.1 && y > o.y - o.d / 2 - o.h * LIFT - 0.2;
      if (o.k === 'tree') return Math.hypot(x - o.x, y - o.y + o.h * LIFT) < o.r + 0.2;
      if (o.k === 'sprout') return st.grow[k++] > 0.5 && Math.hypot(x - o.x, y - o.y + o.h * LIFT) < o.r + 0.2;
      if (o.k === 'ball') return Math.hypot(x - o.x, y - o.y + o.z * LIFT) < o.r * 1.4;
      if (o.k === 'umb') return Math.hypot(x - o.x, y - o.y + o.h * LIFT) < o.r * st.on[def.objs.indexOf(o)] + 0.2;
      return false;
    });
  }
  return { view, frame, sunAt, timeAt, css, hex, mix, LIFT };
})();
