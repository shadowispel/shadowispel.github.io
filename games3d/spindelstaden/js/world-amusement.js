// Spindelstaden – the southern sea:
//   "Nöjesön"    amusement island (x -540..80, z 470..1020) + pedestrian suspension bridge to the city's south edge
//   "Fästningen" Järnkråkan's fortress island (x 240..680, z 560..1040) with the boss courtyard
//   a chain of swingable anchors between them (pier ruin, buoy masts, wind turbines).
// Static geometry is merged per material per area (vertex colours, so one material covers most parts);
// small parts go into LOD chunks; colliders are compound static bodies per 100 m cell so the broadphase
// and the player's rays only ever test a few hundred shapes.

// ---------- seats: shared by the ride modules (whichever loads first puts it on G) ----------
// Inside a ride (gondola cabin, coaster car, monorail car, drop-tower seat) the player is locked to a seat point
// that moves with it: the ride module calls hold() every frame from onUpdate, after physics and before the
// hero/camera hooks, so the position is exact and VR sees no jitter. Velocity is zeroed and he counts as standing
// (so the page's jump works anywhere). A jump or a web that sticks lets go and hands over the ride's velocity.
function seatSystem(G) {
  if (G.seats) return G.seats;
  const pb = G.pBody, S = G.S, rv = new G.CANNON.Vec3();
  let cur = null, exitReq = 0, lastIn = -9, coolUntil = -9, mustLeave = false, held = -9;
  G.on('jump', () => { if (cur) exitReq = 1; });
  G.on('webAttach', e => { if (cur && e && e.kind === 'static') exitReq = 2; });
  return (G.seats = {
    get cur() { return cur; },
    // may he be seated now? Not right after leaving a seat, and only once he has been outside every ride
    ready() {
      if (cur && G.time - held > 0.25) cur = null;      // its ride stopped holding him
      return G.playing && !cur && !mustLeave && G.time > coolUntil;
    },
    inside() { if (G.time - lastIn > 0.3) mustLeave = false; lastIn = G.time; },   // call before ready()
    // exit(v): the ride's push out (through a door, off the seat); it should also stop its own carry handing out velocity
    sit(owner, ride, lx, ly, lz, title, exit) {
      cur = { owner, ride, lx, ly, lz, exit }; exitReq = 0; held = G.time; lastIn = G.time;
      G.popup(title, G.inXR ? 'Hoppa (A) för att kliva av' : 'Hoppa (Space) för att kliva av', '#9fe0ff');
    },
    // the seat's world position and the ride's velocity, every frame after the ride moved
    hold(x, y, z, vx, vy, vz) {
      const p = pb.position, Rh = G.hands.right;
      if (S.clinging && Rh.in.a && !Rh.prev.a) exitReq = 1;
      // jumped, webbed away, or teleported (story, respawn): let go
      if (exitReq || !G.playing || (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 > 9) {
        const c = cur; cur = null; coolUntil = G.time + 0.8; mustLeave = true;
        if (exitReq) {
          if (exitReq === 1 && c.exit) c.exit(pb.velocity); else if (c.exit) c.exit(null);
          pb.velocity.vadd(rv.set(vx, vy, vz), pb.velocity);
        }
        exitReq = 0;
        return false;
      }
      p.set(x, y, z); pb.velocity.set(0, 0, 0);
      G.player.position.set(x, y, z);
      S.grounded = true; S.airTime = 0; S.lastGround = G.time;
      held = G.time;
      return true;
    }
  });
}

export async function init(G) {
  const { THREE, CANNON } = G;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const R = G.R, clamp = G.clamp;
  const UP = V3(0, 1, 0);
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const G0 = 1;     // walk surface of Nöjesön
  const FG = 4;     // walk surface of Fästningen
  const TAU = Math.PI * 2;

  // ---------- textures ----------
  const plankTex = G.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b98a5a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      const v = 150 + Math.floor(Math.random() * 40);
      g.fillStyle = `rgb(${v + 30},${v - 5},${v - 45})`; g.fillRect(0, y + 2, w, 28);
      g.fillStyle = 'rgba(60,35,15,0.55)'; g.fillRect(0, y, w, 2);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(90,55,25,0.18)'; g.fillRect(Math.random() * w, y + 4 + Math.random() * 22, 30 + Math.random() * 60, 1.5); }
      g.fillStyle = 'rgba(60,35,15,0.5)'; g.fillRect((y * 37) % w, y, 2, 32);
    }
  });
  const stripeTex = G.canvasTex(512, 64, (g, w, h) => {
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#f4ecdc' : '#d42a35'; g.fillRect(i * w / 24, 0, w / 24 + 1, h); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, h - 6, w, 6);
  }, false);
  // one atlas for every sign: 8 rows of 1024 x 128 (8:1 signs)
  const SIGNS = [['NÖJESÖN', '#ff4fa3'], ['KOMETEN', '#4fe3ff'], ['FALLET', '#ffd23a'], ['CIRKUS STELLA', '#ff8a3a'],
    ['VIRVELN', '#6dff8a'], ['KARUSELLEN', '#c58bff'], ['GODIS · GLASS · POPCORN', '#ffb347'], ['KRÅKORNA', '#ff2a2a']];
  const signTex = G.canvasTex(1024, 1024, (g, w) => {
    SIGNS.forEach(([txt, c], i) => {
      const y = i * 128;
      g.fillStyle = i === 7 ? '#0b0b0e' : '#160d24'; g.fillRect(0, y, w, 128);
      g.strokeStyle = c; g.lineWidth = 6; g.strokeRect(8, y + 8, w - 16, 112);
      let fs = 92; g.font = `400 ${fs}px Anton, Impact, sans-serif`;
      const tw = g.measureText(txt).width;
      if (tw > w - 70) { fs = Math.floor(fs * (w - 70) / tw); g.font = `400 ${fs}px Anton, Impact, sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = c; g.shadowBlur = 22; g.fillStyle = c; g.fillText(txt, w / 2, y + 66); g.fillText(txt, w / 2, y + 66);
      g.shadowBlur = 0; g.globalAlpha = 0.5; g.fillStyle = '#fff6fb'; g.fillText(txt, w / 2, y + 66); g.globalAlpha = 1;
    });
  }, false);

  // ---------- materials (vertex colours: one material per look, not per colour) ----------
  const MAT = {
    paint: new THREE.MeshLambertMaterial({ vertexColors: true }),
    rock: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    deck: new THREE.MeshLambertMaterial({ vertexColors: true, map: plankTex }),
    tent: new THREE.MeshLambertMaterial({ vertexColors: true, map: stripeTex, side: THREE.DoubleSide }),
    sign: new THREE.MeshBasicMaterial({ vertexColors: true, map: signTex }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glowA: new THREE.MeshBasicMaterial({ vertexColors: true }),   // bulb strings: A and B alternate (chase lights)
    glowB: new THREE.MeshBasicMaterial({ vertexColors: true }),
    blink: new THREE.MeshBasicMaterial({ vertexColors: true })    // red warning lights
  };
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffe9b8', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const jetMat = new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.55, depthWrite: false });
  const NOLOD = new Set(['glow', 'glowA', 'glowB', 'blink', 'sign', 'tent', 'deck']);
  const NOAIM = new Set(['glow', 'glowA', 'glowB', 'blink', 'sign']);
  const BULB_COLS = ['#ffd27a', '#ff5a8a', '#6fe3ff', '#ffe95a', '#9dff7a', '#ff9a4a'];

  // ---------- geometry helpers (every part: indexed, position/normal/uv/color, so they all merge) ----------
  function tint(g, c) {
    _c.set(c);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  }
  function idx(g) { const n = g.attributes.position.count, a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); return g; }
  function scaleUV(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
  function rotQ(rot) { return _q.setFromEuler(Array.isArray(rot) ? _e.set(rot[0], rot[1], rot[2]) : _e.set(0, rot, 0)); }
  function gBox(c, x, y, z, sx, sy, sz, rot = 0) { const g = tint(new THREE.BoxGeometry(sx, sy, sz), c); if (rot) g.applyQuaternion(rotQ(rot)); return g.translate(x, y, z); }
  function gCyl(c, x, y, z, rt, rb, h, seg = 12, open = false, rotY = 0) { const g = tint(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), c); if (rotY) g.rotateY(rotY); return g.translate(x, y, z); }
  function gRod(c, a, b, r, seg = 6) {
    const d = V3().subVectors(b, a), len = Math.max(d.length(), 1e-3);
    const g = tint(new THREE.CylinderGeometry(r, r, len, seg, 1, r < 0.35), c);
    g.applyQuaternion(_q.setFromUnitVectors(UP, d.divideScalar(len)));
    return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  function gBall(c, x, y, z, r, detail = 1, s) { const g = idx(new THREE.IcosahedronGeometry(r, detail)); if (s) g.scale(s[0], s[1], s[2]); return tint(g, c).translate(x, y, z); }
  function gBulb(c, x, y, z, s = 0.24) { return tint(idx(new THREE.OctahedronGeometry(s, 0)), c).translate(x, y, z); }

  // ---------- area collector ----------
  let A = null;
  function beginArea(name) { A = { name, big: {}, small: {}, bodies: {} }; }
  function bodyAt(x, z) { const k = Math.floor(x / 100) + ',' + Math.floor(z / 100); return A.bodies[k] || (A.bodies[k] = G.staticGroup()); }
  function put(mat, g, small) {
    if (NOLOD.has(mat)) small = false;
    else if (small === undefined) { g.computeBoundingSphere(); small = g.boundingSphere.radius < 2.6; }
    if (!small) { (A.big[mat] ||= []).push(g); return; }
    g.computeBoundingSphere();
    const c = g.boundingSphere.center, k = Math.floor(c.x / 240) + ',' + Math.floor(c.z / 240);
    ((A.small[mat] ||= {})[k] ||= []).push(g);
  }
  function finishArea() {
    const mk = (gs, k) => {
      const geo = G.mergeGeometries(gs);
      if (!geo) { console.warn('[world-amusement] merge failed', A.name, k); return null; }
      const m = new THREE.Mesh(geo, MAT[k]); G.scene.add(m); return m;
    };
    for (const [k, gs] of Object.entries(A.big)) { const m = mk(gs, k); if (m && !NOAIM.has(k)) G.aimTargets.push(m); }
    for (const [k, cells] of Object.entries(A.small)) for (const gs of Object.values(cells)) { const m = mk(gs, k); if (m) G.lod(m, 240); }
    A = null;
  }
  const colBox = (x, y, z, sx, sy, sz, q) => G.addPart(bodyAt(x, z), G.boxShape(sx, sy, sz), x, y, z, q || undefined);
  const colCyl = (x, y, z, rt, rb, h, seg = 12) => G.addPart(bodyAt(x, z), new CANNON.Cylinder(Math.max(rt, 0.05), Math.max(rb, 0.05), h, clamp(seg, 6, 12)), x, y, z);
  const colRod = (a, b, r) => G.addRod(bodyAt((a.x + b.x) / 2, (a.z + b.z) / 2), a, b, r);
  function box(mat, c, x, y, z, sx, sy, sz, rot = 0, solid = true, small) {
    put(mat, gBox(c, x, y, z, sx, sy, sz, rot), small);
    if (solid) colBox(x, y, z, sx, sy, sz, rot ? rotQ(rot) : null);
  }
  function cyl(mat, c, x, y, z, rt, rb, h, seg = 12, solid = true, small, open = false) {
    put(mat, gCyl(c, x, y, z, rt, rb, h, seg, open), small);
    if (solid) colCyl(x, y, z, rt, rb, h, seg);
  }
  function rod(mat, c, a, b, r, solid = true, small, seg = 6) { put(mat, gRod(c, a, b, r, seg), small); if (solid) colRod(a, b, Math.max(r, 0.15)); }
  function ball(mat, c, x, y, z, r, solid = true, small, detail = 1, s) {
    put(mat, gBall(c, x, y, z, r, detail, s), small);
    if (solid) G.addPart(bodyAt(x, z), new CANNON.Sphere(r * (s ? Math.min(s[0], s[1], s[2]) : 1)), x, y, z);
  }
  let bulbN = 0;
  function bulb(x, y, z, c, s = 0.25, mat) {
    const n = bulbN++;
    put(mat || ((n & 1) ? 'glowA' : 'glowB'), gBulb(c || BULB_COLS[n % BULB_COLS.length], x, y, z, s), false);
  }
  // a sagging string of coloured bulbs with a thin wire
  function bulbString(a, b, sag = 0.8, step = 1.7) {
    const n = Math.max(2, Math.round(a.distanceTo(b) / step)); let prev = a;
    for (let i = 1; i <= n; i++) {
      const t = i / n, p = V3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t);
      if (i < n) bulb(p.x, p.y - 0.18, p.z);
      if (i % 3 === 0 || i === n) { put('paint', gRod('#2a2a30', prev, p, 0.03, 3), true); prev = p; }
    }
  }
  // 8:1 sign from the atlas; plane sits 0.32 in front of an optional backing box
  function sign(row, x, y, z, w, yaw = 0, backCol = '#1a1424') {
    const h = w / 8, g = tint(new THREE.PlaneGeometry(w, h), '#ffffff');
    const uv = g.attributes.uv, v0 = 1 - (row + 1) / 8, v1 = 1 - row / 8;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? v1 - 0.004 : v0 + 0.004);
    g.rotateY(yaw); g.translate(x + Math.sin(yaw) * 0.32, y, z + Math.cos(yaw) * 0.32); put('sign', g, false);
    if (backCol) box('paint', backCol, x, y, z, w + 0.6, h + 0.6, 0.6, yaw, true, false);
  }
  function postSign(row, x, z, w, yaw, y) {
    const lx = Math.cos(yaw), lz = -Math.sin(yaw), o = w / 2 - 0.6;
    for (const s of [-1, 1]) rod('paint', '#2b2b35', V3(x + lx * s * o, G0, z + lz * s * o), V3(x + lx * s * o, y, z + lz * s * o), 0.16, true, true);
    sign(row, x, y, z, w, yaw); sign(row, x, y, z, w, yaw + Math.PI, null);
  }

  const anim = { carousel: null, spinner: null, drop: null, jets: null, coaster: null, blades: [], beams: [] };

  // =====================================================================================
  // NÖJESÖN
  // =====================================================================================
  const STALL_COLS = [['#e2453c', '#f6efe2'], ['#2f7de1', '#ffffff'], ['#f4b81c', '#e2453c'], ['#2fb37a', '#fff3d6'], ['#b04ad8', '#ffd84a'], ['#ff7a3a', '#ffffff']];
  let stallN = 0;
  function stall(x, z, yaw) {
    const [cA, cB] = STALL_COLS[stallN++ % STALL_COLS.length];
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    let p = at(0, 0); box('paint', cA, p[0], G0 + 1.3, p[1], 4, 2.6, 3, yaw);
    p = at(0, 0.45); box('paint', cB, p[0], G0 + 2.95, p[1], 4.6, 0.3, 4.2, yaw);                        // awning
    p = at(0, 2.5); box('paint', cA, p[0], G0 + 2.6, p[1], 4.6, 0.5, 0.12, yaw, false, true);           // valance
    p = at(0, 1.62); box('paint', '#f4ead6', p[0], G0 + 1.05, p[1], 3.8, 0.12, 0.3, yaw, false, true);  // counter
    p = at(0, 1.56); put('glow', gBox('#ffe7b0', p[0], G0 + 2.4, p[1], 3.6, 0.1, 0.1, yaw), false);
    p = at(0, -0.6); box('paint', cB, p[0], G0 + 3.55, p[1], 3, 0.9, 0.15, yaw, false, true);           // name board
    for (let i = 0; i < 6; i++) { const q = at(-2.1 + i * 0.84, 2.6); bulb(q[0], G0 + 2.3, q[1]); }
  }
  // tall palms (16-24 m) you can swing from: trunk collider plus a crown sphere the webs stick to
  function palm(x, z, y0 = G0) {
    const h = R(16, 24), top = V3(x + R(-3, 3), y0 + h, z + R(-3, 3));
    rod('paint', '#7d5c3c', V3(x, y0, z), top, 0.6, true, false, 7);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + R(0, 0.5);
      const g = tint(new THREE.BoxGeometry(2.2, 0.2, 9), i % 2 ? '#3f8a3a' : '#4f9a40');
      g.translate(0, 0, 4.2); g.rotateX(0.42); g.rotateY(a); g.translate(top.x, top.y, top.z); put('paint', g, false);
    }
    put('paint', gBall('#6b4a2a', top.x, top.y - 0.6, top.z, 1.0, 0), true);
    G.addPart(bodyAt(top.x, top.z), new CANNON.Sphere(3.4), top.x, top.y - 1.2, top.z);
  }
  function lampRow(ax, az, bx, bz, step, y = G0 + 0.45, h = 7.5) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step)); let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      rod('paint', '#2d2f3a', V3(x, y, z), V3(x, y + h, z), 0.14, true, true, 6);
      put('glow', gBall('#fff1c9', x, y + h + 0.3, z, 0.42, 0), false);
      const top = V3(x, y + h - 0.2, z); if (prev) bulbString(prev, top, 0.7, 1.5); prev = top;
    }
  }
  function railing(ax, az, bx, bz, y = G0 + 0.45) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.5));
    for (let i = 0; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; put('paint', gRod('#f3efe6', V3(x, y, z), V3(x, y + 1.1, z), 0.05, 4), true); }
    put('paint', gRod('#f3efe6', V3(ax, y + 1.1, az), V3(bx, y + 1.1, bz), 0.07, 6), true);
    colBox((ax + bx) / 2, y + 0.55, (az + bz) / 2, Math.abs(bx - ax) + 0.2, 1.1, Math.abs(bz - az) + 0.2);
  }
  function deckBox(x0, x1, z0, z1, top = G0 + 0.45) {
    const w = x1 - x0, d = z1 - z0, g = gBox('#ffffff', (x0 + x1) / 2, top - 0.25, (z0 + z1) / 2, w, 0.5, d);
    scaleUV(g, w / 3, d / 3); put('deck', g, false); colBox((x0 + x1) / 2, top - 0.25, (z0 + z1) / 2, w, 0.5, d);
  }
  function neonArch(x, z, yaw, span, h, row, cA, cB) {
    const lx = Math.cos(yaw), lz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const s of [-1, 1]) {
      const px = x + lx * s * span / 2, pz = z + lz * s * span / 2;
      box('paint', '#262a63', px, G0 + h / 2, pz, 2.8, h, 2.8, yaw, true, false);
      box('paint', '#f2c94c', px, G0 + h + 0.4, pz, 3.4, 0.8, 3.4, yaw, true, false);
      for (const f of [-1, 1]) put('glow', gBox(cA, px + fx * f * 1.45, G0 + h / 2 + 0.5, pz + fz * f * 1.45, 0.45, h - 2, 0.1, yaw), false);
    }
    for (const [r, c] of [[span / 2, cA], [span / 2 - 1.3, cB]]) {
      const g = tint(new THREE.TorusGeometry(r, 0.42, 6, 32, Math.PI), c); g.rotateY(yaw); g.translate(x, G0 + h + 0.8, z); put('glow', g, false);
    }
    const r = span / 2, cy = G0 + h + 0.8;
    for (let i = 0; i < 8; i++) {
      const a0 = i / 8 * Math.PI, a1 = (i + 1) / 8 * Math.PI;
      colRod(V3(x + lx * Math.cos(a0) * r, cy + Math.sin(a0) * r, z + lz * Math.cos(a0) * r), V3(x + lx * Math.cos(a1) * r, cy + Math.sin(a1) * r, z + lz * Math.cos(a1) * r), 0.5);
    }
    ball('glow', '#ffe9a0', x, cy + r + 1.2, z, 1.1, true, false, 1);
    const sw = span - 3.5, sh = sw / 8;
    sign(row, x, G0 + h - sh / 2 - 0.2, z, sw, yaw); sign(row, x, G0 + h - sh / 2 - 0.2, z, sw, yaw + Math.PI, null);
  }

  function buildLandAndBridge() {
    // four blocks around a lagoon (x -340..-200, z 680..840). The visual land box sits a bit lower than the
    // coloured top slab, so neighbouring slabs touch without any coplanar faces (no z-fighting).
    const PAVE = '#d8c39e', GRASS = '#5f8f45', QUAY = '#a99c88';
    const blocks = [
      [-400, -150, 500, 680, PAVE], [-150, 60, 560, 680, PAVE], [-200, 60, 680, 840, PAVE],
      [-520, -340, 680, 980, GRASS], [-520, -400, 560, 680, GRASS], [-340, -60, 840, 1000, '#d0b995']
    ];
    for (const [x0, x1, z0, z1, top] of blocks) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
      box('paint', QUAY, cx, G0 - 0.6 - 7, cz, w, 14, d, 0, false, false);
      box('paint', top, cx, G0 - 0.3, cz, w, 0.6, d, 0, false, false);
      G.addStaticBox(cx, G0 - 7, cz, w / 2, 7, d / 2);
    }
    // decals: plaza rosette and brick paths
    put('paint', gCyl('#c4573f', -275, G0 + 0.06, 585, 31.5, 31.5, 0.12, 48), false);
    put('paint', gCyl('#ead8b4', -275, G0 + 0.1, 585, 30, 30, 0.2, 48), false);
    box('paint', '#b8664a', -185, G0 + 0.08, 590, 70, 0.16, 6, 0, false, false);
    box('paint', '#b8664a', -275, G0 + 0.08, 640, 8, 0.16, 44, 0, false, false);
    box('paint', '#b8664a', -105, G0 + 0.08, 762, 130, 0.16, 6, 0, false, false);
    box('paint', '#b8664a', -200, G0 + 0.08, 870, 260, 0.16, 6, 0, false, false);
    box('paint', '#4f7f3c', -60, G0 + 0.08, 700, 40, 0.16, 26, 0, false, false);
    box('paint', '#4f7f3c', 20, G0 + 0.08, 640, 50, 0.16, 50, 0, false, false);

    // --- Nöjesbron: pedestrian suspension bridge, city south edge (z 352) -> island (z 508)
    const BX = -275, BZ0 = 352, BZ1 = 508;
    const deckY = z => { const t = clamp((z - BZ0) / (BZ1 - BZ0), 0, 1); return 0.05 + t * 0.95 + 6 * Math.sin(Math.PI * t); };
    for (let z = BZ0; z < BZ1 - 0.01; z += 4) {
      const zb = Math.min(z + 4, BZ1), ya = deckY(z), yb = deckY(zb), len = Math.hypot(zb - z, yb - ya), a = -Math.atan2(yb - ya, zb - z);
      const cz = (z + zb) / 2, cy = (ya + yb) / 2;
      const g = gBox('#ffffff', BX, cy - 0.3, cz, 6, 0.6, len + 0.08, [a, 0, 0]); scaleUV(g, 2, len / 3); put('deck', g, false);
      colBox(BX, cy - 0.3, cz, 6, 0.6, len + 0.08, rotQ([a, 0, 0]));
      box('paint', '#2b6f86', BX, cy - 0.85, cz, 6.6, 0.5, len + 0.08, [a, 0, 0], false, false);   // girder
      for (const s of [-1, 1]) box('paint', '#7cc3cf', BX + s * 3.05, cy + 0.55, cz, 0.12, 1.1, len + 0.05, [a, 0, 0], true, true);
    }
    const TW = '#f1ede4';
    for (const tz of [398, 462]) {
      for (const s of [-1, 1]) {
        box('paint', TW, BX + s * 4.3, 19, tz, 1.5, 42, 1.8, 0, true, false);   // legs y -2..40
        for (const f of [-1, 1]) put('glow', gBox('#ff5fae', BX + s * 4.3, 22, tz + f * 0.95, 0.25, 34, 0.1), false);
      }
      box('paint', TW, BX, deckY(tz) + 11, tz, 10.1, 1.2, 1.8, 0, true, false);
      box('paint', TW, BX, 30, tz, 10.1, 1.2, 1.8, 0, true, false);
      box('paint', '#2b6f86', BX, 40.6, tz, 10.8, 1.4, 2.4, 0, true, false);
      bulb(BX, 42, tz, '#ff3b30', 0.45, 'blink');
    }
    // main cables (solid: they are great to swing from) with bulbs and hangers
    const cableY = z => {
      if (z <= 398) return deckY(356) + 0.8 + (40 - deckY(356) - 0.8) * ((z - 356) / 42);
      if (z >= 462) return 40 - (40 - deckY(505) - 0.8) * ((z - 462) / 43);
      const ym = deckY(430) + 2.6; return ym + (40 - ym) * ((z - 430) / 32) ** 2;
    };
    const zs = [];
    for (let i = 0; i <= 6; i++) zs.push(356 + i * 7);
    for (let i = 1; i <= 16; i++) zs.push(398 + i * 4);
    for (let i = 1; i <= 6; i++) zs.push(462 + i * 43 / 6);
    for (const s of [-1, 1]) {
      const xs = z => BX + s * (z < 398 ? 3.4 + 0.9 * (z - 356) / 42 : z > 462 ? 4.3 - 0.9 * (z - 462) / 43 : 4.3);
      for (let i = 1; i < zs.length; i++) {
        const a = V3(xs(zs[i - 1]), cableY(zs[i - 1]), zs[i - 1]), b = V3(xs(zs[i]), cableY(zs[i]), zs[i]);
        rod('paint', '#e8e4dc', a, b, 0.28, true, false, 6);
        for (let k = 0; k < 2; k++) { const t = (k + 0.5) / 2; bulb(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 0.35, a.z + (b.z - a.z) * t); }
        const dy = deckY(b.z);
        if (i < zs.length - 1 && b.y - dy > 2.2) put('paint', gRod('#d9d4ca', b, V3(BX + s * 3.1, dy + 1.1, b.z), 0.06, 4), true);
      }
      box('paint', '#8c8a86', xs(356), deckY(356) + 0.6, 356, 1.6, 1.4, 2.2);
      box('paint', '#8c8a86', xs(505), deckY(505) + 0.6, 505, 1.6, 1.4, 2.2);
    }
    for (let z = 364; z < 504; z += 13) for (const s of [-1, 1]) {
      const y = deckY(z);
      rod('paint', '#2d2f3a', V3(BX + s * 2.8, y, z), V3(BX + s * 2.8, y + 3.6, z), 0.08, true, true, 6);
      put('glow', gBox('#fff0c8', BX + s * 2.8, y + 3.75, z, 0.4, 0.3, 0.4), false);
    }
    return { BX };
  }

  function buildPlazaAndBoardwalk() {
    neonArch(-275, 532, Math.PI, 36, 14, 0, '#ff4fa3', '#4fe3ff');
    const mast = (x, z, h, c = '#262a63') => {
      rod('paint', c, V3(x, G0, z), V3(x, G0 + h, z), 0.28, true, false, 8);
      put('glow', gBall('#fff0c8', x, G0 + h + 0.4, z, 0.5, 0), false);
      return V3(x, G0 + h, z);
    };
    const M = [mast(-325, 520, 10), mast(-225, 520, 10), mast(-325, 640, 10), mast(-225, 640, 10)];
    cyl('paint', '#b39b75', -275, G0 + 0.35, 610, 6, 6.4, 0.7, 24);
    for (let i = 0; i < 28; i++) { const a = R(0, TAU), r = R(1.5, 5.4); put('paint', gBall(BULB_COLS[i % 6], -275 + Math.sin(a) * r, G0 + 0.85, 610 + Math.cos(a) * r, 0.35, 0), true); }
    const C0 = mast(-275, 610, 15, '#f2c94c');
    const AP = [V3(-293, G0 + 14.8, 532), V3(-257, G0 + 14.8, 532)];
    for (const m of [...M, ...AP]) bulbString(C0, m, 1.2);
    bulbString(M[0], M[2], 1); bulbString(M[1], M[3], 1); bulbString(M[2], M[3], 1);
    bulbString(M[0], AP[0], 0.8); bulbString(M[1], AP[1], 0.8);
    // kiosks around the plaza
    for (const z of [550, 566, 582, 598, 614]) { stall(-336, z, Math.PI / 2); stall(-214, z, -Math.PI / 2); }
    // north row behind the promenade, east row along the lagoon, rows in the east and south parts
    for (const x of [-330, -316, -302, -248, -234, -220]) stall(x, 655, 0);
    for (const z of [700, 714, 728, 742, 784, 798, 812, 826]) stall(-174, z, -Math.PI / 2);
    for (const x of [-136, -122, -16, -2, 12]) stall(x, 575, 0);
    for (let x = -325; x <= -70; x += 17) stall(x, 988, Math.PI);
    postSign(6, -168, 763, 12, -Math.PI / 2, G0 + 5);

    // boardwalk promenades around the lagoon, a pier into it
    deckBox(-340, -184, 662, 686);
    deckBox(-206, -184, 686, 834);
    deckBox(-340, -184, 834, 852);
    deckBox(-276, -264, 686, 730);
    for (let x = -336; x < -186; x += 6) rod('paint', '#5a4632', V3(x, -3, 685), V3(x, G0, 685), 0.25, true, true);
    for (let z = 690; z < 834; z += 6) rod('paint', '#5a4632', V3(-205, -3, z), V3(-205, G0, z), 0.25, true, true);
    for (let x = -336; x < -206; x += 6) rod('paint', '#5a4632', V3(x, -3, 835), V3(x, G0, 835), 0.25, true, true);
    for (let z = 690; z < 730; z += 6) for (const x of [-275.4, -264.6]) rod('paint', '#5a4632', V3(x, -3, z), V3(x, G0, z), 0.25, true, true);
    railing(-340, 685.8, -276, 685.8); railing(-264, 685.8, -206, 685.8);
    railing(-205.8, 686, -205.8, 834);
    railing(-340, 834.2, -206, 834.2);
    railing(-275.8, 686, -275.8, 730); railing(-264.2, 686, -264.2, 730); railing(-276, 729.8, -264, 729.8);
    railing(-339.8, 686, -339.8, 834);   // the lagoon's west quay (coaster side)
    lampRow(-338, 684.5, -186, 684.5, 15);
    lampRow(-204.5, 690, -204.5, 832, 15);
    lampRow(-338, 835.5, -188, 835.5, 15);
    // gazebo at the end of the lagoon pier
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; rod('paint', '#f3efe6', V3(-270 + Math.sin(a) * 4.5, G0 + 0.45, 724 + Math.cos(a) * 4.5), V3(-270 + Math.sin(a) * 4.5, G0 + 5, 724 + Math.cos(a) * 4.5), 0.15, true, true); }
    put('tent', gCyl('#ffffff', -270, G0 + 6.2, 724, 0.4, 6, 2.4, 24), false); colCyl(-270, G0 + 6.2, 724, 0.4, 6, 2.4, 12);
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; bulb(-270 + Math.sin(a) * 6.05, G0 + 4.85, 724 + Math.cos(a) * 6.05); }
    // fountain island with the comet statue
    cyl('paint', '#8c8478', -270, -0.6, 760, 9, 10.5, 4, 24);
    cyl('paint', '#e9e2d4', -270, G0 + 0.8, 760, 6.5, 6.5, 0.8, 24);
    put('paint', gCyl('#4d8fb8', -270, G0 + 1.25, 760, 6, 6, 0.1, 24), false);
    cyl('paint', '#e9e2d4', -270, G0 + 3.5, 760, 0.6, 0.9, 4.6, 12);
    ball('glow', '#ffe27a', -270, G0 + 7.2, 760, 1.4, true, false, 1);
    for (const [dx, dz, c] of [[2.6, 1.8, '#ff9ac8'], [2.2, -1.2, '#8fe9ff'], [3.4, 0.2, '#ffe27a']]) put('glow', gRod(c, V3(-270, G0 + 7.2, 760), V3(-270 + dx, G0 + 5.6, 760 + dz), 0.22, 5), false);
    {
      const js = [];
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, g = new THREE.CylinderGeometry(0.12, 0.3, 5, 6, 1, true); g.translate(Math.sin(a) * 4.3, 2.5, Math.cos(a) * 4.3); js.push(g); }
      const c = new THREE.CylinderGeometry(0.15, 0.4, 9, 8, 1, true); c.translate(0, 4.5, 0); js.push(c);
      const m = new THREE.Mesh(G.mergeGeometries(js), jetMat); m.position.set(-270, G0 + 1.2, 760); G.scene.add(m); G.lod(m, 320);
      anim.jets = m;
    }
    // swan pedal boats
    for (const [x, z, yaw] of [[-310, 722, 0.6], [-232, 800, 2.4], [-302, 812, -2.2], [-226, 716, -0.8]]) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      box('paint', '#f6f3ee', x, -0.55, z, 1.8, 0.9, 2.8, yaw, true, true);
      put('paint', gRod('#f6f3ee', V3(x + fx * 0.9, -0.2, z + fz * 0.9), V3(x + fx * 1.3, 1.6, z + fz * 1.3), 0.18), true);
      put('paint', gBall('#f6f3ee', x + fx * 1.4, 1.75, z + fz * 1.4, 0.35, 0), true);
      put('paint', gBall('#f08a24', x + fx * 1.8, 1.7, z + fz * 1.8, 0.14, 0), true);
    }
    // east viewing pier: the jump-off point for the anchor chain to Fästningen
    deckBox(58, 80, 744, 756);
    for (let x = 62; x <= 78; x += 4) for (const z of [744.6, 755.4]) rod('paint', '#5a4632', V3(x, -3, z), V3(x, G0, z), 0.25, true, true);
    railing(60, 744.2, 80, 744.2); railing(60, 755.8, 80, 755.8);
    lampRow(79.4, 745, 79.4, 755, 10);
    // palms
    for (const [x, z] of [[-350, 540], [-350, 600], [-200, 540], [-200, 600], [-160, 700], [-160, 790], [-155, 845], [-320, 962], [-205, 968],
      [40, 600], [40, 825], [-440, 640], [-420, 905], [-80, 700], [30, 700], [-380, 520], [-170, 520]]) palm(x, z);
  }

  // --- Kometen: steel coaster on a closed spline with a lift hill, a 50 m drop and a vertical loop.
  // The rail tops are walkable: one box collider per 2 m segment, oriented with the track frame.
  function buildCoaster() {
    const LX = -485, LZ = 838, LR = 15, LB = 4.5, LDR = 10, LCY = LB + LR;
    const pts = [[-358, 4.5, 720], [-358, 4.5, 690], [-360, 5, 655], [-368, 7, 618], [-392, 10, 594], [-430, 12, 585], [-470, 14, 592], [-494, 18, 615],
      [-500, 30, 655], [-501, 44, 695], [-500, 52, 722], [-499, 53, 738], [-497, 41, 758], [-494, 20, 781], [-490, 7, 800], [-487, 4.5, 816]];
    for (let k = 0; k <= 20; k++) { const th = k / 20 * TAU; pts.push([LX + LDR * k / 20, LCY - LR * Math.cos(th), LZ + LR * Math.sin(th)]); }
    pts.push([-474, 4.5, 862], [-471, 6, 882], [-466, 16, 905], [-458, 30, 928], [-446, 36, 946], [-428, 34, 962], [-404, 28, 969], [-381, 22, 960],
      [-365, 15, 938], [-356, 8, 910], [-353, 21, 882], [-354, 9, 855], [-355, 17, 829], [-356, 7, 800], [-357, 4.6, 772], [-358, 4.5, 746]);
    const curve = new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], p[1], p[2])), true, 'centripetal');
    const L = curve.getLength(), N = Math.round(L / 2), ds = L / N;
    const P = curve.getSpacedPoints(N).slice(0, N);
    for (const p of P) p.y = Math.max(p.y, 3.6);
    const T = P.map((p, i) => V3().subVectors(P[(i + 1) % N], P[(i - 1 + N) % N]).normalize());
    const nearLoop = p => p.x > LX - 7 && p.x < LX + LDR + 7 && p.z > LZ - LR - 7 && p.z < LZ + LR + 7;
    // track "up": world up kept perpendicular to the track; inside the loop it turns towards the loop centre
    const U = [], Wl = [];
    for (let i = 0; i < N; i++) {
      const p = P[i], t = T[i];
      const inBand = p.x > LX - 3 && p.x < LX + LDR + 3 && Math.abs(Math.hypot(p.y - LCY, p.z - LZ) - LR) < 3.5;
      const w = inBand ? smooth(LCY - LR * 0.85, LCY - LR * 0.4, p.y) : 0;
      const u = V3(0, 1, 0);
      if (w > 0) u.lerp(V3(0, LCY - p.y, LZ - p.z).normalize(), w);
      u.addScaledVector(t, -u.dot(t));
      if (u.lengthSq() < 1e-6) u.set(0, 0, -1).addScaledVector(t, -t.z);
      U.push(u.normalize()); Wl.push(w);
    }
    // bank into the turns (smoothed horizontal curvature)
    const kap = new Float32Array(N), ks = new Float32Array(N), cr = V3();
    for (let i = 0; i < N; i++) { cr.crossVectors(T[(i - 1 + N) % N], T[(i + 1) % N]); kap[i] = -cr.y / (2 * ds); }
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -5; k <= 5; k++) s += kap[(i + k + N) % N]; ks[i] = s / 11; }
    for (let i = 0; i < N; i++) if (!nearLoop(P[i])) { U[i].applyAxisAngle(T[i], clamp(ks[i] * 14, -0.5, 0.5)); U[i].addScaledVector(T[i], -U[i].dot(T[i])).normalize(); }

    const RAIL = '#e0332f', SPINE = '#b52623', SUP = '#f2efe8';
    const m4 = new THREE.Matrix4(), rgt = V3(), upv = V3(), fwd = V3(), mid = V3(), qq = new THREE.Quaternion();
    const piece = (geo, lx, ly, c, small) => {
      geo.applyQuaternion(qq);
      geo.translate(mid.x + rgt.x * lx + upv.x * ly, mid.y + rgt.y * lx + upv.y * ly, mid.z + rgt.z * lx + upv.z * ly);
      put('paint', tint(geo, c), small);
    };
    for (let i = 0; i < N; i++) {
      const a = P[i], b = P[(i + 1) % N];
      fwd.subVectors(b, a); const len = fwd.length(); fwd.divideScalar(len);
      upv.addVectors(U[i], U[(i + 1) % N]).normalize();
      rgt.crossVectors(upv, fwd).normalize(); upv.crossVectors(fwd, rgt);
      m4.makeBasis(rgt, upv, fwd); qq.setFromRotationMatrix(m4);
      mid.addVectors(a, b).multiplyScalar(0.5);
      for (const s of [-1, 1]) { const r = new THREE.CylinderGeometry(0.2, 0.2, len + 0.06, 6, 1, true); r.rotateX(Math.PI / 2); piece(r, s * 0.95, -0.2, RAIL, false); }
      piece(new THREE.BoxGeometry(1.6, 0.12, len + 0.04), 0, -0.3, '#3a3d44', false);
      piece(new THREE.BoxGeometry(0.7, 0.7, len + 0.08), 0, -0.95, SPINE, false);
      if (i % 2 === 0) piece(new THREE.BoxGeometry(2.3, 0.18, 0.3), 0, -0.45, '#2a2c33', true);
      colBox(mid.x - upv.x * 0.35, mid.y - upv.y * 0.35, mid.z - upv.z * 0.35, 2.4, 0.7, len + 0.1, qq);
    }
    // supports: single columns for low track, A-frames for the tall parts
    for (let i = 0; i < N; i += 6) {
      const p = P[i], u = U[i];
      if (u.y < 0.85 || p.y < 3.4 || nearLoop(p)) continue;
      const top = V3(p.x - u.x * 1.3, p.y - u.y * 1.3, p.z - u.z * 1.3), h = top.y - G0;
      if (h < 16) rod('paint', SUP, V3(top.x, G0, top.z), top, 0.4, true, undefined, 8);
      else {
        const side = V3().crossVectors(UP, T[i]); side.y = 0; side.normalize().multiplyScalar(h * 0.2);
        const f1 = V3(top.x + side.x, G0, top.z + side.z), f2 = V3(top.x - side.x, G0, top.z - side.z);
        rod('paint', SUP, f1, top, 0.45, true, false, 8); rod('paint', SUP, f2, top, 0.45, true, false, 8);
        for (const k of [0.35, 0.7]) {
          const y = G0 + h * k, s = 1 - k;
          rod('paint', SUP, V3(top.x + side.x * s, y, top.z + side.z * s), V3(top.x - side.x * s, y, top.z - side.z * s), 0.22, true, true, 6);
        }
        box('paint', '#9a948a', f1.x, G0 + 0.3, f1.z, 1.6, 0.6, 1.6, 0, false, true);
        box('paint', '#9a948a', f2.x, G0 + 0.3, f2.z, 1.6, 0.6, 1.6, 0, false, true);
      }
    }
    // the loop is held from one side: struts out to a row of columns at x = LX - 7
    for (let i = 0; i < N; i++) {
      if (Wl[i] < 0.6 || i % 3) continue;
      const p = P[i], cx = LX - 7;
      rod('paint', SUP, V3(p.x - 1.2, p.y, p.z), V3(cx, p.y, p.z), 0.3, true, undefined, 6);
      rod('paint', SUP, V3(cx, G0, p.z), V3(cx, p.y + 0.3, p.z), 0.45, true, false, 8);
    }
    // station: platform, roof, signs and lights
    box('paint', '#9a8f84', -363.2, (G0 + 3.9) / 2, 702.5, 5.6, 3.9 - G0, 45);
    box('paint', '#9a8f84', -367, G0 + 0.95, 702.5, 2, 1.9, 8);
    box('paint', '#e8e2d6', -361, 9.5, 702.5, 14, 0.5, 45);
    box('paint', RAIL, -361, 9.0, 702.5, 14.4, 0.5, 45.4, 0, false, false);
    for (const px of [-367.5, -354.5]) for (const pz of [681, 702, 724]) rod('paint', SUP, V3(px, G0, pz), V3(px, 9.25, pz), 0.25, true, true, 8);
    for (let z = 681; z <= 724; z += 1.5) { bulb(-368.3, 8.6, z); bulb(-353.7, 8.6, z); }
    sign(1, -354.2, 11.3, 702.5, 20, Math.PI / 2); sign(1, -354.2, 11.3, 702.5, 20, -Math.PI / 2, null);
    neonArch(-348, 676, Math.PI / 2, 14, 6, 1, '#4fe3ff', '#ff4fa3');

    // the train: 6 instanced cars running on the same frames
    // open tubs you sit in: floor, low walls with a red rim, a bench with a backrest (local +z = forward)
    const cg = [gBox('#ffcf3a', 0, 0.375, 0, 2.0, 0.45, 2.4), gBox('#2a2c33', 0, 0.12, 0, 1.7, 0.25, 1.8),
      gBox('#1d2030', 0, 0.7, -0.45, 1.7, 0.2, 0.8), gBox('#1d2030', 0, 1.15, -0.9, 1.7, 0.9, 0.15)];
    for (const s of [-1, 1]) {
      cg.push(gBox('#ffcf3a', s * 0.94, 0.9, 0, 0.12, 0.6, 2.4), gBox('#ffcf3a', 0, 0.9, s * 1.14, 2.0, 0.6, 0.12));
      cg.push(gBox('#e2453c', s * 0.94, 1.22, 0, 0.16, 0.06, 2.44), gBox('#e2453c', 0, 1.22, s * 1.14, 2.04, 0.06, 0.16));
    }
    const train = new THREE.InstancedMesh(G.mergeGeometries(cg), MAT.paint, 6);
    train.frustumCulled = false; G.scene.add(train);
    const lift = P.map((p, i) => p.x < -488 && p.z > 600 && p.z < 736 && T[i].y > 0.03);
    const brake = P.map((p, i) => p.x > -366 && p.z > 676 && p.z < 765 && T[i].z < -0.9);
    let s0 = 0, best = 1e9;
    P.forEach((p, i) => { const d = (p.x + 358) ** 2 + (p.z - 705) ** 2; if (d < best) { best = d; s0 = i * ds; } });
    anim.coaster = { P, T, U, N, ds, L, lift, brake, train, s: s0, v: 4, h: 5 };
  }

  // --- Fallet: ~100 m drop tower
  function buildDropTower() {
    const x = -250, z = 930;
    box('paint', '#3b2a5e', x, G0 + 1.5, z, 14, 3, 14);          // plinth, top y 4
    box('paint', '#efeaf4', x, 54, z, 5, 100, 5);                // column y 4..104
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put('glow', gBox('#ffd23a', x + sx * 2.56, 54, z + sz * 2.56, 0.25, 99, 0.25), false);
    const faces = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (let y = 6; y < 100; y += 9.6) for (const [nx, nz] of faces) {
      const tx = nz, tz = nx, o = 2.75;
      put('paint', gRod('#9a8fb0', V3(x + nx * o - tx * 2.3, y, z + nz * o - tz * 2.3), V3(x + nx * o + tx * 2.3, y + 9.6, z + nz * o + tz * 2.3), 0.15, 4), true);
      put('paint', gRod('#9a8fb0', V3(x + nx * o + tx * 2.3, y, z + nz * o + tz * 2.3), V3(x + nx * o - tx * 2.3, y + 9.6, z + nz * o - tz * 2.3), 0.15, 4), true);
    }
    box('paint', '#d02f8f', x, 106.5, z, 9, 5, 9);               // cap, top y 109
    for (const [nx, nz] of faces) {
      box('paint', '#f2c94c', x + nx * 4.4, 109.4, z + nz * 4.4, nx ? 0.3 : 9, 0.8, nz ? 0.3 : 9, 0, true, true);
      sign(2, x + nx * 4.5, 106.5, z + nz * 4.5, 8, Math.atan2(nx, nz), null);
      for (let k = 0; k < 7; k++) { const t = -3.9 + k * 1.3; bulb(x + nx * 4.6 + nz * t, 104.2, z + nz * 4.6 + nx * t); }
    }
    rod('paint', '#5a5a66', V3(x, 109, z), V3(x, 120, z), 0.3, true, true, 6);
    bulb(x, 120.5, z, '#ff3b30', 0.5, 'blink');
    postSign(2, x, z - 12, 10, Math.PI, G0 + 4.5);
    // the ring gondola (animated)
    const gg = [gCyl('#2b2b3a', 0, 0, 0, 5.2, 5.2, 1.2, 16)];
    for (let k = 0; k < 16; k++) {
      const a = (k + 0.5) / 16 * TAU;
      gg.push(gBox(k % 2 ? '#ffd23a' : '#d02f8f', Math.sin(a) * 5.6, -0.2, Math.cos(a) * 5.6, 1.0, 1.5, 0.5, a));
      gg.push(gBox('#1d2030', Math.sin(a) * 5.9, -1.1, Math.cos(a) * 5.9, 0.5, 0.7, 0.3, a));
    }
    const m = new THREE.Mesh(G.mergeGeometries(gg), MAT.paint); m.position.set(x, 6, z); G.scene.add(m);
    anim.drop = m;
  }

  // --- Cirkus Stella: striped big top with bulb strings
  function buildCircus() {
    const x = -130, z = 930;
    put('paint', gCyl('#c9a876', x, G0 + 0.1, z, 44, 44, 0.2, 48), false);
    put('tent', gCyl('#ffffff', x, G0 + 5, z, 26, 26, 10, 40, true), false); colCyl(x, G0 + 5, z, 26, 26, 10, 12);
    put('tent', gCyl('#ffffff', x, G0 + 20, z, 1.2, 28, 20, 40, true), false); colCyl(x, G0 + 20, z, 1.2, 28, 20, 12);
    put('paint', gCyl('#f2c94c', x, G0 + 10.6, z, 28.2, 28.2, 0.6, 40, true), false);
    rod('paint', '#f2c94c', V3(x, G0 + 30, z), V3(x, G0 + 40, z), 0.35, true, false, 8);
    box('paint', '#e2453c', x + 1.6, G0 + 38.6, z, 3, 1.8, 0.1, 0, false, false);
    ball('glow', '#ffe27a', x, G0 + 40.6, z, 0.8, false, false, 1);
    box('paint', '#c0392b', x, G0 + 4.5, z - 26.5, 11, 9, 3);
    box('paint', '#1a0f1f', x, G0 + 3.2, z - 28.05, 6, 6.4, 0.1, 0, false, false);
    sign(3, x, G0 + 9.6, z - 28.4, 16, Math.PI);
    for (let i = 0; i <= 14; i++) bulb(x - 5.6 + i * 0.8, G0 + 9.2, z - 28.15);
    for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) bulb(x + s * 5.6, G0 + 0.8 + i * 0.8, z - 28.15);
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) / 12 * TAU, sx = x + Math.sin(a) * 40, sz = z + Math.cos(a) * 40;
      rod('paint', '#5a3a2a', V3(sx, G0, sz), V3(sx, G0 + 3.2, sz), 0.12, true, true, 6);
      bulbString(V3(x, G0 + 37, z), V3(sx, G0 + 3.1, sz), 1.0, 1.8);
    }
    // small side tent
    put('tent', gCyl('#ffffff', -75, G0 + 2, 905, 8, 8, 4, 24, true), false); colCyl(-75, G0 + 2, 905, 8, 8, 4, 12);
    put('tent', gCyl('#ffffff', -75, G0 + 8, 905, 0.6, 9, 8, 24, true), false); colCyl(-75, G0 + 8, 905, 0.6, 9, 8, 12);
    ball('glow', '#ff9ac8', -75, G0 + 12.6, 905, 0.5, false, false, 0);
  }

  // --- Karusellen: static deck, canopy and collider; horses and lights rotate
  function buildCarousel() {
    const x = -110, z = 640;
    cyl('paint', '#f2c94c', x, G0 + 0.25, z, 11.8, 12, 0.5, 32);
    cyl('paint', '#c0392b', x, G0 + 0.85, z, 11, 11, 0.7, 32);
    colCyl(x, G0 + 5.6, z, 3.2, 3.2, 6.8, 12);   // the drum is round, so a static collider matches it while it spins
    put('tent', gCyl('#ffffff', x, G0 + 11.4, z, 0.6, 12.4, 3.6, 32), false); colCyl(x, G0 + 11.4, z, 0.6, 12.4, 3.6, 12);
    ball('paint', '#f2c94c', x, G0 + 13.6, z, 0.8, false, false, 1);
    for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; bulb(x + Math.sin(a) * 12.5, G0 + 9.5, z + Math.cos(a) * 12.5); }
    postSign(5, x, z - 17, 10, Math.PI, G0 + 4.5);
    const pg = [gCyl('#f6e7c1', 0, G0 + 5.6, 0, 3.2, 3.2, 6.8, 16), gCyl('#7a2a8f', 0, G0 + 8.9, 0, 11.8, 11.8, 1.0, 32, true)], gg = [];
    const HC = ['#ffffff', '#2b2b2b', '#a8693a', '#f2a7c3', '#e8d9b0'];
    for (const [r, n] of [[6, 10], [9, 14]]) for (let i = 0; i < n; i++) {
      const a = (i + (r === 9 ? 0.5 : 0)) / n * TAU, hx = Math.sin(a) * r, hz = Math.cos(a) * r, yaw = a + Math.PI / 2, hy = G0 + 3.2 + ((i * 7) % 5) * 0.25;
      const c = HC[(i + r) % 5], fx = Math.sin(yaw), fz = Math.cos(yaw);
      pg.push(gRod('#e3c76a', V3(hx, G0 + 1.2, hz), V3(hx, G0 + 8.4, hz), 0.07, 4));
      pg.push(gBox(c, hx, hy, hz, 0.5, 0.75, 1.7, yaw));
      pg.push(gBox(c, hx + fx * 0.85, hy + 0.6, hz + fz * 0.85, 0.4, 0.9, 0.45, yaw));
      pg.push(gBox('#c0392b', hx, hy + 0.42, hz, 0.55, 0.12, 0.6, yaw));
      for (const l of [-0.6, 0.6]) pg.push(gBox(c, hx + fx * l, hy - 0.65, hz + fz * l, 0.16, 0.6, 0.16, yaw));
    }
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; gg.push(gBulb(BULB_COLS[i % 6], Math.sin(a) * 11.95, G0 + 8.9, Math.cos(a) * 11.95, 0.2)); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; gg.push(gBulb('#fff2c0', Math.sin(a) * 3.3, G0 + 8.6, Math.cos(a) * 3.3, 0.22)); }
    const m1 = new THREE.Mesh(G.mergeGeometries(pg), MAT.paint), m2 = new THREE.Mesh(G.mergeGeometries(gg), MAT.glow);
    for (const m of [m1, m2]) { m.position.set(x, 0, z); G.scene.add(m); G.lod(m, 320); }
    anim.carousel = [m1, m2];
  }

  // --- Virveln: chain swing ride; tower static, canopy + chairs spin and tilt
  function buildSpinner() {
    const x = -20, z = 760, HY = 26;
    cyl('paint', '#5b2a86', x, G0 + 0.4, z, 16, 16.5, 0.8, 32);
    cyl('paint', '#e8e4ee', x, (G0 + 0.8 + HY) / 2, z, 1.8, 2.4, HY - G0 - 0.8, 16);
    cyl('paint', '#f2c94c', x, HY - 0.5, z, 3, 3, 1, 16);
    colCyl(x, HY + 0.6, z, 3.5, 8.5, 1.6, 12);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) put('glow', gBox('#6dff8a', x + Math.sin(a) * 2.2, (G0 + HY) / 2, z + Math.cos(a) * 2.2, 0.25, HY - 4, 0.25), false);
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; put('paint', gRod('#f2c94c', V3(x + Math.sin(a) * 15.6, G0 + 0.8, z + Math.cos(a) * 15.6), V3(x + Math.sin(a) * 15.6, G0 + 1.9, z + Math.cos(a) * 15.6), 0.06, 4), true); }
    postSign(4, x, z - 19, 10, Math.PI, G0 + 4.5);
    const pg = [gCyl('#7a3fc4', 0, 0.6, 0, 3.5, 8.5, 1.6, 24), gCyl('#f2c94c', 0, 2.65, 0, 0.4, 3.5, 2.5, 24)], gg = [];
    const SC = ['#e2453c', '#2f7de1', '#f4b81c', '#2fb37a', '#ff7ab8', '#ffffff'];
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * TAU, sx = Math.sin(a), sz = Math.cos(a);
      const top = V3(sx * 7.8, -0.2, sz * 7.8), seat = V3(sx * 12.4, -6.8, sz * 12.4);
      pg.push(gRod('#d9d4ca', top, V3(seat.x, seat.y + 1.1, seat.z), 0.05, 3));
      pg.push(gBox(SC[k % 6], seat.x, seat.y, seat.z, 0.9, 0.18, 0.9, a));
      pg.push(gBox(SC[k % 6], seat.x + sx * 0.4, seat.y + 0.5, seat.z + sz * 0.4, 0.9, 0.9, 0.12, a));
    }
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU; gg.push(gBulb(BULB_COLS[i % 6], Math.sin(a) * 8.6, -0.25, Math.cos(a) * 8.6, 0.22)); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; gg.push(gBulb('#fff2c0', Math.sin(a) * 3.6, 1.45, Math.cos(a) * 3.6, 0.2)); }
    const m1 = new THREE.Mesh(G.mergeGeometries(pg), MAT.paint), m2 = new THREE.Mesh(G.mergeGeometries(gg), MAT.glow);
    for (const m of [m1, m2]) { m.position.set(x, HY, z); G.scene.add(m); G.lod(m, 450); }
    anim.spinner = [m1, m2];
  }

  // =====================================================================================
  // ANCHOR CHAIN (Nöjesön east pier -> Fästningen west shore), gaps <= 90 m
  // =====================================================================================
  function buoyMast(x, z) {
    cyl('paint', '#d8342c', x, -1.6, z, 4.2, 4.2, 2.4, 16);
    cyl('paint', '#f2efe8', x, 0.3, z, 4.2, 4.2, 1.4, 16);
    cyl('paint', '#d8342c', x, 1.6, z, 4.2, 4.2, 1.2, 16);
    cyl('paint', '#5d6068', x, 2.4, z, 4.7, 4.7, 0.4, 16);
    for (const [ox, oz] of [[-2.6, 0], [2.6, 0], [0, -2.6], [0, 2.6]]) rod('paint', '#c9c4ba', V3(x + ox, 2.6, z + oz), V3(x + ox * 0.3, 11, z + oz * 0.3), 0.18, true, true);
    rod('paint', '#ece8e0', V3(x, 2.6, z), V3(x, 34, z), 0.55, true, false, 8);
    rod('paint', '#ece8e0', V3(x - 4.5, 29, z), V3(x + 4.5, 29, z), 0.3, true, false);
    bulb(x, 34.7, z, '#ff3b30', 0.6, 'blink');
    for (const ox of [-4.5, 4.5]) bulb(x + ox, 28.5, z, '#7dff8a', 0.35, 'glow');
    for (const [ox, oz] of [[-4.4, 0], [4.4, 0], [0, -4.4], [0, 4.4]]) {
      const a = V3(x, 33, z), b = V3(x + ox, 2.7, z + oz);
      rod('paint', '#3a3c44', a, b, 0.06, true, true, 4);
      for (let k = 1; k < 10; k++) { const t = k / 10; bulb(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 0.2, a.z + (b.z - a.z) * t, '#fff3d0', 0.22, 'glow'); }
    }
  }
  function turbine(x, z) {
    cyl('paint', '#e6c341', x, 1.5, z, 4.5, 4.5, 5, 16);
    cyl('paint', '#6b6f78', x, 4.25, z, 6.5, 6.5, 0.5, 16);
    cyl('paint', '#eef0f2', x, 38.5, z, 1.7, 2.8, 68, 14);         // tower 4.5..72.5
    box('paint', '#eef0f2', x, 74.6, z + 1.5, 4.2, 4.2, 11);       // nacelle
    const hub = tint(new THREE.CylinderGeometry(0.4, 2.1, 3.2, 12), '#eef0f2'); hub.rotateX(-Math.PI / 2); hub.translate(x, 74.6, z - 5.6); put('paint', hub, false);
    colBox(x, 74.6, z - 5.6, 3.6, 3.6, 3.2);
    bulb(x, 77.2, z + 5.5, '#ff3b30', 0.5, 'blink');
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; put('paint', gRod('#e6c341', V3(x + Math.sin(a) * 6.2, 4.5, z + Math.cos(a) * 6.2), V3(x + Math.sin(a) * 6.2, 5.6, z + Math.cos(a) * 6.2), 0.06, 4), true); }
    const gs = [];
    for (let k = 0; k < 3; k++) { const b = tint(new THREE.CylinderGeometry(0.25, 1.15, 32, 4), '#f4f5f6'); b.scale(1, 1, 0.35); b.translate(0, 17.2, 0); b.rotateZ(k * TAU / 3); gs.push(b); }
    const m = new THREE.Mesh(G.mergeGeometries(gs), MAT.paint); m.position.set(x, 74.6, z - 6.8); m.rotation.z = x * 0.1; G.scene.add(m);
    anim.blades.push(m);
  }
  function buildChain() {
    beginArea('chain');
    // ruined pier: six concrete pylons with a broken deck (top y 33)
    const px = 105, pz = 750;
    for (const ox of [-7, 0, 7]) for (const oz of [-3, 3]) {
      box('paint', '#8d8478', px + ox, 14, pz + oz, 2.4, 34, 2.4, 0, true, false);
      box('paint', '#5d564d', px + ox, -0.2, pz + oz, 2.7, 1.8, 2.7, 0, false, true);
    }
    box('paint', '#7a6a58', px, 32, pz, 19, 2, 9);
    box('paint', '#6c5d4c', px + 11.5, 31, pz + 1, 5, 1.2, 6, [0, 0.2, -0.35]);
    for (const oz of [-3, 3]) box('paint', '#6f665b', px, 14, pz + oz, 16.4, 1.2, 1.4);
    rod('paint', '#3a3a40', V3(px - 8, 33, pz - 4), V3(px - 8, 39, pz - 4), 0.15, true, true);
    put('glow', gBall('#ffd27a', px - 8, 39.4, pz - 4, 0.45, 0), false);
    for (let i = 0; i < 4; i++) { const x = 84 + i * 4.5, z = 750 + (i % 2 ? 2 : -2); rod('paint', '#6b5640', V3(x, -3, z), V3(x, 2 + i * 0.4, z), 0.35, true, true); }
    buoyMast(160, 785);
    turbine(215, 745);
    buoyMast(255, 815);
    turbine(150, 905);
    finishArea();
  }

  // =====================================================================================
  // FÄSTNINGEN – Järnkråkan's base
  // =====================================================================================
  function buildFortress() {
    beginArea('fortress');
    const STONE = '#4a4850', STONE2 = '#57545c', DARK = '#2c2b31', CROW = '#1d1c24', RED = '#ff2a1a', NEON = '#ff3020';
    // plateau (walk surface y 4) with a rugged rim of boulders
    box('rock', '#3b393f', 465, FG - 0.6 - 9, 810, 352, 18, 382, 0, false, false);
    box('paint', '#2f3036', 465, FG - 0.3, 810, 350, 0.6, 380, 0, false, false);
    G.addStaticBox(465, FG - 9, 810, 175, 9, 190);
    const RC = ['#45434a', '#38363c', '#4f4c52', '#302f35'];
    const rimRock = (x, z) => ball('rock', RC[Math.floor(G.rand() * 4)], x, R(-5, 1), z, R(7, 13), true, false, 1);
    for (let x = 290; x <= 640; x += 19) { if (x < 396 || x > 454) rimRock(x + R(-4, 4), 620 - R(1, 6)); rimRock(x + R(-4, 4), 1000 + R(1, 6)); }
    for (let z = 630; z <= 990; z += 19) { if (z < 785 || z > 850) rimRock(290 - R(1, 6), z + R(-4, 4)); rimRock(640 + R(1, 6), z + R(-4, 4)); }
    for (const [x, z, r] of [[322, 662, 14], [612, 700, 12], [606, 972, 15], [325, 970, 13], [600, 840, 10]]) ball('rock', '#3d3b41', x, FG + r * 0.25, z, r, true, false, 1);

    // outer curtain walls (x 380..560, z 700..920), gate in the west wall at z 834..846
    const WH = 16;
    function wall(x0, z0, x1, z1) {
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      box('paint', STONE, cx, FG + WH / 2, cz, alongX ? L : 4, WH, alongX ? 4 : L, 0, true, false);
      box('paint', DARK, cx, FG + 1.5, cz, alongX ? L : 5.2, 3, alongX ? 5.2 : L, 0, true, false);
      box('paint', DARK, cx, FG + WH - 0.6, cz, alongX ? L : 4.6, 0.8, alongX ? 4.6 : L, 0, false, false);
      for (let s = 2; s < L - 1; s += 3.4) for (const e of [-1, 1]) {
        const mx = alongX ? Math.min(x0, x1) + s : cx + e * 1.6, mz = alongX ? cz + e * 1.6 : Math.min(z0, z1) + s;
        box('paint', STONE2, mx, FG + WH + 0.7, mz, alongX ? 1.7 : 0.8, 1.4, alongX ? 0.8 : 1.7, 0, true, true);
      }
      for (let s = 12; s < L - 4; s += 24) {
        const lx = alongX ? Math.min(x0, x1) + s : cx - 1.6, lz = alongX ? cz - 1.6 : Math.min(z0, z1) + s;
        bulb(lx, FG + WH + 1.65, lz, RED, 0.3, 'blink');
      }
    }
    wall(380, 700, 560, 700); wall(380, 920, 560, 920); wall(560, 700, 560, 920); wall(380, 700, 380, 834); wall(380, 846, 380, 920);
    for (const gz of [830, 850]) {
      box('paint', STONE2, 380, FG + 13, gz, 8, 26, 8);
      box('paint', DARK, 380, FG + 26.4, gz, 9, 0.8, 9);
      bulb(375.6, FG + 22, gz, RED, 0.4, 'blink');
      put('glow', gBox('#ff4a2a', 375.9, FG + 17, gz, 0.1, 4, 0.7), false);
    }
    box('paint', DARK, 380, FG + 14, 840, 8, 6, 12.2);
    sign(7, 376, FG + 14, 840, 11, -Math.PI / 2, null);
    box('paint', '#2a2b30', 385.5, FG + 5.5, 834.8, 7, 11, 0.6, 0.12);    // gate leaves swung open
    box('paint', '#2a2b30', 385.5, FG + 5.5, 845.2, 7, 11, 0.6, -0.12);

    // corner watch towers with sweeping searchlights
    function watchTower(x, z, ph) {
      box('paint', STONE, x, FG + 17, z, 10, 34, 10);
      box('paint', DARK, x, FG + 1.5, z, 11.5, 3, 11.5);
      const PT = FG + 34;
      box('paint', STONE2, x, PT + 0.5, z, 13, 1, 13);                  // platform top PT + 1
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        box('paint', STONE2, x + nx * 6.2, PT + 1.6, z + nz * 6.2, nx ? 0.6 : 13, 1.2, nz ? 0.6 : 13, 0, true, true);
        for (const y of [FG + 12, FG + 24]) put('glow', gBox('#ff5a2a', x + nx * 5.06, y, z + nz * 5.06, nx ? 0.1 : 0.7, 2.4, nz ? 0.1 : 0.7), false);
      }
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rod('paint', DARK, V3(x + sx * 5.8, PT + 1, z + sz * 5.8), V3(x + sx * 5.8, PT + 6.2, z + sz * 5.8), 0.3, true, true);
      put('paint', gCyl('#26252b', x, PT + 8.2, z, 0.3, 9.6, 4, 4, false, Math.PI / 4), false);
      colBox(x, PT + 7, z, 11, 1.6, 11);
      cyl('paint', '#1d1d22', x, PT + 1.8, z, 1.1, 1.1, 1.6, 10, true, true);
      bulb(x, PT + 10.5, z, RED, 0.45, 'blink');
      const g = new THREE.ConeGeometry(13, 130, 18, 1, true); g.translate(0, -65, 0); g.rotateX(-(Math.PI / 2 - 0.3));
      const m = new THREE.Mesh(g, beamMat); m.position.set(x, PT + 2.4, z); m.userData.ph = ph; G.scene.add(m);
      anim.beams.push(m);
    }
    watchTower(380, 700, 0); watchTower(560, 700, 1.6); watchTower(380, 920, 3.1); watchTower(560, 920, 4.7);

    // Kråktornet: octagonal central tower crowned by the iron crow and an antenna
    const TX = 470, TZ = 760, RY = Math.PI / 8;   // rotated so one face looks south at the courtyard
    const oct = (y0, h, rb, rt, c) => { put('paint', gCyl(c, TX, y0 + h / 2, TZ, rt, rb, h, 8, false, RY), false); colCyl(TX, y0 + h / 2, TZ, rt * 0.95, rb * 0.95, h, 12); };
    oct(FG, 30, 17, 16, '#34333a'); oct(FG + 30, 1, 17.5, 17.5, DARK); oct(FG + 31, 40, 12, 10, '#3a3940');
    oct(FG + 71, 1, 13, 13, DARK); oct(FG + 72, 16, 8, 6.5, '#34333a'); oct(FG + 88, 1.2, 10, 10, DARK);   // platform top 93.2
    const ring = (y, r) => { const g = tint(new THREE.TorusGeometry(r, 0.22, 4, 8), NEON); g.rotateX(Math.PI / 2); g.rotateY(RY); g.translate(TX, y, TZ); put('glow', g, false); };
    ring(20, 16.8); ring(FG + 30.5, 17.8); ring(FG + 71.5, 13.3); ring(FG + 88.6, 10.3); ring(55, 11.3);
    const faceWin = (y, r, c = '#ff5a2a', hgt = 4) => {
      for (let k = 0; k < 8; k++) {
        const phi = k / 8 * TAU, a = r * Math.cos(Math.PI / 8) + 0.12;
        if (y < 12 && k === 0) continue;
        put('glow', gBox(c, TX + Math.sin(phi) * a, y, TZ + Math.cos(phi) * a, 0.9, hgt, 0.1, phi), false);
      }
    };
    faceWin(14, 16.67); faceWin(26, 16.27); faceWin(45, 11.5); faceWin(62, 10.65); faceWin(84, 7.25, '#ffb35a', 3);
    const ap = 17 * Math.cos(Math.PI / 8);
    box('paint', '#141318', TX, FG + 3.2, TZ + ap + 0.05, 3.6, 6.4, 0.3, 0, false, false);
    put('glow', gBox(RED, TX, FG + 6.6, TZ + ap + 0.2, 4.6, 0.3, 0.2), false);
    for (const s of [-1, 1]) put('glow', gBox(RED, TX + s * 2.15, FG + 3.3, TZ + ap + 0.2, 0.3, 6.6, 0.2), false);
    // the crow (faces north, towards the city)
    ball('paint', CROW, TX, 99.5, TZ, 4, true, false, 1, [1, 0.9, 1.6]);
    ball('paint', CROW, TX, 104.5, TZ - 5.5, 2.6, true, false, 1);
    { const g = tint(new THREE.CylinderGeometry(0, 1.1, 4.5, 6), '#3a3a44'); g.rotateX(-Math.PI / 2); g.translate(TX, 104.1, TZ - 9.9); put('paint', g, false); colBox(TX, 104.1, TZ - 9.9, 1.6, 1.6, 4.5); }
    for (const s of [-1, 1]) {
      ball('glow', '#ff1a1a', TX + s * 1.6, 105.3, TZ - 7.4, 0.55, false, false, 1);
      box('paint', CROW, TX + s * 8.64, 102.05, TZ + 1, 12, 0.8, 5, [0, 0, s * 0.35]);
      put('glow', gBox(NEON, TX + s * 8.64, 102.05, TZ - 1.55, 12, 0.25, 0.25, [0, 0, s * 0.35]), false);
      box('paint', CROW, TX + s * 17.7, 107, TZ + 3, 9, 0.6, 4, [0, 0, s * 0.7]);
      put('glow', gBox(NEON, TX + s * 17.7, 107, TZ + 0.9, 9, 0.22, 0.22, [0, 0, s * 0.7]), false);
      for (const dz of [-1.2, 0.4, 2]) box('paint', CROW, TX + s * 22.3, 110.9, TZ + 3 + dz, 3.2, 0.4, 1.1, [0, 0, s * 0.95], false, true);
      rod('paint', '#3a3a44', V3(TX + s * 1.5, 96.5, TZ), V3(TX + s * 1.5, 93.2, TZ - 0.6), 0.4, true, true);
      box('paint', '#3a3a44', TX + s * 1.5, 93.45, TZ - 1.4, 1.2, 0.5, 2.6, 0, true, true);
    }
    box('paint', CROW, TX, 98.6, TZ + 8.6, 3.5, 0.6, 7, [0.25, 0, 0]);
    rod('paint', '#5a5a66', V3(TX, 101, TZ + 3), V3(TX, 134, TZ + 3), 0.45, true, false, 8);
    rod('paint', '#5a5a66', V3(TX - 3, 120, TZ + 3), V3(TX + 3, 120, TZ + 3), 0.18, true, true, 6);
    rod('paint', '#5a5a66', V3(TX - 2, 127, TZ + 3), V3(TX + 2, 127, TZ + 3), 0.15, true, true, 6);
    bulb(TX, 134.7, TZ + 3, RED, 0.6, 'blink');
    for (const s of [-1, 1]) { bulb(TX + s * 3, 120.3, TZ + 3, RED, 0.3, 'blink'); }
    // dishes on the first ledge
    for (const a of [0.8, 2.6, 4.2]) {
      const dx = TX + Math.sin(a) * 15, dz = TZ + Math.cos(a) * 15;
      rod('paint', '#5a5a66', V3(dx, FG + 31, dz), V3(dx, FG + 33.5, dz), 0.15, true, true);
      put('paint', gCyl('#b8bac2', dx, FG + 34, dz, 1.8, 0.4, 0.8, 12), true);
    }

    // inner courtyard: the boss arena (inside x 450..490, z 820..860, floor top y 4.15)
    const CX = 470, CZ = 840;
    box('paint', '#3a3d45', CX, FG - 0.05, CZ, 40, 0.4, 40, 0, false, false);
    for (const [x, z, sx, sz] of [[CX, 819, 44, 2], [CX, 861, 44, 2], [491, CZ, 2, 44], [449, 826.5, 2, 17], [449, 853.5, 2, 17]]) {
      box('paint', STONE2, x, FG + 4, z, sx, 8, sz);
      box('paint', DARK, x, FG + 7.7, z, sx + 0.4, 0.6, sz + 0.4, 0, true, true);
    }
    for (const [x, z, sx, sz] of [[CX, 820.1, 40, 0.2], [CX, 859.9, 40, 0.2], [489.9, CZ, 0.2, 40]]) put('glow', gBox(NEON, x, FG + 6.6, z, sx, 0.25, sz), false);
    for (const r of [14, 6]) { const g = tint(new THREE.TorusGeometry(r, 0.18, 4, 48), NEON); g.rotateX(Math.PI / 2); g.translate(CX, FG + 0.2, CZ); put('glow', g, false); }
    for (let i = 0; i < 6; i++) box('paint', i % 2 ? '#1b1b1f' : '#e8b52f', 450.8, FG + 0.17, 836.25 + i * 1.5, 1.6, 0.06, 1.5, 0, false, true);
    for (const [x, z] of [[452.5, 822.5], [487.5, 822.5], [452.5, 857.5], [487.5, 857.5]]) {
      rod('paint', '#3a3a44', V3(x, FG, z), V3(x, FG + 14, z), 0.3, true, true, 8);
      put('glow', gBox('#fff1d0', x + (x < CX ? 0.5 : -0.5), FG + 14, z + (z < CZ ? 0.5 : -0.5), 1.6, 0.8, 1.6), false);
    }
    // path from the gate to the courtyard, with runway lights
    box('paint', '#34363c', 415, FG - 0.05, 840, 66, 0.4, 8, 0, false, false);
    for (let x = 386; x < 448; x += 8) { bulb(x, FG + 0.3, 835.6, RED, 0.22, 'glow'); bulb(x, FG + 0.3, 844.4, RED, 0.22, 'glow'); }

    // helipad with a parked helicopter
    cyl('paint', '#55575e', 525, FG + 0.4, 885, 11, 11, 0.8, 32);
    for (const [x, z, sx, sz] of [[521.5, 885, 0.9, 7], [528.5, 885, 0.9, 7], [525, 885, 6.2, 0.9]]) box('paint', '#f2efe8', x, FG + 0.83, z, sx, 0.06, sz, 0, false, true);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; bulb(525 + Math.sin(a) * 10.4, FG + 0.95, 885 + Math.cos(a) * 10.4, '#ffb347', 0.22, 'glow'); }
    box('paint', '#2a2c33', 520, FG + 2.3, 885, 3, 2.6, 6.5);
    box('paint', '#2a2c33', 520, FG + 2.8, 891, 0.8, 0.8, 6);
    box('paint', '#2a2c33', 520, FG + 4.1, 893.8, 0.2, 2.2, 1.4, 0, true, true);
    put('glow', gBox(RED, 521.55, FG + 2.4, 885, 0.1, 0.25, 5.6), false);
    box('paint', '#5d6a7a', 520, FG + 2.6, 882.4, 2.6, 1.2, 1.4, 0, false, true);
    box('paint', '#1b1b1f', 520, FG + 3.8, 885, 13, 0.12, 0.5, 0.6, false, false);
    box('paint', '#1b1b1f', 520, FG + 3.8, 885, 13, 0.12, 0.5, -0.9, false, false);
    for (const s of [-1, 1]) box('paint', '#1b1b1f', 520 + s * 1.4, FG + 0.95, 885, 0.15, 0.15, 6, 0, false, true);

    // barracks / drone hangar and workshop
    box('paint', '#3c3e45', 527, FG + 6, 735, 40, 12, 30);
    box('paint', '#2b2c31', 527, FG + 12.3, 735, 41, 0.6, 31);      // roof top y 16.6
    for (const y of [FG + 4, FG + 8.5]) {
      for (const s of [-1, 1]) put('glow', gBox('#ffb35a', 527 + s * 20.06, y, 735, 0.1, 1.1, 26), false);
      for (const s of [-1, 1]) put('glow', gBox('#ffb35a', 527, y, 735 + s * 15.06, 36, 1.1, 0.1), false);
    }
    sign(7, 509, FG + 15.2, 735, 14, -Math.PI / 2);
    for (const s of [-1, 1]) rod('paint', '#2b2b35', V3(509.4, FG + 12.6, 735 + s * 5.5), V3(509.4, FG + 14.4, 735 + s * 5.5), 0.15, true, true);
    for (let i = 0; i < 8; i++) {
      const x = 515 + (i % 4) * 7, z = 728 + Math.floor(i / 4) * 12;
      cyl('paint', '#1f2026', x, FG + 12.75, z, 1.2, 1.2, 0.3, 10, true, true);
      put('glow', gBox(RED, x, FG + 12.95, z, 0.4, 0.1, 0.4), false);
    }
    box('paint', '#3a3c43', 410, FG + 5, 735, 20, 10, 30);
    box('paint', '#2b2c31', 410, FG + 10.3, 735, 21, 0.6, 31);
    for (const s of [-1, 1]) put('glow', gBox('#ffb35a', 410 + s * 10.06, FG + 5, 735, 0.1, 1.1, 26), false);
    rod('paint', '#5a5a66', V3(410, FG + 10.6, 728), V3(410, FG + 22, 728), 0.2, true, true);
    bulb(410, FG + 22.4, 728, RED, 0.35, 'blink');
    // fuel tanks and crate stacks
    for (const [x, z] of [[400, 880], [414, 880], [400, 895]]) {
      cyl('paint', '#5b5e66', x, FG + 4.5, z, 5, 5, 9, 16);
      put('paint', gCyl('#c0392b', x, FG + 6.5, z, 5.05, 5.05, 0.6, 16, true), false);
    }
    for (const [x, z, n] of [[430, 712, 3], [436, 712, 2], [545, 905, 3], [539, 905, 1], [395, 780, 2], [545, 760, 2]]) for (let k = 0; k < n; k++) box('paint', k % 2 ? '#4b4f3a' : '#565a42', x, FG + 1 + k * 2, z, 2, 2, 2, k * 0.3);

    // docks on the north shore: steps down to a quay, two speedboats and a crane
    box('paint', '#45464d', 425, 0.7, 617, 30, 5, 6);      // top 3.2
    box('paint', '#45464d', 425, -0.1, 611, 30, 5, 6);     // top 2.4
    box('paint', '#4a4b52', 425, 0.1, 584, 30, 3, 48);     // quay top 1.6, z 560..608
    for (let z = 564; z < 608; z += 8) for (const x of [410.6, 439.4]) cyl('paint', '#1f2026', x, 1.9, z, 0.3, 0.35, 0.6, 8, true, true);
    for (const z of [575, 600]) for (const x of [411, 439]) { rod('paint', '#2d2f3a', V3(x, 1.6, z), V3(x, 6.6, z), 0.1, true, true); bulb(x, 6.9, z, RED, 0.3, 'glow'); }
    for (const [bx, bz] of [[402, 585], [448, 592]]) {
      box('paint', '#22242a', bx, -0.4, bz, 3.2, 1.6, 10);
      box('paint', '#22242a', bx, -0.4, bz - 5.6, 2.2, 1.6, 1.8, [0, Math.PI / 4, 0], false, true);
      box('paint', '#383b44', bx, 1.0, bz + 1, 2.4, 1.2, 3);
      put('glow', gBox(RED, bx, 0.25, bz, 3.25, 0.15, 9.4), false);
    }
    box('paint', '#7a2a26', 437, 16.6, 566, 1.6, 30, 1.6);             // crane column 1.6..31.6
    box('paint', '#7a2a26', 426, 31.2, 566, 24, 1.2, 1.2);             // jib over the water
    box('paint', '#4a4b52', 441.5, 31.2, 566, 5, 2, 2);                // counterweight
    box('paint', '#2a2b30', 437, 29.5, 567.6, 2.4, 2.2, 1.6);          // cab
    rod('paint', '#1b1b1f', V3(416, 30.6, 566), V3(416, 12, 566), 0.06, true, true, 4);
    box('paint', '#e8b52f', 416, 11.5, 566, 0.8, 1, 0.8, 0, true, true);
    bulb(414.2, 32, 566, RED, 0.4, 'blink');
    finishArea();
  }

  // ---------- build (each part guarded so one bug cannot take the whole module down) ----------
  const step = (name, fn) => { try { fn(); } catch (e) { console.error('[world-amusement] ' + name + ' failed', e); } };
  beginArea('amusement');
  step('land+bridge', buildLandAndBridge);
  step('plaza', buildPlazaAndBoardwalk);
  step('coaster', buildCoaster);
  step('drop tower', buildDropTower);
  step('circus', buildCircus);
  step('carousel', buildCarousel);
  step('spinner', buildSpinner);
  step('finish amusement', finishArea);
  step('chain', buildChain);
  if (A) step('finish chain', finishArea);
  step('fortress', buildFortress);
  if (A) step('finish fortress', finishArea);

  // ---------- props: things to throw ----------
  step('props', () => {
    G.addProp('crate', -322, 2.05, 674); G.addProp('crate', -320.7, 2.05, 674); G.addProp('crate', -321.35, 3.25, 674);
    G.addProp('barrel', -214, 2.05, 670); G.addProp('barrel', -212.8, 2.05, 671.2);
    G.addProp('ball', -195, 2.05, 720); G.addProp('ball', -193, 2.05, 792); G.addProp('ball', -270, 2.05, 700);
    G.addProp('crate', 74, 2.05, 748);
    G.addProp('barrel', 455, FG + 0.75, 825); G.addProp('barrel', 485, FG + 0.75, 855);
    G.addProp('crate', 485, FG + 0.75, 825); G.addProp('crate', 455, FG + 0.75, 855);
    G.addProp('barrel', 428, 2.2, 598); G.addProp('barrel', 429.2, 2.2, 598);
  });

  // ---------- regions + landmarks ----------
  const g1 = G0 + 0.3, gb = G0 + 0.75, f1 = FG + 0.45;
  G.addRegion({
    key: 'amusement', name: 'Nöjesön', center: [-230, 760], radius: 300, spawn: [-275, g1, 522], yaw: G.yawTo(0, 1),
    spots: [[-275, g1, 575], [-245, g1, 598], [-305, g1, 598], [-60, g1, 600], [-140, g1, 720], [-90, g1, 830], [-300, g1, 890], [-190, g1, 905],
      [-430, g1, 690], [-420, g1, 800], [-255, gb, 676], [-195, gb, 760], [-250, 109.3, 930], [-361, 10.05, 702]]
  });
  G.addRegion({
    key: 'fortress', name: 'Fästningen', center: [470, 840], radius: 200, spawn: [362, FG + 0.3, 840], yaw: G.yawTo(1, 0),
    spots: [[458, f1, 828], [470, f1, 828], [482, f1, 828], [458, f1, 840], [470, f1, 840], [482, f1, 840], [458, f1, 852], [470, f1, 852], [482, f1, 852],
      [470, 35.3, 775], [527, 16.9, 735], [380, 39.3, 920]]
  });
  G.fortress = { courtyard: [470, FG + 0.15, 840], gate: [380, FG, 840], spawn: [362, FG + 0.3, 840], tower: [470, 93.2, 760] };
  for (const lm of [
    { name: 'Nöjesön', sub: 'Ljus, karuseller och berg-och-dalbana', x: -275, z: 560, r: 70 },
    { name: 'Nöjesbron', sub: 'Hängbron till Nöjesön', x: -275, z: 430, r: 35 },
    { name: 'Kometen', sub: 'Spring på rälsen genom loopen', x: -430, z: 760, r: 95 },
    { name: 'Fallet', sub: '100 meter rakt ner', x: -250, z: 930, r: 40 },
    { name: 'Cirkus Stella', sub: 'Tältet under ljusslingorna', x: -130, z: 930, r: 45 },
    { name: 'Virveln', sub: 'Kedjekarusellen', x: -20, z: 760, r: 35 },
    { name: 'Karusellen', sub: 'Hästar som aldrig stannar', x: -110, z: 640, r: 28 },
    { name: 'Lagunen', sub: 'Strandpromenaden runt vattnet', x: -270, z: 760, r: 70 },
    { name: 'Vindkraftverken', sub: 'Svinga dig över till fästningen', x: 180, z: 780, r: 60 },
    { name: 'Fästningen', sub: 'Järnkråkans näste', x: 470, z: 810, r: 160 },
    { name: 'Kråktornet', sub: 'Järnkråkans torn', x: 470, z: 760, r: 40 },
    { name: 'Borggården', sub: 'Kråkornas arena', x: 470, z: 840, r: 24 }
  ]) G.addLandmark(lm);

  // ---------- rideable moving parts: the coaster cars and the drop-tower ring ----------
  // The page drives the player's ground velocity in the world frame and player contacts are frictionless, so
  // nothing would carry a rider. Each moving part is a velocity-zero static body (group 4: webs and ground rays
  // only see static group 1) teleported to its animated pose every frame; a player standing on it is moved by
  // the same rigid displacement and keeps the ride's velocity when he jumps or falls off.
  function makeRides() {
    const C = CANNON, pb = G.pBody, tag = {};
    const rel = new C.Vec3(), iq = new C.Quaternion(), nq = new C.Quaternion(), launch = new C.Vec3();
    const UPV = new C.Vec3(0, 1, 0), nrm = new C.Vec3(), anchor = new C.Vec3();
    let rider = null, was = null, touch = null, stamp = -1, pinned = null;
    // which part does the player stand on? Checked after every physics substep (one may miss the contact)
    G.world.addEventListener('postStep', () => {
      if (stamp !== G.time) { stamp = G.time; touch = null; }   // only this frame's contacts count
      if (touch || !G.playing) return;
      for (const c of G.world.contacts) {
        let o, ny;
        if (c.bi === pb) { o = c.bj; ny = -c.ni.y; } else if (c.bj === pb) { o = c.bi; ny = c.ni.y; } else continue;
        if (o.__ride === tag && ny > 0.55) { touch = o; return; }
      }
    });
    return {
      add(parts) {
        const b = new C.Body({ mass: 0, material: G.defMat });
        b.collisionFilterGroup = 4;
        for (const [s, x = 0, y = 0, z = 0] of parts) b.addShape(s, new C.Vec3(x, y, z));
        b.__ride = tag; G.world.addBody(b);
        return b;
      },
      begin() {   // once per frame, after physics and before moving the parts
        rider = stamp === G.time ? touch : null; touch = null;
        if (!rider) pinned = null;
        if (was && !rider && !G.S.grounded) pb.velocity.vadd(launch, pb.velocity);   // jumped or fell off
        was = rider;
      },
      forget() { was = null; pinned = null; },   // the seat already handed over the velocity
      move(b, x, y, z, q, dt) {
        if (b === rider && dt > 0) {
          pb.position.vsub(b.position, rel);
          b.quaternion.conjugate(iq); iq.vmult(rel, rel);   // rider in the part's frame (y = its floor normal)
          // Contacts are frictionless, so on a tilted car gravity creeps a rider off a 2 m wide floor. Standing
          // still (no stick / WASD) pins him to where he stood; walking leaves him free.
          const st = G.hands.left.in, idle = Math.abs(st.sx) + Math.abs(st.sy) < 0.1;
          if (idle && pinned === b) { rel.x = anchor.x; rel.z = anchor.z; }
          anchor.copy(rel); pinned = b;
          if (q) {
            nq.set(q.x, q.y, q.z, q.w); nq.vmult(rel, rel);
            nq.vmult(UPV, nrm); const g = G.world.gravity, gn = g.dot(nrm), v = pb.velocity;
            if (idle) { const vn = v.dot(nrm); v.set(nrm.x * vn, nrm.y * vn, nrm.z * vn); }
            else { v.x -= (g.x - nrm.x * gn) * dt; v.y -= (g.y - nrm.y * gn) * dt; v.z -= (g.z - nrm.z * gn) * dt; }   // grip while walking
          }
          const dx = x + rel.x - pb.position.x, dy = y + rel.y - pb.position.y, dz = z + rel.z - pb.position.z;
          pb.position.set(pb.position.x + dx, pb.position.y + dy, pb.position.z + dz);
          G.player.position.set(pb.position.x, pb.position.y, pb.position.z);
          launch.set(dx / dt, dy / dt, dz / dt);
          const l = launch.length(); if (l > 40) launch.scale(40 / l, launch);
        }
        b.position.set(x, y, z);
        if (q) b.quaternion.set(q.x, q.y, q.z, q.w);
        b.aabbNeedsUpdate = true;
      }
    };
  }
  const rides = makeRides(), carBodies = [], carPrev = [], carVel = [], _cq = new THREE.Quaternion();
  let dropBody = null, dropPrevY = 0, dropVy = 0;
  step('ride colliders', () => {
    const co = anim.coaster;
    if (co) for (let j = 0; j < 6; j++) {   // hollow tubs (floor + four low walls); parked until the animation first runs
      const b = rides.add([[G.boxShape(2.0, 0.45, 2.4), 0, 0.375, 0],
        [G.boxShape(0.15, 0.6, 2.4), -0.94, 0.9, 0], [G.boxShape(0.15, 0.6, 2.4), 0.94, 0.9, 0],
        [G.boxShape(2.0, 0.6, 0.15), 0, 0.9, -1.14], [G.boxShape(2.0, 0.6, 0.15), 0, 0.9, 1.14]]);
      const p = co.P[Math.floor(co.s / co.ds + co.N - j * 1.35) % co.N];
      rides.move(b, p.x, p.y + 0.5, p.z, null, 0); carBodies.push(b);
      carPrev.push(V3(p.x, p.y, p.z)); carVel.push(V3());
    }
    if (anim.drop) {
      // the ring's core; riders sit on the outside of the seat backs (r 6.25), legs dangling
      dropBody = rides.add([[new CANNON.Cylinder(5.6, 5.6, 1.5, 16), 0, -0.15, 0]]);
      rides.move(dropBody, anim.drop.position.x, anim.drop.position.y, anim.drop.position.z, null, 0);
      dropPrevY = anim.drop.position.y;
    }
  });

  // ---------- seated riding: land in a coaster car or on the drop ring and you ride it until you jump or web away ----------
  const seats = seatSystem(G), SEAT_TAG = 'amusement';
  const _sl = new CANNON.Vec3(), _sw = new CANNON.Vec3(), _iq = new CANNON.Quaternion();
  const CAR_SEAT = [0, 1.16, -0.4];
  function seatRides() {
    const st = seats.cur;
    if (st && st.owner === SEAT_TAG) {
      const b = st.ride;
      _sl.set(st.lx, st.ly, st.lz); b.quaternion.vmult(_sl, _sw);
      const v = b === dropBody ? _sl.set(0, dropVy, 0) : carVel[carBodies.indexOf(b)];
      seats.hold(b.position.x + _sw.x, b.position.y + _sw.y, b.position.z + _sw.z, v.x, v.y, v.z);
      return;
    }
    if (st) return;
    const pp = G.pBody.position;
    let hit = null, lx = 0, ly = 0, lz = 0, title = '', exit = null;
    for (const b of carBodies) {
      const dx = pp.x - b.position.x, dy = pp.y - b.position.y, dz = pp.z - b.position.z;
      if (dx * dx + dy * dy + dz * dz > 9) continue;
      _sl.set(dx, dy, dz); b.quaternion.conjugate(_iq); _iq.vmult(_sl, _sl);   // into the car's frame
      if (Math.abs(_sl.x) > 0.95 || Math.abs(_sl.z) > 1.15 || _sl.y < 0.3 || _sl.y > 2.3) continue;
      hit = b; [lx, ly, lz] = CAR_SEAT; title = 'Du sitter i Kometen';
      exit = v => { rides.forget(); if (v) { const d = G.camDir(); v.x = d.x * 3; v.z = d.z * 3; } };   // up and out, a little forward
      break;
    }
    if (!hit && dropBody) {
      const b = dropBody, dx = pp.x - b.position.x, dy = pp.y - b.position.y, dz = pp.z - b.position.z, r = Math.hypot(dx, dz);
      if (r > 3.6 && r < 7.2 && dy > -1.7 && dy < 2.4) {
        const k = Math.round(Math.atan2(dx, dz) / TAU * 16 - 0.5), a = (k + 0.5) / 16 * TAU;   // the nearest of the 16 seats
        hit = b; lx = Math.sin(a) * 6.25; ly = -0.4; lz = Math.cos(a) * 6.25; title = 'Du sitter i Fallet';
        exit = v => { rides.forget(); if (v) { v.x = Math.sin(a) * 4; v.z = Math.cos(a) * 4; } };   // push off outwards
      }
    }
    if (!hit) return;
    seats.inside();
    if (!seats.ready()) return;
    seats.sit(SEAT_TAG, hit, lx, ly, lz, title, exit);
    seatRides();
  }

  // ---------- animation: chase lights, rides, coaster train, turbines, searchlights ----------
  const pp = G.player.position;
  const _p = V3(), _t = V3(), _u = V3(), _r = V3(), _mm = new THREE.Matrix4();
  let clock = 0, dropFired = false;
  function sampleAt(co, s) {
    s = ((s % co.L) + co.L) % co.L;
    const f = s / co.ds, fl = Math.floor(f), i0 = fl % co.N, i1 = (i0 + 1) % co.N, t = f - fl;
    _p.lerpVectors(co.P[i0], co.P[i1], t); _t.lerpVectors(co.T[i0], co.T[i1], t).normalize(); _u.lerpVectors(co.U[i0], co.U[i1], t).normalize();
    return i0;
  }
  G.onFrame(dt => {
    clock += dt;
    const on = (Math.floor(clock * 2.4) & 1) === 1;
    MAT.glowA.color.setScalar(on ? 1 : 0.28); MAT.glowB.color.setScalar(on ? 0.28 : 1);
    MAT.blink.color.setScalar(clock % 1.3 < 0.45 ? 1 : 0.12);
    for (const m of anim.blades) m.rotation.z -= dt * 0.6;
    for (const m of anim.beams) m.rotation.y = m.userData.ph + clock * 0.3;
    if (!G.playing) moveRides(dt);
  });
  // While playing the rides move here (after physics, before the hero/camera hooks), so carried and seated
  // riders are placed exactly where the frame is drawn; in the menu onFrame moves them.
  G.onUpdate(dt => { rides.begin(); moveRides(dt); seatRides(); });
  function moveRides(dt) {
    const ax = pp.x + 230, az = pp.z - 760;
    if (ax * ax + az * az > 800 * 800) return;     // the rides only move while you can see them
    if (anim.carousel) for (const m of anim.carousel) m.rotation.y += dt * 0.45;
    if (anim.spinner) for (const m of anim.spinner) { m.rotation.y += dt * 1.2; m.rotation.x = 0.12 * Math.sin(clock * 0.45); }
    if (anim.jets) anim.jets.scale.y = 0.8 + 0.3 * Math.sin(clock * 1.8);
    if (anim.drop) {
      const c = clock % 28; let gy;
      if (c < 5) gy = 0; else if (c < 19) gy = 88 * smooth(5, 19, c); else if (c < 23) gy = 88;
      else if (c < 24.9) { const k = (c - 23) / 1.9; gy = 88 - 70 * k * k; }
      else if (c < 26.1) { const k = (c - 24.9) / 1.2; gy = 18 * (1 - k) * (1 - k); } else gy = 0;
      anim.drop.position.y = 6 + gy;
      if (dt > 0) dropVy = (6 + gy - dropPrevY) / dt;
      dropPrevY = 6 + gy;
      if (dropBody) rides.move(dropBody, anim.drop.position.x, 6 + gy, anim.drop.position.z, null, dt);
      if (c < 23) dropFired = false;
      else if (!dropFired) {
        dropFired = true;
        const dx = pp.x + 250, dz = pp.z - 930;
        if (dx * dx + dz * dz < 160 * 160 && G.sfx && G.sfx.ctx) { try { G.sfx.whoosh(); } catch (_) { /* audio is optional */ } }
      }
    }
    const co = anim.coaster;
    if (co) {
      const i = Math.floor(co.s / co.ds) % co.N, y = co.P[i].y;
      if (co.lift[i]) { co.v = 4.5; co.h = y + co.v * co.v / 19.6; }
      else if (co.brake[i]) { co.v += (4 - co.v) * Math.min(1, dt * 1.5); co.h = y + co.v * co.v / 19.6; }
      else { co.v = Math.sqrt(Math.max(9, 19.6 * (co.h - y))); co.h -= dt * 0.012 * co.v; }
      co.s = (co.s + co.v * dt) % co.L;
      for (let j = 0; j < 6; j++) {
        sampleAt(co, co.s - j * 2.7);
        _r.crossVectors(_u, _t).normalize(); _u.crossVectors(_t, _r);
        _mm.makeBasis(_r, _u, _t).setPosition(_p);
        co.train.setMatrixAt(j, _mm);
        if (carBodies[j]) {
          if (dt > 0) carVel[j].subVectors(_p, carPrev[j]).divideScalar(dt);
          if (carVel[j].lengthSq() > 3600) carVel[j].set(0, 0, 0);   // first frame after a pause: not motion
          carPrev[j].copy(_p);
          rides.move(carBodies[j], _p.x, _p.y, _p.z, _cq.setFromRotationMatrix(_mm), dt);
        }
      }
      co.train.instanceMatrix.needsUpdate = true;
    }
  }
}
