/* 借影: screens, input and the frame loop. Rules live in engine.js, painting in draw.js. */
{
  const $ = id => document.getElementById(id), cv = $('cv'), ctx = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SPEED = 4.2, KEY = 'jieying.v1';

  /* ---- saved progress ---- */
  let save = { lv: {}, mute: false };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };
  const rec = id => save.lv[id] || (save.lv[id] = { done: 0, mem: 0, best: 0 });
  const thrifty = (d, h) => h <= d.par * 1.2 + 0.5;
  const unlocked = i => i === 0 || !!(save.lv[LEVELS[i - 1].id] || {}).done;
  const fmt = h => (Math.round(h * 10) / 10).toString();

  /* ---- title scene: the two characters stand in the sun and cast real shadows ---- */
  const TITLE = {
    id: 'title', ch: 0, W: 11, H: 8.6, t0: 0.16, start: [-9, -9], goal: [-9, -9],
    objs: [{ k: 'house', x: 1.6, y: 1.5, w: 2.4, d: 1.6, h: 1.4, r: 0.7 }, { k: 'tree', x: 9.9, y: 1.5, h: 2.2, r: 1 }, { k: 'pole', x: 5.3, y: 1.1, h: 3.5 },
      { k: 'ball', x: 7.7, y: 1.2, z: 6, r: 0.8 }, { k: 'tree', x: 0.6, y: 7, h: 1.8, r: 0.75 }]
  };
  const SIGN = { y: 5.7, x: 5.5, size: 4.2 };
  const sign = {
    y: SIGN.y,
    font: c => { c.font = `${SIGN.size}px JieYing, "Kaiti SC", KaiTi, serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round'; },
    shade(c, sx, sy) { c.save(); c.transform(1, 0, -sx, -sy, SIGN.x, SIGN.y); sign.font(c); c.strokeStyle = c.fillStyle; c.lineWidth = 0.2; c.fillText('借影', 0, -0.4); c.strokeText('借影', 0, -0.4); c.restore(); },
    stand(c, light) {
      c.save(); sign.font(c);
      const y = SIGN.y - 0.4 * 0.8;
      c.lineWidth = 0.2;
      for (let i = 5; i >= 0; i--) { c.fillStyle = c.strokeStyle = i ? '#b8322f' : '#fff7e8'; const d = i * 0.035; c.fillText('借影', SIGN.x + d, y - d); if (i) c.strokeText('借影', SIGN.x + d, y - d); else { c.lineWidth = 0.1; c.strokeText('借影', SIGN.x, y); } }
      c.restore();
    }
  };

  /* ---- state ---- */
  let screen = 'title', cur = -1, run = null, v = null, goalT = 0.5, time = 0, lastNow = 0;
  let st = null, night = 0, drag = null, keys = {}, coach = null, lineTimer = 0, over = 0, hintAt = -1, W = 0, H = 0, dpr = 1, footH = 96;
  const show = (id, on) => { $(id).hidden = !on; };

  function spiritAt(x, y) { return { x, y, vx: 0, vy: 0, size: 0, trail: [], look: [0, 0], blink: 0, next: 2, scare: 0 }; }
  function newState(def, r) {
    return { def, t: r ? r.t : def.t0, time: 0, night: 0, got: false, grow: def.objs.filter(o => o.k === 'sprout').map(() => 0), on: def.objs.map(() => 0), spirit: spiritAt(...(r ? def.start : [4.4, 7.3])), parts: [], mark: null, hint: null, grab: 0, lantern: def.night ? 1 : 0, shadeBack: 0 };
  }

  function go(name) {
    screen = name;
    for (const id of ['title', 'map', 'book', 'end', 'done']) show(id, id === name);
    show('hud', name === 'play'); show('foot', name === 'play');
    Sound.lullaby(false);
    if (name === 'title') { run = null; st = newState(TITLE); st.title = sign; goalT = TITLE.t0; st.t = goalT; night = 0; Sound.theme(0); layout(); }
    if (name === 'map') drawMap();
    if (name === 'book') drawBook();
  }
  function load(i, back) {
    const def = LEVELS[i];
    cur = i; run = new Engine.Run(def);
    if (back) { Object.assign(run, back); run.m = run.lv.mask(run.t, run.bits); }
    st = newState(def, run); goalT = run.t; night = 0; over = 0; hintAt = -1; lineTimer = 0;
    if (back) { st.got = run.got; st.grow = st.grow.map((_, k) => (run.bits >> k) & 1); st.spirit.x = run.x; st.spirit.y = run.y; }
    $('name').textContent = def.name; say(def.line);
    coach = def.coach ? { step: 0 } : null;
    if (coach) say(def.coach[0]);
    meter(); go('play'); layout(); Sound.theme(def.ch);
  }
  let sayBase = '';
  function say(s, secs) { $('line').textContent = s; if (!secs) sayBase = s; lineTimer = secs || 0; }
  function meter() {
    const d = run.lv.def;
    if (d.night) { $('meter').textContent = ''; return; }
    $('meter').textContent = `太阳走了 ${fmt(run.hours)} 小时，最省 ${fmt(d.par)} 小时`;
  }

  /* ---- layout ---- */
  function layout() {
    W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight; dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    if (!st) return;
    if (screen === 'play') footH = $('foot').offsetHeight;
    const top = $('hud').hidden ? 8 : $('hud').offsetHeight, bottom = screen === 'title' ? $('title').offsetHeight + 4 : Math.max(footH + 8, st.def.night ? 192 : 0);      // the ending needs room for its words
    v = Draw.view(W, H, dpr, st.def, top, H < 480 && W > H ? 6 : bottom);
  }
  addEventListener('resize', layout);

  /* ---- input: drag anywhere turns the sun, a tap walks ---- */
  const toWorld = (x, y) => [(x - v.ox) / v.S, (y - v.oy) / v.S];
  cv.addEventListener('pointerdown', e => {
    Sound.start();
    if (!v || drag || (screen !== 'play' && screen !== 'title')) return;
    const s = Draw.sunAt(v, st.t), onSun = Math.hypot(e.clientX - s[0], e.clientY - s[1]) < 48;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: goalT, moved: false, sky: onSun || e.clientY < v.sky, onSun };
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    if (drag.sky && !onSun) { drag.moved = true; aim(Draw.timeAt(v, e.clientX)); }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    // grabbing the sun itself follows the finger at once; elsewhere a small slip still counts as a tap
    if (!drag.moved && Math.hypot(dx, dy) < (drag.onSun ? 2 : 9)) return;
    if (!drag.moved) { drag.moved = true; drag.t = st.t; if (!drag.onSun) drag.x += Math.sign(dx) * Math.min(9, Math.abs(dx)); }
    aim(drag.sky && !drag.onSun ? Draw.timeAt(v, e.clientX) : drag.t + (e.clientX - drag.x) / (Math.min(W, 620) - 68) * (drag.onSun ? 1 : 0.65));     // finer away from the sun
  });
  const lift = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null;
    if (d.moved || e.type === 'pointercancel' || screen !== 'play' || !run || run.won) return;
    const p = toWorld(e.clientX, e.clientY);
    walkTo(p[0], p[1]);
  };
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
  cv.addEventListener('wheel', e => { if (screen === 'play' || screen === 'title') { e.preventDefault(); aim(goalT + (e.deltaY + e.deltaX) * 0.0004); } }, { passive: false });
  function aim(t) { goalT = Math.min(1, Math.max(0, t)); }
  function walkTo(x, y) {
    run.target = [Math.min(run.lv.W - 0.07, Math.max(0.07, x)), Math.min(run.lv.H - 0.07, Math.max(0.07, y))];
    st.mark = { x, y, life: 1 }; Sound.tap();
    if (coach && coach.step === 1) coach.walked = true;
  }
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (/^Arrow|^ $/.test(e.key) && screen === 'play' && e.target === document.body) e.preventDefault();
    keys[k] = true; Sound.start();
    if (e.repeat) return;
    if (screen === 'play') { if (k === 'h') hint(); if (k === 'r') load(cur); if (k === 'Escape') go('map'); }
    else if (k === 'Escape') { if (screen === 'done') go('map'); else if (screen === 'map') go('title'); else if (screen === 'book') go('map'); }
  });
  addEventListener('keyup', e => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
  addEventListener('blur', () => { keys = {}; });

  function hint() {
    if (!run || run.won || run.night) return;
    if (run.lv.def.night) { say('把太阳一直往右送，送到山后面。', 6); return; }
    const h = run.hint(!run.got && rec(run.lv.def.id).done > 0);
    if (!h) return;
    st.hint = h; hintAt = time;
    say(Math.abs(h.t - run.t) > 0.012 ? (Math.hypot(h.pos[0] - run.x, h.pos[1] - run.y) > 0.6 ? '太阳转到虚线圈，再走去地上的虚线圈。' : '把太阳转到虚线圈。') : '走去地上的虚线圈。', 7);
  }

  /* ---- buttons ---- */
  const on = (id, f) => $(id).addEventListener('click', () => { Sound.start(); f(); });
  on('play', () => { const i = LEVELS.findIndex(d => !(save.lv[d.id] || {}).done); load(i < 0 ? 0 : i); });
  on('toMap', () => go('map')); on('back', () => go('map')); on('mapBack', () => go('title')); on('toBook', () => go('book')); on('bookBack', () => go('map'));
  on('redo', () => load(cur)); on('again', () => load(cur)); on('hint', hint); on('endBtn', () => go('title'));
  on('next', () => { if (cur + 1 < LEVELS.length) load(cur + 1); else go('map'); });
  const setMute = m => { save.mute = m; document.body.classList.toggle('muted', m); Sound.mute(m); };
  on('mute', () => { setMute(!save.mute); store(); });
  document.addEventListener('visibilitychange', () => Sound.pause(document.hidden));

  /* ---- pages ---- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const HOURS = ['#b8a4dc', '#f7c6b4', '#fbdc7e', '#fbb05f', '#ee705c'];      // the road home runs from dawn to dusk
  function drawMap() {
    const box = $('bands'); box.textContent = '';
    const first = LEVELS.findIndex(d => !(save.lv[d.id] || {}).done);
    CHAPTERS.forEach((c, ci) => {
      const band = el('div', 'band'), row = el('div');
      band.style.background = HOURS[ci];
      band.append(el('h2', '', c), row);
      LEVELS.forEach((d, i) => {
        if (d.ch !== ci) return;
        const r = save.lv[d.id] || {}, b = el('button', 'lv' + (i === first ? ' now' : ''), ''), m = el('i');
        b.append(el('span', '', d.name));
        const marks = d.night ? [r.done] : [r.done, r.mem, r.done && thrifty(d, r.best)];
        marks.forEach(x => m.append(el('b', x ? 'on' : '')));
        b.append(m); b.disabled = !unlocked(i); b.id = 'lv-' + d.id;
        b.setAttribute('aria-label', `${d.name}${unlocked(i) ? '' : '，还没走到'}`);
        b.addEventListener('click', () => { Sound.start(); load(i); });
        row.append(b);
      });
      box.append(band);
    });
    if (first > 3) { const b = $('lv-' + LEVELS[first].id); if (b) b.scrollIntoView({ block: 'center' }); }
  }
  function drawBook() {
    const box = $('notes'), list = LEVELS.filter(d => d.memory); box.textContent = '';
    let n = 0;
    for (const d of list) { const got = (save.lv[d.id] || {}).mem, li = el('li', got ? '' : 'no'); if (got) n++; li.append(el('span', '', d.name), el('p', '', got ? d.mem : '还没捡到')); box.append(li); }
    $('bookCount').textContent = `${n} / ${list.length}`;
  }
  function finish() {
    const d = run.lv.def, r = rec(d.id), had = r.mem;
    r.done = 1; if (run.got) r.mem = 1; if (!r.best || run.hours < r.best) r.best = +run.hours.toFixed(2); store();
    $('doneName').textContent = `${d.name}，到了`;
    $('doneMem').textContent = run.got ? d.mem : had ? '' : '路上还有一只纸船没捡。';
    const ul = $('marks'); ul.textContent = '';
    const good = thrifty(d, run.hours);
    for (const [ok, a, b] of [[true, '走到了', ''], [run.got || had, '捡到纸船', ''], [good, `太阳走了 ${fmt(run.hours)} 小时`, good ? '很省' : `${fmt(d.par * 1.2 + 0.5)} 小时内算省`]]) {
      const li = el('li', ok ? 'on' : ''); li.append(el('b'), document.createTextNode(a)); if (b) li.append(el('small', '', b)); ul.append(li);
    }
    show('foot', false); show('done', true); screen = 'done';
  }

  /* ---- ending ---- */
  let endClock = 0;
  const ENDING = [[0, ''], [1.2, '灯灭了。\n「我知道你在。」'], [6, '灯又亮了。\n你在原来的地方，脚跟贴着脚跟。'], [11.5, '第二天是晴天。\n你们一起去上学，谁也没落下谁。']];
  function ending() {
    const r = rec(run.lv.def.id); r.done = 1; store();
    screen = 'end'; endClock = 0; show('foot', false); show('hud', false); show('end', true); $('endBtn').style.visibility = 'hidden'; $('endText').textContent = '';
  }

  /* ---- frame ---- */
  function puff(x, y, c, n, r) { if (calm) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 0.6 + Math.random() * 1.8; st.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, r: r * (0.5 + Math.random()), c }); } }
  function step(dt) {
    time += dt; st.time = time;
    const s = st.spirit;
    if (screen === 'title') {
      if (!drag && !keys.ArrowLeft && !keys.ArrowRight) { st.idle = (st.idle || 0) + dt; if (!calm && st.idle > 1) goalT = 0.5 - 0.36 * Math.cos((st.drift = (st.drift || 0) + dt * 0.22)); } else { st.idle = 0; st.drift = Math.acos(Math.max(-1, Math.min(1, (0.5 - goalT) / 0.36))); }
      const a = st.t; st.t += (goalT - st.t) * Math.min(1, dt * 7); if (drag) Sound.crank(a, st.t);
      s.x += (SIGN.x + 0.95 + 1.5 * Engine.sx(st.t) - s.x) * Math.min(1, dt * 6); s.y = SIGN.y + 1.5 * Engine.SY; s.size = Math.min(1.35, s.size + dt * 3);
      s.look = [(st.t - 0.5) * 2, -0.6];
    } else if (run) {
      const key = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
      if (key && screen === 'play') aim(st.t + key * 0.05);
      if (screen === 'play' && !run.won && !run.night) {
        const wx = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), wy = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
        if (wx || wy) { run.target = [run.x + wx * 0.5, run.y + wy * 0.5]; if (coach && coach.step === 1) coach.walked = true; }
      }
      const gap = goalT - run.t;
      if (!run.won && !run.night && Math.abs(gap) > 0.0005) {
        const a = run.t, ok = run.turn(goalT, Math.min(Math.abs(gap), Math.max(0.002, Math.min(0.42, Math.abs(gap) * 9) * dt)));
        Sound.crank(a, run.t);
        if (!ok) { goalT = run.t; if (drag) { drag.moved = true; drag.t = run.t; drag.x = lastX; drag.onSun = true; } if (s.scare < 0.3) { Sound.thud(); say('再转它就没处躲了，太阳停住了。', 2.6); } s.scare = 1; }
        meter();
      }
      const bx = run.x, by = run.y;
      if (screen === 'play') run.walk(SPEED * dt);
      if (run.lv.def.night && !run.night && run.t > 0.96) aim(1);
      if (run.lv.def.night && !run.night && run.t > 0.998) { run.sunset(); say('天黑了。到处都是影子，你哪儿都能去。'); }
      st.t = run.t;
      // the drawn spirit follows the rule position on a short spring
      const ox = s.x, oy = s.y, k = 1 - Math.exp(-dt * 22);
      s.x += (run.x - s.x) * k; s.y += (run.y - s.y) * k;
      s.vx += ((s.x - ox) / dt - s.vx) * Math.min(1, dt * 12); s.vy += ((s.y - oy) / dt - s.vy) * Math.min(1, dt * 12);
      s.size += ((run.won && !run.night ? 0 : 1) - s.size) * Math.min(1, dt * (run.won ? 7 : 5));
      if (!calm && Math.hypot(s.vx, s.vy) > 0.8) { st.tick = (st.tick || 0) + dt; if (st.tick > 0.035) { st.tick = 0; s.trail.unshift([s.x, s.y]); } }
      if (s.trail.length > 6 || (Math.hypot(s.vx, s.vy) < 0.8 && s.trail.length)) s.trail.pop();
      const tx = run.target ? run.target[0] - run.x : (goalT - run.t) * 40 || Math.sin(time * 0.5) * 0.5, ty = run.target ? run.target[1] - run.y : -0.4, tl = Math.max(1, Math.hypot(tx, ty));
      s.look = [s.look[0] + (tx / tl - s.look[0]) * Math.min(1, dt * 8), s.look[1] + (ty / tl - s.look[1]) * Math.min(1, dt * 8)];
      for (const ev of run.events.splice(0)) {
        if (ev.e === 'grow') { Sound.grow(); puff(ev.o.x, ev.o.y, '#8fdc7a', 14, 0.06); }
        if (ev.e === 'memory') { st.got = true; Sound.memory(); puff(run.x, run.y, '#ffffff', 16, 0.05); say(run.lv.def.mem, 7); }
        if (ev.e === 'dark') { Sound.memory(); ending(); }
        if (ev.e === 'win' && screen === 'play') { Sound.win(); puff(...run.lv.def.goal, '#ffffff', 20, 0.06); over = 0.0001; }
      }
      if (over && screen === 'play') { over += dt; if (over > 0.95) { over = 0; finish(); } }
      if (coach) tutor();
      if (st.hint && (time - hintAt > 9 || run.won)) st.hint = null;
      if (st.hint && Math.abs(st.hint.t - run.t) < 0.02 && Math.hypot(st.hint.pos[0] - run.x, st.hint.pos[1] - run.y) < 0.35) st.hint = null;
      if (screen === 'end') endStep(dt);
    }
    if (lineTimer > 0 && (lineTimer -= dt) <= 0) say(sayBase);
    st.grow = st.grow.map((g, i) => run && (run.bits >> i) & 1 ? Math.min(1, g + dt * 1.6) : 0);
    st.def.objs.forEach((o, i) => { const w = o.k === 'lamp' ? Engine.isLit(o, st.t) : o.k === 'umb' ? Engine.isOpen(o, st.t) : 0; st.on[i] += ((w ? 1 : 0) - st.on[i]) * Math.min(1, dt * 14); });
    s.scare = Math.max(0, s.scare - dt * 2.2); s.next -= dt; if (s.next < 0) { s.blink = 0.12; s.next = 1.6 + Math.random() * 3; } s.blink = Math.max(0, s.blink - dt);
    st.grab += ((drag && drag.moved ? 1 : 0) - st.grab) * Math.min(1, dt * 12);
    if (st.mark && (st.mark.life -= dt * 2.2) <= 0) st.mark = null;
    st.parts = st.parts.filter(p => (p.life -= dt * 1.5) > 0); for (const p of st.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
    night += ((run && run.night ? 1 : 0) - night) * Math.min(1, dt * 1.1); if (run && run.night && night > 0.985) night = 1; if (night < 0.004) night = 0;
    st.night = night;
    Sound.tint(st.t);
    document.body.classList.toggle('night', night > 0.45);
  }
  function tutor() {
    const d = run.lv.def, c = coach;
    if (run.won) { coach = null; return; }
    if (c.step === 0 && run.hours > 1.2) { c.step = 1; say(d.coach[1]); }
    else if (c.step === 1 && c.walked) { c.step = 2; say(d.coach[2]); }
  }
  function endStep(dt) {
    endClock += dt;
    const i = ENDING.reduce((a, e, k) => endClock >= e[0] ? k : a, 0), s = st.spirit, [gx, gy] = run.lv.def.goal;
    if ($('endText').textContent !== ENDING[i][1]) $('endText').textContent = ENDING[i][1];
    if (endClock < 5.8) { st.lantern = Math.max(0, st.lantern - dt * 3); run.x += (gx - run.x) * Math.min(1, dt * 0.9); run.y += (gy + 0.25 - run.y) * Math.min(1, dt * 0.9); }
    else { if (!st.lullaby) { st.lullaby = true; Sound.lullaby(true); st.wave = true; } st.lantern = Math.min(1.5, st.lantern + dt * 1.5); st.shadeBack = Math.min(1, st.shadeBack + dt * 0.8); s.size = Math.max(0, 1 - st.shadeBack * 1.6); }
    if (endClock > 15) $('endBtn').style.visibility = '';
  }
  let lastX = 0; addEventListener('pointermove', e => { lastX = e.clientX; }, true);

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - lastNow) / 1000 || 0.016); lastNow = now;
    if (!st || screen === 'map' || screen === 'book' || !v) return;
    // a line of text that wraps must not cover the yard
    if (cv.clientWidth !== W || cv.clientHeight !== H || (screen === 'play' && $('foot').offsetHeight > footH)) layout();
    step(dt); Draw.frame(ctx, v, st);
  }

  /* ---- start; an open game survives a republish of the page ---- */
  function boot(d) {
    setMute(!!save.mute); go('title');
    const i = d && d.id ? LEVELS.findIndex(q => q.id === d.id) : -1;
    if (i >= 0 && !LEVELS[i].night) load(i, d.run);
    requestAnimationFrame(tick);
    if (document.fonts && document.fonts.load) document.fonts.load('40px JieYing', '借影').then(layout, () => {});
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => screen === 'play' && run && !run.won ? { id: run.lv.def.id, run: { t: run.t, x: run.x, y: run.y, bits: run.bits, got: run.got, hours: run.hours } } : {});
  if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
  window.__game = { get run() { return run; }, get st() { return st; }, get v() { return v; }, get screen() { return screen; }, load, aim, walkTo, save };
}
