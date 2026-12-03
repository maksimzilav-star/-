// Движок эффектов Украшалки. Рисует на прозрачном canvas поверх рабочего стола.
(function () {
  'use strict';
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  let S = JSON.parse(JSON.stringify(UKR.DEFAULTS));
  let paused = false, hidden = false;
  let groundY = null;          // верх панели задач (px), на нём тоже копится снег
  const icons = new Map();     // key -> state
  let iconList = [];
  const R = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resize);

  // ---------- иконки ----------
  const BIN = 4;
  function mkIcon(r) {
    const n = Math.max(2, Math.ceil(r.w / BIN));
    return { x: r.x, y: r.y, w: r.w, h: r.h, snow: new Float32Array(n), wet: 0, drops: [], settled: [], hue: Math.random() * 360 };
  }
  function setLayout(l) {
    groundY = (l && typeof l.groundY === 'number') ? l.groundY : null;
    const list = (l && l.icons) || [];
    const next = new Map();
    for (const r of list) {
      if (!(r.w > 4 && r.h > 4)) continue;
      const k = Math.round(r.x) + '|' + Math.round(r.y) + '|' + Math.round(r.w);
      const old = icons.get(k);
      next.set(k, old || mkIcon(r));
    }
    icons.clear(); for (const [k, v] of next) icons.set(k, v);
    iconList = Array.from(icons.values());
    ground.w = W; ensureGround();
  }
  const ground = { snow: new Float32Array(1), w: 0 };
  function ensureGround() {
    const n = Math.max(2, Math.ceil(W / BIN));
    if (ground.snow.length !== n) ground.snow = new Float32Array(n);
  }

  // ---------- спрайты ----------
  function mkSprite(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }
  const flakeSpr = mkSprite(32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.4, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(16, 16, 16, 0, 7); g.fill();
  });
  const glowSpr = (rgb) => mkSprite(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(.25, `rgba(${rgb},.55)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  const fireSpr = glowSpr('255,230,120');
  const starSpr = glowSpr('220,235,255');
  const LEAF_COLS = ['#d9531e', '#e8892b', '#c0392b', '#e5b934', '#9c4a1a', '#b5651d'];
  const leafSprs = LEAF_COLS.map((col) => mkSprite(40, 40, (g) => {
    g.translate(20, 20);
    g.fillStyle = col; g.beginPath();
    g.moveTo(0, -17); g.bezierCurveTo(14, -10, 14, 8, 0, 17); g.bezierCurveTo(-14, 8, -14, -10, 0, -17); g.fill();
    g.strokeStyle = 'rgba(60,20,0,.45)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -15); g.lineTo(0, 19); g.stroke();
    for (let i = -1; i <= 1; i += 2) for (let j = -8; j <= 8; j += 8) { g.beginPath(); g.moveTo(0, j); g.lineTo(i * 8, j - 6); g.stroke(); }
  }));
  const CONF_COLS = ['#ff4d6d', '#ffd23f', '#3bceac', '#4cc9f0', '#b980f0', '#ff9f1c', '#7bff6b'];

  // ---------- общие частицы ----------
  const snow = [], rain = [], leaves = [], flies = [], stars = [], conf = [], splashes = [];
  let shoot = null, shootT = R(6, 14), confT = 1;

  function target(n, arr, spawn) {
    while (arr.length < n) arr.push(spawn(true));
    if (arr.length > n) arr.length = n;
  }

  // поиск иконки под точкой (сверху)
  function topHit(x, y0, y1) {
    for (let i = 0; i < iconList.length; i++) {
      const ic = iconList[i];
      if (x >= ic.x && x < ic.x + ic.w && y0 <= ic.y + 4 && y1 >= ic.y - 14) return ic;
    }
    return null;
  }
  function colIdx(ic, x) { return clamp(((x - ic.x) / BIN) | 0, 0, ic.snow.length - 1); }

  // ---------- СНЕГ ----------
  function spawnFlake(init) {
    const sz = (S.fx.snow.size / 50);
    const r = R(1.2, 3.6) * sz;
    return { x: R(-50, W + 50), y: init ? R(-H, H) : R(-30, -4), r, vy: R(25, 60) * (0.5 + r / 3) , ph: R(0, 7), sw: R(8, 26) };
  }
  function addSnow(arr, i, w, amt) {
    arr[i] = Math.min(arr[i] + amt, w);
    // сглаживание: не даём столбикам торчать
    for (let k = 1; k <= 3; k++) {
      const spread = arr[i] - k * 1.2;
      if (i - k >= 0 && arr[i - k] < spread) arr[i - k] += (spread - arr[i - k]) * .5;
      if (i + k < arr.length && arr[i + k] < spread) arr[i + k] += (spread - arr[i + k]) * .5;
    }
  }
  function updSnow(dt, t) {
    const c = S.fx.snow;
    target(Math.round(c.amount * 6 * (W * H) / (1920 * 1080)), snow, spawnFlake);
    const sp = c.speed / 50, wind = c.wind * 1.2;
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      const py = f.y;
      f.y += f.vy * sp * dt;
      f.x += (Math.sin(t * 1.2 + f.ph) * f.sw * .5 + wind) * dt;
      let landed = false;
      if (c.pile) {
        const ic = topHit(f.x, py, f.y + f.r);
        if (ic) {
          const ci = colIdx(ic, f.x), surf = ic.y - ic.snow[ci];
          if (py <= surf + 1 && f.y + f.r >= surf && ic.snow[ci] < 13) { addSnow(ic.snow, ci, 13, f.r * 1.1); landed = true; }
        } else if (groundY != null && py + f.r < groundY && f.y + f.r >= groundY - ground.snow[clamp((f.x / BIN) | 0, 0, ground.snow.length - 1)]) {
          const gi = clamp((f.x / BIN) | 0, 0, ground.snow.length - 1);
          if (ground.snow[gi] < 9) { addSnow(ground.snow, gi, 9, f.r * .8); landed = true; }
        }
      }
      if (landed || f.y > H + 10 || f.x < -60 || f.x > W + 60) {
        const n = spawnFlake(false); f.x = n.x; f.y = n.y; f.r = n.r; f.vy = n.vy; f.ph = n.ph; f.sw = n.sw;
      }
    }
  }
  function drawSnow() {
    ctx.globalAlpha = .92;
    for (const f of snow) { const s = f.r * 2.6; ctx.drawImage(flakeSpr, f.x - s / 2, f.y - s / 2, s, s); }
    ctx.globalAlpha = 1;
    if (!S.fx.snow.pile) return;
    const drawPile = (arr, x0, base, wid) => {
      let any = false; for (let i = 0; i < arr.length; i++) if (arr[i] > .3) { any = true; break; }
      if (!any) return;
      ctx.beginPath(); ctx.moveTo(x0, base);
      for (let i = 0; i < arr.length; i++) ctx.lineTo(x0 + Math.min(i * BIN, wid), base - arr[i]);
      ctx.lineTo(x0 + wid, base); ctx.closePath();
      ctx.fillStyle = '#f4f8ff'; ctx.shadowColor = 'rgba(120,170,255,.8)'; ctx.shadowBlur = 5; ctx.fill(); ctx.shadowBlur = 0;
    };
    for (const ic of iconList) drawPile(ic.snow, ic.x, ic.y + 2, ic.w);
    if (groundY != null) drawPile(ground.snow, 0, groundY + 1, W);
  }
  function meltSnow(dt) {
    // когда снег выключили — таёт
    const f = dt * 2.2;
    for (const ic of iconList) for (let i = 0; i < ic.snow.length; i++) if (ic.snow[i] > 0) ic.snow[i] = Math.max(0, ic.snow[i] - f);
    for (let i = 0; i < ground.snow.length; i++) if (ground.snow[i] > 0) ground.snow[i] = Math.max(0, ground.snow[i] - f);
  }

  // ---------- ДОЖДЬ ----------
  function spawnDrop(init) {
    const wind = S.fx.rain.wind;
    return { x: R(-100, W + 100), y: init ? R(-H, H) : R(-80, -5), vy: R(900, 1400), l: R(10, 22), wind };
  }
  function updRain(dt) {
    const c = S.fx.rain;
    target(Math.round(c.amount * 7 * (W * H) / (1920 * 1080)), rain, spawnDrop);
    for (const d of rain) {
      const py = d.y, vx = c.wind * 8;
      d.y += d.vy * dt; d.x += vx * dt;
      let hit = false;
      const ic = topHit(d.x, py, d.y);
      if (ic && py < ic.y + 2 && d.y >= ic.y) {
        hit = true; ic.wet = Math.min(1, ic.wet + .03);
        if (Math.random() < .35 && ic.drops.length < 14) ic.drops.push({ x: R(4, ic.w - 4), y: R(2, ic.h * .8), r: R(1.5, 3.2), life: R(6, 14), slide: 0 });
        for (let k = 0; k < 3; k++) splashes.push({ x: d.x, y: ic.y, vx: R(-60, 60), vy: R(-120, -40), life: .35 });
      } else if (d.y > H) hit = true;
      else if (groundY != null && d.y >= groundY) { hit = true; splashes.push({ x: d.x, y: groundY, vx: R(-50, 50), vy: R(-90, -30), life: .3 }); }
      if (hit) { const n = spawnDrop(false); d.x = n.x; d.y = n.y; d.vy = n.vy; d.l = n.l; }
    }
  }
  function updSplash(dt) {
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i]; s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 500 * dt;
      if (s.life <= 0) splashes.splice(i, 1);
    }
    if (splashes.length > 600) splashes.splice(0, splashes.length - 600);
  }
  function updWet(dt, rainOn) {
    for (const ic of iconList) {
      if (!rainOn) ic.wet = Math.max(0, ic.wet - dt * .08);
      for (let i = ic.drops.length - 1; i >= 0; i--) {
        const d = ic.drops[i]; d.life -= dt * (rainOn ? .5 : 2);
        if (d.life < 2 && d.r > 2) { d.slide += dt * 40; d.y += d.slide * dt; }
        if (d.life <= 0 || d.y > ic.h) ic.drops.splice(i, 1);
      }
    }
  }
  function drawRain() {
    const c = S.fx.rain;
    ctx.strokeStyle = 'rgba(190,215,255,.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const d of rain) { const k = d.l / d.vy; ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - c.wind * 8 * k, d.y - d.l); }
    ctx.stroke();
  }
  function drawWet() {
    for (const ic of iconList) {
      if (ic.wet > .02) {
        const g = ctx.createLinearGradient(0, ic.y, 0, ic.y + ic.h);
        g.addColorStop(0, `rgba(170,205,255,${.22 * ic.wet})`); g.addColorStop(1, 'rgba(170,205,255,0)');
        ctx.fillStyle = g; ctx.fillRect(ic.x, ic.y, ic.w, ic.h);
      }
      for (const d of ic.drops) {
        const x = ic.x + d.x, y = ic.y + d.y;
        const g = ctx.createRadialGradient(x - d.r * .3, y - d.r * .3, 0, x, y, d.r * 1.3);
        g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.5, 'rgba(160,200,255,.45)'); g.addColorStop(1, 'rgba(120,170,240,.15)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, d.r, d.r * 1.25, 0, 0, 7); ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(210,230,255,.8)';
    for (const s of splashes) ctx.fillRect(s.x, s.y, 1.6, 1.6);
  }

  // ---------- ЛИСТОПАД ----------
  function spawnLeaf(init) {
    const sz = S.fx.leaves.size / 50;
    return { x: R(-60, W + 60), y: init ? R(-H, H) : R(-40, -10), s: R(16, 30) * sz, vy: R(40, 90), ph: R(0, 7), sw: R(30, 90), rot: R(0, 7), vr: R(-2, 2), spr: (Math.random() * leafSprs.length) | 0 };
  }
  let gust = 0, gustT = R(5, 12);
  function updLeaves(dt, t) {
    const c = S.fx.leaves;
    target(Math.round(c.amount * .5 * (W * H) / (1920 * 1080)), leaves, spawnLeaf);
    gustT -= dt; if (gustT <= 0) { gustT = R(6, 14); if (c.gusts) gust = R(80, 180) * (Math.random() < .5 ? -1 : 1); }
    gust *= Math.pow(.5, dt / 1.5);
    for (const l of leaves) {
      const py = l.y;
      l.y += l.vy * dt; l.x += (Math.sin(t * 1.5 + l.ph) * l.sw + gust) * dt; l.rot += l.vr * dt + Math.sin(t * 2 + l.ph) * dt;
      let reset = l.y > H + 30 || l.x < -80 || l.x > W + 80;
      const ic = topHit(l.x, py, l.y + l.s * .3);
      if (ic && py < ic.y && l.y + l.s * .3 >= ic.y && Math.random() < .35 && ic.settled.length < 6) {
        ic.settled.push({ dx: clamp(l.x - ic.x, 3, ic.w - 3), spr: l.spr, s: l.s * .8, rot: l.rot, life: R(40, 80), kind: 'leaf' }); reset = true;
      }
      if (reset) { const n = spawnLeaf(false); Object.assign(l, n); }
    }
  }
  function drawLeaves() {
    for (const l of leaves) {
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.rot); ctx.scale(1, .55 + .45 * Math.abs(Math.cos(l.rot * 1.3)));
      ctx.drawImage(leafSprs[l.spr], -l.s / 2, -l.s / 2, l.s, l.s); ctx.restore();
    }
  }

  // ---------- СВЕТЛЯЧКИ И ЗВЁЗДЫ ----------
  function spawnFly() { return { x: R(0, W), y: R(H * .25, H), ph: R(0, 7), sp: R(.4, 1), a: R(0, 7), s: R(14, 26), p: R(.6, 1.6) }; }
  function spawnStar() { return { x: R(0, W), y: R(0, H * .5), ph: R(0, 7), s: R(5, 16), p: R(.5, 2) }; }
  function updFlies(dt, t) {
    const c = S.fx.fireflies;
    target(c.fireflies ? Math.round(c.amount * .35) : 0, flies, spawnFly);
    target(c.stars ? Math.round(c.amount * 1.2) : 0, stars, spawnStar);
    for (const f of flies) {
      f.a += (Math.sin(t * .7 + f.ph) * 1.4) * dt;
      f.x += Math.cos(f.a) * 35 * f.sp * dt; f.y += Math.sin(f.a) * 25 * f.sp * dt - 4 * dt;
      if (f.x < -20) f.x = W + 20; if (f.x > W + 20) f.x = -20; if (f.y < -20) f.y = H + 20; if (f.y > H + 20) f.y = -20;
    }
    if (c.stars) {
      shootT -= dt;
      if (shootT <= 0 && !shoot) { shootT = R(8, 20); shoot = { x: R(W * .2, W), y: R(0, H * .3), vx: -R(700, 1000), vy: R(250, 420), life: .8 }; }
      if (shoot) { shoot.x += shoot.vx * dt; shoot.y += shoot.vy * dt; shoot.life -= dt; if (shoot.life <= 0) shoot = null; }
    } else shoot = null;
  }
  function drawFlies(t) {
    for (const s of stars) {
      const a = .35 + .65 * (.5 + .5 * Math.sin(t * s.p + s.ph));
      ctx.globalAlpha = a; ctx.drawImage(starSpr, s.x - s.s / 2, s.y - s.s / 2, s.s, s.s);
    }
    for (const f of flies) {
      const a = Math.pow(.5 + .5 * Math.sin(t * f.p + f.ph), 1.5);
      ctx.globalAlpha = .15 + .85 * a; ctx.drawImage(fireSpr, f.x - f.s / 2, f.y - f.s / 2, f.s, f.s);
    }
    ctx.globalAlpha = 1;
    if (shoot) {
      const k = Math.max(0, shoot.life / .8), len = 120;
      const nx = shoot.vx / Math.hypot(shoot.vx, shoot.vy), ny = shoot.vy / Math.hypot(shoot.vx, shoot.vy);
      const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - nx * len, shoot.y - ny * len);
      g.addColorStop(0, `rgba(255,255,255,${k})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x - nx * len, shoot.y - ny * len); ctx.stroke();
    }
  }

  // ---------- КОНФЕТТИ ----------
  function spawnConf(x, y, vx, vy) {
    return { x, y, vx, vy, w: R(5, 10), h: R(3, 6), rot: R(0, 7), vr: R(-8, 8), col: CONF_COLS[(Math.random() * CONF_COLS.length) | 0], ph: R(0, 7) };
  }
  function burst(n) {
    const x = R(W * .1, W * .9), y = R(-20, H * .15);
    for (let i = 0; i < n; i++) { const a = R(0, 7), v = R(100, 420); conf.push(spawnConf(x, y, Math.cos(a) * v, Math.sin(a) * v * .6 + 60)); }
  }
  function updConf(dt, t) {
    const c = S.fx.confetti;
    confT -= dt;
    if (confT <= 0) {
      if (c.bursts) { burst(Math.round(c.amount * 1.2)); confT = R(3, 7) * (60 / Math.max(10, c.amount)); }
      else { for (let i = 0; i < c.amount / 8; i++) conf.push(spawnConf(R(0, W), -10, R(-30, 30), R(40, 120))); confT = .25; }
    }
    for (let i = conf.length - 1; i >= 0; i--) {
      const p = conf[i], py = p.y;
      p.vy += 260 * dt; p.vy = Math.min(p.vy, 170); p.vx *= Math.pow(.4, dt);
      p.x += (p.vx + Math.sin(t * 3 + p.ph) * 40) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      let dead = p.y > H + 20;
      const ic = p.vy > 0 ? topHit(p.x, py, p.y) : null;
      if (ic && py < ic.y && p.y >= ic.y) {
        if (ic.settled.length < 40) ic.settled.push({ dx: clamp(p.x - ic.x, 2, ic.w - 2), col: p.col, w: p.w, h: p.h, rot: R(-.5, .5), life: R(20, 45), kind: 'conf' });
        dead = true;
      }
      if (dead) conf.splice(i, 1);
    }
    if (conf.length > 900) conf.splice(0, conf.length - 900);
  }
  function drawConf() {
    for (const p of conf) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.rot * 2));
      ctx.fillStyle = p.col; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
  }

  // ---------- осевшее (листья/конфетти) ----------
  function updSettled(dt) {
    for (const ic of iconList) for (let i = ic.settled.length - 1; i >= 0; i--) { const s = ic.settled[i]; s.life -= dt; if (s.life <= 0) ic.settled.splice(i, 1); }
  }
  function drawSettled() {
    for (const ic of iconList) for (const s of ic.settled) {
      const a = clamp(s.life / 4, 0, 1);
      ctx.globalAlpha = a; ctx.save(); ctx.translate(ic.x + s.dx, ic.y + 1); 
      if (s.kind === 'leaf') { ctx.rotate(s.rot); ctx.scale(1, .45); ctx.drawImage(leafSprs[s.spr], -s.s / 2, -s.s / 2, s.s, s.s); }
      else { ctx.rotate(s.rot); ctx.fillStyle = s.col; ctx.fillRect(-s.w / 2, -s.h / 2 - 1, s.w, s.h * .6); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- НЕОН ----------
  function neonColor(ic, t, c) {
    const map = { cyan: 185, purple: 275, pink: 320, green: 130, orange: 28, blue: 215 };
    const h = c.color === 'rainbow' ? (t * 40 * (c.speed / 50) + ic.x * .15 + ic.y * .1) % 360 : (map[c.color] ?? 185);
    return h;
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawNeon(t) {
    const c = S.fx.neon, gl = c.glow / 100;
    for (const ic of iconList) {
      const h = neonColor(ic, t, c), pulse = .75 + .25 * Math.sin(t * 2.2 + ic.x * .01);
      ctx.save();
      ctx.strokeStyle = `hsla(${h},100%,68%,${.9 * pulse})`; ctx.shadowColor = `hsl(${h},100%,55%)`;
      ctx.shadowBlur = 8 + 26 * gl * pulse; ctx.lineWidth = 2;
      rr(ic.x - 2, ic.y - 2, ic.w + 4, ic.h + 4, 10); ctx.stroke();
      ctx.shadowBlur = 0; ctx.strokeStyle = `hsla(${h},100%,92%,.9)`; ctx.lineWidth = .8;
      rr(ic.x - 2, ic.y - 2, ic.w + 4, ic.h + 4, 10); ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- главный цикл ----------
  let last = 0, acc = 0, t = 0, clearedIdle = false;
  function anyOn() { const f = S.fx; return f.snow.on || f.rain.on || f.leaves.on || f.fireflies.on || f.confetti.on || f.neon.on || S.gloom > 0; }
  function frame(now) {
    requestAnimationFrame(frame);
    const step = 1000 / clamp(S.fps || 60, 15, 144);
    if (now - last < step - 1) return;
    let dt = (now - last) / 1000; last = now; dt = Math.min(dt, .05);
    if (paused || hidden) { if (!clearedIdle) { ctx.clearRect(0, 0, W, H); clearedIdle = true; } return; }
    t += dt;
    const f = S.fx;
    // обновление
    if (f.snow.on) updSnow(dt, t); else { if (snow.length) snow.length = 0; meltSnow(dt); }
    if (f.rain.on) updRain(dt); else rain.length = 0;
    updSplash(dt); updWet(dt, f.rain.on);
    if (f.leaves.on) updLeaves(dt, t); else leaves.length = 0;
    updFlies(dt, t);
    if (f.confetti.on) updConf(dt, t); else if (conf.length) updConf(dt, t);
    if (!f.fireflies.on) { flies.length = 0; stars.length = 0; shoot = null; }
    updSettled(dt);
    // отрисовка
    ctx.clearRect(0, 0, W, H); clearedIdle = false;
    if (S.gloom > 0) { ctx.fillStyle = `rgba(5,8,25,${S.gloom / 100})`; ctx.fillRect(0, 0, W, H); }
    if (f.fireflies.on) drawFlies(t);
    if (f.neon.on) drawNeon(t);
    drawWet(); drawSettled();
    if (f.rain.on) drawRain();
    if (f.leaves.on) drawLeaves();
    if (f.confetti.on || conf.length) drawConf();
    drawSnow();
  }

  function setSettings(s) {
    S = UKR.merge(UKR.DEFAULTS, s || {});
    if (S.fx.rain.on) S.gloom = Math.max(S.gloom, S.fx.rain.gloom);
    snow.length = 0; // пересоздать с новыми размерами
  }

  const api = { setSettings, setLayout, setPaused: (p) => { paused = !!p; }, setHidden: (h) => { hidden = !!h; }, _dbg: () => ({ icons: iconList, snow: snow.length, S }) };
  window.Ukr = api;
  resize(); ensureGround();
  requestAnimationFrame((n) => { last = n; frame(n); });

  if (window.api) {
    window.api.onSettings && window.api.onSettings(setSettings);
    window.api.onLayout && window.api.onLayout((l) => { if (l && l.size) { } setLayout(l); });
    window.api.onPaused && window.api.onPaused(api.setPaused);
    window.api.ready && window.api.ready();
  }
})();
