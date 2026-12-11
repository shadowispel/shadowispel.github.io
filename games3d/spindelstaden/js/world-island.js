// Kronön – the futuristic financial island in the western sea, plus Kronbron, the cable-stayed bridge
// from the city's west edge (x -560, z 0). Island land: x -1430..-900, z -440..440, ground y 0.
// Everything is merged per material (one vertex-coloured Lambert carries all plain + glowing parts),
// small parts live in 220 m LOD chunks, colliders are compound static bodies per 200 m square.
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
  const { THREE, CANNON, mergeGeometries, scene } = G;

  // own seeded random, so the island looks the same whatever other modules draw from G.rand
  let seed = 90210;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const RR = (a, b) => a + (b - a) * rnd();
  const P = (x, y, z) => new THREE.Vector3(x, y, z);
  const _c = new THREE.Color(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _up = P(0, 1, 0);

  // ---------- materials & textures ----------
  // One Lambert for every plain part; a per-vertex "glow" attribute adds emissive light (lamps, crown, strips),
  // so solid and glowing parts share a draw call.
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  solidMat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  solidMat.customProgramCacheKey = () => 'kronon-glow';

  // curtain-wall glass: 8 x 16 cells of 4 m (texture = 32 m x 64 m), lit panes in an emissive map
  function glassMat(base0, base1, mull, mullW, band, bandCol, litCols, litP) {
    const lit = [], lc = [];
    for (let i = 0; i < 128; i++) { lit.push(rnd() < litP ? RR(0.5, 1) : 0); lc.push(litCols[Math.floor(rnd() * litCols.length)]); }
    const map = G.canvasTex(512, 1024, (g, w, h) => {
      const gr = g.createLinearGradient(0, h, w, 0);
      gr.addColorStop(0, base0); gr.addColorStop(0.45, base1); gr.addColorStop(0.55, base1); gr.addColorStop(1, base0);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) {
        const x = c * 64, y = r * 64, L = lit[r * 8 + c];
        g.fillStyle = `rgba(255,255,255,${(rnd() * 0.1).toFixed(3)})`; g.fillRect(x, y, 64, 64 - band);
        if (L) { g.globalAlpha = 0.35 + L * 0.4; g.fillStyle = lc[r * 8 + c]; g.fillRect(x + 4, y + 6, 56, 52 - band); g.globalAlpha = 1; }
      }
      if (band) { g.fillStyle = bandCol; for (let r = 0; r < 16; r++) g.fillRect(0, r * 64 + 64 - band, w, band); }
      g.fillStyle = mull;
      for (let c = 0; c < 8; c++) { g.fillRect(c * 64, 0, mullW, h); g.fillRect(c * 64 + 32, 0, 2, h); }
      for (let r = 0; r < 16; r++) g.fillRect(0, r * 64, w, 3);
    });
    const emis = G.canvasTex(512, 1024, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) {
        const L = lit[r * 8 + c]; if (!L) continue;
        g.globalAlpha = L; g.fillStyle = lc[r * 8 + c]; g.fillRect(c * 64 + 4, r * 64 + 6, 56, 52 - band);
      }
      g.globalAlpha = 1;
    });
    return new THREE.MeshLambertMaterial({ map, emissiveMap: emis, emissive: 0xffffff, emissiveIntensity: 0.85, vertexColors: true });
  }
  const glassA = glassMat('#4f7fae', '#a8cbe6', '#dfe9f2', 4, 0, '', ['#bfe8ff', '#8fd3ff', '#d8f4ff', '#ffe0b0'], 0.24);
  const glassB = glassMat('#24666e', '#78c0bf', '#1c3b40', 3, 16, '#20363b', ['#a0fbff', '#66e3e8', '#c8fff6'], 0.22);
  const glassC = glassMat('#18243c', '#3d5680', '#c9a46a', 6, 6, '#b38c55', ['#ffd9a0', '#a8d8ff', '#ffe9c4'], 0.28);

  // warm lobbies: 12 m x 9 m module of tall golden glass bays under a dark fascia
  const lobbyDraw = emis => (g, w, h) => {
    g.fillStyle = emis ? '#000' : '#26231f'; g.fillRect(0, 0, w, h);
    if (!emis) { g.fillStyle = '#3a3e46'; g.fillRect(0, 0, w, 70); g.fillStyle = '#d8b06a'; g.fillRect(0, 62, w, 6); }
    for (let i = 0; i < 4; i++) {
      const x = i * 128 + 8, gr = g.createLinearGradient(0, 80, 0, h);
      gr.addColorStop(0, emis ? '#a87838' : '#ffe6b0'); gr.addColorStop(1, emis ? '#ff9a40' : '#ffa860');
      g.fillStyle = gr; g.fillRect(x, 80, 112, h - 88);
      if (!emis) {
        g.fillStyle = 'rgba(70,40,20,0.35)';
        for (let k = 0; k < 3; k++) g.fillRect(x + 8 + (k * 37 + i * 13) % 96, h - 70, 9, 46);
        g.fillStyle = '#26231f'; g.fillRect(x + 54, 80, 4, h - 88); g.fillRect(x, 220, 112, 4);
      }
    }
    if (!emis) { g.fillStyle = '#d8b06a'; g.fillRect(0, h - 8, w, 8); }
  };
  const lobbyMat = new THREE.MeshLambertMaterial({ map: G.canvasTex(512, 384, lobbyDraw(false)), emissiveMap: G.canvasTex(512, 384, lobbyDraw(true)), emissive: 0xffffff, emissiveIntensity: 1 });

  const paveTex = G.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7f7a73'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const v = 170 + (rnd() * 28 | 0); g.fillStyle = `rgb(${v},${v - 5},${v - 12})`; g.fillRect(c * 64 + 2, r * 64 + 2, 60, 60); }
    for (let i = 0; i < 2500; i++) { const v = 110 + rnd() * 100 | 0; g.fillStyle = `rgba(${v},${v},${v},0.22)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  });
  const landMat = new THREE.MeshLambertMaterial({ map: paveTex, vertexColors: true });

  const roadTex = G.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#34363c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { const v = 40 + rnd() * 30 | 0; g.fillStyle = `rgb(${v},${v},${v + 5})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, h * 0.18, w, h * 0.14); g.fillRect(0, h * 0.68, w, h * 0.14);
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 8, w, 5); g.fillRect(0, h - 13, w, 5);
    for (let x = 0; x < w; x += 64) g.fillRect(x, h / 2 - 2, 36, 4);
  });
  const roadMat = new THREE.MeshLambertMaterial({ map: roadTex });

  const padTex = G.canvasTex(256, 256, (g) => {
    g.fillStyle = '#2b2f35'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#ffd23d'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#f2f2f2'; g.fillRect(84, 64, 22, 128); g.fillRect(150, 64, 22, 128); g.fillRect(84, 117, 88, 22);
    g.strokeStyle = '#f2f2f2'; g.lineWidth = 4; g.setLineDash([14, 10]); g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.stroke();
  }, false);
  const padMat = new THREE.MeshLambertMaterial({ map: padTex });
  const poolMat = new THREE.MeshLambertMaterial({ color: '#4fb6c4', emissive: '#123f48' });
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
  const MATS = { solid: solidMat, glassA, glassB, glassC, lobby: lobbyMat, land: landMat, road: roadMat, pad: padMat, pool: poolMat, beacon: beaconMat };

  // ---------- geometry + collider helpers ----------
  // every geometry gets the same attributes (position, normal, uv, color, glow) and an index, so all merge
  function paint(g, color, glow = 0) {
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    if (color && color.isColor) _c.copy(color); else _c.set(color);
    const n = g.attributes.position.count, c = new Float32Array(n * 3), gl = new Float32Array(n);
    for (let i = 0; i < n; i++) { c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b; gl[i] = glow; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('glow', new THREE.BufferAttribute(gl, 1));
    return g;
  }
  const flat = g => { const n = g.toNonIndexed(); n.computeVertexNormals(); return n; };
  const BIG = {}, SMALL = {};
  let FORCE_BIG = false;
  function put(mat, g) {
    g.computeBoundingSphere();
    const bs = g.boundingSphere;
    if (mat === 'solid' && !FORCE_BIG && bs.radius < 3) (SMALL[Math.round(bs.center.x / 220) + ',' + Math.round(bs.center.z / 220)] ||= []).push(g);
    else (BIG[mat] ||= []).push(g);
  }
  const bodies = {};
  const bodyAt = (x, z) => bodies[Math.round(x / 200) + ',' + Math.round(z / 200)] ||= G.staticGroup();
  const col = (shape, x, y, z, q) => G.addPart(bodyAt(x, z), shape, x, y, z, q);
  const rotQ = rot => !rot ? null : Array.isArray(rot) ? _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])) : _q.setFromEuler(_e.set(0, rot, 0));

  // rot: a number (yaw) or [x, y, z] euler angles
  function box(mat, x, y, z, sx, sy, sz, color, rot = 0, solid = true, glow = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz), q = rotQ(rot);
    if (q) g.applyQuaternion(q);
    g.translate(x, y, z); put(mat, paint(g, color, glow));
    if (solid) col(G.boxShape(sx, sy, sz), x, y, z, q);
  }
  function cyl(mat, x, y, z, rt, rb, h, seg, color, solid = true, rotY = 0, glow = 0) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z); put(mat, paint(g, color, glow));
    if (solid) col(new CANNON.Cylinder(Math.max(rt, 0.05), Math.max(rb, 0.05), h, Math.min(seg, 12)), x, y, z, rotY ? rotQ(rotY) : null);
  }
  function rod(mat, a, b, r, color, solid = true, seg = 6, glow = 0, cr = r) {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.applyQuaternion(_q.setFromUnitVectors(_up, d.divideScalar(len)));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); put(mat, paint(g, color, glow));
    if (solid) G.addRod(bodyAt((a.x + b.x) / 2, (a.z + b.z) / 2), a, b, cr);
  }
  function ball(mat, x, y, z, r, color, solid = true, detail = 0, glow = 0) {
    const g = new THREE.IcosahedronGeometry(r, detail); g.translate(x, y, z); put(mat, paint(g, color, glow));
    if (solid) col(new CANNON.Sphere(r), x, y, z);
  }
  // a slab along x whose top surface runs from (xA, yA) to (xB, yB) (xA < xB): ramps, decks, parapets
  function xslab(mat, zc, xA, yA, xB, yB, w, t, color, solid = true, glow = 0) {
    const dx = xB - xA, dy = yB - yA, L = Math.hypot(dx, dy), rz = Math.atan2(dy, dx);
    box(mat, (xA + xB) / 2 + Math.sin(rz) * t / 2, (yA + yB) / 2 - Math.cos(rz) * t / 2, zc, L, t, w, color, rz ? [0, 0, rz] : 0, solid, glow);
  }
  // the same along z (canal bridges)
  function zslab(mat, x, zA, yA, zB, yB, w, t, color, solid = true) {
    const dz = zB - zA, dy = yB - yA, L = Math.hypot(dz, dy), phi = -Math.atan2(dy, dz);
    box(mat, x, (yA + yB) / 2 - Math.cos(phi) * t / 2, (zA + zB) / 2 - Math.sin(phi) * t / 2, w, t, L, color, phi ? [phi, 0, 0] : 0, solid);
  }
  // world-space uvs for paving (top faces by x/z, sides by x+z / y)
  function landUV(g, s) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, p.getX(i) / s, p.getZ(i) / s);
      else uv.setXY(i, (p.getX(i) + p.getZ(i)) / s, p.getY(i) / s);
    }
  }
  function landPiece(g, tint, s = 16) { landUV(g, s); put('land', paint(g, tint)); }
  function road(x0, x1, z0, z1, y = 0.08) {
    const alongX = (x1 - x0) >= (z1 - z0), L = alongX ? x1 - x0 : z1 - z0, Wd = alongX ? z1 - z0 : x1 - x0;
    const g = new THREE.PlaneGeometry(L, Wd), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / Wd);
    g.rotateX(-Math.PI / 2); if (!alongX) g.rotateY(Math.PI / 2);
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); put('road', paint(g, '#ffffff'));
  }
  function xroad(xA, yA, xB, yB, w) {
    const dx = xB - xA, dy = yB - yA, L = Math.hypot(dx, dy), rz = Math.atan2(dy, dx);
    const g = new THREE.PlaneGeometry(L, w), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / w);
    g.rotateX(-Math.PI / 2); g.rotateZ(rz);
    g.translate((xA + xB) / 2 - Math.sin(rz) * 0.04, (yA + yB) / 2 + Math.cos(rz) * 0.04, 0); put('road', paint(g, '#ffffff'));
  }

  // glass tower volumes: uvs in metres so floors line up (4 m) on every tower
  function gBox(mat, x, y0, z, w, d, h, rot = 0, tint = '#ffffff', solid = true) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, fw = [d, d, w, w, w, w];
    const ou = Math.floor(rnd() * 8) / 8;
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      if (f === 2 || f === 3) { uv.setXY(i, 0.004, 0.004); continue; }
      uv.setXY(i, uv.getX(i) * fw[f] / 32 + ou + f * 0.375, (uv.getY(i) * h + y0) / 64);
    }
    const q = rotQ(rot); if (q) g.applyQuaternion(q);
    g.translate(x, y0 + h / 2, z); put(mat, paint(g, tint));
    if (solid) col(G.boxShape(w, h, d), x, y0 + h / 2, z, q);
  }
  // faceted prism / frustum (4 segments = square taper, 8 = octagon); cannon's cylinder has the same corners
  function gPrism(mat, x, y0, z, rb, rt, h, seg, rotY, tint = '#ffffff', solid = true) {
    const g0 = new THREE.CylinderGeometry(rt, rb, h, seg, 1, true), uv = g0.attributes.uv;
    const circ = seg * 2 * rb * Math.sin(Math.PI / seg), ou = Math.floor(rnd() * 8) / 8;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ / 32 + ou, (uv.getY(i) * h + y0) / 64);
    if (rotY) g0.rotateY(rotY);
    const g = flat(g0); g.translate(x, y0 + h / 2, z); put(mat, paint(g, tint));
    if (solid) col(new CANNON.Cylinder(rt, rb, h, seg), x, y0 + h / 2, z, rotY ? rotQ(rotY) : null);
  }
  function lobbyBox(x, z, w, d, h = 9) {
    const W = w + 1.2, D = d + 1.2, g = new THREE.BoxGeometry(W, h, D), uv = g.attributes.uv, fw = [D, D, W, W, W, W];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      if (f === 2 || f === 3) uv.setXY(i, 0.5, 0.99);
      else uv.setX(i, uv.getX(i) * Math.max(1, Math.round(fw[f] / 12)));
    }
    g.translate(x, h / 2, z); put('lobby', paint(g, '#ffffff'));
    col(G.boxShape(W, h, D), x, h / 2, z);
  }
  function lobbyPrism(x, z, r, h = 9) {
    const R0 = r + 0.6, g0 = new THREE.CylinderGeometry(R0, R0, h, 8, 1, true), uv = g0.attributes.uv;
    const rep = Math.max(1, Math.round(16 * R0 * Math.sin(Math.PI / 8) / 12));
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * rep);
    const g = flat(g0); g.translate(x, h / 2, z); put('lobby', paint(g, '#ffffff'));
    col(new CANNON.Cylinder(R0, R0, h, 8), x, h / 2, z);
  }

  const ROOFC = '#41464f', WHITE = '#ecebe6', GOLD = '#c99d56', STEEL = '#6b717c', CONC = '#d9d4ca';
  const roofCap = (x, y, z, w, d, rot = 0) => { box('solid', x, y + 0.6, z, w + 0.8, 1.2, d + 0.8, ROOFC, rot); return y + 1.2; };
  function mech(x, y, z, w, d, n = 3) {
    for (let i = 0; i < n; i++) {
      const bw = RR(2.5, 4.5), bd = RR(2.5, 4.5), bh = RR(1.5, 3.5);
      box('solid', x + RR(-w / 2 + 4, w / 2 - 4), y + bh / 2, z + RR(-d / 2 + 4, d / 2 - 4), bw, bh, bd, '#8b9099');
    }
  }
  function beacon(x, y, z, r = 0.6) { const g = new THREE.IcosahedronGeometry(r, 1); g.translate(x, y, z); put('beacon', paint(g, '#ffffff')); }
  function spire(x, y, z, h, r0 = 1.2) { cyl('solid', x, y + h / 2, z, 0.15, r0, h, 8, '#cfd3d8'); beacon(x, y + h + 0.5, z); }
  function helipad(x, y, z, r = 9) {
    cyl('solid', x, y + 0.3, z, r + 0.6, r + 0.8, 0.6, 24, '#2e3238');
    const c = new THREE.CircleGeometry(r, 32); c.rotateX(-Math.PI / 2); c.translate(x, y + 0.62, z); put('pad', paint(c, '#ffffff'));
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      ball('solid', x + Math.cos(a) * (r + 0.3), y + 0.75, z + Math.sin(a) * (r + 0.3), 0.18, i % 3 ? '#9dffb0' : '#ffffff', false, 0, 1.6);
    }
    return y + 0.6;
  }
  function lamp(x, z, y0 = 0, h = 9, color = '#ffe0a8') {
    cyl('solid', x, y0 + h / 2, z, 0.14, 0.2, h, 6, '#2b2f36');
    ball('solid', x, y0 + h + 0.3, z, 0.5, color, false, 0, 1.4);
  }
  // big city trees (s = 1: ~17 m): a real trunk, branches and three leaf masses, all solid so webs stick to the crown
  function tree(x, y0, z, s = 1) {
    s *= 2.6;
    const a0 = rnd() * 6, green = rnd() < 0.5 ? '#4f8a3c' : '#3f7a3a';
    cyl('solid', x, y0 + 2.3 * s, z, 0.22 * s, 0.34 * s, 4.6 * s, 7, '#5d4330');
    ball('solid', x, y0 + 5.4 * s, z, 2.4 * s, green, true);
    for (let k = 0; k < 3; k++) {
      const a = a0 + k * 2.1, bx = x + Math.cos(a) * 1.9 * s, bz = z + Math.sin(a) * 1.9 * s, by = y0 + (4.4 + k * 0.5) * s;
      rod('solid', P(x, y0 + 3.2 * s, z), P(bx, by - 0.5 * s, bz), 0.09 * s, '#5d4330', false, 5);
      ball('solid', bx, by, bz, 1.5 * s, k === 1 ? '#5c9a44' : green, true);
    }
  }
  function bench(x, z, yaw, y0 = 0) {
    box('solid', x, y0 + 0.5, z, 3, 0.15, 0.8, '#7a5a3c', yaw);
    const bx = x - Math.sin(yaw) * 0.38, bz = z - Math.cos(yaw) * 0.38;   // backrest on the local -z side, so the bench faces +z
    box('solid', bx, y0 + 0.9, bz, 3, 0.6, 0.12, '#7a5a3c', yaw, false);
    for (const s of [-1.2, 1.2]) box('solid', x + Math.cos(yaw) * s, y0 + 0.22, z - Math.sin(yaw) * s, 0.12, 0.44, 0.7, '#2b2f36', yaw, false);
  }

  // ---------- land, canal, quays ----------
  const IX0 = -1430, IX1 = -900, IZ0 = -440, IZ1 = 440, CZ0 = -262, CZ1 = -238;   // canal z CZ0..CZ1
  for (const [z0, z1] of [[IZ0, CZ0], [CZ1, IZ1]]) {
    const g = new THREE.BoxGeometry(IX1 - IX0, 12, z1 - z0); g.translate((IX0 + IX1) / 2, -6, (z0 + z1) / 2); landPiece(g, '#ffffff');
    col(G.boxShape(IX1 - IX0, 12, z1 - z0), (IX0 + IX1) / 2, -6, (z0 + z1) / 2);
  }
  const AVES = [-1350, -1190, -1030];        // north-south avenues (20 m wide), monorail runs above two of them
  const onAve = (x, m = 12) => AVES.some(a => Math.abs(x - a) < m);

  // quay edge: stone coping, railing (one long collider), posts and lamps. n = inward normal
  function quay(ax, az, bx, bz, nx, nz) {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, yaw = Math.atan2(-dz, dx);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    { const g = new THREE.BoxGeometry(L, 0.2, 2.2); g.rotateY(yaw); g.translate(mx + nx * 1.1, 0, mz + nz * 1.1); landPiece(g, '#8e897f', 4); }
    const rx = mx + nx * 0.5, rz = mz + nz * 0.5;
    box('solid', rx, 1.05, rz, L, 0.12, 0.12, '#e8e5de', yaw, false);
    box('solid', rx, 0.55, rz, L, 0.06, 0.06, '#e8e5de', yaw, false);
    col(G.boxShape(L, 1.1, 0.2), rx, 0.55, rz, rotQ(yaw));
    for (let s = 2; s < L; s += 4) box('solid', ax + dx * s + nx * 0.5, 0.55, az + dz * s + nz * 0.5, 0.1, 1.1, 0.1, '#e8e5de', 0, false);
    for (let s = 20; s < L - 5; s += 40) lamp(ax + dx * s + nx * 2.5, az + dz * s + nz * 2.5);
  }
  quay(IX0, IZ0, IX1, IZ0, 0, 1);
  quay(IX0, CZ0, IX0, IZ0, 1, 0);
  quay(IX1, IZ0, IX1, CZ0, -1, 0);
  quay(IX0, CZ1, IX0, IZ1, 1, 0);
  quay(IX1, CZ1, IX1, IZ1, -1, 0);
  quay(IX0, IZ1, IX1, IZ1, 0, -1);
  // canal banks, open where the three bridges land
  const canalSpans = [[IX0, -1359], [-1341, -1199], [-1181, -1039], [-1021, IX1]];
  for (const [x0, x1] of canalSpans) { quay(x0, CZ0, x1, CZ0, 0, -1); quay(x0, CZ1, x1, CZ1, 0, 1); }

  // humpback canal bridges (deck top 1.6 m above the quay)
  for (const bx of AVES) {
    const HB = 1.6;
    zslab('solid', bx, -270, 0, -256, HB, 18, 0.8, CONC);
    box('solid', bx, HB - 0.4, -250, 18, 0.8, 12, CONC);
    zslab('solid', bx, -244, HB, -230, 0, 18, 0.8, CONC);
    for (const s of [-1, 1]) {
      const px = bx + s * 8.8;
      zslab('solid', px, -270, 1, -256, HB + 1, 0.4, 1, '#c8c1b4');
      box('solid', px, HB + 0.5, -250, 0.4, 1, 12, '#c8c1b4');
      zslab('solid', px, -244, HB + 1, -230, 1, 0.4, 1, '#c8c1b4');
      // decorative arch under the deck edge
      let pa = null;
      for (let i = 0; i <= 6; i++) {
        const t = i / 6, p = P(px, -1 + 1.9 * Math.sin(Math.PI * t), CZ0 + (CZ1 - CZ0) * t);
        if (pa) rod('solid', pa, p, 0.25, '#b9b2a6', false);
        pa = p;
      }
      lamp(px, -268, 0.9, 5); lamp(px, -232, 0.9, 5);
    }
  }

  // ---------- streets ----------
  const EW_SPLITS = [[-1427.5, -1360], [-1340, -1200], [-1180, -1040], [-1020, -902.5]];
  for (const [z0, z1] of [[-310, -294], [-222, -206], [210, 226]]) for (const [x0, x1] of EW_SPLITS) road(x0, x1, z0, z1);
  for (const [x0, x1] of [[-1427.5, -1360], [-1340, -1245], [-1135, -1040]]) road(x0, x1, -10, 10);
  for (const ax of AVES) {
    const segs = ax === -1190 ? [[-437.5, -264.5], [-235.5, -55], [55, 437.5]] : [[-437.5, -264.5], [-235.5, 437.5]];
    for (const [z0, z1] of segs) {
      road(ax - 10, ax + 10, z0, z1);
      for (let z = z0 + 12; z < z1 - 4; z += 35) {
        if (Math.abs(z) < 16 || (z > 150 && z < 195)) continue;   // boulevard / ramp foot / park crossing
        lamp(ax - 12, z); lamp(ax + 12, z + 17);
      }
    }
  }
  // boulevard lamps and trees
  for (const [x0, x1] of [[-1425, -1250], [-1130, -1045]]) for (let x = x0 + 10; x < x1; x += 30) {
    if (onAve(x, 13)) continue;
    for (const s of [-1, 1]) { lamp(x, s * 12); if (x + 15 < x1 && !onAve(x + 15, 13)) tree(x + 15, 0, s * 14.5, 0.9); }
  }

  // ---------- Kronotorget: plaza, fountain and the sculpture "Oändligheten" ----------
  const PX = -1190, PZ = 0;
  { const g = new THREE.CylinderGeometry(55, 55, 0.2, 48); g.translate(PX, 0, PZ); landPiece(g, '#e6d2b6', 6); }
  for (const r of [22, 36, 50]) { const g = new THREE.RingGeometry(r - 0.6, r, 64); g.rotateX(-Math.PI / 2); g.translate(PX, 0.16, PZ); landPiece(g, '#7c6a58', 6); }
  cyl('solid', PX, 0.5, PZ, 16, 16.4, 1, 40, '#d9d3c7');
  { const g = new THREE.CylinderGeometry(15.3, 15.3, 0.1, 40); g.translate(PX, 1.02, PZ); put('pool', paint(g, '#ffffff')); }
  cyl('solid', PX, 1.6, PZ, 6, 6.5, 1.2, 28, '#d9d3c7');
  { const g = new THREE.CylinderGeometry(5.6, 5.6, 0.1, 28); g.translate(PX, 2.22, PZ); put('pool', paint(g, '#ffffff')); }
  cyl('solid', PX, 4, PZ, 2.2, 3, 4, 16, '#b8b0a2');
  {
    // a 2:3 torus knot standing 30 m tall; its colliders are spheres along the knot's centre line (swingable)
    const KR = 8, KT = 1.35, ry = 0.5, cy = 18.2;
    const g = new THREE.TorusKnotGeometry(KR, KT, 160, 12, 2, 3); g.rotateY(ry); g.translate(PX, cy, PZ);
    put('solid', paint(g, '#dba65a', 0.12));
    const v = P(0, 0, 0);
    for (let i = 0; i < 48; i++) {
      const u = i / 48 * 4 * Math.PI, cs = Math.cos(1.5 * u);
      v.set(KR * (2 + cs) * 0.5 * Math.cos(u), KR * (2 + cs) * 0.5 * Math.sin(u), KR * Math.sin(1.5 * u) * 0.5).applyAxisAngle(_up, ry);
      col(new CANNON.Sphere(KT + 0.1), PX + v.x, cy + v.y, PZ + v.z);
    }
  }
  // animated water jets (one transparent mesh, scaled per frame)
  const jets = (() => {
    const jg = [];
    for (let i = 0; i < 16; i++) {
      const c = new THREE.CylinderGeometry(0.08, 0.32, 5, 6, 1, true); c.translate(0, 2.5, 0); c.rotateZ(0.32); c.translate(12.5, 0, 0); c.rotateY(i / 16 * Math.PI * 2); jg.push(c);
    }
    for (let i = 0; i < 8; i++) {
      const c = new THREE.CylinderGeometry(0.06, 0.22, 3.2, 6, 1, true); c.translate(0, 1.6 + 1.2, 0); c.rotateZ(-0.25); c.translate(4.4, 0, 0); c.rotateY((i + 0.5) / 8 * Math.PI * 2); jg.push(c);
    }
    const m = new THREE.Mesh(mergeGeometries(jg), new THREE.MeshBasicMaterial({ color: '#d8fbff', transparent: true, opacity: 0.45, depthWrite: false }));
    m.position.set(PX, 1.05, PZ); scene.add(m);
    return m;
  })();
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) / 8 * Math.PI * 2, x = PX + Math.cos(a) * 36, z = PZ + Math.sin(a) * 36;
    cyl('solid', x, 6, z, 0.18, 0.28, 12, 8, '#30343b');
    box('solid', x, 12.2, z, 1.4, 0.4, 1.4, '#ffe6b8', 0, false, 1.5);
  }
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2;
    bench(PX + Math.cos(a) * 46, PZ + Math.sin(a) * 46, -a - Math.PI / 2, 0.1);
  }
  for (let k = 0; k < 10; k++) {
    const a = (k + 0.25) / 10 * Math.PI * 2, x = PX + Math.cos(a) * 51, z = PZ + Math.sin(a) * 51;
    if (Math.abs(Math.sin(a) * 51) < 13 || Math.abs(Math.cos(a) * 51) < 13) continue;   // keep the street mouths open
    box('solid', x, 0.5, z, 3, 0.8, 3, '#b8b0a2');
    tree(x, 0.9, z, 1.1);
  }

  // ---------- Kronparken: the park strip ----------
  for (const [x0, x1] of [[-1427, -1362], [-1338, -1202], [-1178, -1042], [-1018, -903]]) {
    const cx = (x0 + x1) / 2;
    box('solid', cx, 0.125, 172.5, x1 - x0, 0.25, 45, '#5c8a43');
    { const g = new THREE.BoxGeometry(x1 - x0, 0.1, 7); g.translate(cx, 0.27, 172.5); landPiece(g, '#cbb48e', 6); }
    for (let x = x0 + 8; x < x1 - 4; x += 15) {
      tree(x + RR(-2, 2), 0.25, 158 + RR(-1.5, 1.5), RR(0.9, 1.3));
      if (x + 7 < x1 - 4) tree(x + 7 + RR(-2, 2), 0.25, 187 + RR(-1.5, 1.5), RR(0.9, 1.3));
    }
    for (let x = x0 + 16; x < x1 - 8; x += 32) { bench(x, 167.6, 0, 0.25); bench(x + 16, 177.4, Math.PI, 0.25); lamp(x + 8, 177.2, 0.25, 5); }
  }

  // ---------- towers ----------
  const T = {};
  // 1. Hotell Kronan – dark gold glass, a lit crown of fins
  {
    const x = -1080, z = -100, w = 36, h = 250;
    lobbyBox(x, z, w, w);
    gBox('glassC', x, 0, z, w, w, h);
    for (let y = 48; y < h; y += 48) box('solid', x, y, z, w + 0.8, 0.8, w + 0.8, GOLD, 0, false);
    const top = roofCap(x, h, z, w, w);
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, H = i % 2 ? 20 : 30;
      box('solid', x + Math.cos(a) * 16.5, top + H / 2, z + Math.sin(a) * 16.5, 2.6, H, 0.8, '#ffd27a', -a, true, 1.1);
    }
    for (const yy of [top + 4, top + 15]) { const g = new THREE.CylinderGeometry(17.4, 17.4, 0.9, 40, 1, true); g.translate(x, yy, z); put('solid', paint(g, '#ffe6a8', 1.2)); }
    cyl('solid', x, top + 22, z, 0.6, 1.6, 44, 8, '#e8d9b0');
    beacon(x, top + 44.6, z);
  }
  // 2. Systertornen – twin towers joined by three sky bridges
  {
    const x = -1310, w = 28;
    for (const [z, h] of [[-120, 300], [-60, 270]]) {
      lobbyBox(x, z, w, w);
      gBox('glassA', x, 0, z, w, w, h, 0, '#ffffff', false);
      col(G.boxShape(w + 1.2, h, w + 1.2), x, h / 2, z);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('solid', x + sx * w / 2, h / 2, z + sz * w / 2, 1.2, h, 1.2, WHITE, 0, false);
      const t1 = roofCap(x, h, z, w, w);
      gBox('glassA', x, t1, z, 20, 20, 18);
      const t2 = roofCap(x, t1 + 18, z, 20, 20);
      mech(x, t2, z, 20, 20, 2);
      spire(x + 6, t2, z + 6, 34, 0.7);
    }
    for (const y of [110, 170, 230]) {
      gBox('glassC', x, y, -90, 10, 33, 6);
      box('solid', x, y - 0.3, -90, 11, 0.6, 33, WHITE);
      box('solid', x, y + 6.3, -90, 11, 0.6, 33, WHITE);
    }
  }
  // 3. Virveln – 26 floors-blocks twisting a quarter turn
  {
    const x = -1080, z = 60, w = 30, N = 26, fh = 12, tw = Math.PI / 2;
    lobbyBox(x, z, w, w);
    for (let i = 0; i < N; i++) {
      const ry = i / (N - 1) * tw, y0 = i * fh;
      gBox('glassB', x, y0, z, w, w, fh - 0.6, ry, i % 2 ? '#ffffff' : '#d6eeee', false);
      box('solid', x, y0 + fh - 0.3, z, w + 1.6, 0.6, w + 1.6, WHITE, ry, false);
      col(G.boxShape(w + 1.6, fh, w + 1.6), x, y0 + fh / 2, z, rotQ(ry));
    }
    const t = roofCap(x, N * fh, z, w, w, tw);
    spire(x, t, z, 40, 1.4);
  }
  // 4. Trädgårdstornet – stepped teal tower with planted terraces and a rooftop park
  {
    const x = -1300, z = 70;
    lobbyBox(x, z, 48, 48);
    const tiers = [[48, 0, 96], [40, 96, 144], [34, 144, 186]];
    for (let k = 0; k < tiers.length; k++) {
      const [w, y0, y1] = tiers[k];
      gBox('glassB', x, y0, z, w, w, y1 - y0, 0, '#e4f6ef');
      const t = roofCap(x, y1, z, w, w);
      if (k < 2) {
        const e = w / 2 - 1.4;
        for (let s = -w / 2 + 3; s <= w / 2 - 3; s += 6) for (const [px, pz] of [[s, -e], [s, e], [-e, s], [e, s]]) {
          box('solid', x + px, t + 0.4, z + pz, 1.6, 0.8, 1.6, '#b8b0a2');
          ball('solid', x + px, t + 1.5, z + pz, 0.95, '#4f8a3c', false);
        }
      }
    }
    const ry = 187.2;
    box('solid', x, ry + 0.25, z, 33, 0.5, 33, '#5f8f45');
    const gy = ry + 0.5;
    box('solid', x - 6, gy + 0.2, z + 7, 13, 0.4, 8, '#bdb6aa');
    { const g = new THREE.BoxGeometry(12, 0.1, 7); g.translate(x - 6, gy + 0.42, z + 7); put('pool', paint(g, '#ffffff')); }
    for (const [ox, oz, s] of [[-12, -12, 1.1], [12, -12, 1], [-12.5, -1, 0.9], [13, 3, 1.2], [0, -13, 1], [12, 12.5, 1.1], [-1, 13, 0.9]]) tree(x + ox, gy, z + oz, s * 0.55);   // smaller: they must fit the roof
    for (const px of [3, 9]) for (const pz of [-7, -1]) box('solid', x + px, gy + 1.5, z + pz, 0.3, 3, 0.3, '#f0ede6');
    for (let k = 0; k < 6; k++) box('solid', x + 6, gy + 3.1, z - 7 + k * 1.2, 7, 0.2, 0.3, '#f0ede6', 0, false);
    for (const s of [-1, 1]) {
      box('solid', x, gy + 1.1, z + s * 16.4, 33, 0.1, 0.1, '#dff6f2', 0, false);
      box('solid', x + s * 16.4, gy + 1.1, z, 0.1, 0.1, 33, '#dff6f2', 0, false);
      col(G.boxShape(33, 1.1, 0.2), x, gy + 0.55, z + s * 16.4);
      col(G.boxShape(0.2, 1.1, 33), x + s * 16.4, gy + 0.55, z);
    }
    T.garden = { x, z, gy };
  }
  // 5. Kronospiran – tapered square tower with a needle, the island's tallest point (~385 m)
  {
    const x = -1270, z = -365, rb = 34, rt = 15, h = 330, sb = rb * Math.SQRT1_2, st = rt * Math.SQRT1_2;
    lobbyBox(x, z, 2 * sb, 2 * sb);
    gPrism('glassA', x, 0, z, rb, rt, h, 4, Math.PI / 4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod('solid', P(x + sx * sb, 0, z + sz * sb), P(x + sx * st, h, z + sz * st), 0.6, WHITE, false);
    const t = roofCap(x, h, z, 2 * st, 2 * st);
    cyl('solid', x, t + 4, z, 6, 8, 8, 12, '#d5d9de');
    cyl('solid', x, t + 11, z, 3.5, 5, 6, 12, '#d5d9de');
    spire(x, t + 14, z, 40, 2);
  }
  // 6. Trappan – asymmetric stepped tower with a helipad
  {
    const x = -1385, z = -350;
    lobbyBox(x, z, 36, 50);
    let t = 0;
    for (const [w, d, y0, y1, oz] of [[36, 50, 0, 120, 0], [30, 40, 120, 175, 4], [24, 28, 175, 222, 8]]) {
      gBox('glassC', x, y0, z + oz, w, d, y1 - y0);
      t = roofCap(x, y1, z + oz, w, d);
    }
    helipad(x, t, z + 8, 9);
  }
  // 7. Glaspelaren – octagonal teal column with a helipad
  {
    const x = -985, z = -350, r = 22, h = 240;
    lobbyPrism(x, z, r);
    gPrism('glassB', x, 0, z, r, r, h, 8, 0);
    cyl('solid', x, h + 0.75, z, r + 0.6, r + 0.6, 1.5, 8, WHITE);
    T.pelaren = { x, z, pt: helipad(x, h + 1.5, z, 10) };
  }
  // 8. Bankpalatset – stone podium, dark gold glass, antennas
  {
    const x = -1080, z = 270, w = 54, d = 40, h = 200;
    lobbyBox(x, z, 62, 48);
    box('solid', x, 13.5, z, 64, 9, 50, '#cdbfa8');
    gBox('glassC', x, 18, z, w, d, h - 18);
    const t = roofCap(x, h, z, w, d);
    helipad(x - 12, t, z, 9);
    for (const [ax, az, ah] of [[12, -8, 30], [16, 7, 22], [8, 9, 16]]) rod('solid', P(x + ax, t, z + az), P(x + ax, t + ah, z + az), 0.35, STEEL);
    beacon(x + 12, t + 30.6, z - 8, 0.5);
  }
  // 9. Nordljuset – tapered tower with a teal light band
  {
    const x = -1230, z = 300, rb = 30, rt = 14, h = 290, sb = rb * Math.SQRT1_2, st = rt * Math.SQRT1_2;
    lobbyBox(x, z, 2 * sb, 2 * sb);
    gPrism('glassA', x, 0, z, rb, rt, h, 4, Math.PI / 4, '#c4ecec');
    const t = roofCap(x, h, z, 2 * st, 2 * st);
    for (const s of [-1, 1]) {
      box('solid', x, h - 2, z + s * (st + 0.5), 2 * st + 2, 0.8, 0.4, '#7ffcf0', 0, false, 1.4);
      box('solid', x + s * (st + 0.5), h - 2, z, 0.4, 0.8, 2 * st + 2, '#7ffcf0', 0, false, 1.4);
    }
    spire(x, t, z, 28, 1);
  }
  // 10. Vågen – wavy white balconies you can land on
  {
    const x = -1380, z = 265, w = 34, h = 170;
    lobbyBox(x, z, w, w);
    gBox('glassB', x, 0, z, w, w, h);
    for (let i = 1; i * 12 < h; i++) { const off = Math.sin(i * 0.7) * 1.6; box('solid', x + off, i * 12, z - off * 0.5, w + 3, 0.6, w + 3, WHITE); }
    const t = roofCap(x, h, z, w, w); mech(x, t, z, w, w, 3);
  }
  // 11. Mynttornet – gold corner posts round a helipad
  {
    const x = -960, z = 280, w = 30, h = 160;
    lobbyBox(x, z, w, w);
    gBox('glassA', x, 0, z, w, w, h, 0, '#f2f6ff');
    const t = roofCap(x, h, z, w, w);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box('solid', x + sx * 13, t + 6, z + sz * 13, 2, 12, 2, GOLD);
    helipad(x, t, z, 9);
  }
  // 12. Ankaret
  {
    const x = -1300, z = 390, w = 32, d = 28, h = 150;
    lobbyBox(x, z, w, d);
    gBox('glassC', x, 0, z, w, d, h);
    const t = roofCap(x, h, z, w, d); mech(x, t, z, w, d, 3);
    cyl('solid', x + 8, t + 2.5, z - 6, 2.4, 2.4, 5, 12, '#7b6a5a');
  }
  // 13. Portalen – two slabs bridged at the top: a 10 m slot to fly through
  {
    const x = -950, z = -150, w = 36;
    for (const s of [-1, 1]) { lobbyBox(x, z + s * 10, w, 10); gBox('glassB', x, 0, z + s * 10, w, 10, 150); }
    gBox('glassB', x, 150, z, w, 30, 40);
    box('solid', x, 150, z, w + 0.8, 0.8, 30.8, WHITE);
    box('solid', x, 149.5, z, w - 2, 0.2, 8, '#bff6ff', 0, false, 1.3);
    const t = roofCap(x, 190, z, w, 30);
    T.portalen = { x, z, pt: helipad(x, t, z, 10) };
  }

  // 14+. infill towers: the blocks between the landmarks, so the skyline reads as a dense financial district.
  // All lots keep clear of the avenues, the monorail loop (>= 25 m), the plaza (r 55 + margin) and the region spots.
  // style: 0 plain box, 1 setback (two tiers), 2 octagonal prism, 3 tapered square with a light band
  function infill(x, z, w, d, h, mat, style, top) {
    const tints = { glassA: '#ffffff', glassB: '#e4f6ef', glassC: '#ffffff' };
    if (style === 2) {
      const r = w / 2;
      lobbyPrism(x, z, r);
      gPrism(mat, x, 0, z, r, r, h, 8, Math.PI / 8);
      cyl('solid', x, h + 0.75, z, r + 0.6, r + 0.6, 1.5, 8, WHITE, true, Math.PI / 8);
      h += 1.5;
    } else if (style === 3) {
      const rb = w * Math.SQRT1_2, rt = rb * 0.55, st = rt * Math.SQRT1_2;
      lobbyBox(x, z, w, w);
      gPrism(mat, x, 0, z, rb, rt, h, 4, Math.PI / 4, tints[mat]);
      for (const s of [-1, 1]) {
        box('solid', x, h - 2, z + s * (st + 0.5), 2 * st + 2, 0.8, 0.4, '#ffd27a', 0, false, 1.4);
        box('solid', x + s * (st + 0.5), h - 2, z, 0.4, 0.8, 2 * st + 2, '#ffd27a', 0, false, 1.4);
      }
      h = roofCap(x, h, z, 2 * st, 2 * st);
      w = d = 2 * st;
    } else {
      lobbyBox(x, z, w, d);
      const h1 = style === 1 ? Math.round(h * 0.62 / 4) * 4 : h;
      gBox(mat, x, 0, z, w, d, h1, 0, tints[mat]);
      for (let y = 40; y < h1 - 8; y += 40) box('solid', x, y, z, w + 0.8, 0.8, d + 0.8, style ? GOLD : WHITE, 0, false);
      let t = roofCap(x, h1, z, w, d);
      if (style === 1) {
        const w2 = w * 0.7, d2 = d * 0.7;
        gBox(mat, x, t, z, w2, d2, h - h1, 0, tints[mat]);
        t = roofCap(x, t + h - h1, z, w2, d2); w = w2; d = d2;
      }
      h = t;
    }
    if (top === 'spire') spire(x, h, z, 22 + (h % 12), 0.9);
    else if (top === 'pad') helipad(x, h, z, Math.min(9, Math.min(w, d) / 2 - 2));
    else if (top === 'mech') mech(x, h, z, w, d, 3);
    else if (top === 'crown') for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, R0 = Math.min(w, d) / 2 - 1.5;
      box('solid', x + Math.cos(a) * R0, h + 4, z + Math.sin(a) * R0, 1.6, 8, 0.6, '#9ff6ff', -a, true, 1.1);
    }
  }
  for (const [x, z, w, d, h, mat, style, top] of [
    [-1395, -165, 30, 30, 210, 'glassC', 1, 'spire'],
    [-1395, -62, 32, 32, 175, 'glassA', 0, 'mech'],
    [-1395, 80, 34, 34, 230, 'glassB', 3, null],
    [-1392, 352, 30, 34, 150, 'glassA', 0, 'pad'],
    [-1395, -410, 30, 28, 130, 'glassB', 0, 'mech'],
    [-1320, -385, 24, 24, 175, 'glassA', 2, 'pad'],
    [-1220, -382, 28, 28, 200, 'glassC', 1, 'crown'],
    [-1245, -115, 32, 32, 245, 'glassB', 1, 'spire'],
    [-1236, 76, 26, 26, 195, 'glassC', 2, 'pad'],
    [-1305, 292, 28, 28, 185, 'glassC', 0, 'crown'],
    [-1222, 398, 26, 26, 140, 'glassA', 0, 'mech'],
    [-1160, -385, 26, 26, 160, 'glassB', 0, 'pad'],
    [-1068, -392, 30, 30, 225, 'glassA', 3, null],
    [-1138, -132, 24, 24, 185, 'glassC', 2, 'crown'],
    [-1140, 82, 22, 22, 150, 'glassA', 0, 'spire'],
    [-1152, 362, 28, 28, 205, 'glassB', 1, 'mech'],
    [-1075, 382, 30, 30, 165, 'glassC', 0, 'pad'],
    [-935, -402, 24, 24, 150, 'glassC', 0, 'crown'],
    [-962, -62, 28, 28, 200, 'glassA', 1, 'spire'],
    [-985, 102, 22, 22, 170, 'glassB', 2, 'pad'],
    [-960, 382, 28, 28, 180, 'glassA', 3, null]
  ]) infill(x, z, w, d, h, mat, style, top);

  // ---------- Kronbanan: elevated monorail loop ----------
  const ML = { x0: -1350, x1: -1030, z0: -180, z1: 120, r: 45, top: 30 };
  function loopPoints(sub) {
    const { x0, x1, z0, z1, r } = ML, pts = [];
    for (const [cx, cz, a0] of [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 0.5], [x0 + r, z0 + r, 1], [x1 - r, z0 + r, 1.5]]) {
      for (let i = 0; i <= sub; i++) { const a = (a0 + i / sub * 0.5) * Math.PI; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    }
    pts.push(pts[0].slice());
    return pts;
  }
  {
    const bp = loopPoints(6);
    const clear = (x, z) => Math.abs(z) > 14 && !(z > CZ0 - 6 && z < CZ1 + 6) && Math.hypot(x - PX, z - PZ) > 62;
    let acc = 20;
    for (let i = 0; i < bp.length - 1; i++) {
      const [ax, az] = bp[i], [bx, bz] = bp[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 0.01) continue;
      const yaw = Math.atan2(-dz, dx), mx = (ax + bx) / 2, mz = (az + bz) / 2;
      box('solid', mx, ML.top - 0.9, mz, L + 0.6, 1.8, 3.2, '#e6e2da', yaw);
      box('solid', mx, ML.top - 2.1, mz, L + 0.6, 0.6, 2.0, '#6a6f78', yaw, false);
      box('solid', mx, ML.top - 0.5, mz, L + 0.6, 0.18, 3.3, '#5ff0ff', yaw, false, 1.3);
      while (acc < L) {
        const t = acc / L, x = ax + dx * t, z = az + dz * t;
        if (clear(x, z)) {
          cyl('solid', x, 14, z, 1.1, 1.4, 28, 10, '#d8d3ca');
          box('solid', x, 28.6, z, 2.4, 1.2, 4.2, '#d8d3ca', yaw);
          box('solid', x, 0.2, z, 3.6, 0.4, 3.6, '#9c978e');
        }
        acc += 40;
      }
      acc -= L;
    }
    // Kronotorget station on the z = 120 straight, with a lift tower down to the street
    const SX = -1190, SZ = ML.z1;
    for (const s of [-1, 1]) {
      box('solid', SX, ML.top + 0.2, SZ + s * 4.6, 56, 0.8, 5, '#d9d4ca');
      box('solid', SX, ML.top + 1.1, SZ + s * 7, 56, 1.0, 0.15, '#dff6f2', 0, true);
      for (let k = -2; k <= 2; k++) cyl('solid', SX + k * 13, ML.top + 3.6, SZ + s * 6.6, 0.2, 0.2, 6.2, 8, '#30343b');
      box('solid', SX, ML.top + 6.5, SZ + s * 4.6, 50, 0.15, 0.6, '#ffe8c0', 0, false, 1.5);
    }
    box('solid', SX, ML.top + 7, SZ, 58, 0.6, 15, '#f0ede6');
    gBox('glassB', SX + 31, 0, SZ + 9, 5, 5, ML.top + 7.3);
    roofCap(SX + 31, ML.top + 7.3, SZ + 9, 5, 5);
  }
  // the train: three cars, one instanced mesh, moved along a finely sampled copy of the loop
  const tp = loopPoints(16), tpx = tp.map(p => p[0]), tpz = tp.map(p => p[1]), cum = [0];
  for (let i = 1; i < tp.length; i++) cum.push(cum[i - 1] + Math.hypot(tpx[i] - tpx[i - 1], tpz[i] - tpz[i - 1]));
  const TL = cum[cum.length - 1], NSEG = tp.length - 1;
  function pathAt(s, out) {
    s = ((s % TL) + TL) % TL;
    let lo = 0, hi = NSEG - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= s) lo = m; else hi = m - 1; }
    const t = (s - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]);
    out.x = tpx[lo] + (tpx[lo + 1] - tpx[lo]) * t; out.z = tpz[lo] + (tpz[lo + 1] - tpz[lo]) * t;
  }
  // Hollow cars you can walk into: floor, roof, end walls with a windscreen, and on each side three wall
  // sections with two door openings between them. Built from thin panels so the inside is drawn too.
  // Local frame: x along the track, origin 2.3 m above the beam top; floor top at y -1.5, ceiling at 1.5.
  const CL = 13.6, CW = 3.2, CF = -1.5, CC = 1.5, DOORS = [-3.4, 3.4], DW = 1.6;
  const carParts = [];   // [sx, sy, sz, x, y, z] colliders
  const train = (() => {
    const cg = [];
    const cb = (x, y, z, sx, sy, sz, color, glow = 0) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); cg.push(paint(g, color, glow)); };
    const WH = '#f4f4f2', GL = '#1b2a3c', wz = CW / 2 - 0.075;
    cb(0, CF - 0.15, 0, CL, 0.3, CW, WH); cb(0, CF + 0.02, 0, CL - 0.4, 0.05, CW - 0.4, '#6a6f78');          // floor + its mat
    cb(0, CC + 0.15, 0, CL, 0.3, CW, WH); cb(0, CC + 0.45, 0, 11, 0.3, 2.4, '#c8ccd2');                       // roof + pod
    cb(0, CC - 0.03, 0, CL - 3, 0.05, 0.4, '#fff6e0', 1.2);                                                       // ceiling light
    carParts.push([CL, 0.3, CW, 0, CF - 0.15, 0], [CL, 0.3, CW, 0, CC + 0.15, 0]);
    for (const s of [-1, 1]) {
      const ex = s * (CL / 2 - 0.075);
      cb(ex, CF + 0.6, 0, 0.15, 1.2, CW, WH); cb(ex, CF + 1.75, 0, 0.17, 1.1, CW - 0.3, GL, 0.3); cb(ex, CC - 0.3, 0, 0.15, 0.6, CW, WH);
      cb(s * 6.85, CF + 0.9, 0, 0.1, 0.4, 2.2, '#fff1c8', 1.6);                                                   // headlights
      carParts.push([0.15, CC - CF, CW, ex, 0, 0]);
      cb(0, -2.1 - 0.3, s * 1.95, 12.4, 1.4, 0.3, '#9aa0a8');                                                     // bogie skirts round the beam
      cb(0, CF - 0.35, s * (CW / 2 + 0.03), CL + 0.1, 0.18, 0.05, '#5ff0ff', 1.4);                               // glow line
      // side wall sections between the door openings
      const edges = [-CL / 2, DOORS[0] - DW / 2, DOORS[0] + DW / 2, DOORS[1] - DW / 2, DOORS[1] + DW / 2, CL / 2];
      for (let k = 0; k < 6; k += 2) {
        const x0 = edges[k], x1 = edges[k + 1], L = x1 - x0, mx = (x0 + x1) / 2;
        cb(mx, CF + 0.6, s * wz, L, 1.2, 0.15, WH); cb(mx, CF + 1.75, s * wz, L - 0.2, 1.1, 0.17, GL, 0.35); cb(mx, CC - 0.35, s * wz, L, 0.7, 0.15, WH);
        cb(mx, CF + 1.75, s * (wz + 0.09), L - 0.4, 0.5, 0.02, '#bfe6ff', 0.9);
        carParts.push([L, CC - CF, 0.15, mx, 0, s * wz]);
      }
      for (const dx of DOORS) {
        cb(dx, CC - 0.35, s * wz, DW, 0.7, 0.15, WH);                                                             // header over the door
        cb(dx, CF + 0.03, s * wz, DW, 0.06, 0.17, '#ffd23a', 0.8);                                                  // lit sill
        carParts.push([DW, 0.7, 0.15, dx, CC - 0.35, s * wz]);
      }
    }
    const m = new THREE.InstancedMesh(mergeGeometries(cg), solidMat, 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;   // instances move far from the geometry's own bounds
    scene.add(m);
    return m;
  })();

  // ---------- Kronbron: cable-stayed bridge, city (x -560) -> island (x -1040), deck y 25 ----------
  {
    const DY = 25;
    const surf = x => x >= -680 ? DY * (-560 - x) / 120 : x >= -920 ? DY : DY * (x + 1040) / 120;
    const spans = [[-680, DY, -560, 0], [-920, DY, -680, DY], [-1040, 0, -920, DY]];
    for (const [xA, yA, xB, yB] of spans) {
      xslab('solid', 0, xA, yA, xB, yB, 22, 2, CONC);
      xroad(xA, yA, xB, yB, 20.6);
      for (const s of [-1, 1]) {
        xslab('solid', s * 10.8, xA, yA + 1.1, xB, yB + 1.1, 0.4, 1.1, '#cfc9be');
        xslab('solid', s * 11.06, xA, yA - 0.6, xB, yB - 0.6, 0.12, 0.25, '#6fe8ff', false, 1.3);
      }
    }
    box('solid', -800, DY - 3, 0, 240, 2, 10, '#9c978e');
    // piers
    for (const px of [-600, -640, -690, -910, -950, -1000]) {
      const top = surf(px) - 2, yb = px < IX1 ? 0 : -4;
      if (top - yb < 2) continue;
      for (const s of [-1, 1]) box('solid', px, (top + yb) / 2, s * 7, 3, top - yb, 3, '#c9c3b8');
      box('solid', px, top - 0.75, 0, 3.4, 1.5, 18, '#c9c3b8');
    }
    // A-frame pylon, 157 m, straddling the deck
    const X = -800;
    box('solid', X, 0.5, 0, 14, 3, 52, '#9c978e');
    for (const s of [-1, 1]) {
      // rotating about x by al turns local y into (0, cos al, sin al) = the leg direction
      const zb = s * 22, zt = s * 2.8, yb = 1, yt = 108, len = Math.hypot(yt - yb, zt - zb), al = Math.atan2(zt - zb, yt - yb);
      box('solid', X, (yb + yt) / 2, (zb + zt) / 2, 6, len, 4.5, CONC, [al, 0, 0]);
    }
    box('solid', X, 21.5, 0, 5, 3, 36.6, CONC);
    box('solid', X, 85, 0, 4, 3, 14, CONC);
    box('solid', X, 129, 0, 6.5, 44, 6.5, CONC);
    for (const s of [-1, 1]) box('solid', X + s * 3.3, 128, 0, 0.12, 38, 0.5, '#7ff0ff', 0, false, 1.4);
    cyl('solid', X, 154, 0, 0.3, 4.6, 6, 4, CONC, true, Math.PI / 4);
    FORCE_BIG = true;   // the pylon's little crown should be visible from afar
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; box('solid', X + Math.cos(a) * 3.6, 152.5, Math.sin(a) * 3.6, 0.5, 3, 0.5, '#ffd27a', -a, false, 1.4); }
    FORCE_BIG = false;
    beacon(X, 157.6, 0, 0.7);
    // fan cables, both sides, both deck edges (swingable colliders, slightly fat for the web aim)
    for (let k = 0; k < 8; k++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = P(X + sx * 3.4, 112 + 4.4 * k, sz * 1.6), b = P(X + sx * (18 + 12 * k), DY + 0.4, sz * 10.3);
      rod('solid', a, b, 0.3, '#f2efe8', true, 6, 0, 0.45);
      box('solid', b.x, DY + 0.5, b.z, 0.8, 1, 0.8, '#8b9099', 0, false);
    }
    // lamps on the parapets (between the cable anchors)
    for (let n = -5; n <= 4; n++) for (const s of [-1, 1]) lamp(-788 + 24 * n, s * 10.8, DY + 1.1, 6);
    for (const x of [-580, -610, -640, -670, -935, -965, -995, -1025]) for (const s of [-1, 1]) lamp(x, s * 10.8, surf(x) + 1.1, 6);
  }

  // ---------- moored boats ----------
  function boat(x, z, yaw, len, hull) {
    box('solid', x, -0.4, z, len, 1.6, len * 0.32, hull, yaw);
    const o = -len * 0.12;
    box('solid', x + Math.cos(yaw) * o, 0.9, z - Math.sin(yaw) * o, len * 0.42, 1.2, len * 0.24, '#24323f', yaw);
    box('solid', x + Math.cos(yaw) * o, 1.55, z - Math.sin(yaw) * o, len * 0.46, 0.12, len * 0.27, '#f4f4f2', yaw, false);
  }
  for (const [z, len, c] of [[-150, 14, '#f4f4f2'], [-80, 11, '#1e3550'], [60, 16, '#f4f4f2'], [130, 12, '#a8322c'], [330, 15, '#f4f4f2']]) boat(IX0 - 5.5, z, Math.PI / 2, len, c);
  for (const [x, len] of [[-1320, 12], [-1110, 15]]) boat(x, IZ0 - 5.5, 0, len, '#f4f4f2');

  // ---------- build meshes ----------
  for (const [k, gs] of Object.entries(BIG)) {
    const geo = mergeGeometries(gs);
    if (!geo) { console.warn('Kronön: could not merge', k); continue; }
    const m = new THREE.Mesh(geo, MATS[k]);
    scene.add(m);
    if (k !== 'beacon' && k !== 'pool') G.aimTargets.push(m);
  }
  for (const gs of Object.values(SMALL)) {
    const geo = mergeGeometries(gs);
    if (!geo) continue;
    const m = new THREE.Mesh(geo, solidMat);
    scene.add(m); G.lod(m, 230);
  }

  // ---------- rideable monorail cars ----------
  // The page drives the player's ground velocity in the world frame and player contacts are frictionless, so
  // nothing would carry a rider. Each car is a velocity-zero static body (group 4: webs and ground rays only see
  // static group 1) teleported to its pose every frame; a player standing on it is moved by the same rigid
  // displacement and keeps the car's velocity when he jumps or falls off.
  const rides = (() => {
    const C = CANNON, pb = G.pBody, tag = {};
    const rel = new C.Vec3(), iq = new C.Quaternion(), nq = new C.Quaternion(), launch = new C.Vec3();
    let rider = null, was = null, touch = null, stamp = -1;
    // which car does the player stand on? Checked after every physics substep (one may miss the contact)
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
      begin() {   // once per frame, after physics and before moving the cars
        rider = stamp === G.time ? touch : null; touch = null;
        if (was && !rider && !G.S.grounded) pb.velocity.vadd(launch, pb.velocity);   // jumped or fell off
        was = rider;
      },
      forget() { was = null; },   // the seat already handed over the velocity
      move(b, x, y, z, q, dt) {
        if (b === rider && dt > 0) {
          pb.position.vsub(b.position, rel);
          b.quaternion.conjugate(iq); iq.vmult(rel, rel);
          nq.set(q.x, q.y, q.z, q.w); nq.vmult(rel, rel);
          const dx = x + rel.x - pb.position.x, dy = y + rel.y - pb.position.y, dz = z + rel.z - pb.position.z;
          pb.position.set(pb.position.x + dx, pb.position.y + dy, pb.position.z + dz);
          G.player.position.set(pb.position.x, pb.position.y, pb.position.z);
          launch.set(dx / dt, dy / dt, dz / dt);
          const l = launch.length(); if (l > 40) launch.scale(40 / l, launch);
        }
        b.position.set(x, y, z); b.quaternion.set(q.x, q.y, q.z, q.w);
        b.aabbNeedsUpdate = true;
      }
    };
  })();
  const carBodies = [0, 1, 2].map(() => rides.add(carParts.map(([sx, sy, sz, x, y, z]) => [G.boxShape(sx, sy, sz), x, y, z])));
  const carPrev = carBodies.map(() => new THREE.Vector3()), carVel = carBodies.map(() => new THREE.Vector3());
  const CY = ML.top + 2.3;   // car centre height

  // The train stops at Kronotorget station (middle car at its centre) for a few seconds each lap, so you can
  // walk in; it accelerates gently (4.25 m/s²) to 17 m/s.
  let sStop = 0;
  {
    let best = 1e9;
    for (let i = 0; i < NSEG; i++) {   // project the station centre onto each segment of the loop
      const ax = tpx[i], az = tpz[i], dx = tpx[i + 1] - ax, dz = tpz[i + 1] - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((-1190 - ax) * dx + (ML.z1 - az) * dz) / l2));
      const d = (ax + dx * t + 1190) ** 2 + (az + dz * t - ML.z1) ** 2;
      if (d < best) { best = d; sStop = cum[i] + t * Math.sqrt(l2) + 15; }
    }
  }
  const VMAX = 17, TACC = 4, DWELL = 7, DACC = VMAX * TACC / 2, TCRU = (TL - 2 * DACC) / VMAX, TCYC = DWELL + 2 * TACC + TCRU;
  function trainAt(t) {
    const u = t % TCYC, a = VMAX / TACC;
    if (u < DWELL) return sStop;
    const v = u - DWELL;
    if (v < TACC) return sStop + 0.5 * a * v * v;
    if (v < TACC + TCRU) return sStop + DACC + VMAX * (v - TACC);
    const r = TCYC - u; return sStop + TL - 0.5 * a * r * r;
  }

  // ---------- seated riding: walk (or swing) in through a door and you ride inside until you jump or web away ----------
  const seats = seatSystem(G), SEAT_TAG = 'monorail';
  const _sl = new CANNON.Vec3(), _sw = new CANNON.Vec3(), _iq = new CANNON.Quaternion();
  function seatTrain() {
    const st = seats.cur;
    if (st && st.owner === SEAT_TAG) {
      const b = carBodies[st.ride], v = carVel[st.ride];
      _sl.set(st.lx, st.ly, st.lz); b.quaternion.vmult(_sl, _sw);
      seats.hold(b.position.x + _sw.x, b.position.y + _sw.y, b.position.z + _sw.z, v.x, v.y, v.z);
      return;
    }
    if (st) return;
    const pp = G.pBody.position;
    for (let i = 0; i < 3; i++) {
      const b = carBodies[i], dx = pp.x - b.position.x, dy = pp.y - b.position.y, dz = pp.z - b.position.z;
      if (dx * dx + dz * dz > 64 || Math.abs(dy) > 2) continue;
      _sl.set(dx, dy, dz); b.quaternion.conjugate(_iq); _iq.vmult(_sl, _sl);   // into the car's frame
      if (Math.abs(_sl.x) > CL / 2 - 0.2 || Math.abs(_sl.z) > CW / 2 - 0.2 || _sl.y < CF - 0.05 || _sl.y > CC - 0.1) continue;
      seats.inside();
      if (!seats.ready()) return;
      // you ride standing where you got in (kept clear of the walls)
      const lx = Math.max(-CL / 2 + 0.7, Math.min(CL / 2 - 0.7, _sl.x)), lz = Math.max(-0.9, Math.min(0.9, _sl.z));
      const q = b.quaternion;
      seats.sit(SEAT_TAG, i, lx, CF + 0.36, lz, 'Du åker Kronbanan', v => {
        rides.forget();
        if (!v) return;
        // out of the door side you face (local ±z)
        _sl.set(0, 0, 1); q.vmult(_sl, _sl);
        const d = G.camDir(), sg = (d.x * _sl.x + d.z * _sl.z) >= 0 ? 1 : -1;
        v.x = _sl.x * sg * 5.5; v.z = _sl.z * sg * 5.5; v.y = Math.min(v.y, 4);
      });
      seatTrain();
      return;
    }
  }

  // ---------- animation: train, fountain, blinking beacons ----------
  const dummy = new THREE.Object3D(), _p = { x: 0, z: 0 }, _a = { x: 0, z: 0 }, _b = { x: 0, z: 0 };
  const bOff = new THREE.Color('#4a0c08'), bOn = new THREE.Color('#ff3b30');
  function moveTrain(dt) {
    const trainS = trainAt(G.time);
    for (let i = 0; i < 3; i++) {
      const s = trainS - i * 15;
      pathAt(s, _p); pathAt(s + 5, _a); pathAt(s - 5, _b);
      dummy.position.set(_p.x, CY, _p.z);
      dummy.rotation.set(0, Math.atan2(-(_a.z - _b.z), _a.x - _b.x), 0);
      dummy.updateMatrix();
      train.setMatrixAt(i, dummy.matrix);
      if (dt > 0) carVel[i].subVectors(dummy.position, carPrev[i]).divideScalar(dt);
      if (carVel[i].lengthSq() > 900) carVel[i].set(0, 0, 0);   // first frame after a pause: not motion
      carPrev[i].copy(dummy.position);
      rides.move(carBodies[i], _p.x, CY, _p.z, dummy.quaternion, dt);
    }
    train.instanceMatrix.needsUpdate = true;
  }
  // while playing the train moves here (after physics, before the hero/camera hooks), so carried and seated
  // riders are placed exactly where the frame is drawn; in the menu onFrame moves it
  G.onUpdate(dt => { rides.begin(); moveTrain(dt); seatTrain(); });
  G.onFrame(dt => {
    if (!G.playing) moveTrain(dt);
    const t = G.time;
    jets.scale.y = 1 + 0.2 * Math.sin(t * 2.1);
    beaconMat.color.copy(bOff).lerp(bOn, Math.sin(t * 2.6) > 0.4 ? 1 : 0.15);
  });

  // ---------- props ----------
  G.addProp('car', -1100, 0.8, -5, { yaw: Math.PI });
  G.addProp('car', -1290, 0.8, 5, { yaw: 0 });
  G.addProp('car', -1395, 0.8, -5, { yaw: Math.PI });
  G.addProp('car', -760, 25.8, 5, { yaw: 0 });
  for (let i = 0; i < 6; i++) G.addProp('crate', -1136 + (i % 3) * 1.25, 0.6 + Math.floor(i / 3) * 1.2, -392);
  for (let i = 0; i < 3; i++) G.addProp('barrel', -1100, 0.6, -396 + i * 1.1);
  for (const x of [-1100, -1250, -960]) G.addProp('ball', x, 0.85, 172.5);

  // ---------- landmarks & region ----------
  for (const lm of [
    { name: 'Kronbron', sub: 'Snedkabelbron till Kronön', x: -800, z: 0, r: 90 },
    { name: 'Kronön', sub: 'Finansön i väster', x: -1165, z: 0, r: 280 },
    { name: 'Kronotorget', sub: 'Skulpturen Oändligheten', x: PX, z: PZ, r: 60 },
    { name: 'Kronospiran', sub: 'Öns högsta torn – 385 meter', x: -1270, z: -365, r: 60 },
    { name: 'Hotell Kronan', sub: 'Den lysande kronan', x: -1080, z: -100, r: 45 },
    { name: 'Systertornen', sub: 'Tre skybroar högt upp', x: -1310, z: -90, r: 50 },
    { name: 'Virveln', sub: 'Det vridna tornet', x: -1080, z: 60, r: 45 },
    { name: 'Trädgårdstornet', sub: 'En park på taket', x: -1300, z: 70, r: 50 },
    { name: 'Kronbanan', sub: 'Svinga längs enskensbanan', x: -1190, z: 120, r: 40 },
    { name: 'Kanalen', sub: 'Tre små broar', x: -1190, z: -250, r: 50 },
    { name: 'Portalen', sub: 'Flyg genom porten', x: -950, z: -150, r: 40 },
    { name: 'Kronparken', sub: 'Träd och bänkar', x: -1120, z: 172, r: 45 },
    { name: 'Glaspelaren', sub: 'Helikopterplatta på toppen', x: -985, z: -350, r: 40 }
  ]) G.addLandmark(lm);

  G.addRegion({
    key: 'island', name: 'Kronön', center: [-1165, 0], radius: 470,
    spawn: [-1065, 0.5, 0], yaw: G.yawTo(-1, 0),
    spots: [
      [-1075, 0.3, 0], [PX, 0.4, 40], [-1160, 0.4, -30], [-1225, 0.4, -25],
      [-1120, 0.55, 172.5], [-1270, 0.55, 172.5], [-1110, 0.3, -280], [-1300, 0.3, -280],
      [-1150, 0.3, 218], [-930, 0.3, 80], [-1120, 0.3, -375],
      [T.garden.x - 3, T.garden.gy + 0.3, T.garden.z - 5],
      [T.pelaren.x + 4, T.pelaren.pt + 0.3, T.pelaren.z],
      [T.portalen.x, T.portalen.pt + 0.3, T.portalen.z]
    ]
  });
}
