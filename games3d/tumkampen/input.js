// Styrning: varje spelare har EN pekplatta. Allt annat (skärm, spakar, tangenter, mus) görs om till en låtsad pekplatta.
// Spelen läser bara IN.P[0] (vänster/röd) och IN.P[1] (höger/blå).
const { abs, min, max, hypot, sign } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const now = () => performance.now();
const mk = () => ({ on: false, x: 0, y: 0, dx: 0, dy: 0, ax: 0, ay: 0, btn: false, hit: false, click: false, dash: false, up: false, flick: null, src: '', len: 0, tap: false, tap2: false, _off: -1e9, _arm: true, _peak: [], bot: false });
const DIRS = { KeyW: [0, 0, 1], KeyS: [0, 0, -1], KeyA: [0, -1, 0], KeyD: [0, 1, 0], ArrowUp: [1, 0, 1], ArrowDown: [1, 0, -1], ArrowLeft: [1, -1, 0], ArrowRight: [1, 1, 0] };
const BTNS = { Space: 0, ShiftLeft: 0, KeyF: 0, Enter: 1, ShiftRight: 1, Numpad0: 1, NumpadEnter: 1 };
export const LINUX = (/Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)) || /[?&]deck/.test(location.search);

export const IN = {
  P: [mk(), mk()], humans: 2, LINUX, mode: {}, menu: true,
  keys: {}, kv: [{ x: 0, y: 0, on: false }, { x: 0, y: 0, on: false }],
  mouse: { x: 0, y: 0, b: false, t: -1e9 }, touch: [null, null], touchT: -1e9, hid: null, devs: [], act: 1, nav: [], cur: [0, 1].map(i => ({ x: innerWidth * (i ? .6 : .4), y: innerHeight * .6, t: -1e9, far: 0, was: false, b: false, click: false })), padT: -1e9,
  hidOn() { return !!this.hid && now() - this.hid.t < 1000; },
  // finns något som kan ge två tummar samtidigt?
  source() { return this.hidOn() ? 'hid' : now() - this.touchT < 20000 ? 'touch' : this.pads().length ? 'pad' : 'kb'; },
  pads() { const g = navigator.getGamepads ? navigator.getGamepads() : []; return [...g].filter(p => p && p.connected && p.axes.length >= 2); },

  init() {
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.code; if (/^(Arrow|Space|Enter)/.test(k)) e.preventDefault();
      if (this.hidOn()) return;               // Steams låtsastangenter stör inte
      if (!e.repeat) { this.keys[k] = true; if (this.menu) { if (DIRS[k]) this.nav.push(['x', DIRS[k][1], DIRS[k][2]]); if (k === 'Enter' || k === 'Space') this.nav.push(['ok']); } if (k === 'Escape' || k === 'KeyP') this.nav.push(['back']); }
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; this.mouse.b = false; this.touch = [null, null]; });
    const isUI = e => e.target.closest && e.target.closest('button,a,input,label,.scroll');
    addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') { if (!isUI(e)) this.mouse.b = true; this.mouse.t = now(); return; }
      this.touchT = now(); if (isUI(e)) return; e.preventDefault();
      const s = e.clientX < innerWidth / 2 ? 0 : 1; if (this.touch[s]) return;
      const r = this.padRect(s), inside = abs(e.clientX - r.x) < r.r * 1.25 && abs(e.clientY - r.y) < r.r * 1.25;
      this.touch[s] = { id: e.pointerId, cx: inside ? r.x : e.clientX, cy: inside ? r.y : e.clientY, r: r.r, x: 0, y: 0 }; this.moveTouch(e);
    }, { passive: false });
    addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { if (e.movementX || e.movementY) { const R = min(innerWidth, innerHeight) * .42; this.mouse.x = clamp((e.clientX - innerWidth / 2) / R, -1, 1); this.mouse.y = clamp(-(e.clientY - innerHeight * .54) / R, -1, 1); this.mouse.t = now(); } }
      else { this.touchT = now(); this.moveTouch(e); }
    });
    const up = e => { if (e.pointerType === 'mouse') this.mouse.b = false; else for (const s of [0, 1]) if (this.touch[s] && this.touch[s].id === e.pointerId) this.touch[s] = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => { if (!isUI(e)) e.preventDefault(); }, { passive: false });
    if (navigator.hid) {
      navigator.hid.getDevices().then(d => this.open(d)).catch(() => { });
      navigator.hid.addEventListener('disconnect', () => { this.hid = null; });
      navigator.hid.addEventListener('connect', e => this.open([e.device]));
    }
  },
  padRect(s) { const r = innerHeight * .15, m = innerHeight * .035; return { r, x: s ? innerWidth - m - r : m + r, y: innerHeight - m - r }; },
  moveTouch(e) { for (const t of this.touch) if (t && t.id === e.pointerId) { t.x = clamp((e.clientX - t.cx) / t.r, -1, 1); t.y = clamp(-(e.clientY - t.cy) / t.r, -1, 1); } },

  // ---- Steam Decks egna plattor, lästa direkt (WebHID i Chrome) ----
  async connect() { const d = await navigator.hid.requestDevice({ filters: [{ vendorId: 0x28de }] }); return d.length ? this.open(d) : 0; },
  async open(devs) {
    let n = 0;
    for (const d of devs) if (d.vendorId === 0x28de) try { if (!d.opened) await d.open(); d.oninputreport = e => this.read(e, d); n++; } catch (e) { console.warn('Kontrollen gick inte att öppna', e); this.err = String(e && e.message || e); }
    return n;
  },
  read(e, dev) {
    const D = e.data, h = D.byteLength > 58 && D.getUint8(2) === 9 && D.getUint8(0) === 1 ? 0 : D.byteLength > 57 && e.reportId === 1 && D.getUint8(1) === 9 ? -1 : null; if (h === null) return;
    const s = i => D.getInt16(i + h, true) / 32767, w = i => D.getUint16(i + h, true) / 32767, B = (i, b) => D.getUint8(i + h) >> b & 1;
    const H = this.hid || (this.hid = { o: {} }); H.t = now(); H.dev = dev;
    const pad = (on, x, y) => ({ on: !!on, x: clamp(x * 1.2, -1, 1), y: clamp(y * 1.2, -1, 1) });
    H.raw = [{ on: B(10, 3), x: s(16), y: s(18) }, { on: B(10, 4), x: s(20), y: s(22) }];
    H.pad = [pad(B(10, 3), s(16), s(18)), pad(B(10, 4), s(20), s(22))];
    H.st = [[s(48), s(50)], [s(52), s(54)]];
    H.btn = [B(10, 1) || B(8, 3) || w(44) > .5 || B(8, 1) || B(9, 7), B(10, 2) || B(8, 2) || w(46) > .5 || B(8, 0) || B(10, 0)];
    H.b = { up: B(9, 0), right: B(9, 1), left: B(9, 2), down: B(9, 3), a: B(8, 7), b: B(8, 5), start: B(9, 6), lp: B(10, 1), rp: B(10, 2) };
  },
  // Vibration i just den spelarens platta
  buzz(s, k = 1) {
    if (this.P[s].bot || !this.vib) return; const t = now(); if (t - (this['bz' + s] || 0) < 45) return; this['bz' + s] = t;
    if (this.hidOn() && !this.noBuzz) {
      const r = new Uint8Array(64), us = Math.round(1200 + 2600 * k), n = Math.round(2 + 7 * k), side = this.humans === 1 ? this.act : s;
      r.set([0x8f, 8, side ? 0 : 1, us & 255, us >> 8, us & 255, us >> 8, n, 0, 0]);
      this.hid.dev.sendFeatureReport(0, r).catch(() => { this.noBuzz = true; }); return;
    }
    const g = this.pads(), p = g[this.humans === 1 || g.length < 2 ? 0 : s]; if (this.P[s].src === 'pad' && p && p.vibrationActuator) p.vibrationActuator.playEffect('dual-rumble', { duration: 40 + 90 * k, strongMagnitude: .5 * k, weakMagnitude: k }).catch(() => { });
    else if (this.P[s].src === 'touch' && navigator.vibrate) navigator.vibrate(15 + 25 * k);
  },
  vib: true,

  // en sidas läge just nu
  sample(s, dt) {
    const none = { on: false, x: 0, y: 0, btn: false, src: '' };
    if (this.hidOn()) { const H = this.hid, p = H.pad[s], btn = !!H.btn[s]; if (p.on) return { ...p, btn, src: 'hid' }; const [x, y] = H.st[s]; if (hypot(x, y) > .22) return { on: true, x, y, btn, src: 'stick' }; if (btn) return { ...none, btn, src: 'hid' }; }
    const t = this.touch[s]; if (t) return { on: true, x: t.x, y: t.y, btn: false, src: 'touch' };
    const gs = this.pads(); if (gs.length) {
      const one = gs.length < 2, g = one ? gs[0] : gs[s], v = i => g.buttons[i] ? g.buttons[i].value > .4 : false, A = g.axes; let x, y, btn;
      if (one) { x = A[s * 2] || 0; y = -(A[s * 2 + 1] || 0); btn = s ? v(5) || v(7) || v(11) || v(0) || v(1) || v(2) || v(3) : v(4) || v(6) || v(10); if (!s && (v(12) || v(13) || v(14) || v(15))) { x = v(15) - v(14); y = v(12) - v(13); } }
      else { const l = hypot(A[0], A[1]), r = hypot(A[2] || 0, A[3] || 0); x = l >= r ? A[0] : A[2]; y = -(l >= r ? A[1] : A[3]); btn = g.buttons.slice(0, 8).some(b => b.value > .4); }
      if (hypot(x, y) > .22 || btn) return { on: hypot(x, y) > .22, x: clamp(x * 1.05, -1, 1), y: clamp(y * 1.05, -1, 1), btn, src: 'pad' };
    }
    const k = this.kv[s]; let kx = 0, ky = 0, btn = false; for (const c in DIRS) if (this.keys[c] && DIRS[c][0] === s) { kx += DIRS[c][1]; ky += DIRS[c][2]; } for (const c in BTNS) if (this.keys[c] && BTNS[c] === s) btn = true;
    const held = kx || ky;
    if (this.mode.abs) { k.x = clamp(k.x + sign(kx) * dt * 3.4, -1, 1); k.y = clamp(k.y + sign(ky) * dt * 3.4, -1, 1); if (held || btn) k.used = now(); if (now() - (k.used ?? -1e9) < 6000) return { on: true, x: k.x, y: k.y, btn, src: 'kb' }; }
    else if (this.mode.pull) { if (held) { k.x = clamp(k.x + sign(kx) * dt * 1.1, -1, 1); k.y = clamp(k.y + sign(ky) * dt * 1.1, -1, 1); return { on: true, x: k.x, y: k.y, btn, src: 'kb' }; } k.x = k.y = 0; }
    else { const q = 1 - Math.exp(-dt * 16), l = hypot(kx, ky) || 1; k.x += (kx / l - k.x) * q; k.y += (ky / l - k.y) * q; if (held) return { on: true, x: k.x, y: k.y, btn, src: 'kb' }; }
    if (btn) return { ...none, btn, src: 'kb' };
    if (s === (this.humans === 1 ? 0 : 1) && !this.hidOn() && now() - this.touchT > 1500 && now() - this.mouse.t < (this.mouse.b ? 1e9 : 5000)) { const m = this.mouse; if (!this.mode.pull || m.b) return { on: true, x: m.x, y: m.y, btn: m.b, src: 'mouse' }; }
    return none;
  },

  poll(dt) {
    if (this.auto) return;
    const S = [this.sample(0, dt), this.sample(1, dt)];
    if (this.humans === 1) { // ensam: båda plattorna styr samma figur, den som används sist gäller
      const u = i => S[i].on || S[i].btn; if (!u(this.act) && u(1 - this.act)) this.act = 1 - this.act; else if (u(1 - this.act) && S[this.act].src === 'mouse') this.act = 1 - this.act;
      this.feed(this.P[0], S[this.act], dt); if (!this.P[1].bot) this.feed(this.P[1], { on: false, x: 0, y: 0, btn: false, src: '' }, dt);
    } else for (const i of [0, 1]) if (!this.P[i].bot) this.feed(this.P[i], S[i], dt);
    this.cursors(dt); this.menuPoll();
  },
  // i menyerna styr varje platta en egen pil: dra = flytta, klick eller lätt tryck = välj
  cursors(dt) {
    const C = this.cur, t = now(); if (!this.hidOn()) return; const H = this.hid; if (H.raw[0].on || H.raw[1].on || H.b.lp || H.b.rp) this.padT = t;
    C.forEach((c, i) => {
      const p = H.raw[i], b = !!(i ? H.b.rp : H.b.lp); if (!this.menu) { c.was = p.on; c.px = p.x; c.py = p.y; c.prs = true; c.b = b; c.click = false; return; }
      if (p.on) {
        if (!c.was) { c.was = true; c.px = p.x; c.py = p.y; c.t0 = t; c.mv = 0; c.prs = false; }
        const dx = p.x - c.px, dy = p.y - c.py, v = hypot(dx, dy);
        if (v > .003) { c.px = p.x; c.py = p.y; c.mv += v; if (!b && t - (c.bt || 0) > 130) { const g = innerWidth * .36 * (1 + min(1.7, v / max(dt, .004) * .2)) * (c.slow ? .62 : 1); c.x = clamp(c.x + dx * g, 6, innerWidth - 6); c.y = clamp(c.y - dy * g, 6, innerHeight - 6); c.far += v * g; } }
        c.t = t;
      } else if (c.was) { c.was = false; if (!c.prs && t - c.t0 < 240 && c.mv < .13) c.click = true; }
      if (b) { c.t = t; c.bt = t; if (!c.b) { c.click = true; c.prs = true; } } c.b = b;
    });
  },
  // räkna ut tryck, släpp, snärtar med mera
  feed(p, s, dt) {
    const t = now(), was = p.on; p.src = s.src || p.src; p.up = was && !s.on;
    if (s.on) { const q = was && s.src === 'hid' ? 1 - Math.exp(-dt * 55) : 1, x = was ? p.x + (s.x - p.x) * q : s.x, y = was ? p.y + (s.y - p.y) * q : s.y; p.dx = was ? x - p.x : 0; p.dy = was ? y - p.y : 0; p.x = x; p.y = y; }
    else p.dx = p.dy = 0;
    const down = s.on && !was, clk = s.btn && !p.btn; p.on = s.on; p.btn = s.btn;
    p.click = clk; p.hit = clk || (down && s.src !== 'mouse'); p.dash = clk || (down && t - p._off < 280 && s.src !== 'mouse' && s.src !== 'kb'); p.tap = p.tap2 = false; if (down) { p._t0 = t; p._mv = 0; p._bt = false; } if (p.on) { p._mv += hypot(p.dx, p.dy); if (p.btn) p._bt = true; } if (p.up) { if ((p.src === 'hid' || p.src === 'touch') && t - p._t0 < 240 && p._mv < .16 && !p._bt) { p.tap = true; p.tap2 = t - (p._tp || -1e9) < 420; p._tp = p.tap2 ? -1e9 : t; } p._off = t; }
    if (down) { const z = s.src === 'pad' || s.src === 'stick' || s.src === 'kb'; p.ax = z ? 0 : p.x; p.ay = z ? 0 : p.y; p._fx = p.ax; p._fy = p.ay; p._arm = true; p._peak = []; }
    p.len = hypot(p.x, p.y);
    if (p.on) { p._peak.push([t, p.x - p.ax, p.y - p.ay]); while (p._peak.length && t - p._peak[0][0] > 130) p._peak.shift(); }
    p.flick = null; if (p.on) { // snärt åt ett håll
      const X = p.x - p._fx, Y = p.y - p._fy, v = hypot(p.dx, p.dy) / max(dt, .004);
      if (p._arm && hypot(X, Y) > .36) { p.flick = abs(X) > abs(Y) ? (X > 0 ? 'r' : 'l') : (Y > 0 ? 'u' : 'd'); p._arm = false; }
      else if (!p._arm && (s.src === 'pad' || s.src === 'stick' ? p.len < .35 : v < .7)) { p._arm = true; const z = s.src === 'pad' || s.src === 'stick'; p._fx = z ? 0 : p.x; p._fy = z ? 0 : p.y; }
      else if (p._arm && v < .25 && s.src !== 'pad' && s.src !== 'stick') { p._fx += (p.x - p._fx) * .2; p._fy += (p.y - p._fy) * .2; }
    } else p._arm = true;
  },
  // hur långt man dragit när man släpper (största draget de sista 0,13 s)
  peak(p) { let b = [0, 0, 0]; for (const q of p._peak) if (hypot(q[1], q[2]) > hypot(b[1], b[2])) b = q; return [b[1], b[2]]; },
  reset() { for (const p of this.P) Object.assign(p, mk(), { bot: p.bot }); this.kv = [{ x: 0, y: 0 }, { x: 0, y: 0 }]; },

  // menyer: styrkors, spak, A/B och vänster platta
  menuPoll() {
    const o = this.mo || (this.mo = {}), n = {}; let h = null;
    if (this.hidOn()) { h = this.hid.b; Object.assign(n, h); const [x, y] = this.hid.st[0]; if (x > .6) n.right = 1; if (x < -.6) n.left = 1; if (y > .6) n.up = 1; if (y < -.6) n.down = 1; 
      // mitt i ett spel: tryck ner båda plattorna en stund för paus
      if (!this.menu && h.lp && h.rp) { if (!this.bothT) this.bothT = now(); else if (this.bothT > 0 && now() - this.bothT > 900) { this.bothT = -1; this.nav.push(['back']); } } else this.bothT = 0;
    }
    for (const g of this.pads()) { const v = i => g.buttons[i] && g.buttons[i].value > .4; if (v(12) || g.axes[1] < -.6) n.up = 1; if (v(13) || g.axes[1] > .6) n.down = 1; if (v(14) || g.axes[0] < -.6) n.left = 1; if (v(15) || g.axes[0] > .6) n.right = 1; if (v(0)) n.a = 1; if (v(1)) n.b = 1; if (v(9)) n.start = 1; }
    const e = k => n[k] && !o[k], N = this.nav;
    if (this.menu) { if (e('up')) N.push(['x', 0, 1]); if (e('down')) N.push(['x', 0, -1]); if (e('left')) N.push(['x', -1, 0]); if (e('right')) N.push(['x', 1, 0]); if (e('a')) N.push(['ok']); if (e('b')) N.push(['back']); }
    if (e('start')) N.push(['back']); this.mo = n;
  }
};
