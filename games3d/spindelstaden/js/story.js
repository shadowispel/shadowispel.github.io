// Spindelstaden – story campaign "Järnkråkans skugga".
// One activity ('story') runs the whole campaign as ONE run: missions chain into each other without any
// menu or teleport – a finished mission immediately hands you the next objective as a waypoint (light beam,
// HUD arrow / VR compass) and the mission starts when you arrive. A mission is a list of small steps
// (travel / reach / chain / fight / chase / defend / collect / catch / sneak / scan / switches / pairs / pull / plate).
// Interiors, booths and masts are built procedurally the first time a mission needs them (merged geometry,
// one compound collider each). Puzzle objects are "web targets": invisible-to-physics props in G.props so the
// page's web aim assist hits them, and webbing one triggers it. Per frame: a few distance checks plus UI that
// only redraws when its content changes (Quest budget).

export async function init(G) {
  const THREE = G.THREE, CANNON = G.CANNON;
  const SAVE_KEY = 'spindelstaden-story';
  const FAIL_COL = '#7fc8ff';
  const WIN_COL = '#ffc23d';
  const CPS = 40;                       // typewriter speed, characters per second
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), tmpD = new THREE.Vector3(), tmpE = new THREE.Vector3();
  const mInv = new THREE.Matrix4();
  const UPV = new THREE.Vector3(0, 1, 0);
  const TAU = Math.PI * 2;

  // ---------- cast ----------
  const CAST = {
    mira: { name: 'Mira', color: '#5ff0c4', pitch: 1.35, rate: 1.1 },
    holm: { name: 'Kommissarie Holm', color: '#ffb054', pitch: 0.75, rate: 0.95 },
    crow: { name: 'Järnkråkan', color: '#ff4d6a', pitch: 0.45, rate: 0.88 },
    hero: { name: 'Spindeln', color: '#e9edf4', pitch: 1.0, rate: 1.05 },
    kraka: { name: 'Kråka', color: '#b69cff', pitch: 0.7, rate: 1.15 },
    civ: { name: 'Civil', color: '#9fe0ff', pitch: 1.2, rate: 1.1 },
    radio: { name: 'Radio', color: '#9ba7be', pitch: 1, rate: 1 }
  };
  const COLS = {
    red: { hex: '#ff3b3b', name: 'röd', NAME: 'RÖD' }, yellow: { hex: '#ffd23d', name: 'gul', NAME: 'GUL' },
    blue: { hex: '#3d8bff', name: 'blå', NAME: 'BLÅ' }, green: { hex: '#3dff88', name: 'grön', NAME: 'GRÖN' }
  };
  const ACTS = ['Akt I · Kråkorna landar', 'Akt II · Nätet stramas åt', 'Akt III · Järnkråkans skugga'];
  const FB_LINES = [['mira', 'Kråkorna flydde när de såg dig komma! Ta dig dit och säkra platsen.']];
  const FAIL_LINES = [
    ['mira', 'Det där gick inte som planerat. Andas – vi tar det igen.'],
    ['mira', 'Okej, ny plan: samma plan, fast bättre. Försök igen!'],
    ['holm', 'Ingen fara, grabben. Även hjältar får ta om.']
  ];

  // ---------- regions (read lazily: every world module has registered before we load) ----------
  const FALLBACK = { harbor: ['city'], amusement: ['city'], fortress: ['amusement', 'city'], island: ['city'], wild: ['summit', 'city'], summit: ['wild', 'city'] };
  const okP = p => Array.isArray(p) && p.length >= 3 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);
  function region(key) {
    const rs = Array.isArray(G.regions) ? G.regions : [];
    const find = k => rs.find(x => x && x.key === k);
    let r = find(key);
    if (!r) for (const k of FALLBACK[key] || []) { r = find(k); if (r) break; }
    return r || rs[0] || null;
  }
  // Spots are re-used when a region has few of them; the copies are nudged sideways so items don't stack.
  function pickDistinct(list, n) {
    const out = [];
    if (!list.length) return out;
    for (let i = 0; i < n; i++) {
      const p = list[i % list.length].slice(), round = Math.floor(i / list.length);
      if (round > 0) {
        p[0] += 9 * round; p[2] += 7 * round;
        const y = G.groundY(p[0], p[2], p[1] + 4);
        p[1] = (y > G.W + 0.05 ? y : p[1]) + 0.3;
      }
      out.push(p);
    }
    return out;
  }
  function helper(key) {
    const r = region(key);
    let all = r && Array.isArray(r.spots) ? r.spots.filter(okP).map(p => p.slice()) : [];
    if (!all.length) {
      const c = r && Array.isArray(r.center) ? r.center : [-310, 0];
      all = [[c[0], Math.max(G.groundY(c[0], c[1]), 0) + 0.3, c[1]]];
    }
    let minY = Infinity; for (const p of all) minY = Math.min(minY, p[1]);
    let ground = all.filter(p => p[1] < minY + 6); if (ground.length < 2) ground = all;
    const high = all.slice().sort((a, b) => b[1] - a[1]);
    const wrap = (arr, i) => arr[((i % arr.length) + arr.length) % arr.length].slice();
    return {
      r, all, key: r ? r.key : 'city', groundList: ground,
      ground: i => wrap(ground, i),
      roof: i => wrap(high, i),
      high: n => pickDistinct(high, n),
      nearestGround(v) {
        let best = ground[0], bd = Infinity;
        for (const p of ground) { const d = (p[0] - v.x) ** 2 + (p[2] - v.z) ** 2; if (d < bd) { bd = d; best = p; } }
        return best.slice();
      },
      // the ground spot nearest the region centre (fortress: the inner courtyard = boss arena)
      arena() {
        const c = r && Array.isArray(r.center) ? r.center : null;
        if (!c) return wrap(ground, 0);
        let best = ground[0], bd = Infinity;
        for (const p of ground) { const d = (p[0] - c[0]) ** 2 + (p[2] - c[1]) ** 2; if (d < bd) { bd = d; best = p; } }
        return best.slice();
      }
    };
  }
  const combatOK = () => !!(G.combat && typeof G.combat.spawnEncounter === 'function');
  function spawnEnc(o) { try { return G.combat.spawnEncounter(o) || null; } catch (e) { console.warn('story: spawnEncounter failed', e); return null; } }
  function aliveOf(e) { try { return typeof e.alive === 'function' ? e.alive() : 0; } catch (_) { return 0; } }
  function clearedOf(e) { try { return e.cleared === true || (typeof e.alive === 'function' && e.alive() <= 0); } catch (_) { return false; } }
  function beep(kind) {
    try {
      const s = G.sfx; if (!s || !s.ctx) return;
      if (kind === 'bad') { s.tone(150, 0.3, 'square', 0.07, 90); }
      else if (kind === 'click') { s.tone(900, 0.05, 'square', 0.04); }
      else if (kind === 'alarm') { s.tone(880, 0.18, 'sawtooth', 0.06, 600); s.tone(880, 0.18, 'sawtooth', 0.06, 600, 0.25); }
      else s.ding();
    } catch (e) {}
  }
  const vec = a => new THREE.Vector3(a[0], a[1], a[2]);
  const groundAt = (x, z, from) => { const y = G.groundY(x, z, from); return y; };

  // ---------- shared mesh kit (built on first use) ----------
  let MK = null;
  function mk() {
    if (MK) return MK;
    const L = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    MK = {
      L, B: c => new THREE.MeshBasicMaterial({ color: c }),
      box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10), sph: new THREE.SphereGeometry(0.5, 10, 8),
      torus: new THREE.TorusGeometry(0.34, 0.07, 6, 18), cone: new THREE.ConeGeometry(0.5, 1, 8),
      body: new THREE.CylinderGeometry(0.2, 0.26, 0.85, 8), head: new THREE.SphereGeometry(0.19, 10, 8),
      limb: new THREE.BoxGeometry(0.11, 0.55, 0.11), legs: new THREE.BoxGeometry(0.36, 0.55, 0.2),
      shirts: ['#3a7bd5', '#e0533d', '#f2b134', '#53b36b', '#9b59b6', '#e46fb0'].map(L), skin: L('#e7b48f'), pants: L('#2c3445'),
      guardSuit: L('#1d2029'), mask: L('#0d0e12'), beak: L('#d9a520'), white: L('#eef0f4'), dark: L('#23262e'), metal: L('#8a92a0'),
      bombM: L('#2a2d36'), led: new THREE.MeshBasicMaterial({ color: '#ff2a3a' }), ledG: new THREE.SphereGeometry(0.09, 8, 6),
      chipG: new THREE.BoxGeometry(0.55, 0.14, 0.4), chipM: new THREE.MeshLambertMaterial({ color: '#2f8f5b', emissive: '#0d3d24' }),
      cableG: (() => { const g = new THREE.CylinderGeometry(0.05, 0.05, 1, 6); g.translate(0, 0.5, 0); return g; })(),
      coneLight: (() => { const g = new THREE.ConeGeometry(2.4, 7, 14, 1, true); g.rotateX(-Math.PI / 2); g.translate(0, 0, 3.5); return g; })(),
      coneMat: new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })
    };
    return MK;
  }
  function part(g, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m; }
  // a person with the feet at y = 0 (arms in userData for waving)
  function personMesh(i, guard) {
    const k = mk(), g = new THREE.Group();
    part(g, k.legs, k.pants, 0, 0.28, 0);
    part(g, k.body, guard ? k.guardSuit : k.shirts[i % k.shirts.length], 0, 0.95, 0);
    part(g, k.head, guard ? k.mask : k.skin, 0, 1.55, 0);
    if (guard) { const b = part(g, k.cone, k.beak, 0, 1.52, 0.24, 0.16, 0.34, 0.16); b.rotation.x = Math.PI / 2; }
    const arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(0.3 * s, 1.3, 0);
      part(arm, k.limb, guard ? k.guardSuit : k.skin, 0, -0.25, 0); g.add(arm); arms.push(arm);
    }
    g.userData.arms = arms;
    return g;
  }
  function makeItem(kind, p, i) {
    const k = mk(), g = new THREE.Group();
    if (kind === 'person') {
      const pm = personMesh(i); g.add(pm); g.userData.arm = pm.userData.arms[1];
    } else if (kind === 'bomb') {
      part(g, k.box, k.bombM, 0, 0.21, 0, 0.75, 0.42, 0.48);
      const led = new THREE.Mesh(k.ledG, k.led); led.position.set(0.2, 0.47, 0); g.add(led);
    } else {
      const c = new THREE.Mesh(k.chipG, k.chipM); c.position.y = 0.6; g.add(c); g.userData.spin = c;
    }
    g.position.copy(p); g.position.y -= 0.3;   // spots are ground + 0.3
    G.scene.add(g);
    return g;
  }
  function animItems(items, t) {
    if (MK) MK.led.color.setHex(Math.sin(t * 10) > 0 ? 0xff2a3a : 0x330006);
    for (let i = 0; i < items.length; i++) {
      const m = items[i].mesh; if (!m) continue;
      if (m.userData.arm) m.userData.arm.rotation.z = 2.4 + Math.sin(t * 8 + i) * 0.45;   // waving for help
      if (m.userData.spin) { m.userData.spin.rotation.y = t * 2; m.userData.spin.position.y = 0.6 + Math.sin(t * 3) * 0.15; }
    }
  }
  // small canvas screen in the world (not the head-locked page panels: those ignore depth)
  function makeScreen(w, h, pw, ph) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ map: tex }));
    return { c, g: c.getContext('2d'), tex, mesh, key: '' };
  }
  function texPlane(w, h, pw, ph, draw) {
    const s = makeScreen(w, h, pw, ph); draw(s.g, w, h); s.tex.needsUpdate = true; return s.mesh;
  }

  // ---------- web targets: puzzle objects the page's webs can hit ----------
  // A prop in G.props that is never added to the physics world (mass is huge so the rope maths stays finite).
  // Webbing it calls onWeb → queued → handled at the top of the story's update (never inside the page's web code).
  const targets = [], webHits = [], drops = [];
  function addTarget(mesh, pos, radius, cb, o = {}) {
    const body = new CANNON.Body({ mass: 1e5 });
    body.position.set(pos.x, pos.y, pos.z);
    if (o.yaw) body.quaternion.setFromEuler(0, o.yaw, 0);
    const p = {
      kind: 'target', story: true, mesh, body, mass: 1e5, radius, buoy: 1, active: true, inWorld: false, noSleep: true,
      home: { p: body.position.clone(), q: body.quaternion.clone() }, cb, keep: !!o.keep,
      onWeb(h) { webHits.push(p, h); }, onFall() {}, onThrow() {}
    };
    mesh.position.set(pos.x, pos.y, pos.z); mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    G.scene.add(mesh); G.props.push(p); targets.push(p);
    return p;
  }
  function moveTarget(p, x, y, z, yaw) {
    p.body.position.set(x, y, z);
    if (yaw != null) p.body.quaternion.setFromEuler(0, yaw, 0);
    p.mesh.position.set(x, y, z);
    p.mesh.quaternion.set(p.body.quaternion.x, p.body.quaternion.y, p.body.quaternion.z, p.body.quaternion.w);
  }
  function webOn(p) { for (const h of G.handList) if (h.web && h.web.state === 'attached' && h.web.prop === p) return h; return null; }
  function freeTarget(p, keepMesh) {
    if (!p) return;
    p.active = false; p.cb = null;
    for (const h of G.handList) if (h.web && (h.web.prop === p || (h.web.target && h.web.target.prop === p))) G.dropWeb(h, false);
    let i = G.props.indexOf(p); if (i >= 0) G.props.splice(i, 1);
    i = targets.indexOf(p); if (i >= 0) targets.splice(i, 1);
    if (!keepMesh) G.scene.remove(p.mesh);
  }
  function processWebHits(dt) {
    while (webHits.length) {
      const p = webHits.shift(), h = webHits.shift();
      if (!p.active) continue;
      try { if (p.cb) p.cb(p, h); } catch (e) { console.warn('story: target', e); }
      if (!p.keep && p.active) drops.push({ h, p, t: 0.22 });
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.t -= dt;
      if (d.t > 0) continue;
      drops.splice(i, 1);
      if (d.h.web && d.h.web.prop === d.p) G.dropWeb(d.h, false);
    }
  }

  // ---------- procedural sets (interiors, booths, masts) ----------
  // Boxes in a local frame (quarter-turn rotations only), merged per material, one compound static body.
  const allSets = [];
  let setMats = null;
  const _col = new THREE.Color();
  function tint(g, color) {
    _col.set(color);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _col.r; a[i * 3 + 1] = _col.g; a[i * 3 + 2] = _col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  }
  function makeSet(ox, oy, oz, rot = 0) {
    if (!setMats) setMats = { solid: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }) };
    const c = Math.round(Math.cos(rot * Math.PI / 2)), sn = Math.round(Math.sin(rot * Math.PI / 2));
    const body = new CANNON.Body({ mass: 0, material: G.defMat }); body.position.set(ox, oy, oz);
    const S = { o: [ox, oy, oz], rot, yaw: rot * Math.PI / 2, body, solid: [], glow: [], meshes: [], shown: false, center: new THREE.Vector3(ox, oy, oz), radius: 20 };
    S.tf = (lx, ly, lz) => [ox + lx * c + lz * sn, oy + ly, oz - lx * sn + lz * c];
    S.v = (lx, ly, lz) => { const p = S.tf(lx, ly, lz); return new THREE.Vector3(p[0], p[1], p[2]); };
    S.col = (lx, ly, lz, sx, sy, sz) => {
      const odd = rot % 2 !== 0, p = S.tf(lx, ly, lz);
      G.addPart(body, G.boxShape(odd ? sz : sx, sy, odd ? sx : sz), p[0], p[1], p[2]);
    };
    S.box = (lx, ly, lz, sx, sy, sz, color, o) => {
      const odd = rot % 2 !== 0, wx = odd ? sz : sx, wz = odd ? sx : sz;
      const p = S.tf(lx, ly, lz);
      const g = new THREE.BoxGeometry(wx, sy, wz); g.translate(p[0], p[1], p[2]);
      tint(g, color);
      (o && o.glow ? S.glow : S.solid).push(g);
      if (!(o && o.noCol)) G.addPart(body, G.boxShape(wx, sy, wz), p[0], p[1], p[2]);
    };
    // a separate mesh placed in local coordinates (signs, screens, clue objects)
    S.place = (m, lx, ly, lz, localYaw = 0) => { const p = S.tf(lx, ly, lz); m.position.set(p[0], p[1], p[2]); m.rotation.y = S.yaw + localYaw; S.meshes.push(m); G.scene.add(m); m.visible = S.shown; return m; };
    S.finish = () => {
      if (S.solid.length) { const m = new THREE.Mesh(G.mergeGeometries(S.solid), setMats.solid); S.meshes.push(m); G.scene.add(m); }
      if (S.glow.length) { const m = new THREE.Mesh(G.mergeGeometries(S.glow), setMats.glow); S.meshes.push(m); G.scene.add(m); }
      for (const g of S.solid.concat(S.glow)) g.dispose();
      S.solid.length = 0; S.glow.length = 0;
      body.aabbNeedsUpdate = true;
      S.shown = false; S.show(true);
      return S;
    };
    S.show = on => {
      if (on === S.shown) return;
      S.shown = on;
      for (const m of S.meshes) m.visible = on;
      try { if (on) G.world.addBody(body); else G.world.removeBody(body); } catch (e) {}
    };
    allSets.push(S);
    return S;
  }
  const WT = 0.5;   // wall thickness
  // wall along local x at z = lz with openings [x0, x1, y0, y1]
  function wallX(S, lz, x0, x1, h, gaps, col) {
    const seg = (a, b, ya, yb) => { if (b - a > 0.01 && yb - ya > 0.01) S.box((a + b) / 2, (ya + yb) / 2, lz, b - a, yb - ya, WT, col); };
    let x = x0;
    for (const [g0, g1, y0, y1] of gaps) { seg(x, g0, 0, h); seg(g0, g1, 0, y0); seg(g0, g1, y1, h); x = g1; }
    seg(x, x1, 0, h);
  }
  function wallZ(S, lx, z0, z1, h, gaps, col) {
    const seg = (a, b, ya, yb) => { if (b - a > 0.01 && yb - ya > 0.01) S.box(lx, (ya + yb) / 2, (a + b) / 2, WT, yb - ya, b - a, col); };
    let z = z0;
    for (const [g0, g1, y0, y1] of gaps) { seg(z, g0, 0, h); seg(g0, g1, 0, y0); seg(g0, g1, y1, h); z = g1; }
    seg(z, z1, 0, h);
  }
  // a flat, clear patch of ground near one of the candidates (nothing above it either)
  function lotOK(x, y, z, w, d, avoid) {
    if (avoid) for (const a of avoid) if (Math.hypot(a[0] - x, a[2] - z) < Math.max(w, d) * 0.75 + 4) return false;
    for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) {
      const gy = G.groundY(x + i * w / 4, z + k * d / 4, y + 28);
      if (gy < G.W + 0.3 || Math.abs(gy - y) > 0.7) return false;
    }
    return true;
  }
  function findLot(cands, w, d, avoid) {
    const R = Math.max(w, d);
    for (const c of cands) for (const rr of [0, R * 0.6, R * 1.2, R * 1.9]) for (let a = 0; a < (rr ? 8 : 1); a++) {
      const x = c[0] + Math.cos(a * Math.PI / 4) * rr, z = c[2] + Math.sin(a * Math.PI / 4) * rr;
      const y = G.groundY(x, z, c[1] + 28);
      if (y > G.W + 0.3 && lotOK(x, y, z, w + 2, d + 2, avoid)) return [x, y, z];
    }
    const c = cands[0];
    return [c[0], G.groundY(c[0], c[2], c[1] + 28), c[2]];
  }
  function signTex(text, bg, fg) {
    return (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = fg; g.font = `400 ${Math.floor(h * 0.62)}px Anton, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 4);
    };
  }

  // Lager 7: a warehouse with a big front door, a side window, a crawl vent into the office, a skylight,
  // an office with a mezzanine on top, a catwalk and crate cover. Door side = local -z.
  function buildWarehouse(o, rot) {
    const S = makeSet(o[0], o[1], o[2], rot);
    const WALL = '#ad9a84', DARK = '#6a6e78', CRATE = '#b5833f', TRIM = '#e0b02a';   // light tones: interiors only get sky light
    const hw = 13, hd = 9, H = 8;
    S.box(0, 0.1, 0, 26.4, 0.2, 18.4, '#55585f');
    wallX(S, -hd, -hw, hw, H, [[-2.2, 2.2, 0, 4.6]], WALL);
    wallX(S, hd, -hw, hw, H, [], WALL);
    wallZ(S, -hw, -hd, hd, H, [[-3, 3, 3.2, 5.6]], WALL);
    wallZ(S, hw, -hd, hd, H, [[-6.2, -4.4, 0.25, 1.8]], WALL);
    // roof with a skylight over the hall
    const rx0 = -hw - 0.25, rx1 = hw + 0.25, rz0 = -hd - 0.25, rz1 = hd + 0.25, hx0 = -7, hx1 = -3, hz0 = -2, hz1 = 2, ry = H + 0.2;
    S.box((rx0 + hx0) / 2, ry, 0, hx0 - rx0, 0.4, rz1 - rz0, DARK);
    S.box((hx1 + rx1) / 2, ry, 0, rx1 - hx1, 0.4, rz1 - rz0, DARK);
    S.box((hx0 + hx1) / 2, ry, (rz0 + hz0) / 2, hx1 - hx0, 0.4, hz0 - rz0, DARK);
    S.box((hx0 + hx1) / 2, ry, (hz1 + rz1) / 2, hx1 - hx0, 0.4, rz1 - hz1, DARK);
    for (const [x, z, sx, sz] of [[hx0, 0, 0.2, 4.2], [hx1, 0, 0.2, 4.2], [-5, hz0, 4.2, 0.2], [-5, hz1, 4.2, 0.2]]) S.box(x, ry + 0.35, z, sx, 0.3, sz, TRIM, { noCol: true });
    // office (lx 5..13) with a mezzanine on top, crates, catwalk, desk
    wallZ(S, 5, -hd + 0.25, hd - 0.25, 4, [[-1.4, 1.4, 0, 3]], '#9a9286');
    S.box(9, 4.12, 0, 7.8, 0.25, 17.5, DARK);
    S.box(-4, 4.1, 7.6, 17.4, 0.2, 2.6, DARK);
    for (let x = -12; x <= 4; x += 4) S.box(x, 4.7, 6.35, 0.08, 1.0, 0.08, '#c9cdd4', { noCol: true });
    S.box(-4, 5.15, 6.35, 17.4, 0.08, 0.08, '#c9cdd4', { noCol: true });
    for (const [lx, lz, n] of [[-6, 0, 2], [-2, -2.5, 1], [1, 1.5, 1], [-9.5, 7.6, 2], [2.5, -3.5, 1], [10.5, -7.5, 1]]) for (let k = 0; k < n; k++) S.box(lx, 0.2 + 0.95 + k * 1.9, lz, 1.9, 1.9, 1.9, CRATE);
    S.box(10.5, 0.6, 0, 1.4, 0.8, 3, '#6b4a33');
    // lights + door trim
    for (const z of [-5, 3]) S.box(-4, H - 0.3, z, 12, 0.12, 0.35, '#fff1c0', { glow: true, noCol: true });
    S.box(9, 3.85, -4, 0.35, 0.1, 5, '#fff1c0', { glow: true, noCol: true });
    S.box(-2.45, 2.3, -hd - 0.3, 0.3, 4.6, 0.12, TRIM, { noCol: true }); S.box(2.45, 2.3, -hd - 0.3, 0.3, 4.6, 0.12, TRIM, { noCol: true });
    S.box(0, 4.75, -hd - 0.3, 5.2, 0.3, 0.12, TRIM, { noCol: true });
    S.box(hw + 0.3, 1.05, -5.3, 0.12, 1.8, 2.1, '#3a3d44', { noCol: true });   // vent frame
    S.place(texPlane(512, 128, 6, 1.5, signTex('LAGER 7', '#20232b', '#e0b02a')), 0, 6.1, -hd - 0.3, Math.PI);
    // clues
    const k = mk();
    const map = texPlane(256, 180, 2.2, 1.5, (g, w, h) => {
      g.fillStyle = '#1d4f86'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2;
      for (let x = 0; x < w; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#e8e2cf'; g.fillRect(30, 60, 120, 40); g.fillRect(150, 40, 60, 100);
      g.strokeStyle = '#ff3b3b'; g.lineWidth = 6; g.beginPath(); g.arc(180, 90, 30, 0, TAU); g.stroke();
      g.fillStyle = '#ff3b3b'; g.font = '700 22px monospace'; g.fillText('KAJ 4', 150, 150);
    });
    S.place(map, -4, 2.2, hd - 0.27, Math.PI);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), new THREE.MeshLambertMaterial({
      map: G.canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#9c7444'; g.fillRect(0, 0, w, h); g.strokeStyle = '#6d4f2c'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#111'; g.font = '700 30px monospace'; g.textAlign = 'center'; g.fillText('KRAFTVERKET', w / 2, 70); g.fillText('EGENDOM', w / 2, 104);
        g.beginPath(); g.moveTo(70, 200); g.lineTo(128, 130); g.lineTo(186, 200); g.lineTo(128, 172); g.closePath(); g.fill();
      }, false)
    }));
    S.place(crate, -11.6, 0.85, -7.7); S.col(-11.6, 0.85, -7.7, 1.3, 1.3, 1.3);
    const lap = new THREE.Group();
    part(lap, k.box, k.dark, 0, 0, 0, 0.6, 0.04, 0.42);
    const scr = texPlane(128, 96, 0.58, 0.38, (g, w, h) => { g.fillStyle = '#071a10'; g.fillRect(0, 0, w, h); g.fillStyle = '#3dff88'; g.font = '700 13px monospace'; ['RUTT: HAMNEN', 'LAST: KODER', '> LYFT 22:00'].forEach((t, i) => g.fillText(t, 8, 26 + i * 24)); });
    scr.position.set(0, 0.2, 0.2); scr.rotation.x = -0.25; scr.rotation.y = Math.PI; lap.add(scr);
    S.place(lap, 10.5, 1.03, 0, Math.PI / 2);   // screen faces the office door
    S.finish();
    S.center = S.v(0, 0, 0); S.radius = 18;
    return {
      set: S, door: S.tf(0, 0.3, -hd - 7), hall: S.tf(-4, 0.2, -1), inside: S.tf(-4, 0.3, -2),
      guards: [[S.v(-11, 0.2, -6.6), S.v(3, 0.2, -6.6)], [S.v(-11.2, 0.2, -4), S.v(-11.2, 0.2, 5)], [S.v(3.5, 0.2, 4), S.v(-7, 0.2, 4)]],
      hostages: [S.tf(8.2, 0.5, -5.5), S.tf(11.5, 0.5, 5.5)],
      clues: [
        { p: S.v(-4, 2.2, hd - 0.3), name: 'Hamnkartan', lines: [['mira', 'En hamnkarta! Kaj 4 är inringad – containerkajen.']] },
        { p: S.v(-11.6, 0.85, -7.7), name: 'Stöldgods', lines: [['mira', 'Lådor märkta "Kraftverket – egendom". Stöldgods från elnätet.']] },
        { p: S.v(10.5, 1.15, 0), name: 'Laptopen', lines: [['mira', 'Laptopen visar en drönares flygrutt. Den lyfter från hamnen ikväll!']] }
      ]
    };
  }

  // Kronöns ställverk: a transformer hall with a bomb on the back wall. Door side = local -z.
  function buildSubstation(o, rot) {
    const S = makeSet(o[0], o[1], o[2], rot);
    const WALL = '#a7b2bd', DARK = '#3d434d';
    const hw = 11, hd = 8, H = 7;
    S.box(0, 0.1, 0, 22.4, 0.2, 16.4, '#59606b');
    wallX(S, -hd, -hw, hw, H, [[-2, 2, 0, 4.4]], WALL);
    wallX(S, hd, -hw, hw, H, [], WALL);
    wallZ(S, -hw, -hd, hd, H, [[-5, -1, 2.4, 4.6], [1, 5, 2.4, 4.6]], WALL);
    wallZ(S, hw, -hd, hd, H, [[-5, -1, 2.4, 4.6], [1, 5, 2.4, 4.6]], WALL);
    S.box(0, H + 0.2, 0, 22.5, 0.4, 16.5, DARK);
    for (const lx of [-7, 7]) for (const lz of [-3, 2.5]) {
      S.box(lx, 2, lz, 3, 4, 2.4, '#5e6b5a');
      S.box(lx, 3.2, lz - 1.23, 2.6, 0.15, 0.05, '#ff9a3d', { glow: true, noCol: true });
      S.box(lx, 4.4, lz, 0.4, 0.8, 0.4, '#c9a227');
    }
    for (const z of [-4, 0, 4]) S.box(0, H - 0.3, z, 8, 0.12, 0.3, '#e6f4ff', { glow: true, noCol: true });
    S.box(0, 1.6, hd - 0.75, 1.9, 1.2, 0.9, '#2a2d36');                // the bomb
    S.box(0, 2.35, hd - 0.75, 0.25, 0.3, 0.25, '#ff2a3a', { glow: true, noCol: true });
    S.box(0, 2.4, -hd - 0.35, 4.6, 0.25, 0.12, '#ffd23d', { noCol: true });
    S.place(texPlane(512, 128, 5.5, 1.4, signTex('STÄLLVERK K3', '#1d2633', '#ffd23d')), 0, 5.4, -hd - 0.3, Math.PI);
    const screen = makeScreen(256, 128, 1.1, 0.55);
    S.place(screen.mesh, 0, 1.75, hd - 1.22, Math.PI);
    S.finish();
    S.center = S.v(0, 0, 0); S.radius = 15;
    const nodeL = [[-2.4, 1.0], [-1.6, 2.7], [1.6, 2.7], [2.4, 1.0]];
    return {
      set: S, door: S.tf(0, 0.3, -hd - 7), inside: S.tf(0, 0.3, -2), screen,
      nodes: nodeL.map(([x, y]) => ({ p: S.v(x, y, hd - 0.45), yaw: S.yaw }))   // node fronts face local -z (into the hall)
    };
  }

  // Nöjesöns kontrollkiosk: desk with four levers and a screen with the shut-down order. Front = local -z.
  function buildBooth(o, rot) {
    const S = makeSet(o[0], o[1], o[2], rot);
    S.box(0, 0.55, 0, 5, 1.1, 1.4, '#3a3f4c');
    S.box(0, 2.45, 0.95, 5.4, 2.7, 0.3, '#2a2d36');
    S.box(0, 3.95, 0.2, 6, 0.25, 2.8, '#d8322f');
    for (const x of [-2.8, 2.8]) S.box(x, 1.95, -1.0, 0.2, 3.9, 0.2, '#e8e2cf');
    for (let x = -2.6; x <= 2.6; x += 0.65) S.box(x, 3.75, -1.2, 0.18, 0.18, 0.18, x % 1.3 < 0.1 ? '#ffd23d' : '#5ff0c4', { glow: true, noCol: true });
    const screen = makeScreen(512, 160, 4.4, 1.375);
    S.place(screen.mesh, 0, 2.55, 0.78, Math.PI);
    S.finish();
    S.center = S.v(0, 0, 0); S.radius = 8;
    return { set: S, screen, front: S.tf(0, 0.3, -3.5), levers: [-1.8, -0.6, 0.6, 1.8].map(x => ({ p: S.v(x, 1.25, -0.15), yaw: S.yaw })) };
  }

  // three relay masts (world coordinates) with a red beacon each and a service hatch on the base
  function buildRelays(pts) {
    const S = makeSet(0, 0, 0, 0);
    const k = mk(), lights = [];
    for (const p of pts) {
      S.box(p.x, p.y + 0.5, p.z, 2.2, 1.0, 2.2, '#3d424d');
      S.box(p.x, p.y + 6, p.z, 0.7, 10, 0.7, '#5b6170');
      for (let y = 2.5; y < 10; y += 2.5) S.box(p.x, p.y + y, p.z, 1.6, 0.15, 0.15, '#7a8190', { noCol: true });
      S.box(p.x + 0.7, p.y + 9.6, p.z, 0.3, 1.8, 1.8, '#cfd6e2');
      const l = new THREE.Mesh(k.sph, new THREE.MeshBasicMaterial({ color: '#ff2a3a' })); l.scale.setScalar(0.55); l.position.set(p.x, p.y + 11.3, p.z);
      S.meshes.push(l); G.scene.add(l); lights.push(l);
    }
    S.finish();
    S.center.copy(pts[0]); S.radius = 30;
    return { set: S, lights };
  }
  // posts for the observatory cable puzzle (world coordinates)
  function buildPosts(pts, tall) {
    const S = makeSet(0, 0, 0, 0);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], t = tall[i];
      if (t) { S.box(p.x, p.y - 0.75, p.z, 1.0, 1.5, 0.4, '#2f3440'); S.box(p.x, p.y + 0.05, p.z, 1.1, 0.12, 0.5, '#5ff0c4', { glow: true, noCol: true }); }
      else S.box(p.x, p.y - 0.6, p.z, 0.25, 1.2, 0.25, '#5b6170');
    }
    S.finish();
    S.center.copy(pts[0]); S.radius = 25;
    return S;
  }
  function buildPipes(center, pts) {
    const S = makeSet(0, 0, 0, 0);
    for (const p of pts) {
      S.box(p.x, p.y - 0.6, p.z, 0.32, 1.2, 0.32, '#8a6d3b');
      // a pipe run along the ground towards the tank in the middle
      const dx = center.x - p.x, dz = center.z - p.z, L = Math.hypot(dx, dz);
      if (L > 2) {
        const g = new THREE.BoxGeometry(0.3, 0.3, L - 1); g.lookAt(new THREE.Vector3(dx, 0, dz));
        g.translate((p.x + center.x) / 2, p.y - 1.05, (p.z + center.z) / 2); tint(g, '#7a5f33'); S.solid.push(g);
      }
    }
    S.box(center.x, center.y + 0.9, center.z, 2.6, 3.0, 2.6, '#c9452c');
    S.box(center.x, center.y + 2.5, center.z, 1.0, 0.25, 1.0, '#ffd23d', { noCol: true });
    S.finish();
    S.center.copy(center); S.radius = 20;
    return S;
  }

  // ---------- puzzle object meshes (origin = the web target point) ----------
  function switchMesh(kind, color) {
    const k = mk(), g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35 });
    g.userData.mat = mat;
    if (kind === 'lever') {
      part(g, k.box, k.dark, 0, -0.1, 0, 0.32, 0.2, 0.32);
      const arm = new THREE.Group(); arm.rotation.x = -0.7; g.add(arm);
      part(arm, k.cyl, k.metal, 0, 0.35, 0, 0.08, 0.7, 0.08);
      part(arm, k.sph, mat, 0, 0.72, 0, 0.3, 0.3, 0.3);
      g.userData.arm = arm;
    } else if (kind === 'valve') {
      part(g, k.cyl, k.metal, 0, -0.2, 0, 0.22, 0.5, 0.22);
      const wheel = new THREE.Group(); g.add(wheel);
      const t = part(wheel, k.torus, mat, 0, 0.1, 0); t.rotation.x = Math.PI / 2;
      part(wheel, k.box, mat, 0, 0.1, 0, 0.66, 0.06, 0.06); part(wheel, k.box, mat, 0, 0.1, 0, 0.06, 0.06, 0.66);
      g.userData.wheel = wheel;
    } else if (kind === 'node') {
      part(g, k.box, k.dark, 0, 0, 0.05, 0.42, 0.42, 0.12);
      part(g, k.sph, mat, 0, 0, -0.06, 0.24, 0.24, 0.24);
      part(g, k.cyl, mat, 0, -0.45, 0.02, 0.06, 0.6, 0.06);   // the wire
    } else if (kind === 'plug') {
      const r = part(g, k.cyl, k.dark, 0, -0.05, 0, 0.6, 0.35, 0.6); r.rotation.z = Math.PI / 2;
      part(g, k.cyl, mat, 0, 0.25, 0, 0.16, 0.3, 0.16);
    } else if (kind === 'socket') {
      part(g, k.box, k.dark, 0, 0, 0, 0.55, 0.55, 0.2);
      const ring = part(g, k.torus, mat, 0, 0, -0.12, 0.55, 0.55, 0.55);
      g.userData.ring = ring;
    }
    return g;
  }
  function hatchMesh() {
    const k = mk(), g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: '#e37b2a', flatShading: true });
    const door = new THREE.Group(); g.add(door);
    part(door, k.box, mat, 0, 0, 0, 1.0, 0.8, 0.1);
    part(door, k.box, k.metal, 0, 0, -0.1, 0.5, 0.08, 0.12);
    part(door, k.box, k.dark, 0, 0.25, -0.06, 0.8, 0.05, 0.03);
    g.userData.door = door;
    return g;
  }

  // ---------- chase targets: a drone, Järnkråkan in a jet harness, or a getaway van ----------
  let droneObj = null, crowObj = null, vanObj = null;
  function makeFlyer(crow) {
    const g = new THREE.Group();
    const dark = new THREE.MeshLambertMaterial({ color: crow ? '#16181f' : '#30384a', flatShading: true });
    const eye = new THREE.MeshBasicMaterial({ color: '#ff3048' });
    const bladeM = new THREE.MeshBasicMaterial({ color: '#cfd6e2' });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 1.1), dark));
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), eye); e.position.set(0, 0, 0.58); g.add(e);
    const rotors = [];
    for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 1.1), dark);
      arm.position.set(x / 2, 0.08, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.02, 0.09), bladeM); r.position.set(x, 0.2, z); g.add(r); rotors.push(r);
    }
    if (crow) {
      const wingG = new THREE.BoxGeometry(2.4, 0.06, 0.8);
      for (const s of [-1, 1]) { const w = new THREE.Mesh(wingG, dark); w.position.set(s * 1.7, 0.1, -0.1); w.rotation.z = s * 0.25; g.add(w); }
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 6), new THREE.MeshLambertMaterial({ color: '#c9a227', flatShading: true }));
      beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.1, 0.85); g.add(beak);
      g.scale.setScalar(1.5);
    }
    g.userData.rotors = rotors; g.visible = false; G.scene.add(g);
    return g;
  }
  function makeVan() {
    const k = mk(), g = new THREE.Group();
    const paint = k.L('#262a33');
    part(g, k.box, paint, 0, 0.35, -0.3, 2.1, 1.9, 4.4);
    part(g, k.box, paint, 0, 0.0, 2.25, 2.1, 1.2, 0.9);
    part(g, k.box, new THREE.MeshBasicMaterial({ color: '#1a2a40' }), 0, 0.85, 1.95, 1.9, 0.7, 0.3);
    part(g, k.box, k.beak, 0, 0.6, -0.3, 2.14, 0.25, 3.6);   // yellow crow stripe
    part(g, k.box, new THREE.MeshBasicMaterial({ color: '#fff3c8' }), 0, 0.0, 2.71, 1.7, 0.2, 0.05);
    part(g, k.box, new THREE.MeshBasicMaterial({ color: '#ff2a3a' }), 0, 0.1, -2.52, 1.8, 0.2, 0.05);
    const wm = k.L('#121212');
    for (const [x, z] of [[-1.05, -1.7], [1.05, -1.7], [-1.05, 1.9], [1.05, 1.9]]) { const w = part(g, k.cyl, wm, x, -0.55, z, 0.8, 0.3, 0.8); w.rotation.z = Math.PI / 2; }
    g.userData.rotors = []; g.visible = false; G.scene.add(g);
    return g;
  }
  // A closed loop through the region's spots (nearest-neighbour order from the player), lifted above roofs.
  function finishPath(path) {
    const cum = [0];
    for (let i = 0; i < path.length; i++) cum.push(cum[i] + path[i].distanceTo(path[(i + 1) % path.length]));
    return { path, cum, total: Math.max(1, cum[path.length]) };
  }
  function buildPath(H, s) {
    const pts = H.all.map(p => p.slice());
    const pp = G.pBody.position;
    const out = []; let cx = pp.x, cz = pp.z;
    while (pts.length && out.length < (s.n || 7)) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < pts.length; i++) { const d = (pts[i][0] - cx) ** 2 + (pts[i][2] - cz) ** 2; if (d < bd) { bd = d; bi = i; } }
      const p = pts.splice(bi, 1)[0]; out.push(p); cx = p[0]; cz = p[2];
    }
    if (out.length < 3) {   // too few spots: circle around what we have
      const c = out[0] || [pp.x, pp.y, pp.z]; out.length = 0;
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; out.push([c[0] + Math.cos(a) * 70, c[1], c[2] + Math.sin(a) * 70]); }
    }
    const alt = s.alt || 12, path = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 18));
      for (let k = 0; k < n; k++) {
        const f = k / n, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f;
        const y0 = a[1] + (b[1] - a[1]) * f;
        path.push(new THREE.Vector3(x, Math.max(y0, G.groundY(x, z)) + alt, z));
      }
    }
    return finishPath(path);
  }
  // a closed street loop for the van ([x, z] corners, ground level)
  function buildRoute(pts, yOff) {
    const path = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
      for (let k = 0; k < n; k++) {
        const f = k / n, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f;
        path.push(new THREE.Vector3(x, Math.max(0, G.groundY(x, z, 6)) + yOff, z));
      }
    }
    return finishPath(path);
  }

  // ---------- city: the heist tower for the opening ----------
  function findTower() {
    let best = null, bs = Infinity;
    for (let i = 1; i < 7; i++) for (const sg of [-1, 1]) {
      const x = -100 - i * 60, z = sg * 50, h0 = G.groundY(x, z);
      if (h0 < 45 || h0 > 140) continue;
      let ok = true;
      for (const [dx, dz] of [[-14, -14], [14, -14], [-14, 14], [14, 14], [0, -sg * 16]]) if (Math.abs(G.groundY(x + dx, z + dz) - h0) > 0.6) ok = false;
      if (!ok) continue;
      const score = Math.hypot(x + 100, z + 50) + Math.abs(h0 - 90) * 1.5;
      if (score < bs) { bs = score; best = { x, z, top: h0, sg }; }
    }
    if (!best) best = { x: -220, z: 50, top: Math.max(10, G.groundY(-220, 50)), sg: 1 };
    // the roof edge facing the avenue
    let e = 2;
    while (e < 32 && G.groundY(best.x, best.z - best.sg * e) > best.top - 2) e += 0.5;
    const ex = best.x, ez = best.z - best.sg * (e + 1.2);
    const zs = best.sg * 80;
    return {
      ...best,
      roof: [best.x, best.top + 0.3, best.z],
      edge: [ex, best.top - 1.6, ez], edgeYaw: best.sg > 0 ? Math.PI : 0,
      street: [best.x, 0.3, 0],
      route: [[-130, 0], [-430, 0], [-430, zs], [-130, zs]]
    };
  }

  // ---------- missions ----------
  // Line format: [speaker, text] or [speaker, desktopText, vrText]. Step hints: string or [desktop, vr].
  const MISSIONS = [
    { id: 'm1', act: 0, region: 'city', title: 'Rån i skymningen', blurb: 'Kråkorna rånar Myntbankens valv högst upp i Kronohuset. Ta dig dit – nu!',
      build: () => findTower(),
      start: (H, c) => c.site.roof,
      travel: { text: 'Sväng till Kronohuset – rånet pågår!', short: 'Kronohuset', r: 75,
        hint: ['Musknapparna skjuter nät · släpp i botten av svingen · Space hoppar', 'Avtryckarna skjuter nät · släpp i botten av svingen · A hoppar'] },
      intro: [['holm', 'Spindeln? Kommissarie Holm här. Vi har ett rån på gång – högst upp i Kronohuset!'],
        ['mira', 'Hej! Mira här, din nya tekniker. Jag har lagt en ljuspelare på tornet. Sväng dit!'],
        ['mira', 'Håll en musknapp för att skjuta nät och släpp i botten av svingen för extra fart.', 'Tryck in en avtryckare för att skjuta nät och släpp i botten av svingen för extra fart.']],
      steps: [
        { type: 'catch', urgent: true, text: 'Fånga fönsterputsaren!', short: 'Fånga', from: (H, c) => c.site.edge, yaw: (H, c) => c.site.edgeYaw,
          hint: ['Sikta på personen och skjut nät – eller flyg fram till honom', 'Peka på personen och skjut nät – eller flyg fram till honom'],
          lines: [['civ', 'HJÄLP! Kråkorna kapade min lina!'], ['mira', 'Han faller! Sikta på honom och skjut nät!', 'Han faller! Peka på honom och tryck in avtryckaren!']],
          done: [['civ', 'Jag… lever? Tack, Spindeln!'], ['hero', 'Ingen fara. Håll i hatten.']] },
        { type: 'reach', cp: true, text: 'Upp på taket – rånarna är kvar!', short: 'Taket', r: 13, at: (H, c) => c.site.roof,
          hint: ['Spring rakt in i en vägg för att klättra · Shift vevar in nätet', 'Gå rakt in i en vägg för att klättra · grip vevar in nätet'],
          lines: [['mira', 'Spring rakt in i väggen så klättrar du. Eller skjut nät mot taket och håll Shift.', 'Gå rakt in i väggen så klättrar du. Eller skjut nät mot taket och håll in grip.']] },
        { type: 'fight', cp: true, text: 'Stoppa rånarna på taket', short: 'Rånarna', at: (H, c) => c.site.roof, types: ['thug'], count: 3, radius: 8, name: 'Rånarna',
          hint: ['R slå · G undvik · E ryck · X avslutare', 'Slå med nävarna · B undvik · tre nät spinner in en kråka'],
          engage: [['hero', 'God kväll! Ni verkar ha tappat… allt ni just stal.'], ['kraka', 'Det är Spindeln! Ta honom!'],
            ['mira', 'R slår, G undviker. När fokus är fullt trycker du X!', 'Slå med nävarna! B undviker. Tre nät spinner in en kråka.']],
          done: [['kraka', 'Till bilen! Kör, kör!'], ['mira', 'En skåpbil drar iväg nere på avenyn – med bytet!']] },
        { type: 'chase', cp: true, van: true, text: 'Stoppa skåpbilen – tre nätträffar', short: 'Skåpbilen', hits: 3, speed: 14, time: 150,
          route: (H, c) => c.site.route, startAt: (H, c) => c.site.street,
          hint: ['Sikta på bilen och skjut nät · eller landa på taket', 'Peka på bilen och skjut nät · eller landa på taket'],
          lines: [['mira', 'Skjut nät på bilen! Tre träffar så sitter den fast.']],
          done: [['hero', 'Parkering förbjuden. Särskilt för kråkor.'], ['mira', 'Föraren sprang – men han tappade något.']] },
        { type: 'collect', item: 'chip', text: 'Plocka upp det tappade chipet', short: 'Chipet', r: 4, pts: (H, c) => [c.lastPos || H.ground(0)],
          done: [['crow', 'Så det är du som är stadens lilla husdjur. Spindeln. Charmigt.'],
            ['crow', 'Det där chipet tillhör mig. Och snart gör hela staden det också.'],
            ['mira', 'Han har hackat vår kanal! Byter kryptering… nu. Usch, han lät som en kaffebryggare.']] }
      ],
      win: [['holm', 'Rånarna sitter i piketen. Snyggt, Spindeln.'], ['mira', 'Chipet sänder en signal – till ett lager ute på piren. Lager 7. Vi åker!']] },

    { id: 'm2', act: 0, region: 'city', title: 'Lager 7', blurb: 'Kråkorna håller gisslan i ett lager på piren. Smyg in.',
      build() {
        const lot = findLot([[-34, 2.3, 78], [-34, 2.3, 60], [-250, 0.3, 360]], 20, 28);   // rotated: 18 m along x, 26 m along z
        return buildWarehouse(lot, 1);   // door towards the city (west)
      },
      start: (H, c) => c.site.door,
      travel: { text: 'Ta dig till Lager 7 på piren', short: 'Lager 7', r: 12 },
      intro: [['mira', 'Lager 7 ligger ute på piren. Värmekameran visar tre vakter – och två personer som inte rör sig.'],
        ['holm', 'Gisslan. Gå försiktigt, Spindeln. Om de slår larm kan det sluta illa.'],
        ['hero', 'Försiktig är mitt mellannamn. Förnamnet är Spindeln.']],
      steps: [
        { type: 'sneak', cp: true, text: 'Smyg in och ta ut vakterna en och en', short: 'Vakter', alarmTypes: ['thug', 'gunner', 'thug'],
          hint: ['Ta dig in via takfönstret eller ventilen · skjut nät på en vakt som inte ser dig', 'Ta dig in via takfönstret eller ventilen · skjut nät på en vakt som inte ser dig'],
          lines: [['mira', 'Ta dig in via takfönstret, sidofönstret eller ventilen på baksidan. Håll dig ur ficklamporna!'],
            ['mira', 'Skjut nät på en vakt bakifrån så spinner du in honom tyst.']],
          seen: [['mira', 'Han ser dig! Göm dig!']],
          alarm: [['kraka', 'Inkräktare! Alla hit!'], ['mira', 'Larmet gick! Okej, plan B: slå dem.']],
          done: [['mira', 'Vakterna är ute. Gisslan sitter i kontoret.']] },
        { type: 'collect', item: 'person', text: 'Befria gisslan i kontoret', short: 'Gisslan', r: 2.4, hold: 1.2, color: '#9fe0ff', noBeam: true,
          pts: (H, c) => c.site.hostages,
          hint: 'Gå fram till varje person och stanna en stund',
          got: [['civ', 'Äntligen! De sa att Järnkråkan skulle hämta oss i natt.'], ['civ', 'Tack! De pratade om nyckelkoder och en drönare.']] },
        { type: 'scan', text: 'Hitta tre ledtrådar i lagret', short: 'Ledtrådar', range: 13,
          clues: (H, c) => c.site.clues,
          hint: ['Sikta med hårkorset på misstänkta saker en stund', 'Peka på misstänkta saker en stund'],
          lines: [['mira', 'Titta dig omkring. Sikta på allt misstänkt så skannar jag det.', 'Titta dig omkring. Peka på allt misstänkt så skannar jag det.']] }
      ],
      win: [['holm', 'Gisslan är i säkerhet. Bra jobbat.'], ['mira', 'Drönaren med stadens nyckelkoder lyfter från hamnen. Norrut, snabbt!']] },

    { id: 'm3', act: 0, region: 'harbor', title: 'Hamnjakten', blurb: 'En drönare flyr genom hamnen med stadens nyckelkoder.',
      start: H => H.ground(0),
      travel: { text: 'Sväng norrut till hamnen', short: 'Hamnen', r: 30 },
      intro: [['mira', 'Drönaren lyfter från hamnen om en minut. Den bär nyckelkoderna till hela elnätet!'],
        ['holm', 'Når den Järnkråkan har han bakdörren till hela staden.']],
      steps: [
        { type: 'chase', cp: true, text: 'Fånga drönaren – nät eller närkontakt', short: 'Drönaren', time: 110, speed: 16, alt: 12, n: 7,
          hint: ['Sikta på drönaren och skjut nät', 'Peka på drönaren och skjut nät'],
          lines: [['mira', 'Där är den! Träffa den med ett nät eller kom inom tre meter.'], ['crow', 'Spring, lilla spindel. Min drönare har fler hästkrafter än du har hjärnceller.']],
          done: [['hero', 'Hästkrafter, ja. Nätskydd, nej.'], ['mira', 'Den kraschade vid kajen! Minneskortet sitter bakom en lucka.']] },
        { type: 'pull', text: 'Bänd upp drönarens minneslucka', short: 'Luckan', need: 2, at: (H, c) => { const l = c.lastPos || (c.lastPos = H.ground(1)); return [l[0], l[1] + 0.3, l[2]]; },
          hint: ['Skjut nät på luckan och håll kvar · E rycker (eller backa)', 'Skjut nät på luckan, håll kvar och ryck handen bakåt'],
          lines: [['mira', 'Skjut nät på luckan och ryck till. Två gånger ska räcka.', 'Skjut nät på luckan och ryck handen bakåt. Två gånger ska räcka.']] },
        { type: 'collect', item: 'chip', text: 'Ta minneskortet', short: 'Kortet', r: 4, pts: (H, c) => [c.lastPos || H.ground(1)] }
      ],
      win: [['mira', 'Loggarna nämner tre saker: containerkajen, Nöjesön och Kronön. Han planerar något stort.'],
        ['holm', 'Containerkajen? Mina patruller rapporterar rörelse där. Just nu.']],
      fail: [['crow', 'Tack för uppvärmningen. Koderna är mina.']] },

    { id: 'm4', act: 1, region: 'harbor', title: 'Containerkuppen', blurb: 'Kråkorna lastar av stulna servrar vid containerkajen.',
      build(c) {
        const p = vec(c.H.ground(2)), pts = [];
        for (let k = 0; k < 8 && pts.length < 4; k++) {
          const a = k * Math.PI / 2 + (k >= 4 ? Math.PI / 4 : 0), r = 8;
          const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = G.groundY(x, z, p.y + 6);
          if (y > G.W + 0.3 && Math.abs(y - (p.y - 0.3)) < 1.2) pts.push(new THREE.Vector3(x, y + 1.25, z));
        }
        while (pts.length < 4) pts.push(new THREE.Vector3(p.x + pts.length * 2.5 - 4, p.y + 0.95, p.z + 5));
        const center = new THREE.Vector3(p.x, p.y - 0.3, p.z);
        return { valves: pts, pipes: buildPipes(center, pts), set: null };
      },
      start: H => H.ground(2),
      travel: { text: 'Till containerkajen', short: 'Kajen', r: 25 },
      intro: [['holm', 'Kråkorna lastar av stöldgods vid containerkajen. Mina poliser sitter fast bakom en truck.'],
        ['mira', 'Det är serverdiskar från kraftverket. Han bygger ett eget nät – ett skuggnät.'],
        ['hero', 'Skuggnät. Han har verkligen läst manualen för skurkar.']],
      steps: [
        { type: 'fight', cp: true, text: 'Rensa containerkajen', short: 'Kajen', at: H => H.ground(2), types: ['thug', 'gunner', 'thug', 'brute'], count: 5, radius: 12, name: 'Kråkorna',
          engage: [['kraka', 'Skydda lasten! Järnkråkan betalar dubbelt!']],
          done: [['kraka', 'Öppna ventilerna! Om vi inte får lasten ska ingen få den!'], ['mira', 'De har öppnat bränsleventilerna runt tanken! Stäng dem innan något tänder!']] },
        { type: 'switches', kind: 'valve', text: 'Stäng de fyra bränsleventilerna', short: 'Ventiler', time: 60, failText: 'Bränslet fattade eld',
          items: (H, c) => c.site.valves.map(p => ({ p, color: '#d8322f' })),
          hint: ['Skjut nät på varje rött ventilhjul', 'Skjut nät på varje rött ventilhjul'],
          got: [['mira', 'En stängd!'], ['mira', 'Två!'], ['mira', 'Tre – en kvar!'], ['mira', 'Alla stängda. Puh.']] },
        { type: 'collect', item: 'chip', text: 'Säkra de tre serverdiskarna', short: 'Diskar', r: 4.5, pts: H => pickDistinct([H.ground(3), H.ground(5), H.ground(7)], 3),
          got: [['mira', 'En disk! Två kvar.'], ['mira', 'Två! Den sista nu.'], ['mira', 'Alla tre. Snyggt plockat.']] }
      ],
      win: [['crow', 'Ta dem bara. Jag har backup. Jag har alltid backup.'],
        ['mira', 'Han bluffar. Typ till sextio procent. Och – oj. Nöjesön har precis slocknat. Kråkorna har hackat åkattraktionerna!']] },

    { id: 'm5', act: 1, region: 'amusement', title: 'Karusellkaos', blurb: 'Hackade åkattraktioner – besökare sitter fast högt upp.',
      build(c) {
        const g = c.H.ground(1);
        const lot = findLot([g, c.H.ground(2), c.H.ground(0)], 7, 5);
        return buildBooth(lot, 0);
      },
      start: (H, c) => c.site.front,
      travel: { text: 'Till Nöjesöns kontrollkiosk', short: 'Kiosken', r: 14 },
      intro: [['mira', 'Nöjesön! Kråkorna har hackat åkattraktionerna – folk sitter fast högt uppe!'],
        ['holm', 'Brandkårens stegar räcker inte dit. Det är du eller ingen.'],
        ['crow', 'Välkommen till Kråkparken! Entrén kostar… allt du har.']],
      steps: [
        { type: 'switches', kind: 'lever', order: true, cp: true, text: c => `Nödstoppa: dra spakarna i ordningen på skärmen`, short: 'Spakar',
          items: (H, c) => c.site.levers.map((l, i) => ({ p: l.p, yaw: l.yaw, color: [COLS.red, COLS.yellow, COLS.blue, COLS.green][i].hex, key: ['red', 'yellow', 'blue', 'green'][i] })),
          screen: (H, c) => c.site.screen, penalty: 0,
          hint: ['Skjut nät på spakarna i rätt färgordning', 'Skjut nät på spakarna i rätt färgordning'],
          lines: [['mira', 'Kontrollpanelen! Dra spakarna i den ordning skärmen visar så stannar allt.']],
          wrong: [['mira', 'Fel ordning – panelen nollställdes. Kolla skärmen igen!']],
          done: [['mira', 'Attraktionerna står still. Nu kan du plocka ner folk!']] },
        { type: 'collect', item: 'person', text: 'Rädda de fastsittande besökarna', short: 'Besökare', r: 5, hold: 1, time: 160, color: '#9fe0ff', pts: H => H.high(4),
          lines: [['mira', 'Gå fram till varje person och stanna en sekund så de hinner haka fast sig.']],
          got: [['civ', 'Tack! Jag lovar att aldrig åka berg-och-dalbana igen!'], ['civ', 'Spindeln! Kan du ta en selfie… okej, senare!'],
            ['civ', 'Min glass! Strunt samma. Tack!'], ['civ', 'Jag trodde att det där var en del av åkturen.']] },
        { type: 'fight', text: 'Slå ut hackardrönarna', short: 'Drönare', at: H => H.ground(3), types: ['drone', 'drone', 'thug', 'drone'], count: 4, radius: 12, name: 'Hackardrönare',
          engage: [['mira', 'Där är drönarna som hackade attraktionerna. Plocka ner dem!']] }
      ],
      win: [['mira', 'Alla är nere. Och drönarna hade en karta – Kronöns tak är markerade med röda kryss.'],
        ['hero', 'Röda kryss betyder sällan skattkistor.']],
      fail: [['holm', 'Brandkåren fick ta resten med kran. Det tog fyra timmar. Försök igen!']] },

    { id: 'm6', act: 1, region: 'island', title: 'Kronöns tak', blurb: 'Bomber på finanskvarterens tak – och en jättebomb i ställverket.',
      build(c) {
        const H = c.H, r = H.r;
        const cands = [H.ground(6), H.ground(3), H.ground(9), H.ground(1), H.ground(4), H.ground(0)];
        const lot = findLot(cands, 24, 18, r && okP(r.spawn) ? [r.spawn] : null);
        return buildSubstation(lot, 0);
      },
      start: H => H.ground(0),
      travel: { text: 'Västerut till Kronön', short: 'Kronön', r: 40 },
      intro: [['holm', 'Bombhot mot finanskvarteren på Kronön! Laddningar på taken.'],
        ['mira', 'Han vill slå ut transformatorerna så att stan måste köra på reservnätet. Hans nät.']],
      steps: [
        { type: 'collect', item: 'bomb', cp: true, text: 'Desarmera bomberna på taken', short: 'Bomber', r: 5, hold: 1.5, time: 170, color: '#ff5470', pts: H => H.high(2),
          hint: 'Stå kvar vid bomben en och en halv sekund',
          lines: [['mira', 'Stå kvar vid varje bomb en och en halv sekund, så kopplar jag ur den på distans.']],
          got: [['mira', 'Bomb ett: ur spel.'], ['holm', 'Två! Mina bombtekniker applåderar.']] },
        { type: 'reach', text: 'In i ställverket – den stora bomben', short: 'Ställverket', r: 6, at: (H, c) => c.site.inside, time: 120,
          lines: [['mira', 'Vänta… den stora signalen kommer från ställverket på marken. Det är en jättebomb. In dit!']] },
        { type: 'switches', kind: 'node', order: true, flash: true, text: 'Klipp trådarna i ordningen som blinkar på displayen', short: 'Bomben', time: 60, penalty: 8,
          items: (H, c) => c.site.nodes.map((n, i) => ({ p: n.p, yaw: n.yaw, color: [COLS.red, COLS.yellow, COLS.blue, COLS.green][i].hex, key: ['red', 'yellow', 'blue', 'green'][i] })),
          screen: (H, c) => c.site.screen, failText: 'Bomben exploderade',
          hint: ['Se färgerna blinka på displayen · skjut nät på trådarna i samma ordning', 'Se färgerna blinka på displayen · skjut nät på trådarna i samma ordning'],
          lines: [['mira', 'Displayen blinkar en färgsekvens. Klipp trådarna i exakt den ordningen. Fel tråd kostar tid!']],
          wrong: [['mira', 'FEL tråd! Timern hoppade fram. Lugnt nu…']],
          done: [['mira', 'Den är död. Bomben är död! Jag andas igen.']] }
      ],
      win: [['crow', 'Imponerande. Men bomberna var bara en avledning, spindel.'],
        ['mira', 'Avledning?! Han skickar en signal via reläer i vildmarken österut – upp till observatoriet på berget!']],
      fail: [['holm', 'Transformatorn gick… Vi kör på reserv. Hans reserv. Försök igen!']] },

    { id: 'm7', act: 1, region: 'wild', title: 'Reläjakten', blurb: 'Slå ut Järnkråkans tre sändarreläer i vildmarken.',
      build(c) {
        const H = c.H, pts = [vec(H.ground(1)), vec(H.ground(4)), vec(H.roof(0))];
        for (const p of pts) p.y -= 0.3;
        const r = buildRelays(pts);
        return { set: r.set, lights: r.lights, relays: pts };
      },
      start: H => H.ground(1),
      travel: { text: 'Österut till vildmarken', short: 'Vildmarken', r: 35 },
      intro: [['mira', 'Tre sändarreläer i vildmarken förstärker hans signal. Slå ut dem så tappar han farten.'],
        ['hero', 'Natur, frisk luft och fientliga robotar. Min favoritutflykt.']],
      steps: [
        { type: 'fight', cp: true, text: 'Relä 1: besegra vakterna', short: 'Relä 1', at: H => H.ground(1), types: ['drone', 'drone', 'gunner'], count: 3, radius: 10, name: 'Relävakter',
          fbLines: [['mira', 'Reläet är obevakat – bara ta dig dit så kortsluter jag det.']],
          done: [['mira', 'Vakterna är borta – jag kortsluter relä ett.']], after: c => relayOff(c, 0) },
        { type: 'pull', cp: true, text: 'Relä 2: riv upp serviceluckan', short: 'Relä 2', need: 3, yaw: 0, at: (H, c) => { const p = c.site.relays[1]; return [p.x, p.y + 0.6, p.z - 1.16]; },
          hint: ['Skjut nät på luckan och håll kvar · E rycker (eller backa)', 'Skjut nät på luckan, håll kvar och ryck handen bakåt'],
          lines: [['mira', 'Relä två är obevakat men låst. Skjut nät på luckan och riv upp den!']],
          done: [['crow', 'Sluta förstöra mina saker! Vet du vad de där kostade?'], ['hero', 'Inte lika mycket som din tandläkarräkning snart.']], after: c => relayOff(c, 1) },
        { type: 'reach', cp: true, text: 'Relä 3: upp på höjden innan det laddat klart', short: 'Relä 3', r: 9, time: 75, at: (H, c) => { const p = c.site.relays[2]; return [p.x, p.y + 0.3, p.z]; },
          failText: 'Relä 3 hann skicka signalen',
          lines: [['mira', 'Relä tre laddar en sändning! Upp på höjden, fort!']] },
        { type: 'fight', text: 'Relä 3: besegra försvaret', short: 'Relä 3', at: (H, c) => { const p = c.site.relays[2]; return [p.x + 3, p.y + 0.3, p.z + 3]; }, types: ['brute', 'drone', 'drone'], count: 3, radius: 7, name: 'Relävakter',
          done: [['mira', 'Alla tre reläer nere!']], after: c => relayOff(c, 2) }
      ],
      win: [['holm', 'Halva norra stan blev mörk i tio sekunder. Sen kom strömmen tillbaka – från fel håll.'],
        ['mira', 'Han har redan reservnätet. Jag måste in i hans system – via observatoriet på bergstoppen.']] },

    { id: 'm8', act: 2, region: 'summit', title: 'Observatoriet', blurb: 'Koppla om antennen och försvara Miras hack.',
      build(c) {
        const H = c.H;
        const g = [1, 2, 3, 4, 5, 6].map(i => vec(H.ground(i)));
        const plugs = g.slice(0, 3).map(p => new THREE.Vector3(p.x, p.y + 0.9, p.z));
        const socks = g.slice(3, 6).map(p => new THREE.Vector3(p.x, p.y + 1.2, p.z));
        const set = buildPosts(plugs.concat(socks), [0, 0, 0, 1, 1, 1]);
        return { set, plugs, socks };
      },
      start: H => H.ground(0),
      travel: { text: 'Upp till observatoriet på bergstoppen', short: 'Observatoriet', r: 14 },
      intro: [['mira', 'Jag kan hacka mig in från observatoriets antenn. Men först måste strömmen kopplas om.'],
        ['crow', 'Ni bryter er in i MITT observatorium? Kråkor – städa!']],
      steps: [
        { type: 'pairs', cp: true, text: 'Koppla kablarna till uttagen med samma färg', short: 'Kablar',
          plugs: (H, c) => c.site.plugs.map((p, i) => ({ p, key: ['red', 'yellow', 'blue'][i] })),
          socks: (H, c) => c.site.socks.map((p, i) => ({ p, key: ['blue', 'red', 'yellow'][i] })),
          hint: ['Skjut nät på en kabeltrumma, sen på uttaget med samma färg', 'Skjut nät på en kabeltrumma, sen på uttaget med samma färg'],
          lines: [['mira', 'Tre kabeltrummor, tre uttag. Nät på en kabel, sen nät på uttaget med samma färg.']],
          done: [['mira', 'Strömmen flyter. Startar hacket!']] },
        { type: 'defend', text: 'Försvara hacket vid terminalen', short: 'Hack', at: H => H.ground(0), dur: 60, r: 22, types: ['drone', 'drone', 'gunner'], count: 3, every: 18,
          lines: [['mira', 'Hacket är igång. Stanna nära terminalen och håll drönarna borta!']],
          half: [['mira', 'Halvvägs! Hans brandvägg är byggd av ren arrogans.']],
          done: [['mira', 'Inne! Jag ser allt.']] }
      ],
      win: [['mira', 'Hans bas är fästningen på södra ön. Och hans rustning har en svaghet – den överhettas.'],
        ['crow', 'Kom då, spindel. Jag har väntat på en riktig publik.']],
      fail: [['mira', 'Anslutningen bröts! Jag startar om. Stanna närmare den här gången.']] },

    { id: 'm9', act: 2, region: 'fortress', title: 'Stormen mot fästningen', blurb: 'Ta dig över murarna och öppna porten för polisen.',
      start: H => H.high(1)[0],
      travel: { text: 'Söderut till Järnkråkans fästning', short: 'Fästningen', r: 60 },
      intro: [['holm', 'Polisbåtarna är på väg, men kanonerna på murarna håller dem borta.'],
        ['mira', 'Ta dig över murarna, slå ut vakterna och öppna porten.'],
        ['hero', 'Murar, kanoner och en ond kråka. Klassisk tisdag.']],
      steps: [
        { type: 'chain', cp: true, text: 'Ta dig över murarna', short: 'Murarna', r: 9, time: 120, pts: H => H.high(3) },
        { type: 'fight', cp: true, text: 'Besegra murvakterna', short: 'Vakter', at: H => H.ground(1), types: ['brute', 'gunner', 'thug', 'gunner', 'thug'], count: 5, radius: 12, name: 'Murvakter',
          engage: [['kraka', 'Inkräktare på borggården! Larma Järnkråkan!']] },
        { type: 'plate', text: 'Öppna porten: lägg lådan på tryckplattan', short: 'Porten', plate: H => H.ground(6), crate: H => H.ground(2),
          hint: ['Skjut nät på lådan · Shift drar in den · släpp för att kasta', 'Skjut nät på lådan · grip drar in den · släpp avtryckaren för att kasta'],
          lines: [['mira', 'Porten öppnas med en tryckplatta på borggården. Den behöver vikt – släng dit lådan!']],
          done: [['holm', 'Porten är öppen! Mina folk strömmar in.']] }
      ],
      win: [['holm', 'Nu är det bara han kvar.'],
        ['crow', 'Släpp in dem. Släpp in alla. Då får de se när jag släcker staden.']] },

    { id: 'm10', act: 2, region: 'fortress', title: 'Järnkråkan', blurb: 'Slutstriden på fästningens borggård.', boss: true,
      start: H => H.arena(),
      travel: { text: 'Till borggården', short: 'Borggården', r: 16 },
      intro: [['crow', 'Så du kom till slut. Vet du vad en kråka gör med en spindel?'],
        ['hero', 'Bjuder på kaffe och ber om ursäkt?'],
        ['crow', 'Den ÄTER den.'],
        ['mira', 'Hans rustning överhettas när han slåss – fortsätt pressa honom!']],
      steps: [
        { type: 'fight', boss: true, cp: true, text: 'Besegra Järnkråkan', short: 'Järnkråkan', at: H => H.arena(), types: ['boss'], count: 1, radius: 16, trigger: 120, name: 'Järnkråkan',
          engage: [['crow', 'Kråkor! Visa vår gäst hur vi hälsar!']],
          events: [
            { t: 25, lines: [['crow', 'Ni hörde mig. TILL MIG!']], spawn: { types: ['drone', 'drone', 'gunner'], count: 3 } },
            { t: 55, lines: [['mira', 'Rustningen glöder! Nu, Spindeln, nu!']] },
            { t: 85, lines: [['crow', 'Du är envis. Jag hatar envisa.']], spawn: { types: ['drone', 'brute'], count: 2 } }
          ],
          fallback: { type: 'chase', crow: true, hits: 3, speed: 19, alt: 8, n: 8, time: 150, text: 'Fånga Järnkråkan – tre nätträffar', short: 'Järnkråkan',
            lines: [['crow', 'Fånga mig om du kan! Jetpack, spindel. JETPACK!'], ['mira', 'Tre nätträffar så kortsluter hans flygdräkt!']] } }
      ],
      win: [['crow', 'Omöjligt… mitt nät… min stad…'],
        ['holm', 'Järnkråkan är gripen. Elnätet är tillbaka i stadens händer. Tack, Spindeln.'],
        ['mira', 'Du gjorde det! Vi gjorde det! Okej, mest du. Men jag fixade krypteringen.'],
        ['hero', 'Spindelstaden sover tryggt i natt. Och jag ska sova i en vecka.']],
      fail: [['crow', 'Var det allt? Kom tillbaka när du har vuxit upp, spindel.']] }
  ];
  function relayOff(c, i) {
    try { const l = c.site.lights[i]; l.material.color.set('#2a0a0e'); G.particles(l.position, 40, '#ffd36a', 10); } catch (e) {}
  }

  // ---------- save ----------
  let save = { done: 0, next: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && Number.isFinite(s.done) && Number.isFinite(s.next)) save = { done: G.clamp(s.done | 0, 0, MISSIONS.length), next: G.clamp(s.next | 0, 0, MISSIONS.length - 1) };
  } catch (e) { /* private mode: progress lives only this session */ }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  // ---------- DOM (desktop) ----------
  const hudEl = document.getElementById('hud') || document.body;
  const style = document.createElement('style');
  style.textContent = `
  #stObj { position: absolute; top: calc(98px + env(safe-area-inset-top, 0px)); left: max(16px, env(safe-area-inset-left, 0px)); max-width: min(440px, calc(100vw - 32px));
    background: var(--panel, rgba(10,17,32,.82)); border-left: 4px solid #ffc23d; padding: 8px 12px; border-radius: 0 4px 4px 0; display: none; }
  #stObj .t { font-family: var(--mono, monospace); font-size: 11px; letter-spacing: .14em; color: #ffc23d; text-transform: uppercase; }
  #stObj .o { font-family: var(--body, sans-serif); font-weight: 600; font-size: 16px; color: var(--silver, #e9edf4); margin-top: 2px; }
  #stObj .h { font-family: var(--mono, monospace); font-size: 12px; color: #9fe0ff; margin-top: 4px; display: none; }
  #stSub { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(66px + env(safe-area-inset-bottom, 0px)); width: min(760px, calc(100vw - 32px));
    background: rgba(10,17,32,.88); border-radius: 6px; padding: 9px 16px 12px; display: none; border-top: 3px solid var(--c, #fff); box-sizing: border-box; }
  #stSub .n { font-family: var(--display, Impact, sans-serif); font-size: 18px; letter-spacing: .06em; text-transform: uppercase; color: var(--c, #fff); }
  #stSub .x { font-family: var(--body, sans-serif); font-size: 19px; line-height: 1.4; color: var(--silver, #e9edf4); min-height: 1.4em; }
  #stArrow { position: absolute; left: 0; top: 0; display: none; }
  #stArrow .a { position: absolute; left: -16px; top: -16px; filter: drop-shadow(0 2px 2px rgba(0,0,0,.55)); }
  #stArrow .dm { position: absolute; left: -9px; top: -9px; width: 18px; height: 18px; background: #ffc23d; border: 2px solid #0a1120; transform: rotate(45deg); display: none; box-sizing: border-box; }
  #stArrow .d { position: absolute; left: -60px; width: 120px; top: 16px; text-align: center; font: 700 13px var(--mono, monospace); color: #fff; text-shadow: 0 1px 3px #000; }`;
  document.head.appendChild(style);
  const objEl = document.createElement('div'); objEl.id = 'stObj'; objEl.innerHTML = '<div class="t"></div><div class="o"></div><div class="h"></div>';
  const subEl = document.createElement('div'); subEl.id = 'stSub'; subEl.innerHTML = '<div class="n"></div><div class="x"></div>';
  const arrEl = document.createElement('div'); arrEl.id = 'stArrow';
  arrEl.innerHTML = '<svg class="a" viewBox="-16 -16 32 32" width="32" height="32"><path d="M14 0 L-9 -11 L-4 0 L-9 11 Z" fill="#ffc23d" stroke="#0a1120" stroke-width="2.5" stroke-linejoin="round"/></svg><div class="dm"></div><div class="d"></div>';
  hudEl.appendChild(objEl); hudEl.appendChild(subEl); hudEl.appendChild(arrEl);
  const objT = objEl.querySelector('.t'), objO = objEl.querySelector('.o'), objH = objEl.querySelector('.h');
  const subN = subEl.querySelector('.n'), subX = subEl.querySelector('.x');
  const arrSvg = arrEl.querySelector('.a'), arrDm = arrEl.querySelector('.dm'), arrD = arrEl.querySelector('.d');

  // ---------- VR panels (camera-attached; the centre popup sits at y 0.12, these go below it) ----------
  const subP = G.makePanel(1024, 200, 1.1, 0.215);
  subP.mesh.position.set(0, -0.2, -1.5); subP.mesh.rotation.x = -0.13; subP.mesh.visible = false; G.camera.add(subP.mesh);
  const cmpP = G.makePanel(512, 160, 0.36, 0.1125);
  cmpP.mesh.position.set(0, -0.43, -1.4); cmpP.mesh.rotation.x = -0.3; cmpP.mesh.visible = false; G.camera.add(cmpP.mesh);

  // ---------- waypoint markers: tall light beam + floating diamond + ground ring (+ a label over the main one) ----------
  const beamGeo = new THREE.CylinderGeometry(1.3, 1.3, 220, 14, 1, true); beamGeo.translate(0, 50, 0);   // 60 m below to 160 m above
  const diaGeo = new THREE.OctahedronGeometry(1.2, 0); diaGeo.scale(1, 1.7, 1);
  const ringGeo = new THREE.RingGeometry(0.86, 1, 40); ringGeo.rotateX(-Math.PI / 2);
  const markers = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const bm = new THREE.MeshBasicMaterial({ color: WIN_COL, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const dm = new THREE.MeshBasicMaterial({ color: WIN_COL, fog: false });
    const rm = new THREE.MeshBasicMaterial({ color: WIN_COL, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const beam = new THREE.Mesh(beamGeo, bm), dia = new THREE.Mesh(diaGeo, dm), ring = new THREE.Mesh(ringGeo, rm);
    dia.position.y = 3; ring.position.y = 0.15;
    g.add(beam, dia, ring); g.visible = false; G.scene.add(g);
    markers.push({ g, beam, dia, ring, bm, dm, rm, dim: false, small: false, wide: 1 });
  }
  // world-space label over marker 0: what and how far (readable in VR, redrawn only when the text changes)
  const lblC = document.createElement('canvas'); lblC.width = 512; lblC.height = 128;
  const lblG = lblC.getContext('2d'), lblTex = new THREE.CanvasTexture(lblC); lblTex.colorSpace = THREE.SRGBColorSpace;
  const lbl = new THREE.Sprite(new THREE.SpriteMaterial({ map: lblTex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
  lbl.renderOrder = 999; lbl.visible = false; G.scene.add(lbl);
  let lblKey = '', lblText = '', lblT = 0;
  function drawLabel(a, b) {
    lblG.clearRect(0, 0, 512, 128);
    lblG.fillStyle = 'rgba(10,17,32,0.78)';
    if (lblG.roundRect) { lblG.beginPath(); lblG.roundRect(16, 8, 480, 112, 18); lblG.fill(); } else lblG.fillRect(16, 8, 480, 112);
    lblG.textAlign = 'center'; lblG.fillStyle = WIN_COL; lblG.font = '400 48px Anton, Impact, sans-serif';
    let t = a.toUpperCase(); while (t.length > 4 && lblG.measureText(t).width > 450) t = t.slice(0, -1);
    lblG.fillText(t, 256, 60);
    lblG.fillStyle = '#e9edf4'; lblG.font = '700 34px "JetBrains Mono", monospace'; lblG.fillText(b, 256, 104);
    lblTex.needsUpdate = true;
  }
  function showMarker(i, p, color, r, dim, small) {
    const m = markers[i]; if (!m) return;
    m.g.position.copy(p); m.bm.color.set(color); m.dm.color.set(color); m.rm.color.set(color);
    m.ring.scale.setScalar(Math.max(small ? 0.8 : 2, (r || 6) * 0.8)); m.dim = !!dim; m.small = !!small; m.beam.visible = !small;
    m.g.visible = true; m.hideNear = 0; m.dia.visible = m.ring.visible = true;
  }
  function hideMarker(i) { if (markers[i]) markers[i].g.visible = false; }
  function hideMarkers() { for (const m of markers) m.g.visible = false; lbl.visible = false; }
  function animMarkers(t, dt) {
    const pp = G.pBody.position;
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i]; if (!m.g.visible) continue;
      m.dia.rotation.y = t * 1.8;
      m.dia.position.y = (m.small ? 1.4 : 3) + Math.sin(t * 2.4 + i) * (m.small ? 0.15 : 0.5);
      const d = m.g.position.distanceTo(pp);
      if (m.hideNear) m.dia.visible = m.ring.visible = d > m.hideNear;   // puzzle markers get out of the way up close
      m.dia.scale.setScalar(m.small ? 0.35 : G.clamp(d / 45, 1, 7) * (m.dim ? 0.6 : 1));   // stays readable from far away
      if (!m.small) { const bw = G.clamp(d / 70, 1, 8) * (m.dim ? 0.6 : 1); m.beam.scale.set(bw, 1, bw); }
      m.bm.opacity = (m.dim ? 0.07 : 0.2) + 0.06 * Math.sin(t * 3 + i);
    }
    // the label follows marker 0 while it is a "go there" marker and you are not already there
    const m0 = markers[0];
    const show = !!(m0.g.visible && !m0.small && lblText && G.playing);
    if (!show) { lbl.visible = false; return; }
    const d = m0.g.position.distanceTo(pp);
    if (d < 18) { lbl.visible = false; return; }
    lbl.visible = true;
    const s = G.clamp(d * 0.13, 3, 220);   // roughly constant size on screen
    lbl.scale.set(s, s / 4, 1);
    lbl.position.set(m0.g.position.x, m0.g.position.y + 3 + m0.dia.scale.y * 3.2 + s * 0.2, m0.g.position.z);
    lblT -= dt;
    if (lblT > 0) return; lblT = 0.25;
    const ds = d > 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 5) * 5} m`;
    const key = lblText + '|' + ds;
    if (key !== lblKey) { lblKey = key; drawLabel(lblText, ds); }
  }

  // ---------- navigation target (shared by desktop arrow, VR compass, label and status) ----------
  const navP = new THREE.Vector3();
  let navOn = false;
  function nav(p) { navP.copy(p); navOn = true; }
  const navDist = () => navP.distanceTo(G.pBody.position);
  function distW(p) {   // vertical counts less: reaching a roof marker from a bit above/below is fine
    const q = G.pBody.position;
    return Math.hypot(p.x - q.x, (p.y - q.y) * 0.6, p.z - q.z);
  }
  const near = (p, r) => distW(p) < r;
  const secs = (s, st) => s.time ? ` · ${Math.max(0, Math.ceil(s.time - st.t - (st.pen || 0)))} s` : '';
  const timeUp = (s, st) => s.time && st.t + (st.pen || 0) > s.time;
  function eyePos(out) { return G.camera.getWorldPosition(out); }

  // ---------- objective types ----------
  const TYPES = {
    reach: {
      start(cur, st, s) {
        st.p = vec(s.at(cur.H, cur)); st.r = s.r || 7;
        showMarker(0, st.p, s.color || WIN_COL, Math.min(st.r, 14), false, !!s.small); nav(st.p);
      },
      update(cur, st, s) {
        nav(st.p);
        if (near(st.p, st.r)) { G.particles(st.p, 40, s.color || '#ffd36a', 10); return true; }
        if (timeUp(s, st)) return s.failText || 'Tiden tog slut';
      },
      status(cur, st, s) { return `${s.short} · ${Math.round(navDist())} m${secs(s, st)}`; }
    },
    chain: {
      start(cur, st, s) {
        st.pts = s.pts(cur.H, cur).map(vec); st.i = 0; st.r = s.r || 8;
        this.show(st, s);
      },
      show(st, s) {
        hideMarker(0); hideMarker(1);
        if (st.pts[st.i]) { showMarker(0, st.pts[st.i], s.color || WIN_COL, st.r); nav(st.pts[st.i]); }
        if (st.pts[st.i + 1]) showMarker(1, st.pts[st.i + 1], s.color || WIN_COL, st.r, true);
      },
      update(cur, st, s) {
        const p = st.pts[st.i]; if (!p) return true;
        nav(p);
        if (near(p, st.r)) {
          G.particles(p, 40, '#ffd36a', 12); beep('ding');
          st.i++;
          if (st.i >= st.pts.length) return true;
          G.popup(`${st.i}/${st.pts.length}`, s.short, s.color || WIN_COL);
          this.show(st, s);
        }
        if (timeUp(s, st)) return s.failText || 'Tiden tog slut';
      },
      status(cur, st, s) { return `${s.short} ${st.i}/${st.pts.length} · ${Math.round(navDist())} m${secs(s, st)}`; }
    },
    fight: {
      start(cur, st, s) {
        st.p = vec(s.at(cur.H, cur)); st.enc = null; st.et = 0; st.ev = [];
        st.fb = !combatOK();
        showMarker(0, st.p, s.boss ? '#ff3048' : '#ff5470', s.radius || 10);
        nav(st.p);
        if (st.fb) say(s.fbLines || FB_LINES);
      },
      update(cur, st, s, dt) {
        nav(st.p);
        if (st.fb) return near(st.p, 12) ? true : undefined;
        if (!st.enc) {
          // spawn when the player is close, so combat's own distance sleeping doesn't freeze the gang
          if (Math.hypot(st.p.x - G.pBody.position.x, st.p.z - G.pBody.position.z) > (s.trigger || 90)) return;
          st.enc = spawnEnc({ x: st.p.x, y: st.p.y - 0.3, z: st.p.z, radius: s.radius || 10, count: s.count || 4, types: s.types || ['thug'], name: s.name || 'Kråkorna' });
          if (!st.enc) { if (s.fallback) return { switchTo: s.fallback }; st.fb = true; say(FB_LINES); return; }
          cur.encs.push(st.enc); st.et = 0;
          say(s.engage);
          markers[0].dim = true;
          if (s.boss) { cur.boss = true; G.music?.setState?.('boss'); }
          return;
        }
        st.et += dt;
        if (s.events) for (let i = 0; i < s.events.length; i++) {
          const ev = s.events[i];
          if (st.ev[i] || st.et < ev.t) continue;
          st.ev[i] = true; say(ev.lines);
          if (ev.spawn) {
            const a = Math.random() * TAU;
            const e = spawnEnc({ x: st.p.x + Math.cos(a) * 10, y: st.p.y - 0.3, z: st.p.z + Math.sin(a) * 10, radius: 10, count: ev.spawn.count || 3, types: ev.spawn.types || ['drone'], name: 'Förstärkning' });
            if (e) cur.encs.push(e);
          }
        }
        if (st.et > 1 && clearedOf(st.enc)) { G.particles(st.p, 60, '#ffd36a', 12); return true; }
      },
      status(cur, st, s) {
        if (st.fb || !st.enc) return `${s.short} · ${Math.round(navDist())} m`;
        return `${s.short} · ${aliveOf(st.enc)} kvar`;
      }
    },
    chase: {
      start(cur, st, s) {
        if (s.route) {
          Object.assign(st, buildRoute(s.route(cur.H, cur), 0.95));
          const sp = s.startAt ? vec(s.startAt(cur.H, cur)) : G.pBody.position;
          let k0 = 0, bd = Infinity;
          for (let i = 0; i < st.path.length; i++) { const d = (st.path[i].x - sp.x) ** 2 + (st.path[i].z - sp.z) ** 2; if (d < bd) { bd = d; k0 = i; } }
          st.k0 = k0;
        } else {
          Object.assign(st, buildPath(cur.H, s));
          st.k0 = Math.min(2, st.path.length - 1);   // start a little ahead of the player
        }
        const k0 = st.k0;
        st.d = st.cum[k0]; st.seg = k0; st.need = s.hits || 1; st.hits = 0; st.stun = 0; st.far = 0; st.jink = 0; st.jx = 0; st.hitCD = 0;
        st.obj = s.van ? (vanObj || (vanObj = makeVan())) : s.crow ? (crowObj || (crowObj = makeFlyer(true))) : (droneObj || (droneObj = makeFlyer(false)));
        st.obj.rotation.set(0, 0, 0);
        st.pos = st.path[k0].clone(); st.obj.position.copy(st.pos); st.obj.visible = true;
        st.r = s.r || (s.van ? 3.6 : 3);
        showMarker(0, st.pos, '#ff4d6a', 1.5, false, true);
        nav(st.pos);
        if (s.crow) { cur.boss = true; G.music?.setState?.('boss'); }
      },
      hit(st, s) {
        if (st.hitCD > 0) return;
        st.hits++; st.hitCD = 1.4;
        G.particles(st.pos, 50, '#f3f6fb', 10); G.sfx?.attach?.();
        if (st.hits < st.need) { st.stun = 1.3; G.popup(`Träff ${st.hits}/${st.need}`, s.short, '#ff4d6a'); }
      },
      update(cur, st, s, dt) {
        const pp = G.pBody.position;
        const dist = st.pos.distanceTo(pp);
        st.hitCD -= dt;
        let v = s.speed || 16;
        if (st.stun > 0) { st.stun -= dt; v *= 0.15; }
        else if (dist > 90) v *= 0.25;   // rubber band: waits for you, bolts when you get close
        else if (dist > 50) v *= 0.6;
        else if (dist < 12) v *= 1.35;
        const n = st.path.length;
        st.d = (st.d + v * dt) % st.total;
        if (st.d < st.cum[st.seg]) st.seg = 0;
        while (st.seg < n - 1 && st.cum[st.seg + 1] <= st.d) st.seg++;
        const a = st.path[st.seg], b = st.path[(st.seg + 1) % n];
        const f = (st.d - st.cum[st.seg]) / Math.max(0.001, st.cum[st.seg + 1] - st.cum[st.seg]);
        tmpA.lerpVectors(a, b, f);
        tmpB.subVectors(b, a); tmpB.y = 0; if (tmpB.lengthSq() < 1e-6) tmpB.set(1, 0, 0); tmpB.normalize();
        // evasion: a lazy weave, plus hard sideways jinks when you are close (the van only changes lanes)
        st.jink -= dt;
        const jm = s.van ? 0.4 : 1;
        if (dist < 16 && st.jink <= 0) { st.jink = 0.7; st.jx = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4) * jm; }
        if (dist >= 16) st.jx *= Math.max(0, 1 - dt * 1.5);
        const side = Math.sin(st.t * 1.7) * 3 * jm + st.jx;
        tmpA.x += -tmpB.z * side; tmpA.z += tmpB.x * side;
        if (!s.van) tmpA.y += Math.sin(st.t * 2.6) * 2;
        st.pos.lerp(tmpA, 1 - Math.exp(-dt * 5));
        st.obj.position.copy(st.pos);
        tmpC.copy(st.pos).addScaledVector(tmpB, 5); if (s.van) tmpC.y = st.pos.y;
        st.obj.lookAt(tmpC);
        markers[0].g.position.set(st.pos.x, st.pos.y + (s.van ? 1.2 : 0.6), st.pos.z);
        const rot = st.obj.userData.rotors; for (let i = 0; i < rot.length; i++) rot[i].rotation.y += dt * 40;
        nav(st.pos);
        if (dist < st.r + 0.5) this.hit(st, s);
        if (st.hits >= st.need) {
          G.particles(st.pos, 80, '#ffd36a', 14);
          // where the target ends up: the van stops on the street, a drone crashes onto the nearest quay
          if (s.van) {
            const gy = Math.max(0, G.groundY(st.pos.x, st.pos.z, st.pos.y + 3));
            st.obj.position.set(st.pos.x, gy + 0.95, st.pos.z); st.obj.rotation.z = 0.06;
            tmpC.set(-tmpB.z, 0, tmpB.x);
            cur.lastPos = [st.pos.x + tmpC.x * 2.8, gy + 0.3, st.pos.z + tmpC.z * 2.8];
            st.keep = true;
          } else if (!s.crow) {
            const g = cur.H.nearestGround(st.pos);
            cur.lastPos = g;
            st.obj.position.set(g[0], g[1] + 0.05, g[2]); st.obj.rotation.set(0.35, st.obj.rotation.y, 0.25);
            G.particles(st.obj.position, 50, '#9ba7be', 6, 1);
            st.keep = true;
          } else st.obj.visible = false;
          if (st.keep) cur.keepObj = st.obj;
          return true;
        }
        if (dist > 320) { st.far += dt; if (st.far > 8) return this.lost(s); } else st.far = 0;
        if (timeUp(s, st)) return this.lost(s);
      },
      lost(s) { return s.crow ? 'Järnkråkan flög sin väg' : s.van ? 'Skåpbilen kom undan' : 'Drönaren kom undan'; },
      end(cur, st) { if (st.obj && !st.keep) st.obj.visible = false; },
      status(cur, st, s) {
        const left = Math.max(0, Math.ceil((s.time || 0) - st.t));
        return st.need > 1 ? `Träffar ${st.hits}/${st.need} · ${Math.round(navDist())} m · ${left} s` : `${s.short} · ${Math.round(navDist())} m · ${left} s`;
      }
    },
    defend: {
      start(cur, st, s) {
        st.p = vec(s.at(cur.H, cur)); st.r = s.r || 22; st.prog = 0; st.hp = 100; st.wave = 3; st.out = 0; st.half = false; st.encs = []; st.inside = true;
        showMarker(0, st.p, '#5ff0c4', st.r); nav(st.p);
      },
      update(cur, st, s, dt) {
        nav(st.p);
        st.inside = near(st.p, st.r);
        if (st.inside) { st.prog += dt; st.out = 0; }
        else { st.out += dt; if (st.out > (s.leave || 12)) return 'Du lämnade terminalen för länge'; }
        if (combatOK()) {
          st.wave -= dt;
          if (st.wave <= 0 && st.prog < s.dur - 8) {
            st.wave = s.every || 18;
            const a = Math.random() * TAU;
            const e = spawnEnc({ x: st.p.x + Math.cos(a) * 14, y: st.p.y - 0.3, z: st.p.z + Math.sin(a) * 14, radius: 8, count: s.count || 3, types: s.types || ['drone'], name: 'Kråkdrönare' });
            if (e) { st.encs.push(e); cur.encs.push(e); }
          }
          let alive = 0; for (const e of st.encs) alive += aliveOf(e);
          if (alive > 0) { st.hp -= Math.min(alive, 4) * (s.dps || 0.9) * dt; if (st.hp <= 0) return 'Drönarna slog ut terminalen'; }
        }
        if (!st.half && st.prog >= s.dur / 2) { st.half = true; say(s.half); }
        if (st.prog >= s.dur) return true;
      },
      status(cur, st, s) {
        if (!st.inside) return `Tillbaka! ${Math.round(navDist())} m · ${Math.max(0, Math.ceil((s.leave || 12) - st.out))} s`;
        return `${s.short} ${Math.floor(st.prog / s.dur * 100)}% · skydd ${Math.max(0, Math.ceil(st.hp))}%`;
      }
    },
    collect: {
      start(cur, st, s) {
        const list = s.pts(cur.H, cur);
        st.items = pickDistinct(list, Math.min(6, s.n || list.length)).map((p, i) => {
          const v = vec(p); showMarker(i, v, s.color || WIN_COL, s.r || 5, false, !!s.noBeam || s.r < 3);
          return { p: v, hold: 0, done: false, mesh: s.item ? makeItem(s.item, v, i) : null };
        });
        st.got = 0; st.r = s.r || 5; st.holding = 0;
        if (st.items[0]) nav(st.items[0].p);
      },
      update(cur, st, s, dt) {
        let best = null, bd = Infinity; st.holding = 0;
        const need = s.hold || 0;
        for (let i = 0; i < st.items.length; i++) {
          const it = st.items[i]; if (it.done) continue;
          const d = distW(it.p);
          if (d < st.r) {
            it.hold += dt; st.holding = need > 0 ? Math.min(1, it.hold / need) : 1;
            if (it.hold >= need) {
              it.done = true; st.got++; hideMarker(i);
              if (it.mesh) { G.scene.remove(it.mesh); it.mesh = null; }
              G.particles(it.p, 40, s.color || '#ffd36a', 9); beep('ding'); G.audio?.pickup?.();
              if (s.got && s.got[st.got - 1]) say([s.got[st.got - 1]]);
              continue;
            }
          } else it.hold = Math.max(0, it.hold - dt);
          if (d < bd) { bd = d; best = it; }
        }
        if (best) nav(best.p);
        animItems(st.items, G.time);
        if (st.got >= st.items.length) return true;
        if (timeUp(s, st)) return s.failText || 'Tiden tog slut';
      },
      end(cur, st) { for (const it of st.items || []) if (it.mesh) { G.scene.remove(it.mesh); it.mesh = null; } },
      status(cur, st, s) {
        const extra = st.holding > 0 && st.holding < 1 ? ` · håll ${Math.floor(st.holding * 100)}%` : ` · ${Math.round(navDist())} m`;
        return `${s.short} ${st.got}/${st.items.length}${extra}${secs(s, st)}`;
      }
    },

    // a civilian falls from a roof edge: web them (or fly into them) before they hit the ground
    catch: {
      start(cur, st, s) {
        const a = s.from(cur.H, cur);
        st.p = vec(a); st.v = 0; st.pre = 2.2; st.caught = false;
        st.ground = Math.max(G.W, G.groundY(a[0], a[2], a[1] - 0.5));
        const root = new THREE.Group(), pm = personMesh(1); pm.position.y = -0.9; root.add(pm);
        st.arms = pm.userData.arms;
        st.tgt = addTarget(root, st.p, 1.3, () => { st.caught = true; }, { keep: true, yaw: s.yaw ? s.yaw(cur.H, cur) : 0 });
        // the broken window cleaner's platform, hanging from one cable
        const k = mk(), gon = new THREE.Group();
        part(gon, k.box, k.metal, 0, 0, 0, 3.2, 0.15, 0.9); part(gon, k.box, k.beak, 0, 0.5, 0.42, 3.2, 0.06, 0.06);
        part(gon, k.cyl, k.dark, -1.5, 1.6, 0, 0.03, 3.2, 0.03);
        gon.position.set(a[0], a[1] + 0.2, a[2]); gon.rotation.y = s.yaw ? s.yaw(cur.H, cur) : 0; gon.rotation.z = 0.45;
        G.scene.add(gon); cur.junk.push(gon);
        showMarker(0, st.p, '#9fe0ff', 2, false, true);
        nav(st.p);
      },
      update(cur, st, s, dt) {
        const pp = G.pBody.position, t = G.time;
        if (!st.caught && st.p.distanceTo(tmpA.set(pp.x, pp.y + 0.5, pp.z)) < 2.6) st.caught = true;
        if (st.caught) {
          freeTarget(st.tgt, true);
          G.particles(st.p, 60, '#f3f6fb', 10); beep('ding');
          G.popup('Fångad!', 'Snyggt nät', '#9fe0ff');
          G.addTrick?.('Räddning i luften', 500);
          // lower him gently to the street on a web line (cleaned up with the mission)
          const root = st.tgt.mesh, gy = st.ground, arms = st.arms;
          root.quaternion.identity();
          const line = new THREE.Mesh(mk().cableG, mk().white); line.scale.set(0.6, 1, 0.6); line.position.copy(st.p); G.scene.add(line);
          const top = st.p.clone();
          cur.bg.push(dt2 => {
            if (root.position.y > gy + 0.9) root.position.y = Math.max(gy + 0.9, root.position.y - dt2 * 7);
            line.position.copy(root.position); line.scale.y = Math.max(0.01, top.y - root.position.y);
            if (arms) { arms[0].rotation.z = -2.6 + Math.sin(G.time * 7) * 0.4; arms[1].rotation.z = 2.6 + Math.sin(G.time * 7 + 1) * 0.4; }
            return root.position.y > gy + 0.9;
          });
          cur.junk.push(root, line);
          st.tgt = null;
          return true;
        }
        // hang and flail, then fall (slowed: terminal speed 8 m/s so a newcomer can make it)
        if (st.pre > 0) {
          st.pre -= dt;
          st.arms[0].rotation.z = -2.4 + Math.sin(t * 12) * 0.5; st.arms[1].rotation.z = 2.4 + Math.sin(t * 12 + 2) * 0.5;
        } else {
          st.v = Math.min(s.vmax || 8, st.v + 9.8 * dt);
          st.p.y -= st.v * dt;
          st.arms[0].rotation.z = -2 + Math.sin(t * 16) * 0.9; st.arms[1].rotation.z = 2 + Math.sin(t * 16 + 1) * 0.9;
          if (!st.warned && st.p.y - st.ground < 25) { st.warned = true; say([['mira', 'Snabbt! Han är nästan nere!']]); }
        }
        moveTarget(st.tgt, st.p.x, st.p.y, st.p.z, null);
        st.tgt.mesh.rotation.x = st.pre > 0 ? 0 : Math.sin(t * 3) * 0.4;
        markers[0].g.position.copy(st.p);
        nav(st.p);
        if (st.p.y <= st.ground + 1.0) return s.failText || 'Han föll till marken';
      },
      end(cur, st) { if (st.tgt) { freeTarget(st.tgt); st.tgt = null; } },
      status(cur, st, s) { return `${s.short} · ${Math.round(navDist())} m · ${Math.max(0, Math.round(st.p.y - st.ground))} m kvar`; }
    },

    // patrolling guards with flashlights: web one that isn't alerted for a silent takedown; get seen and it's a brawl
    sneak: {
      start(cur, st, s) {
        const k = mk();
        st.sus = 0; st.alarm = false; st.enc = null; st.seenSaid = false; st.down = 0;
        st.coneMat = k.coneMat.clone();
        st.guards = cur.site.guards.map((ab, i) => {
          const root = new THREE.Group(), pm = personMesh(i, true); pm.position.y = -1.0; root.add(pm);
          const cone = new THREE.Mesh(k.coneLight, st.coneMat); cone.position.set(0, 0.55, 0.2); cone.rotation.x = 0.12; root.add(cone);
          const coc = new THREE.Mesh(k.sph, k.white); coc.scale.set(0.75, 1.7, 0.75); coc.position.y = -0.2; coc.visible = false; root.add(coc);
          const g = { a: ab[0], b: ab[1], f: i * 0.37 % 1, dir: 1, wait: 0, yaw: 0, look: 0, down: false, root, pm, cone, coc, tgt: null, pos: new THREE.Vector3() };
          g.len = Math.max(0.5, g.a.distanceTo(g.b));
          g.pos.lerpVectors(g.a, g.b, g.f);
          g.tgt = addTarget(root, tmpA.copy(g.pos).setY(g.pos.y + 1.0), 0.8, () => this.takedown(cur, st, s, g));
          return g;
        });
        st.p = vec(cur.site.inside);
        showMarker(0, st.p, '#ff5470', 3, true, true);
        nav(st.p);
      },
      takedown(cur, st, s, g) {
        if (g.down || st.alarm) return;
        g.down = true; st.down++;
        freeTarget(g.tgt, true); g.tgt = null;
        g.cone.visible = false; g.coc.visible = true;
        g.root.position.set(g.pos.x, g.pos.y + 0.35, g.pos.z); g.root.rotation.set(-Math.PI / 2, g.yaw, 0, 'YXZ');
        cur.junk.push(g.root);
        G.particles(g.root.position, 30, '#f3f6fb', 6); G.audio?.enemyDown?.(); beep('click');
        G.popup('Tyst nedtagning', `${st.down}/${st.guards.length}`, '#cfe9ff');
        G.addTrick?.('Tyst nedtagning', 300);
        st.sus = Math.max(0, st.sus - 0.3);
      },
      raise(cur, st, s) {
        st.alarm = true; beep('alarm');
        say(s.alarm);
        G.music?.setState?.('combat');
        const left = st.guards.filter(g => !g.down);
        for (const g of left) { freeTarget(g.tgt); g.tgt = null; G.particles(g.pos, 15, '#ff5a3a', 3); }
        if (combatOK()) {
          const h = vec(cur.site.hall);
          st.enc = spawnEnc({ x: h.x, y: h.y, z: h.z, radius: 5, count: left.length + 1, types: s.alarmTypes || ['thug'], name: 'Lagervakter' });
          if (st.enc) cur.encs.push(st.enc);
        }
        showMarker(0, vec(cur.site.hall), '#ff3048', 4, true, true);
      },
      update(cur, st, s, dt) {
        const pp = G.pBody.position;
        if (st.alarm) {
          if (!st.enc || clearedOf(st.enc)) return true;
          nav(markers[0].g.position);
          return;
        }
        let seen = 0;
        for (const g of st.guards) {
          if (g.down) continue;
          // patrol: walk a → b, pause and look around, walk back
          if (g.wait > 0) {
            g.wait -= dt; g.look += dt;
            g.yaw = g.baseYaw + Math.sin(g.look * 1.6) * 0.9;
          } else {
            g.f += g.dir * dt * 1.3 / g.len;
            if (g.f >= 1 || g.f <= 0) { g.f = G.clamp(g.f, 0, 1); g.dir = -g.dir; g.wait = 1.8; g.look = 0; }
            tmpB.subVectors(g.b, g.a).multiplyScalar(g.dir);
            g.yaw = Math.atan2(tmpB.x, tmpB.z); g.baseYaw = g.yaw;
          }
          if (g.baseYaw == null) g.baseYaw = g.yaw;
          g.pos.lerpVectors(g.a, g.b, g.f);
          const sw = g.wait > 0 ? 0 : Math.sin(G.time * 7 + g.len) * 0.5;
          g.pm.userData.arms[0].rotation.x = sw; g.pm.userData.arms[1].rotation.x = -sw;
          moveTarget(g.tgt, g.pos.x, g.pos.y + 1.0, g.pos.z, g.yaw);
          // vision: 12 m, ±37°, same floor (clinging to the ceiling keeps you hidden), clear line of sight
          tmpC.set(pp.x - g.pos.x, pp.y - (g.pos.y + 1.6), pp.z - g.pos.z);
          const d = tmpC.length();
          if (d > 12 || Math.abs(tmpC.y) > 2.6) continue;
          const hx = Math.sin(g.yaw), hz = Math.cos(g.yaw), hl = Math.hypot(tmpC.x, tmpC.z) || 1;
          if ((tmpC.x * hx + tmpC.z * hz) / hl < 0.8) continue;
          tmpD.set(g.pos.x, g.pos.y + 1.6, g.pos.z); tmpC.multiplyScalar(1 / Math.max(d, 0.01));
          if (G.castStatic(tmpD, tmpC, Math.max(0.1, d - 0.6))) continue;
          seen = Math.max(seen, d < 5 ? 2.4 : 1.1);
        }
        st.sus = G.clamp(st.sus + (seen ? seen * dt : -0.35 * dt), 0, 1);
        st.coneMat.color.setRGB(1, 0.95 - st.sus * 0.75, 0.7 - st.sus * 0.6);
        st.coneMat.opacity = 0.1 + st.sus * 0.12;
        if (seen && !st.seenSaid) { st.seenSaid = true; say(s.seen); G.audio?.spiderSense?.(); }
        if (st.sus >= 1) { this.raise(cur, st, s); return; }
        if (st.down >= st.guards.length) { G.music?.setState?.('explore'); return true; }
        // guide: to the hall from outside, then to the nearest standing guard
        let best = null, bd = Infinity;
        for (const g of st.guards) if (!g.down) { const dd = g.pos.distanceToSquared(pp); if (dd < bd) { bd = dd; best = g; } }
        const inside = distW(st.p) < 14;
        if (inside && best) { tmpE.set(best.pos.x, best.pos.y + 1, best.pos.z); nav(tmpE); markers[0].g.position.copy(tmpE); }
        else nav(st.p);
      },
      end(cur, st) { for (const g of st.guards || []) if (g.tgt) { freeTarget(g.tgt); g.tgt = null; } },
      status(cur, st, s) {
        if (st.alarm) return `LARM! · ${st.enc ? aliveOf(st.enc) : 0} kvar`;
        const det = st.sus > 0.04 ? ` · upptäckt ${Math.floor(st.sus * 100)}%` : ' · oupptäckt';
        return `${s.short} ${st.down}/${st.guards.length}${det}`;
      }
    },

    // look at (aim the crosshair / point a hand at) clues for a moment to scan them
    scan: {
      start(cur, st, s) {
        st.clues = s.clues(cur.H, cur).map((c, i) => {
          showMarker(i, c.p, '#9fe0ff', 0.9, true, true);
          return { p: c.p.clone(), name: c.name, lines: c.lines, t: 0, done: false, los: false, losT: 0 };
        });
        st.found = 0; st.act = null; st.eye = new THREE.Vector3();
        if (st.clues[0]) nav(st.clues[0].p);
      },
      update(cur, st, s, dt) {
        const eye = eyePos(st.eye), range = s.range || 12;
        const dirs = st.dirs || (st.dirs = []);   // VR: either hand or the head; desktop: the crosshair
        dirs.length = 0; dirs.push(G.camDir());
        if (G.inXR) dirs.push(G.hands.left.aimD, G.hands.right.aimD);
        let cand = null, cd = Infinity;
        for (const c of st.clues) {
          if (c.done) continue;
          tmpC.subVectors(c.p, eye); const d = tmpC.length();
          if (d > range || d < 0.05) continue;
          const tol = Math.max(0.1, Math.atan(0.85 / d));
          for (const dir of dirs) if (dir && dir.angleTo(tmpC) < tol && d < cd) { cd = d; cand = c; }
        }
        st.act = null;
        if (cand) {
          cand.losT -= dt;
          if (cand.losT <= 0) {   // one ray every 0.2 s
            cand.losT = 0.2;
            tmpC.subVectors(cand.p, eye).normalize();
            cand.los = !G.castStatic(eye, tmpC, Math.max(0.1, cd - 1.2));   // clue objects have their own colliders
          }
          if (cand.los) {
            cand.t += dt; st.act = cand;
            if (cand.t >= (s.need || 1.5)) {
              cand.done = true; st.found++;
              hideMarker(st.clues.indexOf(cand));
              G.particles(cand.p, 30, '#9fe0ff', 5); beep('ding');
              G.popup(`Ledtråd ${st.found}/${st.clues.length}`, cand.name, '#9fe0ff');
              say(cand.lines);
            }
          }
        }
        for (const c of st.clues) if (c !== st.act && !c.done) c.t = Math.max(0, c.t - dt * 0.4);
        let best = null, bd = Infinity;
        for (const c of st.clues) if (!c.done) { const d = c.p.distanceToSquared(eye); if (d < bd) { bd = d; best = c; } }
        if (best) nav(best.p);
        if (st.found >= st.clues.length) return true;
      },
      status(cur, st, s) {
        if (st.act) return `Skannar ${st.act.name} ${Math.floor(st.act.t / (s.need || 1.5) * 100)}%`;
        return `${s.short} ${st.found}/${st.clues.length} · ${Math.round(navDist())} m`;
      }
    },

    // levers / valves / wire nodes: web them all; optionally in an order shown on a screen
    switches: {
      start(cur, st, s) {
        st.list = s.items(cur.H, cur).map((it, i) => {
          const o = { p: it.p.clone(), key: it.key, color: it.color, on: false, anim: 0 };
          o.mesh = switchMesh(s.kind, it.color);
          o.tgt = addTarget(o.mesh, o.p, s.kind === 'node' ? 0.6 : 0.7, () => this.flip(cur, st, s, o), { yaw: it.yaw || 0 });
          return o;
        });
        st.center = new THREE.Vector3(); for (const o of st.list) st.center.add(o.p); st.center.multiplyScalar(1 / Math.max(1, st.list.length));
        st.next = 0; st.pen = 0; st.flashT = 0;
        st.order = null;
        if (s.order) {
          st.order = st.list.map((_, i) => i);
          for (let i = st.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [st.order[i], st.order[j]] = [st.order[j], st.order[i]]; }
          if (st.order.every((v, i) => v === i)) st.order.reverse();
        }
        st.screen = s.screen ? s.screen(cur.H, cur) : null;
        if (st.screen) st.screen.key = '';
        showMarker(0, st.center, WIN_COL, 2.5, true, true); markers[0].hideNear = 9;
        nav(st.center);
      },
      flip(cur, st, s, o) {
        if (o.on) return;
        if (st.order && st.order[st.next] !== st.list.indexOf(o)) {
          for (const x of st.list) x.on = false;
          st.next = 0; beep('bad');
          G.particles(o.p, 25, '#ff5a3a', 5);
          G.popup('Fel ordning!', s.penalty ? `−${s.penalty} s` : 'Börja om från början', '#ff7a7a');
          if (s.penalty) st.pen += s.penalty;
          say(s.wrong);
          return;
        }
        o.on = true; st.next++;
        beep(st.next >= st.list.length ? 'ding' : 'click'); G.particles(o.p, 20, o.color, 4);
        if (s.got && s.got[st.next - 1]) say([s.got[st.next - 1]]);
      },
      drawScreen(st, s, t) {
        const sc = st.screen; if (!sc) return;
        let key, hi = -1;
        if (s.flash) {   // bomb: the colours blink one at a time, then a pause
          const per = 0.85, cyc = st.order.length * per + 1.4, u = (t % cyc) / per;
          hi = u < st.order.length && (u % 1) < 0.72 ? Math.floor(u) : -1;
          key = 'f' + hi + '|' + st.next;
        } else key = 's' + st.next;
        if (key === sc.key) return; sc.key = key;
        const g = sc.g, w = sc.c.width, h = sc.c.height;
        g.fillStyle = '#081018'; g.fillRect(0, 0, w, h);
        const n = st.order.length, bw = w / (n + 1), y0 = h * 0.22, bh = h * 0.56;
        for (let i = 0; i < n; i++) {
          const it = st.list[st.order[i]], x = bw * (i + 0.5) + bw * 0.1;
          const lit = s.flash ? hi === i : true;
          g.fillStyle = lit ? it.color : '#1b2430'; g.fillRect(x, y0, bw * 0.8, bh);
          if (!s.flash) { g.fillStyle = '#081018'; g.font = `700 ${Math.floor(bh * 0.5)}px monospace`; g.textAlign = 'center'; g.fillText(String(i + 1), x + bw * 0.4, y0 + bh * 0.68); }
          if (i < st.next) { g.strokeStyle = '#3dff88'; g.lineWidth = 6; g.strokeRect(x - 3, y0 - 3, bw * 0.8 + 6, bh + 6); }
        }
        if (s.flash && hi < 0) { g.fillStyle = '#ff3b3b'; g.font = `700 ${Math.floor(h * 0.16)}px monospace`; g.textAlign = 'center'; g.fillText('SEKVENS…', w / 2, h * 0.95); }
        sc.tex.needsUpdate = true;
      },
      update(cur, st, s, dt) {
        const t = st.t;
        for (const o of st.list) {
          o.anim += ((o.on ? 1 : 0) - o.anim) * Math.min(1, dt * 8);
          const ud = o.mesh.userData;
          if (ud.arm) ud.arm.rotation.x = -0.7 + o.anim * 1.4;
          if (ud.wheel) ud.wheel.rotation.y = o.anim * Math.PI * 3;
          if (ud.mat) ud.mat.emissiveIntensity = o.on ? (s.kind === 'node' ? 0 : 0.9) : 0.3 + 0.25 * Math.sin(t * 5);
          if (s.kind === 'node' && ud.mat) ud.mat.color.set(o.on ? '#222' : o.color);
          if (s.kind === 'valve' && ud.mat && o.on) ud.mat.color.set('#3dff88');
        }
        if (st.order) this.drawScreen(st, s, t);
        nav(st.center);
        if (st.next >= st.list.length) return true;
        if (timeUp(s, st)) return s.failText || 'Tiden tog slut';
      },
      end(cur, st) { for (const o of st.list || []) { freeTarget(o.tgt, true); cur.junk.push(o.mesh); } },
      status(cur, st, s) { return `${s.short} ${st.next}/${st.list.length}${secs(s, st)}`; }
    },

    // cable reels → sockets of the same colour
    pairs: {
      start(cur, st, s) {
        st.sel = null; st.done = 0; st.n = 0;
        const mkObj = (it, kind) => {
          const c = COLS[it.key], o = { p: it.p.clone(), key: it.key, kind, done: false };
          o.mesh = switchMesh(kind, c.hex);
          o.tgt = addTarget(o.mesh, o.p, 0.7, () => this.web(cur, st, s, o));
          return o;
        };
        st.plugs = s.plugs(cur.H, cur).map(it => mkObj(it, 'plug'));
        st.socks = s.socks(cur.H, cur).map(it => mkObj(it, 'socket'));
        st.n = Math.min(st.plugs.length, st.socks.length);
        st.all = st.plugs.concat(st.socks);
        st.center = new THREE.Vector3(); for (const o of st.all) st.center.add(o.p); st.center.multiplyScalar(1 / Math.max(1, st.n * 2));
        showMarker(0, st.center, '#5ff0c4', 3, true, true); markers[0].hideNear = 12;
        nav(st.center);
      },
      web(cur, st, s, o) {
        if (o.done) return;
        if (o.kind === 'plug') { st.sel = o; beep('click'); G.popup(`${COLS[o.key].NAME} kabel`, 'Skjut nät på uttaget med samma färg', COLS[o.key].hex); return; }
        if (!st.sel) { beep('bad'); G.popup('Välj en kabel först', 'Nät på en kabeltrumma', '#ff7a7a'); return; }
        if (st.sel.key !== o.key) { beep('bad'); G.particles(o.p, 25, '#ff5a3a', 5); G.popup('Fel uttag!', 'Färgerna måste matcha', '#ff7a7a'); st.sel = null; return; }
        // connect: a cable from reel to socket
        const a = st.sel.p, b = o.p, d = tmpC.subVectors(b, a), L = d.length();
        const cab = new THREE.Mesh(mk().cableG, new THREE.MeshBasicMaterial({ color: COLS[o.key].hex }));
        cab.position.copy(a); cab.scale.set(1, L, 1); cab.quaternion.setFromUnitVectors(UPV, d.normalize());
        G.scene.add(cab); cur.junk.push(cab);
        st.sel.done = o.done = true; st.sel = null; st.done++;
        G.particles(b, 30, COLS[o.key].hex, 6); beep('ding');
        if (st.done < st.n) G.popup(`Kopplad ${st.done}/${st.n}`, '', COLS[o.key].hex);
      },
      update(cur, st, s, dt) {
        const t = st.t;
        for (const o of st.all) {
          const sel = o === st.sel;
          o.mesh.scale.setScalar(sel ? 1.15 + Math.sin(t * 10) * 0.08 : 1);
          o.mesh.userData.mat.emissiveIntensity = o.done ? 1 : sel ? 0.9 : 0.3 + 0.2 * Math.sin(t * 4);
        }
        nav(st.center);
        if (st.done >= st.n) return true;
      },
      end(cur, st) { for (const o of st.all || []) { freeTarget(o.tgt, true); cur.junk.push(o.mesh); } },
      status(cur, st, s) { return `${s.short} ${st.done}/${st.n}${st.sel ? ' · ' + COLS[st.sel.key].name + ' vald' : ''}`; }
    },

    // web a hatch and yank it (desktop E / backing off / VR hand pull / reel in) until it gives
    pull: {
      start(cur, st, s) {
        st.p = vec(s.at(cur.H, cur)); st.n = 0; st.need = s.need || 2; st.cd = 0; st.attachD = 0; st.was = false;
        st.mesh = hatchMesh();
        const pp = G.pBody.position;
        st.yaw = s.yaw != null ? s.yaw : Math.atan2(pp.x - st.p.x, pp.z - st.p.z) + Math.PI;
        // a repulsor blast from the armour (armor.js stamps blastT, no web) counts as one yank
        st.tgt = addTarget(st.mesh, st.p, 0.8, p => { st.attachD = st.p.distanceTo(G.pBody.position); if (p && p.blastT === G.time) st.blast = true; }, { keep: true, yaw: st.yaw });
        showMarker(0, st.p, '#ffb054', 1.5, false, true);
        nav(st.p);
      },
      update(cur, st, s, dt) {
        nav(st.p);
        st.cd -= dt;
        const h = webOn(st.tgt), b = st.tgt.body;
        if (st.blast) {
          st.blast = false;
          if (st.cd <= 0) {
            st.n++; st.cd = 0.6;
            G.particles(st.p, 25, '#ffd36a', 6); G.sfx?.thud?.(); G.audio?.impact?.(0.4);
            if (st.n < st.need) G.popup(`Stöt ${st.n}/${st.need}`, 'Igen!', '#ffb054');
          }
        } else if (h) {
          const d = st.p.distanceTo(G.pBody.position);
          const yank = b.velocity.lengthSquared() > 1e-8;
          if ((yank || h.web.held || d > st.attachD + 2.5) && st.cd <= 0) {
            st.n++; st.cd = 0.6; st.attachD = d;
            G.particles(st.p, 25, '#ffd36a', 6); G.sfx?.thud?.(); G.audio?.impact?.(0.4);
            if (st.n < st.need) G.popup(`Ryck ${st.n}/${st.need}`, 'Igen!', '#ffb054');
            if (h.web.held) G.dropWeb(h, false);
          }
        }
        b.velocity.set(0, 0, 0);
        st.mesh.userData.door.rotation.x = -st.n / st.need * 0.9 + (st.cd > 0.3 ? Math.sin(st.t * 60) * 0.05 : 0);
        if (st.n >= st.need) {
          freeTarget(st.tgt, true);
          // the hatch flies off towards you
          const m = st.mesh, v = tmpC.subVectors(G.pBody.position, st.p).normalize().multiplyScalar(9).clone(); v.y += 5;
          cur.junk.push(m);
          cur.bg.push(dt2 => { if (m.position.y < -5) return false; v.y -= 18 * dt2; m.position.addScaledVector(v, dt2); m.rotation.x += dt2 * 8; return m.position.y > G.groundY(m.position.x, m.position.z, m.position.y + 1) + 0.2; });
          G.particles(st.p, 60, '#ffd36a', 10); beep('ding');
          st.tgt = null;
          return true;
        }
      },
      end(cur, st) { if (st.tgt) { freeTarget(st.tgt); st.tgt = null; } },
      status(cur, st, s) { return `${s.short} ${st.n}/${st.need}${webOn(st.tgt) ? ' · ryck!' : ` · ${Math.round(navDist())} m`}`; }
    },

    // get a crate onto a pressure plate (web it, reel it in, throw or carry it)
    plate: {
      start(cur, st, s) {
        const k = mk();
        st.p = vec(s.plate(cur.H, cur)); st.p.y = G.groundY(st.p.x, st.p.z, st.p.y + 3) + 0.06;
        if (!plateMesh) {
          plateMesh = new THREE.Group();
          part(plateMesh, new THREE.CylinderGeometry(1.8, 1.8, 0.12, 24), k.L('#2a2d36'), 0, 0, 0);
          const ring = part(plateMesh, new THREE.TorusGeometry(1.6, 0.09, 6, 28), new THREE.MeshBasicMaterial({ color: '#ffd23d' }), 0, 0.08, 0); ring.rotation.x = Math.PI / 2;
          plateMesh.userData.ring = ring;
          G.scene.add(plateMesh);
        }
        plateMesh.position.copy(st.p); plateMesh.visible = true; plateMesh.userData.ring.material.color.set('#ffd23d');
        const c = vec(s.crate(cur.H, cur));
        if (!storyCrate) storyCrate = G.addProp('crate', c.x, c.y + 0.7, c.z);
        st.crate = storyCrate;
        st.crate.home.p.set(c.x, c.y + 0.7, c.z);
        G.activateProp(st.crate, tmpA.set(c.x, c.y + 0.7, c.z), 0, tmpB.set(0, 0, 0));
        st.on = 0;
        showMarker(0, st.p, '#ffd23d', 2, false, true);
        showMarker(1, st.crate.body.position, '#ffb054', 1, true, true);
        nav(st.crate.body.position);
      },
      update(cur, st, s, dt) {
        const b = st.crate.body.position;
        markers[1].g.position.set(b.x, b.y - 0.6, b.z);
        const onPlate = Math.hypot(b.x - st.p.x, b.z - st.p.z) < 1.9 && b.y - st.p.y < 2.2 && b.y > st.p.y - 0.5;
        st.on = onPlate ? st.on + dt : 0;
        // carrying it? guide to the plate; otherwise to the crate
        let held = false;
        for (const h of G.handList) if (h.web && h.web.prop === st.crate) held = true;
        nav(held ? st.p : tmpE.set(b.x, b.y, b.z));
        if (st.on > 0.35) {
          for (const h of G.handList) if (h.web && h.web.prop === st.crate) G.dropWeb(h, false);
          st.crate.body.position.set(st.p.x, st.p.y + 0.7, st.p.z); st.crate.body.velocity.set(0, 0, 0); st.crate.body.angularVelocity.set(0, 0, 0);
          st.crate.body.quaternion.set(0, 0, 0, 1);
          plateMesh.userData.ring.material.color.set('#3dff88');
          G.particles(st.p, 50, '#3dff88', 8); beep('ding'); G.sfx?.thud?.();
          return true;
        }
      },
      end(cur, st) { hideMarker(1); },
      status(cur, st, s) { return `${s.short} · lådan ${Math.round(st.crate.body.position.distanceTo(st.p))} m från plattan`; }
    }
  };
  let plateMesh = null, storyCrate = null;
  function hidePlate() {
    if (plateMesh) plateMesh.visible = false;
    if (storyCrate && storyCrate.active) G.deactivateProp(storyCrate);
  }

  // ---------- dialogue: queued lines, typewriter subtitles, optional Swedish speech ----------
  const tts = { ok: typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined', on: false, voice: null, any: null, user: false };
  function pickVoice() {
    if (!tts.ok) return;
    let vs = [];
    try { vs = speechSynthesis.getVoices() || []; } catch (e) { vs = []; }
    const sv = vs.find(v => /^sv([-_]|$)/i.test(v.lang || ''));
    if (sv) { tts.voice = sv; if (!tts.user) tts.on = true; }   // default on only with a real Swedish voice
    else if (!tts.any && vs.length) tts.any = vs[0];
  }
  pickVoice();
  if (tts.ok) {
    try { speechSynthesis.addEventListener('voiceschanged', pickVoice); }
    catch (e) { try { speechSynthesis.onvoiceschanged = pickVoice; } catch (_) {} }
  }
  const dlg = { q: [], cur: null, t: 0, shown: -1, hold: 0, gap: 0, speaking: false, utter: null, drawT: 0, xrWas: false };
  function say(lines) { if (Array.isArray(lines)) for (const l of lines) if (Array.isArray(l) && l[1]) dlg.q.push(l); }
  function ttsCancel() { dlg.speaking = false; dlg.utter = null; if (tts.ok) { try { speechSynthesis.cancel(); } catch (e) {} } }
  function clearDialogue() {
    dlg.q.length = 0; dlg.cur = null; dlg.gap = 0; ttsCancel();
    subEl.style.display = 'none'; subP.mesh.visible = false;
  }
  function speak(sp, text) {
    if (!tts.ok || !tts.on) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      const v = tts.voice || null;
      if (v) u.voice = v;
      u.lang = v ? v.lang : 'sv-SE';
      u.pitch = sp.pitch; u.rate = sp.rate; u.volume = 0.95;
      u.onend = u.onerror = () => { if (dlg.utter === u) dlg.speaking = false; };
      dlg.utter = u; dlg.speaking = true;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) { dlg.speaking = false; }
  }
  const SUB_FONT = '600 36px Barlow, "Segoe UI", sans-serif';
  function wrapCanvas(text) {
    const g = subP.g; g.font = SUB_FONT;
    const words = text.split(' '), lines = [];
    let line = '';
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (line && g.measureText(t).width > 968) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }
  function startLine(l) {
    const sp = CAST[l[0]] || CAST.radio, text = String(G.inXR && l[2] ? l[2] : l[1]);
    dlg.cur = { sp, text, lines: wrapCanvas(text) };
    dlg.t = 0; dlg.shown = -1; dlg.drawT = -1;
    dlg.hold = Math.max(2.6, text.length / CPS + 1.5 + text.length * 0.022);
    subEl.style.setProperty('--c', sp.color);
    subN.textContent = sp.name; subX.textContent = '';
    subEl.style.display = 'block';
    G.fire('dialogue', { speaker: sp.name, text });
    speak(sp, text);
  }
  function drawSub() {
    const g = subP.g, c = dlg.cur;
    g.clearRect(0, 0, 1024, 200);
    if (c) {
      g.fillStyle = 'rgba(10,17,32,0.88)';
      if (g.roundRect) { g.beginPath(); g.roundRect(0, 0, 1024, 200, 18); g.fill(); } else g.fillRect(0, 0, 1024, 200);
      g.fillStyle = c.sp.color; g.fillRect(0, 0, 1024, 6);
      g.textAlign = 'left';
      g.font = '400 40px Anton, Impact, sans-serif'; g.fillText(c.sp.name.toUpperCase(), 28, 52);
      g.font = SUB_FONT; g.fillStyle = '#e9edf4';
      let left = dlg.shown;
      for (let i = 0; i < c.lines.length && i < 3 && left > 0; i++) {
        g.fillText(c.lines[i].slice(0, left), 28, 98 + i * 42);
        left -= c.lines[i].length + 1;
      }
    }
    subP.tex.needsUpdate = true;
  }
  function updateDialogue(dt) {
    const xr = G.inXR;
    if (!G.playing && !xr) return;   // paused in the menu
    if (!dlg.cur) {
      if (dlg.gap > 0) dlg.gap -= dt;
      else if (dlg.q.length) startLine(dlg.q.shift());
      if (!dlg.cur) { subP.mesh.visible = false; return; }
    }
    const c = dlg.cur;
    dlg.t += dt;
    const n = Math.min(c.text.length, Math.floor(dlg.t * CPS));
    const xrNew = xr && !dlg.xrWas; dlg.xrWas = xr;
    if (n !== dlg.shown || xrNew) {
      dlg.shown = n;
      if (!xr) subX.textContent = c.text.slice(0, n);
      // the VR canvas re-uploads on every draw, so throttle it while typing
      else if (xrNew || n === c.text.length || dlg.t - dlg.drawT > 0.07) { drawSub(); dlg.drawT = dlg.t; }
    }
    subP.mesh.visible = xr;
    const talking = dlg.speaking && dlg.t < dlg.hold + 8;
    // a long queue (stacked mission + step lines) moves along a bit faster
    const hold = dlg.q.length > 6 ? dlg.hold * 0.5 : dlg.q.length > 3 ? dlg.hold * 0.75 : dlg.hold;
    if (dlg.t >= hold && !talking) {
      dlg.cur = null; dlg.gap = 0.35;
      subEl.style.display = 'none'; subP.mesh.visible = false;
    }
  }

  // ---------- title cards: the page popup, re-drawn with text that fits the VR panel ----------
  function fitPop(title, sub, color) {
    try {
      const P = G.popPanel, g = P.g, T = title.toUpperCase();
      g.clearRect(0, 0, 1024, 256); g.textAlign = 'center'; g.lineJoin = 'round';
      let fs = 104; g.font = `400 ${fs}px Anton, Impact, sans-serif`;
      while (fs > 40 && g.measureText(T).width > 980) { fs -= 6; g.font = `400 ${fs}px Anton, Impact, sans-serif`; }
      g.lineWidth = 14; g.strokeStyle = 'rgba(8,12,24,0.85)'; g.strokeText(T, 512, 120); g.fillStyle = color; g.fillText(T, 512, 120);
      if (sub) {
        let f2 = 50; g.font = `700 ${f2}px "JetBrains Mono", monospace`;
        while (f2 > 22 && g.measureText(sub).width > 990) { f2 -= 4; g.font = `700 ${f2}px "JetBrains Mono", monospace`; }
        g.lineWidth = 10; g.strokeText(sub, 512, 205); g.fillStyle = '#ffb054'; g.fillText(sub, 512, 205);
      }
      P.tex.needsUpdate = true;
    } catch (e) {}
  }
  function card(title, sub, color) { G.popup(title, sub, color); fitPop(title, sub, color); }

  // ---------- campaign + mission flow ----------
  // campaign = the one story run; it owns the current mission and the short pause between missions.
  let campaign = null, mission = null;
  const siteCache = {};
  const pendingHide = [];
  function hintOf(s) { return !s || !s.hint ? '' : Array.isArray(s.hint) ? s.hint[G.inXR ? 1 : 0] : s.hint; }
  function textOf(cur, s) { try { return typeof s.text === 'function' ? s.text(cur, cur.st) : (s.text || ''); } catch (e) { return s.short || ''; } }
  function getSite(cur) {
    const m = cur.m;
    if (!m.build) return null;
    if (!siteCache[m.id]) {
      try { siteCache[m.id] = m.build(cur) || {}; } catch (e) { console.warn('story: build failed', m.id, e); siteCache[m.id] = {}; }
    }
    const site = siteCache[m.id];
    for (const S of [site.set, site.pipes]) if (S && S.show) { S.show(true); const i = pendingHide.indexOf(S); if (i >= 0) pendingHide.splice(i, 1); }
    return site;
  }
  function releaseSites(keepId) {
    for (const id in siteCache) {
      if (id === keepId) continue;
      const site = siteCache[id];
      for (const S of [site.set, site.pipes]) if (S && S.shown && !pendingHide.includes(S)) pendingHide.push(S);
    }
  }
  function startStep(cur, s) {
    if (cur.step && TYPES[cur.step.type].end) { try { TYPES[cur.step.type].end(cur, cur.st, cur.step); } catch (e) { console.warn(e); } }
    hideMarkers(); navOn = false;
    cur.step = s; cur.st = { t: 0 };
    lblText = s.short || ''; lblKey = '';
    if (s.cp) cur.cp = cur.stepIdx;
    if (s.urgent) { dlg.q.length = 0; if (dlg.cur) { dlg.cur = null; dlg.gap = 0; ttsCancel(); } }   // a scream cuts the radio chatter
    say(s.lines);
    if (G.inXR && Array.isArray(s.hint) && !s.lines) say([['mira', s.hint[1]]]);
    TYPES[s.type].start(cur, cur.st, s);
  }
  function nextStep(cur) {
    const old = cur.step;
    if (old) { say(old.done); if (old.after) { try { old.after(cur); } catch (e) {} } }
    cur.stepIdx++;
    if (cur.stepIdx >= cur.steps.length) {
      if (old && TYPES[old.type].end) { try { TYPES[old.type].end(cur, cur.st, old); } catch (e) {} }
      cur.step = null;
      return winMission(cur);
    }
    let s = cur.steps[cur.stepIdx];
    if (s.type === 'fight' && s.fallback && !combatOK()) s = s.fallback;   // e.g. the boss becomes a chase
    startStep(cur, s);
  }
  // every mission starts with "get there yourself": a travel step to the mission's start point
  function travelStep(m) {
    const t = m.travel || {};
    return { type: 'reach', travel: true, text: t.text || `Ta dig till ${m.title}`, short: t.short || m.title, r: t.r || 15, hint: t.hint, at: (H, c) => m.start(H, c), lines: null, done: m.arrive };
  }
  function loadMission(camp, idx, fromStep, retry) {
    const m = MISSIONS[idx];
    const cur = { m, idx, camp, H: helper(m.region), steps: [travelStep(m)].concat(m.steps), stepIdx: -1, step: null, st: null, t: 0, started: false, ended: false,
      encs: [], boss: false, junk: [], bg: [], cp: 0, from: fromStep || 0, retry: !!retry, lastPos: null, keepObj: null };
    cur.run = camp.run;
    camp.cur = cur; mission = cur;
    return cur;
  }
  function beginMission(cur) {
    cur.started = true;
    const m = cur.m;
    cur.site = getSite(cur);
    releaseSites(m.id);
    if (cur.retry) {
      card(`Uppdrag ${cur.idx + 1} · ${m.title}`, 'Nytt försök', WIN_COL);
      cur.stepIdx = cur.from - 1;
    } else {
      card(`Uppdrag ${cur.idx + 1} · ${m.title}`, ACTS[m.act] || '', WIN_COL);
      G.music?.stinger?.('mission');
      say(m.intro);
    }
    try { const c = G.combat; if (c && typeof c.heal === 'function') c.heal(c.maxHealth || 100); } catch (e) {}
    G.fire('missionStart', { id: m.id, title: m.title });
    nextStep(cur);
  }
  function tick(cur, dt) {
    if (cur.ended) return;
    cur.t += dt;
    if (!cur.started) { beginMission(cur); return; }
    const s = cur.step; if (!s) return;
    const st = cur.st; st.t += dt;
    if (s.time && s.time >= 40 && !st.warned && s.time - st.t - (st.pen || 0) < 15) { st.warned = true; say([['mira', 'Femton sekunder kvar!']]); }
    const r = TYPES[s.type].update(cur, st, s, dt);
    if (cur.ended) return;
    if (r === true) { beep('ding'); nextStep(cur); }
    else if (typeof r === 'string') failMission(cur, r);
    else if (r && r.switchTo) startStep(cur, r.switchTo);
  }
  function endMission(cur, success) {
    cur.ended = true;
    if (cur.step && TYPES[cur.step.type].end) { try { TYPES[cur.step.type].end(cur, cur.st, cur.step); } catch (e) {} }
    cur.step = null;
    hideMarkers(); navOn = false;
    for (const e of cur.encs) { try { if (e && typeof e.remove === 'function') e.remove(); } catch (_) {} }
    cur.encs.length = 0;
    for (const j of cur.junk) G.scene.remove(j);
    cur.junk.length = 0; cur.bg.length = 0;
    for (const o of [droneObj, crowObj, vanObj]) if (o) o.visible = false;
    if (!success) hidePlate();   // a solved plate keeps its crate (the gate stays open)
    if (cur.boss) G.music?.setState?.('explore');
    if (cur.started) G.fire('missionEnd', { id: cur.m.id, success });
    if (mission === cur) mission = null;
    objEl.style.display = 'none'; arrEl.style.display = 'none'; cmpP.mesh.visible = false; objKey = '';
  }
  function winMission(cur) {
    const i = cur.idx, last = i === MISSIONS.length - 1, camp = cur.camp;
    endMission(cur, true);
    save.done = Math.max(save.done, i + 1); save.next = last ? 0 : i + 1; persist();
    refreshAct();
    G.music?.stinger?.('victory');
    say(cur.m.win);
    if (last) {
      const title = 'Staden är räddad!', sub = 'Järnkråkans skugga · kampanjen klar';
      endCampaign(camp, true);
      G.finish(title, sub, WIN_COL, null, null);
      fitPop(title, sub, WIN_COL);
      return;
    }
    // no menu, no teleport: the next mission arrives over the radio in a few seconds
    const title = `Uppdrag ${i + 1} klart!`, sub = `Nästa: ${MISSIONS[i + 1].title}`;
    card(title, sub, WIN_COL); G.sfx?.win?.();
    camp.wait = 4.5; camp.waitIdx = i + 1; camp.waitFrom = 0; camp.retry = false;
  }
  function failMission(cur, reason) {
    const camp = cur.camp, from = cur.cp || 0;
    endMission(cur, false);
    clearDialogue();
    G.music?.stinger?.('fail'); G.sfx?.fail?.();
    say(cur.m.fail);
    say([FAIL_LINES[Math.floor(Math.random() * FAIL_LINES.length)]]);
    card('Uppdrag misslyckat', `${reason} · nytt försök strax`, FAIL_COL);
    camp.wait = 5; camp.waitIdx = cur.idx; camp.waitFrom = from; camp.retry = true;
  }
  function campTick(camp, dt) {
    processWebHits(dt);
    if (camp.cur && !camp.cur.ended) tick(camp.cur, dt);
    else if (camp.wait > 0) {
      camp.wait -= dt;
      if (camp.wait <= 0) loadMission(camp, camp.waitIdx, camp.waitFrom, camp.retry);
    }
    const c = camp.cur;
    if (c && c.bg.length) for (let i = c.bg.length - 1; i >= 0; i--) { let keep = false; try { keep = c.bg[i](dt); } catch (e) {} if (!keep) c.bg.splice(i, 1); }
  }
  function endCampaign(camp, quiet) {
    if (!camp) return;
    if (camp.cur && !camp.cur.ended) endMission(camp.cur, false);
    if (!quiet) clearDialogue();
    for (const t of targets.slice()) freeTarget(t);
    webHits.length = 0; drops.length = 0;
    hidePlate();
    releaseSites(null);
    try { if (camp.crimes != null && G.combat?.setCrimes) G.combat.setCrimes(camp.crimes); } catch (e) {}
    if (campaign === camp) campaign = null;
    mission = null;
  }
  function makeStoryRun() {
    if (campaign) endCampaign(campaign);
    const camp = { run: null, cur: null, wait: 0, waitIdx: 0, waitFrom: 0, crimes: null };
    try { if (G.combat && 'crimes' in G.combat) { camp.crimes = !!G.combat.crimes; G.combat.setCrimes(false); } } catch (e) {}
    camp.run = {
      update(dt) { campTick(camp, dt); },
      status() {
        const c = camp.cur;
        if (!c || c.ended) {
          const n = Math.max(0, Math.ceil(camp.wait));
          return camp.retry ? `Nytt försök om ${n} s` : `Nästa: ${MISSIONS[camp.waitIdx].title} om ${n} s`;
        }
        if (!c.step) return `Uppdrag ${c.idx + 1} · ${c.m.title}`;
        try { return TYPES[c.step.type].status(c, c.st, c.step); } catch (e) { return c.step.short || ''; }
      }
    };
    campaign = camp;
    loadMission(camp, G.clamp(save.next, 0, MISSIONS.length - 1), 0);
    return camp.run;
  }

  // ---------- the act ----------
  // Starting the story never moves you: the act's spawn is wherever you already are (the page teleports to
  // act.spawn), so the first objective is simply "swing there". From the main menu it is the spawn tower.
  const towerSpawn = [G.SPAWN_TOWER.x, G.SPAWN_TOWER.h + 0.8, G.SPAWN_TOWER.z];
  const act = {
    key: 'story', name: 'Story: Järnkråkans skugga', desc: '',
    get spawn() {
      const p = G.pBody.position;
      if (G.playing && Number.isFinite(p.x + p.y + p.z) && p.y > G.W - 0.5) return [p.x, p.y - G.PR - 0.05, p.z];
      return towerSpawn;
    },
    get yaw() {
      try {
        if (!G.playing) return 0;
        if (G.inXR) return G.player.rotation.y + (G.headYawLocal ? G.headYawLocal() : 0);
        return Number.isFinite(G.yawDesk) ? G.yawDesk : 0;
      } catch (e) { return 0; }
    },
    bestFmt: v => `${v}/${MISSIONS.length} klara`
  };
  function refreshAct() {
    const m = MISSIONS[save.next];
    act.desc = `${save.done >= MISSIONS.length ? 'Kampanjen klar – spela igen! ' : ''}Uppdrag ${save.next + 1}/${MISSIONS.length}: ${m.title}. ${m.blurb}`;
    try { G.best.story = save.done; G.saveBest?.(); } catch (e) {}
  }
  refreshAct();
  G.acts.push(act);
  G.makeRun.story = makeStoryRun;
  G.renderActList();

  G.story = {
    get current() { return mission ? mission.m.id : MISSIONS[save.next].id; },
    missions: MISSIONS.map(m => ({ id: m.id, title: m.title, act: m.act, region: m.region, steps: ['travel'].concat(m.steps.map(s => s.type)) })),
    get progress() { return { done: save.done, next: save.next }; },
    get step() { return mission && mission.step ? { idx: mission.stepIdx, type: mission.step.type, text: textOf(mission, mission.step) } : null; },
    start(id) {
      let i = typeof id === 'number' ? id : MISSIONS.findIndex(m => m.id === id);
      if (!(i >= 0 && i < MISSIONS.length)) i = save.next;
      save.next = i; persist(); refreshAct();
      const ai = G.acts.indexOf(act);
      if (ai >= 0) G.startActivity(ai);
    },
    reset() { save = { done: 0, next: 0 }; persist(); refreshAct(); G.renderActList(); },
    // debug helper: complete the current step as if the player did it
    skipStep() { if (mission && mission.step && !mission.ended) nextStep(mission); },
    get _dbg() { return { mission, campaign, navP, markers, targets, sites: siteCache }; },
    say
  };

  // ---------- events and keys ----------
  G.on('playerDown', () => { if (mission && mission.started && !mission.ended) failMission(mission, 'Du blev nedslagen'); });
  // webbing the chase target counts as a hit: test the web's aim ray against the flyer / van
  G.on('webFire', e => {
    const c = mission;
    if (!c || c.ended || !c.step || c.step.type !== 'chase' || !c.st || !c.st.pos) return;
    const h = G.hands && e && G.hands[e.hand];
    if (!h || !h.aimO || !h.aimD) return;
    tmpC.subVectors(c.st.pos, h.aimO);
    const d = tmpC.length();
    if (d > 150 || d < 0.01) return;
    if (h.aimD.angleTo(tmpC) < Math.max(0.09, Math.atan((c.step.van ? 4.5 : 3.5) / d))) TYPES.chase.hit(c.st, c.step);
  });
  addEventListener('keydown', e => {
    if (!G.playing || G.inXR || e.code !== 'KeyN' || e.repeat) return;
    tts.user = true;
    if (!tts.ok) { G.popup('Uppläsning', 'Stöds inte i den här webbläsaren', '#9fe0ff'); return; }
    tts.on = !tts.on;
    if (!tts.on) ttsCancel();
    G.popup(tts.on ? 'Uppläsning på' : 'Uppläsning av', tts.on && !tts.voice ? 'Ingen svensk röst hittades' : 'N växlar', '#9fe0ff');
  });

  // ---------- per-frame UI ----------
  let objKey = '', objTimer = 0, arrKey = '', arrBottom = false, cmpTimer = 0, cmpKey = '', frameErr = false, hideT = 0;
  function updateObjective(dt) {
    objTimer -= dt; if (objTimer > 0) return; objTimer = 0.2;
    const show = !!(mission && mission.step && G.playing && !G.inXR);
    if (!show) { if (objKey) { objEl.style.display = 'none'; objKey = ''; } return; }
    const t = `Uppdrag ${mission.idx + 1} · ${mission.m.title}`, o = textOf(mission, mission.step), h = hintOf(mission.step);
    const key = t + '|' + o + '|' + h;
    if (key === objKey) return;
    objKey = key; objT.textContent = t; objO.textContent = o; objH.textContent = h; objH.style.display = h ? 'block' : 'none'; objEl.style.display = 'block';
  }
  function updateArrow() {
    if (!(mission && navOn && G.playing && !G.inXR)) { if (arrEl.style.display !== 'none') arrEl.style.display = 'none'; return; }
    const cam = G.camera;
    mInv.copy(cam.matrixWorld).invert();
    tmpA.copy(navP).applyMatrix4(mInv);   // camera space: -z is forward
    const w = innerWidth, h = innerHeight, m = 46;
    let px = 0, py = 0, on = false, dx = 0, dy = 1;
    if (tmpA.z < -0.5) {
      tmpB.copy(tmpA).applyMatrix4(cam.projectionMatrix);
      px = (tmpB.x * 0.5 + 0.5) * w; py = (-tmpB.y * 0.5 + 0.5) * h;
      on = px > m && px < w - m && py > m && py < h - m;
    }
    if (!on) {   // pin to the screen edge, pointing towards the target (also when it is behind you)
      dx = tmpA.x; dy = -tmpA.y;
      const l = Math.hypot(dx, dy);
      if (l < 1e-4) { dx = 0; dy = 1; } else { dx /= l; dy /= l; }
      const k = Math.min((w / 2 - m) / Math.max(1e-4, Math.abs(dx)), (h / 2 - m) / Math.max(1e-4, Math.abs(dy)));
      px = w / 2 + dx * k; py = h / 2 + dy * k;
      arrSvg.style.transform = `rotate(${Math.atan2(dy, dx) * 180 / Math.PI}deg)`;
    }
    arrEl.style.display = 'block';
    arrEl.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    const nd = Math.round(navDist());
    const key = (on ? 'o' : 'e') + nd + lblText;
    if (key !== arrKey) {
      arrKey = key;
      arrSvg.style.display = on ? 'none' : 'block'; arrDm.style.display = on ? 'block' : 'none';
      arrD.textContent = mission.step && mission.step.travel ? `${lblText} · ${nd} m` : `${nd} m`;
    }
    const bottom = !on && dy > 0.7;
    if (bottom !== arrBottom) { arrBottom = bottom; arrD.style.top = bottom ? '-36px' : '16px'; }
  }
  function updateCompass(dt) {
    const show = !!(mission && navOn && G.inXR && G.playing);
    cmpP.mesh.visible = show;
    if (!show) { cmpKey = ''; return; }
    cmpTimer -= dt; if (cmpTimer > 0) return; cmpTimer = 0.1;
    mInv.copy(G.camera.matrixWorld).invert();
    tmpA.copy(navP).applyMatrix4(mInv);
    const ang = Math.atan2(tmpA.x, -tmpA.z);   // 0 = straight ahead, + = to the right
    const d = Math.round(navDist());
    const dy = navP.y - G.pBody.position.y, el = dy > 12 ? 1 : dy < -12 ? -1 : 0;
    const txt = mission.step ? (mission.step.short || '') : '';
    const st = mission.run ? mission.run.status() : '';
    const key = `${Math.round(ang * 12)}|${d}|${el}|${txt}|${st}`;
    if (key === cmpKey) return; cmpKey = key;
    const g = cmpP.g;
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = 'rgba(10,17,32,0.85)';
    if (g.roundRect) { g.beginPath(); g.roundRect(0, 0, 512, 160, 20); g.fill(); } else g.fillRect(0, 0, 512, 160);
    g.strokeStyle = 'rgba(233,237,244,0.35)'; g.lineWidth = 4; g.beginPath(); g.arc(80, 80, 60, 0, TAU); g.stroke();
    g.save(); g.translate(80, 80); g.rotate(ang);
    g.fillStyle = WIN_COL; g.strokeStyle = '#0a1120'; g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(0, -48); g.lineTo(30, 30); g.lineTo(0, 14); g.lineTo(-30, 30); g.closePath(); g.stroke(); g.fill();
    g.restore();
    g.textAlign = 'left';
    g.fillStyle = '#e9edf4'; g.font = '700 46px "JetBrains Mono", monospace';
    const dt_ = `${d} m${el > 0 ? ' ▲' : el < 0 ? ' ▼' : ''}`;
    g.fillText(dt_, 160, 66);
    g.fillStyle = '#ffb054'; g.font = '600 30px Barlow, sans-serif';
    let s2 = st || txt; while (s2.length > 4 && g.measureText(s2).width > 335) s2 = s2.slice(0, -2);
    g.fillText(s2, 160, 122);
    cmpP.tex.needsUpdate = true;
  }
  // sets of finished missions disappear once you are away from them (never around the player)
  function updateHides(dt) {
    hideT -= dt; if (hideT > 0 || !pendingHide.length) return; hideT = 1;
    const pp = G.pBody.position;
    for (let i = pendingHide.length - 1; i >= 0; i--) {
      const S = pendingHide[i];
      if (Math.hypot(S.center.x - pp.x, S.center.z - pp.z) > S.radius + 40) { S.show(false); pendingHide.splice(i, 1); }
    }
  }
  G.onFrame(dt => {
    try {
      // another activity replaced our run (menu key, beacon, VR Y): tidy up quietly
      if (campaign && G.run !== campaign.run) endCampaign(campaign);
      animMarkers(G.time, dt);
      updateDialogue(dt);
      updateObjective(dt);
      updateArrow();
      updateCompass(dt);
      updateHides(dt);
    } catch (e) { if (!frameErr) { frameErr = true; console.error('story: frame error', e); } }
  });
}
