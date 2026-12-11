// Spindelstaden – the east wilderness and Örnberget.
// Builds the whole east land (x 200..900, z -420..420) as one heightmap island: the mountain massif with the
// dive cliff for "Klippdyket", a hanging lake whose waterfall feeds a river to the sea, forests, a lakeside
// village, a cable car up to the observatory, rock arches, overhangs and a viewpoint deck.
// Registers the regions 'wild' and 'summit' and the activity "Toppturen".

// <H> ---------- terrain height (plain ES5 on purpose, so it can be checked in isolation) ----------
var X0 = 200, Z0 = 420, ES = 5, NX = 141, NZ = 169;   // sample grid: x 200..900, z 420..-420 (row j = Z0 - 5j)
var PLAT = 220.3;                                      // cliff top under the diving board (board top 220.5)
var TERR = { x: 500, z: 236, r: 46, h: 121 };          // hanging terrace east of the summit
var LAKE1 = { x: 497, z: 236, y: 118.2 };              // Fjällsjön, it spills over the falls
var LAKE2 = { x: 690, z: 105, y: 3.2 };                // Lugnsjön by the village
var OBS = { x: 690, z: -230, h: 186 };                 // flattened cap of Stjärnkullen
var FALL_Z = 236, POOL = { x: 559, z: 236, y: 16.2 };

function hash2(ix, iz) { var s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  var ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  var ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  var a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}
function fbm(x, z, oct) {
  var s = 0, a = 0.5, f = 1, n = 0;
  for (var i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 31.7, z * f - i * 17.3); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
function ridged(x, z, oct) {
  var s = 0, a = 0.5, f = 1, n = 0;
  for (var i = 0; i < oct; i++) { var v = 1 - Math.abs(vnoise(x * f - i * 13.1, z * f + i * 7.7)); s += a * v * v; n += a; a *= 0.5; f *= 2.1; }
  return s / n;
}
function sstep(a, b, v) { var t = (v - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
function lerp(a, b, t) { return a + (b - a) * t; }

// Catmull-Rom through [x, z, level] points, sampled every `step` m; the level is interpolated linearly
function makePath(pts, step) {
  var out = [], n = pts.length, i, k, c;
  for (i = 0; i < n - 1; i++) {
    var p0 = pts[i > 0 ? i - 1 : 0], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2 < n ? i + 2 : n - 1];
    var dx = p2[0] - p1[0], dz = p2[1] - p1[1], m = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / step));
    for (k = 0; k < m; k++) {
      var t = k / m, t2 = t * t, t3 = t2 * t;
      for (c = 0; c < 2; c++) out.push(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3));
      out.push(p1[2] + (p2[2] - p1[2]) * t);
    }
  }
  out.push(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2]);
  var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (i = 0; i < out.length; i += 3) {
    if (out[i] < x0) x0 = out[i]; if (out[i] > x1) x1 = out[i];
    if (out[i + 1] < z0) z0 = out[i + 1]; if (out[i + 1] > z1) z1 = out[i + 1];
  }
  return { p: out, x0: x0, x1: x1, z0: z0, z1: z1 };
}
var PD_L = 0;   // level at the closest point of the last polyDist call
function polyDist(L, x, z, maxD) {
  if (x < L.x0 - maxD || x > L.x1 + maxD || z < L.z0 - maxD || z > L.z1 + maxD) return 1e9;
  var p = L.p, best = 1e18, bl = 0;
  for (var i = 0; i + 5 < p.length; i += 3) {
    var ax = p[i], az = p[i + 1], dx = p[i + 3] - ax, dz = p[i + 4] - az, len2 = dx * dx + dz * dz;
    var t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    var ex = ax + dx * t - x, ez = az + dz * t - z, d2 = ex * ex + ez * ez;
    if (d2 < best) { best = d2; bl = p[i + 2] + (p[i + 5] - p[i + 2]) * t; }
  }
  PD_L = bl;
  return Math.sqrt(best);
}

// level -1 = follow the land there (filled in by setupPaths)
var ROAD_PTS = [[312, 0, 0.05], [420, 0, 0.05], [478, -5, -1], [535, -15, -1], [582, -10, -1], [622, 22, -1], [646, 60, -1]];
var RIVER_PTS = [[557, 236, 16.2], [572, 248, 14.6], [588, 268, 12.2], [600, 300, 8.6], [594, 340, 5.0], [604, 378, 1.4], [611, 404, -0.9], [615, 430, -2.6]];
var ROAD = null, RIVER = null;
function setupPaths() {
  for (var i = 0; i < ROAD_PTS.length; i++) if (ROAD_PTS[i][2] < 0) {
    var v = land(ROAD_PTS[i][0], ROAD_PTS[i][1]);
    ROAD_PTS[i][2] = v < 0.8 ? 0.8 : v > 7 ? 7 : v;
  }
  ROAD = makePath(ROAD_PTS, 4);
  RIVER = makePath(RIVER_PTS, 4);
}

function westCoast(z) { return 230 + 50 * Math.exp(-(z * z) / 3600); }
// rolling lowland, flat by the bridge landing, sinking into the sea at the edges
function land(x, z) {
  var dlx = x - 390, dl = Math.sqrt(dlx * dlx + z * z);
  var wild = sstep(35, 190, dl);
  var b = 1.2 + wild * (3 + 11 * (0.5 + 0.5 * fbm(x * 0.0065, z * 0.0065, 4))) + wild * 2.5 * fbm(x * 0.035 + 7, z * 0.035, 2);
  b += wild * 26 * Math.pow(Math.max(0, fbm(x * 0.0045 + 11, z * 0.0045 - 7, 3)), 1.4);   // forested hills
  var de = Math.min(x - westCoast(z), Math.min(900 - x, 420 - Math.abs(z))) + 22 * fbm(x * 0.011 + 3, z * 0.011 - 5, 3);
  return lerp(-13, b, sstep(-6, 38, de));
}

var PEAKS = [ // x, z, height, radius, profile power (north faces are steeper)
  [318, 222, 300, 150, 1.25],   // Örnberget
  [262, 150, 230, 70, 1.2],
  [398, 300, 222, 95, 1.2],
  [415, 168, 190, 80, 1.2],
  [470, 330, 140, 75, 1.3],
  [690, -230, 196, 118, 1.15],  // Stjärnkullen (observatory)
  [500, -250, 75, 70, 1.4],     // Trollhällen
  [810, 10, 60, 85, 1.5],
  [820, -330, 70, 70, 1.4],
  [790, 260, 55, 80, 1.5]
];
var RIDGES = [ // ax, az, ah, bx, bz, bh, half width
  [246, 104, 222, 318, 222, 300, 34],   // knife ridge from the dive plateau to the summit
  [218, 112, 205, 230, 345, 150, 40],   // the western sea wall
  [318, 222, 300, 398, 300, 222, 40],
  [318, 222, 300, 415, 168, 190, 36],
  [318, 222, 300, 462, 236, 125, 42]    // shoulder down to the hanging lake
];
function mountain(x, z) {
  var m = 0, i, p, dx, dz, d, t;
  dx = x - 345; dz = z - 250; d = Math.sqrt(dx * dx + dz * dz) / 210;
  if (d < 1) m = 95 * Math.pow(1 - d, 1.3);
  for (i = 0; i < PEAKS.length; i++) {
    p = PEAKS[i]; dx = x - p[0]; dz = z - p[1]; if (dz < 0) dz *= 1.45;
    d = Math.sqrt(dx * dx + dz * dz) / p[3];
    if (d < 1) { t = p[2] * Math.pow(1 - d, p[4]); if (t > m) m = t; }
  }
  for (i = 0; i < RIDGES.length; i++) {
    p = RIDGES[i];
    var sx = p[3] - p[0], sz = p[4] - p[1], s = ((x - p[0]) * sx + (z - p[1]) * sz) / (sx * sx + sz * sz);
    s = s < 0 ? 0 : s > 1 ? 1 : s;
    dx = x - p[0] - sx * s; dz = z - p[1] - sz * s;
    d = Math.sqrt(dx * dx + dz * dz) / p[6];
    if (d < 1) { t = (p[2] + (p[5] - p[2]) * s) * Math.pow(1 - d, 1.15); if (t > m) m = t; }
  }
  if (m > 0) {
    m *= 0.8 + 0.36 * ridged(x * 0.017, z * 0.017, 4);
    // ledges and cliff bands: good for crawling, landing and swinging
    if (m > 18) {
      var T = 26, n = (m + 7 * vnoise(x * 0.045, z * 0.045)) / T, fl = Math.floor(n);
      m = lerp(m, (fl + sstep(0.42, 1, n - fl)) * T, 0.62 * sstep(18, 60, m));
    }
  }
  // the hanging lake terrace: gentle towards the summit, a sheer wall to the east where the falls drop
  dx = x - TERR.x; dz = z - TERR.z; d = Math.sqrt(dx * dx + dz * dz);
  var w = lerp(75, 7, sstep(-0.2, 0.55, dx / (d + 0.001)));
  t = d < TERR.r ? TERR.h : TERR.h * (1 - (d - TERR.r) / w);
  if (t > m) m = t;
  dx = x - OBS.x; dz = z - OBS.z; d = Math.sqrt(dx * dx + dz * dz);
  if (d < 34) m = lerp(m, OBS.h, sstep(34, 22, d));
  // mountains end in sea cliffs, never west of x 200 or past the bounds
  return m * sstep(200, 205, x) * sstep(5, 45, Math.min(420 - Math.abs(z), 900 - x));
}

function H(x, z) {
  var h = land(x, z), d, w, dx, dz;
  // river valley and channel, carved before the mountains so the falls cliff stays sheer
  d = polyDist(RIVER, x, z, 45);
  if (d < 45) {
    var L = PD_L;
    w = sstep(45, 10, d) * sstep(408, 385, z);
    h = lerp(h, L + 1.1 + Math.max(0, d - 7) * 0.22, w);
    if (d < 9) h = Math.min(h, lerp(L - 1.5, L + 1.1, sstep(3.5, 9, d)));
  }
  dx = x - POOL.x; dz = z - POOL.z; d = Math.sqrt(dx * dx + dz * dz);
  if (d < 10) h = Math.min(h, lerp(POOL.y - 2, POOL.y + 1.2, sstep(5, 10, d)));
  var m = mountain(x, z);
  if (m < 8) m -= (8 - m) * 1.6;      // weak mountain feet sink away instead of lifting the sea floor
  if (m > h) h = m;
  // Fjällsjön and the notch it spills through
  dx = x - LAKE1.x; dz = z - LAKE1.z; d = Math.sqrt(dx * dx + dz * dz);
  if (d < 34) h = Math.min(h, lerp(LAKE1.y - 1.6, TERR.h, sstep(22, 34, d)));
  if (x > LAKE1.x && x < 549 && Math.abs(z - FALL_Z) < 4.6) h = Math.min(h, LAKE1.y - 0.5);
  // Lugnsjön with a gentle shore for the village
  dx = x - LAKE2.x; dz = z - LAKE2.z; d = Math.sqrt(dx * dx + dz * dz);
  if (d < 85) {
    h = lerp(h, LAKE2.y + 1.3 + Math.max(0, d - 40) * 0.06, sstep(85, 42, d));
    if (d < 40) h = Math.min(h, lerp(LAKE2.y - 1.6, LAKE2.y + 1.0, sstep(26, 40, d)));
  }
  d = polyDist(ROAD, x, z, 18);
  if (d < 18) h = lerp(h, PD_L, sstep(18, 8, d));
  // the dive cliff: flat top under the board's north end, sheer faces, open sea in front
  var px = x < 205 ? 205 - x : x > 240 ? x - 240 : 0, pz = z < 60 ? 60 - z : z > 95 ? z - 95 : 0;
  d = Math.sqrt(px * px + pz * pz);
  if (d === 0) h = PLAT; else if (d < 7) h = Math.max(h, PLAT * (1 - d / 7));
  if (x < 252 && z < 57) h = Math.min(h, -6);
  if (x < 202) h = Math.min(h, -6);
  // never above the bridge ramp (the road may run flat under its last stretch, where it meets the ground)
  if (Math.abs(z) < 16 && x < 392) h = Math.min(h, Math.max(x >= 330 ? 0.05 : -6, (x >= 250 ? 30 * (390 - x) / 140 : 30) - 2.6));
  return h;
}
// </H>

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
  const { THREE, CANNON, scene, mergeGeometries } = G;
  // own seeded random, so the layout never depends on what other modules took from G.rand
  let seed = 7413;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const RR = (a, b) => a + (b - a) * rnd();

  // ---------- height grid ----------
  setupPaths();
  const HG = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) { const z = Z0 - j * ES; for (let i = 0; i < NX; i++) HG[i + j * NX] = H(X0 + i * ES, z); }
  // height of the collider surface: the same two triangles per cell as CANNON.Heightfield
  // (lower triangle (i,j),(i+1,j),(i,j+1); diagonal from (i+1,j) to (i,j+1))
  function hAt(x, z) {
    let fx = (x - X0) / ES, fy = (Z0 - z) / ES;
    if (!(fx >= 0 && fy >= 0 && fx < NX - 1 && fy < NZ - 1)) return -13;
    const i = Math.floor(fx), j = Math.floor(fy); fx -= i; fy -= j;
    const k = i + j * NX, a = HG[k], b = HG[k + 1], c = HG[k + NX], d = HG[k + NX + 1];
    return fx + fy <= 1 ? a + (b - a) * fx + (c - a) * fy : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
  }
  // cannon's ray-vs-heightfield test misses often, so the page also marches rays against this exact surface
  let hiAll = -Infinity; for (let k = 0; k < HG.length; k++) hiAll = Math.max(hiAll, HG[k]);
  G.terrainHeight = { h: hAt, x0: X0, x1: X0 + (NX - 1) * ES, z0: Z0 - (NZ - 1) * ES, z1: Z0, top: hiAll };
  const slopeAt = (x, z) => { const a = hAt(x + 2.5, z) - hAt(x - 2.5, z), b = hAt(x, z + 2.5) - hAt(x, z - 2.5); return Math.sqrt(a * a + b * b) / 5; };
  const segD = (x, z, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(ax + dx * t - x, az + dz * t - z);
  };

  // ---------- terrain colliders ----------
  // CANNON.Heightfield lies in its local XY plane with heights along local Z. Rotated -90° about X, local
  // (x, y, h) becomes world (x, h, -y), so tile (tx, tz) sits at (X0 + 140 tx, 0, Z0 - 140 tz) with data[xi][yi] =
  // height at world (x0 + 5 xi, z0 - 5 yi). Tiles are square (29x29 samples) because cannon's heightfield
  // raycast assumes square data, and small tiles keep the ray/broadphase work local.
  const TILE = 28, SPAN = TILE * ES, tiles = [];
  for (let tz = 0; tz < (NZ - 1) / TILE; tz++) for (let tx = 0; tx < (NX - 1) / TILE; tx++) {
    const data = [];
    let lo = Infinity, hi = -Infinity;
    for (let xi = 0; xi <= TILE; xi++) {
      const col = [];
      for (let yi = 0; yi <= TILE; yi++) { const v = HG[(tx * TILE + xi) + (tz * TILE + yi) * NX]; col.push(v); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      data.push(col);
    }
    const bx = X0 + tx * SPAN, bz = Z0 - tz * SPAN;
    const hf = new CANNON.Heightfield(data, { elementSize: ES });
    // cannon-es gives every heightfield an infinite AABB; the real box of this static tile keeps the
    // broadphase and every web/ground ray query local instead of testing all 30 tiles
    hf.calculateWorldAABB = (pos, quat, min, max) => { min.set(bx, lo - 1, bz - SPAN); max.set(bx + SPAN, hi + 1, bz); };
    const body = new CANNON.Body({ mass: 0, material: G.defMat });
    body.addShape(hf);
    body.position.set(bx, 0, bz);
    body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    body.aabbNeedsUpdate = true;
    G.world.addBody(body);
    tiles.push({ hf, x: bx + SPAN / 2, z: bz - SPAN / 2 });
  }

  // ---------- terrain mesh ----------
  const matT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const C = hex => new THREE.Color(hex);
  const PAL = { sand: C('#d9bf86'), wet: C('#7d6d4c'), grass: C('#7aa04b'), dry: C('#b3a65a'), forest: C('#4b6a31'),
    rock: C('#8a7b70'), rock2: C('#5f5450'), snow: C('#f4efe9') };
  const forestN = (x, z) => fbm(x * 0.008 + 40, z * 0.008 - 12, 3);
  const tc = new THREE.Color();
  function terrainColor(i, j, h, out, o) {
    const x = X0 + i * ES, z = Z0 - j * ES;
    const hl = HG[Math.max(0, i - 1) + j * NX], hr = HG[Math.min(NX - 1, i + 1) + j * NX];
    const hu = HG[i + Math.max(0, j - 1) * NX], hd = HG[i + Math.min(NZ - 1, j + 1) * NX];
    const s = Math.sqrt((hr - hl) ** 2 + (hd - hu) ** 2) / (2 * ES);
    const n = fbm(x * 0.02, z * 0.02, 2);
    tc.copy(PAL.grass).lerp(PAL.dry, sstep(-0.2, 0.5, n));
    tc.lerp(PAL.forest, sstep(0.05, 0.3, forestN(x, z)) * (1 - sstep(120, 180, h)));
    tc.lerp(PAL.rock, sstep(0.55, 1.1, s + n * 0.15));
    tc.lerp(PAL.rock2, sstep(1.6, 3.5, s));
    tc.lerp(PAL.rock, sstep(150, 205, h + n * 20) * 0.7);                       // bare above the tree line
    tc.lerp(PAL.snow, sstep(232, 252, h + n * 14) * (1 - sstep(1.4, 2.6, s)));  // snow on the flatter tops
    tc.lerp(PAL.sand, sstep(2.4, 0.9, h));
    tc.lerp(PAL.wet, sstep(-0.6, -3, h));
    const v = 0.93 + 0.14 * hash2(i, j);
    out[o] = tc.r * v; out[o + 1] = tc.g * v; out[o + 2] = tc.b * v;
  }
  // 6 render chunks; cells that lie wholly under the (opaque) sea are skipped
  for (const [i0, i1] of [[0, 70], [70, 140]]) for (const [j0, j1] of [[0, 56], [56, 112], [112, 168]]) {
    const w = i1 - i0 + 1, n = w * (j1 - j0 + 1);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = [];
    let o = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const h = HG[i + j * NX];
      pos[o] = X0 + i * ES; pos[o + 1] = h; pos[o + 2] = Z0 - j * ES;
      terrainColor(i, j, h, col, o); o += 3;
    }
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const k = i + j * NX;
      if (Math.max(HG[k], HG[k + 1], HG[k + NX], HG[k + NX + 1]) < -3) continue;
      const a = (i - i0) + (j - j0) * w;
      idx.push(a, a + 1, a + w, a + w + 1, a + w, a + 1);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, matT);
    scene.add(mesh); G.aimTargets.push(mesh);
  }

  // ---------- geometry helpers ----------
  const _c = new THREE.Color(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const P = new THREE.Vector3(), SV = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
  const box = (sx, sy, sz) => new THREE.BoxGeometry(sx, sy, sz);
  // vertex colour + index, so everything merges into one draw call per material
  function paint(g, hex, jit = 0) {
    _c.set(hex); if (jit) _c.multiplyScalar(1 + (rnd() * 2 - 1) * jit);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (!g.index) { const ix = new Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(ix); }
    return g;
  }
  // rotate (roll rz, tilt rx, then yaw ry) and move
  function put(g, x, y, z, ry = 0, rx = 0, rz = 0) { E.set(rx, ry, rz, 'YXZ'); Q.setFromEuler(E); M4.compose(P.set(x, y, z), Q, ONE); return g.applyMatrix4(M4); }
  function putS(g, x, y, z, sx, sy, sz, ry = 0) { Q.setFromAxisAngle(UP, ry); M4.compose(P.set(x, y, z), Q, SV.set(sx, sy, sz)); return g.applyMatrix4(M4); }
  const _dv = new THREE.Vector3(), _mid = new THREE.Vector3();
  function rodGeo(a, b, r, seg = 5) {
    _dv.subVectors(b, a); const len = _dv.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
    Q.setFromUnitVectors(UP, _dv.divideScalar(len));
    M4.compose(_mid.addVectors(a, b).multiplyScalar(0.5), Q, ONE);
    return g.applyMatrix4(M4);
  }
  // gable roof prism, ridge along local x, eaves at y 0
  function gable(w, d, h) {
    const W = w / 2, D = d / 2;
    const p = [-W, 0, D, W, 0, D, W, h, 0, -W, h, 0,  W, 0, -D, -W, 0, -D, -W, h, 0, W, h, 0,  W, 0, D, W, 0, -D, W, h, 0,  -W, 0, -D, -W, 0, D, -W, h, 0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(28), 2));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 11, 12, 13]);
    g.computeVertexNormals();
    return g;
  }
  // deterministic jitter by position, so shared corners stay shared (no cracks)
  function rocky(g, amp, f = 0.35) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, x + amp * vnoise(x * f + 3.1, z * f + y * f), y + amp * vnoise(y * f - 5.3, x * f), z + amp * vnoise(z * f + 9.7, y * f - x * f));
    }
    g.computeVertexNormals();
    return g;
  }
  const solid = (body, sx, sy, sz, x, y, z, ry = 0, rx = 0, rz = 0) => {
    let q;
    if (ry || rx || rz) { E.set(rx, ry, rz, 'YXZ'); q = new THREE.Quaternion().setFromEuler(E); }
    G.addPart(body, G.boxShape(sx, sy, sz), x, y, z, q);
  };

  // batches: 'built' (big static shapes, one mesh), 'lights' (glowing bits), and per-chunk detail that is
  // merged together with the near trees of that chunk and hidden with distance (G.lod)
  const batches = {};
  const add = (key, g) => (batches[key] ||= []).push(g);
  const ck = (x, z) => `c${Math.max(0, Math.min(3, Math.floor((x - X0) / 175)))}_${Math.max(0, Math.min(4, Math.floor((z + 420) / 168)))}`;
  const detail = (x, z, g) => add(ck(x, z), g);
  function flush(key, mat, lodFar = 0) {
    const list = batches[key]; if (!list || !list.length) return null;
    const merged = mergeGeometries(list);
    list.forEach(g => g.dispose()); batches[key] = [];
    if (!merged) { console.warn('mountain: could not merge', key); return null; }
    const mesh = new THREE.Mesh(merged, mat);
    scene.add(mesh); G.aimTargets.push(mesh);
    if (lodFar) G.lod(mesh, lodFar);
    return mesh;
  }
  const matL = new THREE.MeshBasicMaterial({ vertexColors: true });
  const bodyV = G.staticGroup(), bodyC = G.staticGroup(), bodyO = G.staticGroup(), bodyM = G.staticGroup();

  // ---------- blockers (keep trees off roads, buildings and fight spots) ----------
  const blockers = [];
  const block = (x, z, r) => blockers.push([x, z, r]);
  const VS = { x: 578, z: -34 }; VS.g = hAt(VS.x, VS.z);
  const capY = hAt(OBS.x, OBS.z);
  const toVS = Math.hypot(VS.x - OBS.x, VS.z - OBS.z);
  const SS = { x: OBS.x + (VS.x - OBS.x) / toVS * 17, z: OBS.z + (VS.z - OBS.z) / toVS * 17 }; SS.g = hAt(SS.x, SS.z);
  function blocked(x, z) {
    if (x < 258 && z < 112) return true;                      // the dive cliff and its approach stay bare
    if (polyDist(ROAD, x, z, 10) < 10 || polyDist(RIVER, x, z, 10) < 10) return true;
    if (Math.hypot(x - LAKE1.x, z - LAKE1.z) < 33 || Math.hypot(x - LAKE2.x, z - LAKE2.z) < 46) return true;
    if (x > LAKE1.x && x < 556 && Math.abs(z - FALL_Z) < 12) return true;
    if (Math.hypot(x - OBS.x, z - OBS.z) < 38) return true;
    if (segD(x, z, VS.x, VS.z, SS.x, SS.z) < 15) return true;    // the gondolas need room past the big crowns
    for (const b of blockers) if ((x - b[0]) ** 2 + (z - b[1]) ** 2 < b[2] * b[2]) return true;
    return false;
  }

  // ---------- road ----------
  function ribbon(pts, k0, k1, hwFn, yFn, vScale) {
    const pos = [], uv = [], idx = [];
    let acc = 0, n = 0;
    for (let k = k0; k <= k1; k++) {
      const x = pts[k * 3], z = pts[k * 3 + 1];
      const a = Math.max(k0, k - 1), b = Math.min(k1, k + 1);
      let dx = pts[b * 3] - pts[a * 3], dz = pts[b * 3 + 1] - pts[a * 3 + 1];
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (k > k0) acc += Math.hypot(x - pts[k * 3 - 3], z - pts[k * 3 - 2]);
      const hw = hwFn(k, acc), y = yFn(k, x, z);
      pos.push(x - dz * hw, y, z + dx * hw, x + dz * hw, y, z - dx * hw);
      uv.push(0, acc / vScale, 1, acc / vScale);
      if (n) { const o = (n - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      n++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  const roadTex = G.canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#5b544a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = 70 + Math.random() * 40; g.fillStyle = `rgb(${v},${v - 6},${v - 14})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#3f3a33'; g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
    g.fillStyle = '#e6d9b8'; for (let y = 0; y < h; y += 64) g.fillRect(w / 2 - 2, y, 4, 34);
  });
  {
    const rp = ROAD.p, nPts = rp.length / 3;
    let k0 = 0; while (k0 < nPts - 2 && rp[k0 * 3] < 380) k0++;   // starts where the bridge ramp ends
    const rg = ribbon(rp, k0, nPts - 1, () => 3.6, (k, x, z) => Math.max(hAt(x, z), hAt(x + 2, z), hAt(x - 2, z), hAt(x, z + 2), hAt(x, z - 2)) + 0.12, 14);
    const road = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ map: roadTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    scene.add(road);
    // wooden lamp posts along the road
    for (let k = k0 + 4, s = 1; k < nPts - 2; k += 11, s = -s) {
      const x = rp[k * 3], z = rp[k * 3 + 1];
      let dx = rp[k * 3 + 3] - rp[k * 3 - 3], dz = rp[k * 3 + 4] - rp[k * 3 - 2]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      const px = x - dz * 5.6 * s, pz = z + dx * 5.6 * s, gy = hAt(px, pz);
      detail(px, pz, put(paint(new THREE.CylinderGeometry(0.17, 0.26, 9, 6), '#4c3526'), px, gy + 4.5, pz));
      const ax = px + dz * 1.5 * s, az = pz - dx * 1.5 * s;
      detail(px, pz, rodGeo(new THREE.Vector3(px, gy + 8.7, pz), new THREE.Vector3(ax, gy + 8.85, az), 0.1, 4));
      paint(batches[ck(px, pz)][batches[ck(px, pz)].length - 1], '#4c3526');
      add('lights', put(paint(new THREE.SphereGeometry(0.45, 8, 6), '#ffd79a'), ax, gy + 8.4, az));
      G.addPart(bodyM, new CANNON.Cylinder(0.26, 0.26, 9, 6), px, gy + 4.5, pz);
    }
    // a signpost where the bridge lands
    const sx = 404, sz = -11, sgy = hAt(sx, sz);
    const signTex = G.canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#5a3b26'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#674430'; for (let y = 4; y < h; y += 32) g.fillRect(0, y, w, 24);
      g.strokeStyle = '#eadfc4'; g.lineWidth = 6; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#f3e7cb'; g.textAlign = 'center';
      g.font = '400 76px Anton, Impact, sans-serif'; g.fillText('VILDMARKEN', w / 2, 100);
      g.font = '600 29px sans-serif';
      g.fillText('→ Örnberget · Forsen · Klippkrönet', w / 2, 158);
      g.fillText('↑ Sjöbyn · Linbanan · Observatoriet', w / 2, 204);
    }, false);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 3).rotateY(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: signTex }));
    sign.position.set(sx - 0.12, sgy + 3.1, sz); scene.add(sign); G.lod(sign, 260);
    add('built', put(paint(box(0.2, 3.2, 6.3), '#4a3122'), sx, sgy + 3.1, sz));
    for (const dz of [-2.6, 2.6]) add('built', put(paint(box(0.3, 4.8, 0.3), '#4a3122'), sx + 0.1, sgy + 2.4, sz + dz));
    solid(bodyM, 0.4, 4.8, 6.3, sx, sgy + 2.4, sz);
  }

  // ---------- village: Sjöbyn by Lugnsjön ----------
  const WIN = ['#ffc66e', '#ffd48a', '#ffb85c'];
  function cabin(x, z, yaw, tint, w, d) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const loc = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    let lo = 1e9, hi = -1e9;
    for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, 0]]) {
      const [px, pz] = loc(lx, lz), h = hAt(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    const fy = hi + 0.35, wh = 4.4, fh = fy - lo + 1;
    add('built', put(paint(box(w + 0.6, fh, d + 0.6), '#77736d', 0.05), x, fy - fh / 2, z, yaw));
    add('built', put(paint(box(w, wh, d), tint, 0.06), x, fy + wh / 2, z, yaw));
    const rw = w + 1.3, rd = d + 1.4, rh = 2.8;
    add('built', put(paint(gable(rw, rd, rh), '#2f2b2b', 0.08), x, fy + wh, z, yaw));
    for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      const [px, pz] = loc(lx, lz); detail(x, z, put(paint(box(0.34, wh, 0.34), '#efeae0'), px, fy + wh / 2, pz, yaw));
    }
    const [chx, chz] = loc(w * 0.25, -d * 0.15);
    detail(x, z, put(paint(box(0.9, 2.6, 0.9), '#6d5e55'), chx, fy + wh + 1.9, chz, yaw));
    // windows glow at dusk; the door faces the lake
    const win = (lx, lz, ry, ww = 1.4, wy = 2.4) => { const [px, pz] = loc(lx, lz); add('lights', put(paint(new THREE.PlaneGeometry(ww, 1.45), WIN[Math.floor(rnd() * 3)]), px, fy + wy, pz, yaw + ry)); };
    win(-w * 0.3, d / 2 + 0.03, 0); win(w * 0.3, d / 2 + 0.03, 0);
    win(w / 2 + 0.03, 0, Math.PI / 2); win(-w / 2 - 0.03, 0, -Math.PI / 2); win(0, -d / 2 - 0.03, Math.PI, 1.9);
    { const [px, pz] = loc(0, d / 2 + 0.04); detail(x, z, put(paint(new THREE.PlaneGeometry(1.45, 2.9), '#4a3021'), px, fy + 1.45, pz, yaw)); }
    solid(bodyV, w + 0.6, wh + fh, d + 0.6, x, (fy - fh + fy + wh) / 2, z, yaw);
    const ang = Math.atan2(rh, rd / 2), sl = Math.hypot(rh, rd / 2);
    for (const sg of [1, -1]) { const [px, pz] = loc(0, sg * rd / 4); solid(bodyV, rw, 0.3, sl, px, fy + wh + rh / 2, pz, yaw, sg * ang); }
    block(x, z, Math.max(w, d) * 0.9 + 2);
  }
  {
    const tints = ['#9e2b25', '#9e2b25', '#c9a54a', '#7a4a2c', '#9e2b25', '#3f5a6b', '#c9a54a', '#9e2b25'];
    [150, 170, 190, 208, 244, 262, 282, 302].forEach((deg, k) => {
      const a = deg * Math.PI / 180, r = k % 2 ? 58 : 52;
      const x = LAKE2.x + Math.cos(a) * r, z = LAKE2.z + Math.sin(a) * r;
      cabin(x, z, Math.atan2(LAKE2.x - x, LAKE2.z - z), tints[k], (5.5 + (k % 3)) * 1.45, (4.6 + (k % 2)) * 1.45);
    });
    // jetty into the lake
    const ja = 226 * Math.PI / 180, jx = Math.cos(ja), jz = Math.sin(ja);
    const j0 = 43, j1 = 27, jy = LAKE2.y + 0.8, jyaw = Math.atan2(jx, jz);
    const jcx = LAKE2.x + jx * (j0 + j1) / 2, jcz = LAKE2.z + jz * (j0 + j1) / 2;
    add('built', put(paint(box(2.4, 0.3, j0 - j1), '#8a6a4a'), jcx, jy, jcz, jyaw));
    solid(bodyV, 2.4, 0.3, j0 - j1, jcx, jy, jcz, jyaw);
    for (let r = j1 + 1; r < j0; r += 3) for (const s of [-1, 1]) {
      const px = LAKE2.x + jx * r - jz * s * 1.1, pz = LAKE2.z + jz * r + jx * s * 1.1;
      detail(px, pz, put(paint(new THREE.CylinderGeometry(0.13, 0.13, 3, 5), '#4b3626'), px, jy - 1.2, pz));
    }
    // village square at the road's end: campfire and lanterns
    const sqx = LAKE2.x + Math.cos(ja) * 60, sqz = LAKE2.z + Math.sin(ja) * 60;
    block(sqx, sqz, 13);
    const fx = sqx - jx * 6, fz = sqz - jz * 6, fgy = hAt(fx, fz);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; detail(fx, fz, put(paint(rocky(new THREE.DodecahedronGeometry(0.35, 0), 0.08), '#6e6863'), fx + Math.cos(a) * 1.1, fgy + 0.15, fz + Math.sin(a) * 1.1)); }
    add('lights', put(paint(new THREE.ConeGeometry(0.7, 1.4, 6), '#ff8a2e'), fx, fgy + 0.7, fz));
    add('lights', put(paint(new THREE.ConeGeometry(0.4, 1.0, 5), '#ffd46a'), fx, fgy + 0.6, fz));
    for (const [ox, oz] of [[-8, -5], [8, -6], [-7, 7], [9, 6]]) {
      const px = sqx + ox, pz = sqz + oz, gy = hAt(px, pz);
      detail(px, pz, put(paint(new THREE.CylinderGeometry(0.15, 0.21, 6.2, 5), '#4c3526'), px, gy + 3.1, pz));
      add('lights', put(paint(box(0.65, 0.85, 0.65), '#ffcf7a'), px, gy + 6.5, pz));
      G.addPart(bodyV, new CANNON.Cylinder(0.21, 0.21, 6.2, 6), px, gy + 3.1, pz);
    }
  }

  // ---------- observatory, radio mast ----------
  const MAST = { x: 701, z: -241, h: 52 };
  const ANNEX = { x: 677, z: -237 };
  {
    const ox = OBS.x, oz = OBS.z, gy = capY;
    add('built', put(paint(new THREE.CylinderGeometry(7, 7, 6, 18), '#e9e4da'), ox, gy + 2, oz));
    add('built', put(paint(new THREE.CylinderGeometry(7.35, 7.35, 0.5, 18), '#8e949b'), ox, gy + 5, oz));
    add('built', put(paint(new THREE.SphereGeometry(7.1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#cfd6dc'), ox, gy + 5, oz));
    add('built', put(paint(new THREE.SphereGeometry(7.22, 2, 8, -0.13, 0.26, 0, Math.PI / 2), '#1d2430'), ox, gy + 5, oz));
    add('built', rodGeo(new THREE.Vector3(ox - 1, gy + 7, oz), new THREE.Vector3(ox - 7.3, gy + 12.3, oz), 0.6, 8));
    paint(batches.built[batches.built.length - 1], '#2b2f36');
    G.addPart(bodyO, new CANNON.Cylinder(7, 7, 6, 12), ox, gy + 2, oz);
    G.addPart(bodyO, new CANNON.Sphere(7.1), ox, gy + 5, oz);
    // annex with a flat roof
    const ay = hAt(ANNEX.x, ANNEX.z), ayaw = Math.atan2(ox - ANNEX.x, oz - ANNEX.z);
    add('built', put(paint(box(7, 4.5, 5.5), '#d8d2c6'), ANNEX.x, ay + 1.75, ANNEX.z, ayaw));
    add('built', put(paint(box(7.6, 0.4, 6.1), '#6b6f75'), ANNEX.x, ay + 4.2, ANNEX.z, ayaw));
    solid(bodyO, 7.6, 4.8, 6.1, ANNEX.x, ay + 2, ANNEX.z, ayaw);
    const cs = Math.cos(ayaw), sn = Math.sin(ayaw);
    for (const lx of [-2, 0, 2]) add('lights', put(paint(new THREE.PlaneGeometry(1.1, 1.0), '#ffd48a'), ANNEX.x + lx * cs + 2.78 * sn, ay + 2.4, ANNEX.z - lx * sn + 2.78 * cs, ayaw));
    // lattice radio mast with guy wires (great swing anchors)
    const mgy = hAt(MAST.x, MAST.z) - 0.5, legs = [];
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      const b = new THREE.Vector3(MAST.x + Math.cos(a) * 1.5, mgy, MAST.z + Math.sin(a) * 1.5);
      const t = new THREE.Vector3(MAST.x + Math.cos(a) * 0.5, mgy + MAST.h, MAST.z + Math.sin(a) * 0.5);
      legs.push([b, t]);
      add('built', paint(rodGeo(b, t, 0.16, 5), '#c8463a'));
    }
    const at = (leg, f) => new THREE.Vector3().lerpVectors(leg[0], leg[1], f);
    for (let f = 0.06; f < 0.98; f += 0.075) for (let k = 0; k < 3; k++) {
      const A = legs[k], B = legs[(k + 1) % 3];
      detail(MAST.x, MAST.z, paint(rodGeo(at(A, f), at(B, f), 0.06, 4), f * 13 % 2 < 1 ? '#e9e4da' : '#c8463a'));
      detail(MAST.x, MAST.z, paint(rodGeo(at(A, f), at(B, f + 0.075), 0.05, 4), '#d8d2c6'));
    }
    G.addPart(bodyO, new CANNON.Cylinder(0.7, 1.4, MAST.h, 6), MAST.x, mgy + MAST.h / 2, MAST.z);
    const a0 = Math.atan2(MAST.z - oz, MAST.x - ox);
    for (let k = 0; k < 3; k++) {
      const a = a0 + k * Math.PI * 2 / 3;
      const ex = MAST.x + Math.cos(a) * 27, ez = MAST.z + Math.sin(a) * 27;
      const top = new THREE.Vector3(MAST.x, mgy + 38, MAST.z), end = new THREE.Vector3(ex, hAt(ex, ez) + 0.3, ez);
      add('built', paint(rodGeo(top, end, 0.07, 4), '#2b2b2b'));
      G.addRod(bodyO, top, end, 0.3);
      detail(ex, ez, put(paint(box(1.2, 0.8, 1.2), '#8f8a82'), ex, end.y, ez));
    }
    block(MAST.x, MAST.z, 6);
  }
  // blinking aircraft lights
  const blinkMat = new THREE.MeshBasicMaterial({ color: '#ff3b2f' });
  {
    const bg = [];
    const mgy = hAt(MAST.x, MAST.z) - 0.5;
    bg.push(new THREE.SphereGeometry(0.6, 8, 6).translate(MAST.x, mgy + MAST.h + 0.5, MAST.z));
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; bg.push(new THREE.SphereGeometry(0.4, 6, 4).translate(MAST.x + Math.cos(a) * 1.1, mgy + 27, MAST.z + Math.sin(a) * 1.1)); }
    const bm = new THREE.Mesh(mergeGeometries(bg), blinkMat); scene.add(bm);
  }

  // ---------- cable car: Linbanan, from the valley up to the observatory ----------
  const cdx = SS.x - VS.x, cdz = SS.z - VS.z, cl = Math.hypot(cdx, cdz);
  const cyaw = Math.atan2(cdx / cl, cdz / cl);          // local +z along the line
  const side = new THREE.Vector3(Math.cos(cyaw), 0, -Math.sin(cyaw));   // local +x
  const sup = [new THREE.Vector3(VS.x, VS.g + 8, VS.z), new THREE.Vector3(SS.x, SS.g + 8, SS.z)];
  // add towers where the line would scrape the slope
  for (let it = 0; it < 7; it++) {
    let worst = null, wc = 1e9;
    for (let k = 0; k < sup.length - 1; k++) {
      const a = sup[k], b = sup[k + 1], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4);
      for (let s = 1; s < n; s++) {
        const t = s / n; if (t < 0.12 || t > 0.88) continue;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
        const c = y - Math.max(hAt(x, z), hAt(x + 3, z), hAt(x - 3, z), hAt(x, z + 3), hAt(x, z - 3));
        if (c < wc) { wc = c; worst = { k, x, z }; }
      }
    }
    if (!worst || wc > 9) break;
    sup.splice(worst.k + 1, 0, new THREE.Vector3(worst.x, Math.max(hAt(worst.x, worst.z), hAt(worst.x + 3, worst.z), hAt(worst.x - 3, worst.z), hAt(worst.x, worst.z + 3), hAt(worst.x, worst.z - 3)) + 17, worst.z));
  }
  // the platform top (g + 2.3) sits just under the passing cabins' floors (g + 2.8), so you can step in
  function station(x, z, g, hutZ) {
    const cs = Math.cos(cyaw), sn = Math.sin(cyaw);
    const loc = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    add('built', put(paint(box(11, 3.8, 11), '#9b958c', 0.04), x, g + 0.4, z, cyaw));
    solid(bodyC, 11, 3.8, 11, x, g + 0.4, z, cyaw);
    for (const [lx, lz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) {
      const [px, pz] = loc(lx, lz);
      add('built', put(paint(box(0.6, 8, 0.6), '#7c8288'), px, g + 5.8, pz, cyaw));
      solid(bodyC, 0.6, 8, 0.6, px, g + 5.8, pz, cyaw);
    }
    add('built', put(paint(box(12, 0.7, 12.5), '#a53a2c'), x, g + 10.15, z, cyaw));
    solid(bodyC, 12, 0.7, 12.5, x, g + 10.15, z, cyaw);
    add('built', put(paint(new THREE.CylinderGeometry(2.7, 2.7, 0.5, 14), '#3a3d42'), x, g + 8.3, z));
    // ticket hut between the two rope lanes on the line side (the cabins U-turn round the other side)
    const [hx, hz] = loc(0, hutZ);
    add('built', put(paint(box(1.5, 3, 3.4), '#7a5236'), hx, g + 3.8, hz, cyaw));
    solid(bodyC, 1.5, 3, 3.4, hx, g + 3.8, hz, cyaw);
    add('lights', put(paint(new THREE.PlaneGeometry(1.0, 0.9), '#ffd48a'), hx + 0.77 * cs, g + 4.0, hz - 0.77 * sn, cyaw + Math.PI / 2));
    block(x, z, 12);
    return g + 10.5;    // roof top
  }
  const vsRoof = station(VS.x, VS.z, VS.g, 3.2);
  const ssRoof = station(SS.x, SS.z, SS.g, -3.2);
  for (let k = 1; k < sup.length - 1; k++) {
    const s = sup[k], base = Math.min(hAt(s.x, s.z), hAt(s.x + 2, s.z), hAt(s.x - 2, s.z), hAt(s.x, s.z + 2), hAt(s.x, s.z - 2)) - 1;
    const th = s.y - base;
    add('built', put(paint(new THREE.CylinderGeometry(0.75, 1.5, th, 4), '#8d9298'), s.x, base + th / 2, s.z, cyaw + Math.PI / 4));
    add('built', put(paint(box(4.4, 0.7, 1.0), '#5d6268'), s.x, s.y + 0.2, s.z, cyaw));
    solid(bodyC, 2.1, th, 2.1, s.x, base + th / 2, s.z, cyaw);
    solid(bodyC, 4.4, 0.7, 1.0, s.x, s.y + 0.2, s.z, cyaw);
    for (const sg of [-1, 1]) detail(s.x, s.z, put(paint(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 8), '#2c2f33'), s.x + side.x * 2.4 * sg, s.y + 0.65, s.z + side.z * 2.4 * sg, cyaw, 0, Math.PI / 2));
    block(s.x, s.z, 6);
  }
  // two ropes (up and down), with colliders
  const cum = [0];
  for (let k = 1; k < sup.length; k++) cum.push(cum[k - 1] + sup[k].distanceTo(sup[k - 1]));
  const ropeLen = cum[cum.length - 1];
  for (const sg of [-1, 1]) for (let k = 0; k < sup.length - 1; k++) {
    const a = sup[k].clone().addScaledVector(side, 2.4 * sg).setY(sup[k].y + 0.9), b = sup[k + 1].clone().addScaledVector(side, 2.4 * sg).setY(sup[k + 1].y + 0.9);
    add('built', paint(rodGeo(a, b, 0.12, 5), '#2a2a2a'));
    G.addRod(bodyC, a, b, 0.3);
  }
  // gondolas: one instanced mesh, moved along the ropes every frame. Hollow cabins you can walk (or swing) into:
  // a door on each side (local ±x, towards either platform edge), open windows front and back, built from thin
  // panels so the inside is drawn too. Local origin = the rope grip; floor top at -6.1, ceiling at -3.3.
  const GW = 2.9, GD = 3.6, GF = -6.1, GC = -3.3, DOOR = 1.9;
  const gParts = [];   // [sx, sy, sz, x, y, z, colour, solid]
  {
    const RED = '#c8322a', DARK = '#28323c', GREY = '#9aa0a6', wz = GD / 2 - 0.075, wx = GW / 2 - 0.075, seg = (GD - DOOR) / 2;
    gParts.push([GW, 0.3, GD, 0, GF - 0.15, 0, GREY, 1], [GW, 0.3, GD, 0, GC + 0.15, 0, RED, 1], [GW - 0.6, 0.25, GD - 0.6, 0, GC + 0.42, 0, GREY, 0]);
    for (const s of [-1, 1]) {
      gParts.push([GW, 1.1, 0.15, 0, GF + 0.55, s * wz, RED, 1], [GW, 0.45, 0.15, 0, GC - 0.225, s * wz, RED, 1]);   // front/back: window between
      for (const t of [-1, 1]) {
        gParts.push([0.15, GC - GF, seg, s * wx, (GF + GC) / 2, t * (DOOR + seg) / 2, RED, 1]);                  // side panels beside the door
        gParts.push([0.17, 0.9, seg - 0.2, s * wx, GF + 1.9, t * (DOOR + seg) / 2, DARK, 0]);                    // their glazing
        gParts.push([0.14, GC - GF, 0.14, s * (GW / 2 - 0.07), (GF + GC) / 2, t * (GD / 2 - 0.07), '#e8e2d6', 0]);   // corner posts
      }
      gParts.push([0.15, 0.5, DOOR, s * wx, GC - 0.25, 0, RED, 1]);                                               // door header
      gParts.push([0.17, 0.08, DOOR, s * wx, GF + 0.04, 0, '#ffd23a', 0]);                                          // yellow sill
    }
  }
  const gondGeo = mergeGeometries([
    put(paint(new THREE.CylinderGeometry(0.08, 0.08, 3.0, 5), '#333333'), 0, -1.5, 0),
    put(paint(box(1.3, 0.3, 0.35), '#333333'), 0, 0, 0),
    ...gParts.map(([sx, sy, sz, x, y, z, c]) => put(paint(box(sx, sy, sz), c), x, y, z))
  ]);
  const NG = 6;
  const gond = new THREE.InstancedMesh(gondGeo, matT, NG);
  gond.frustumCulled = false; scene.add(gond);
  // Rideable gondolas. The page drives the player's ground velocity in the world frame and player contacts are
  // frictionless, so nothing would carry a rider: each cabin is a velocity-zero static body (group 4: webs and
  // ground rays only see static group 1) teleported along the rope every frame, and a player standing on its
  // roof is moved by the same displacement (and keeps that velocity when he jumps off).
  const rides = (() => {
    const pb = G.pBody, tag = {}, launch = new CANNON.Vec3();
    let rider = null, was = null, touch = null, stamp = -1;
    // which cabin does the player stand on? Checked after every physics substep (one may miss the contact)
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
        const b = new CANNON.Body({ mass: 0, material: G.defMat });
        b.collisionFilterGroup = 4;
        for (const [sx, sy, sz, x, y, z] of parts) b.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)), new CANNON.Vec3(x, y, z));
        b.__ride = tag; G.world.addBody(b);
        return b;
      },
      begin() {   // once per frame, after physics and before moving the cabins
        rider = stamp === G.time ? touch : null; touch = null;
        if (was && !rider && !G.S.grounded) pb.velocity.vadd(launch, pb.velocity);   // jumped or fell off
        was = rider;
      },
      forget() { was = null; },   // the seat already handed over the velocity
      move(b, p, q, dt) {   // the cabins never rotate, so a rider only needs the translation
        if (b === rider && dt > 0) {
          const dx = p.x - b.position.x, dy = p.y - b.position.y, dz = p.z - b.position.z;
          pb.position.set(pb.position.x + dx, pb.position.y + dy, pb.position.z + dz);
          G.player.position.set(pb.position.x, pb.position.y, pb.position.z);
          launch.set(dx / dt, dy / dt, dz / dt);
          if (launch.length() > 40) launch.set(0, 0, 0);   // a wrap-around jump between the ropes, not motion
        }
        b.position.set(p.x, p.y, p.z); b.quaternion.set(q.x, q.y, q.z, q.w);
        b.aabbNeedsUpdate = true;
      }
    };
  })();
  const gondBodies = [], gondPrev = [], gondVel = [];
  const solidParts = gParts.filter(p => p[7]);
  for (let i = 0; i < NG; i++) { gondBodies.push(rides.add(solidParts)); gondPrev.push(new THREE.Vector3()); gondVel.push(new THREE.Vector3()); }
  const gq = new THREE.Quaternion().setFromAxisAngle(UP, cyaw), gp = new THREE.Vector3();
  const lineF = new THREE.Vector3(Math.sin(cyaw), 0, Math.cos(cyaw));   // local +z
  const UT = Math.PI * 2.4, loopLen = 2 * ropeLen + 2 * UT;            // two ropes + a U-turn round each bullwheel
  function ropeAt(s, sg, out) {
    let k = 1; while (k < cum.length - 1 && cum[k] < s) k++;
    const t = Math.max(0, Math.min(1, (s - cum[k - 1]) / (cum[k] - cum[k - 1])));
    out.lerpVectors(sup[k - 1], sup[k], t).addScaledVector(side, 2.4 * sg); out.y += 0.9;
    // level through the stations, so the cabins clear the platforms (just above them) and you can step in
    const y0 = sup[0].y + 0.9, y1 = sup[sup.length - 1].y + 0.9;
    out.y = y0 + (out.y - y0) * sstep(5.5, 11, s);
    out.y = y1 + (out.y - y1) * sstep(5.5, 11, ropeLen - s);
    return out;
  }
  // position along the closed loop: up rope (+side), U-turn at the top, down rope (-side), U-turn at the bottom
  function loopAt(u, out) {
    u = ((u % loopLen) + loopLen) % loopLen;
    if (u < ropeLen) return ropeAt(u, 1, out);
    u -= ropeLen;
    if (u < UT) { const a = u / 2.4; return out.copy(sup[sup.length - 1]).addScaledVector(side, 2.4 * Math.cos(a)).addScaledVector(lineF, 2.4 * Math.sin(a)).setY(sup[sup.length - 1].y + 0.9); }
    u -= UT;
    if (u < ropeLen) return ropeAt(ropeLen - u, -1, out);
    const a = (u - ropeLen) / 2.4;
    return out.copy(sup[0]).addScaledVector(side, -2.4 * Math.cos(a)).addScaledVector(lineF, -2.4 * Math.sin(a)).setY(sup[0].y + 0.9);
  }
  // Like real detachable gondolas the cabins creep through the stations (1.2 m/s, so you can walk in) and run
  // at 6 m/s on the ropes. A table maps loop time -> loop position; all cabins share it with even time offsets.
  const loopTab = (() => {
    const du = 0.25, n = Math.ceil(loopLen / du), tau = new Float32Array(n + 1);
    const vAt = u => {
      let d = 0;
      if (u < ropeLen) d = Math.min(u, ropeLen - u);
      else if (u >= ropeLen + UT && u < 2 * ropeLen + UT) { const s = u - ropeLen - UT; d = Math.min(s, ropeLen - s); }
      return 1.2 + (6 - 1.2) * sstep(6, 13, d);
    };
    for (let k = 1; k <= n; k++) tau[k] = tau[k - 1] + du / vAt((k - 0.5) * du);
    return { du, n, tau, T: tau[n] };
  })();
  function loopPos(t) {   // loop position after t seconds
    const { tau, n, du, T } = loopTab;
    t = ((t % T) + T) % T;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tau[m] <= t) lo = m; else hi = m; }
    return (lo + (t - tau[lo]) / (tau[hi] - tau[lo])) * du;
  }
  // seated riding: step in through a door and you ride inside until you jump (out of the nearest door) or web away
  const seats = seatSystem(G), SEAT_TAG = 'gondola', _sv = new THREE.Vector3();
  function seatGondolas(dt) {
    const st = seats.cur;
    if (st && st.owner === SEAT_TAG) {
      const i = st.ride, p = gondBodies[i].position, v = gondVel[i];
      seats.hold(p.x, p.y + GF + 0.36, p.z, v.x, v.y, v.z);
      return;
    }
    if (st) return;
    const pp = G.pBody.position;
    for (let i = 0; i < NG; i++) {
      const p = gondBodies[i].position, rx = pp.x - p.x, ry = pp.y - p.y, rz = pp.z - p.z;
      if (Math.abs(rx * side.x + rz * side.z) > GW / 2 - 0.15 || Math.abs(rx * lineF.x + rz * lineF.z) > GD / 2 - 0.15 || ry < GF - 0.05 || ry > GC - 0.1) continue;
      seats.inside();
      if (!seats.ready()) return;
      seats.sit(SEAT_TAG, i, 0, GF + 0.36, 0, 'Du sitter i gondolen', v => {
        rides.forget();
        if (!v) return;
        const d = G.camDir(), sg = (d.x * side.x + d.z * side.z) >= 0 ? 1 : -1;   // out of the door you face
        v.x = side.x * sg * 5.5; v.z = side.z * sg * 5.5; v.y = Math.min(v.y, 3.5);
      });
      const v = gondVel[i];
      seats.hold(p.x, p.y + GF + 0.36, p.z, v.x, v.y, v.z);
      return;
    }
  }

  // ---------- Örnberget: summit cairn, viewpoint deck, overhangs ----------
  let peak = { x: 318, z: 222, h: -1e9 };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + i * ES, z = Z0 - j * ES;
    if ((x - 318) ** 2 + (z - 222) ** 2 > 50 * 50) continue;
    const h = HG[i + j * NX]; if (h > peak.h) peak = { x, z, h };
  }
  {
    const { x, z } = peak, gy = hAt(x, z);
    add('built', put(paint(rocky(box(3.2, 2.2, 3.2), 0.3), '#7d736b'), x, gy + 0.6, z));
    add('built', put(paint(rocky(box(2, 1.4, 2), 0.2), '#857a71'), x, gy + 2.3, z, 0.6));
    add('built', paint(rodGeo(new THREE.Vector3(x, gy + 2, z), new THREE.Vector3(x, gy + 11, z), 0.1, 5), '#d9d4c8'));
    add('built', put(paint(box(0.05, 1.4, 2.4), '#e3283c'), x, gy + 10.2, z + 1.25));
    solid(bodyM, 3.2, 3.4, 3.2, x, gy + 1.2, z);
    G.addRod(bodyM, new THREE.Vector3(x, gy + 2, z), new THREE.Vector3(x, gy + 11, z), 0.25);
  }
  // viewpoint deck where the north face drops away most steeply
  let deck = null;
  for (let z = 214; z > 110; z -= 1) {
    const h0 = hAt(318, z), drop = h0 - hAt(318, z - 9);
    if (h0 > 150 && (!deck || drop > deck.drop)) deck = { x: 318, z, h: h0, drop };
  }
  if (deck) {
    const { x, z } = deck;
    let fy = -1e9;
    // level with the edge; the back end runs into the rising rock (anchored)
    for (let dz = -10; dz <= 0; dz += 1) for (const dx of [-3, 0, 3]) fy = Math.max(fy, hAt(x + dx, z + dz));
    fy += 0.35; deck.y = fy;
    const cz = z - 4;
    add('built', put(paint(box(6, 0.45, 12), '#7a5a3c'), x, fy - 0.22, cz));
    solid(bodyM, 6, 0.45, 12, x, fy - 0.22, cz);
    for (const sx of [-2.9, 2.9]) {
      add('built', put(paint(box(0.12, 0.12, 12), '#3b2b20'), x + sx, fy + 1.05, cz));
      solid(bodyM, 0.2, 1.1, 12, x + sx, fy + 0.55, cz);
      for (let k = 0; k <= 6; k++) detail(x, z, put(paint(box(0.12, 1.05, 0.12), '#3b2b20'), x + sx, fy + 0.52, z + 2 - k * 2));
      add('built', paint(rodGeo(new THREE.Vector3(x + sx, fy - 0.4, z - 9), new THREE.Vector3(x + sx, fy - 9, z + 1.5), 0.25, 5), '#4a3628'));
    }
    add('built', put(paint(box(6, 0.12, 0.12), '#3b2b20'), x, fy + 1.05, z - 10));
    solid(bodyM, 6, 1.1, 0.2, x, fy + 0.55, z - 10);
    detail(x, z, put(paint(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 5), '#333333'), x, fy + 0.6, z - 8.6));
    detail(x, z, put(paint(box(0.7, 0.3, 0.4), '#2b4f7a'), x, fy + 1.3, z - 8.6));
  }
  // rock overhangs on the steepest walls (dive zone and the falls excluded)
  const slabs = [];
  for (let k = 0; k < 5000 && slabs.length < 18; k++) {
    const x = RR(255, 560), z = RR(100, 390), h = hAt(x, z);
    if (h < 50 || (x < 265 && z < 118) || Math.hypot(x - 550, z - FALL_Z) < 28) continue;
    if (deck && Math.hypot(x - deck.x, z - deck.z) < 22) continue;
    const gx = (hAt(x + 2.5, z) - hAt(x - 2.5, z)) / 5, gz = (hAt(x, z + 2.5) - hAt(x, z - 2.5)) / 5, s = Math.hypot(gx, gz);
    if (s < 2.4 || slabs.some(o => Math.hypot(o[0] - x, o[1] - z) < 32)) continue;
    const nx = -gx / s, nz = -gz / s, yaw = Math.atan2(-nz, nx);
    const cx = x + nx * 2.5, cz = z + nz * 2.5, cy = h - 1.5;
    add('built', put(paint(rocky(new THREE.BoxGeometry(15, 2.8, 10, 2, 1, 2), 0.8), '#6f645d', 0.08), cx, cy, cz, yaw));
    solid(bodyM, 15, 2.6, 9.5, cx, cy, cz, yaw);
    slabs.push([x, z]);
  }
  // natural rock arches
  const arches = [];
  function arch(cx, cz, yaw, R, tube) {
    const fx = Math.cos(yaw) * R, fz = -Math.sin(yaw) * R;
    const by = Math.max(-7, Math.min(hAt(cx + fx, cz + fz), hAt(cx - fx, cz - fz)) - 1.8);
    const g = rocky(new THREE.TorusGeometry(R, tube, 6, 18, Math.PI), tube * 0.28, 0.22);
    g.scale(1, 1.25, 1);
    add('built', put(paint(g, '#857464', 0.06), cx, by, cz, yaw));
    for (let k = 0; k < 9; k++) {
      const a0 = Math.PI * k / 9, a1 = Math.PI * (k + 1) / 9;
      const p0x = R * Math.cos(a0), p0y = 1.25 * R * Math.sin(a0), p1x = R * Math.cos(a1), p1y = 1.25 * R * Math.sin(a1);
      const mx = (p0x + p1x) / 2, my = (p0y + p1y) / 2;
      solid(bodyM, Math.hypot(p1x - p0x, p1y - p0y) + tube * 0.6, tube * 1.6, tube * 1.6,
        cx + mx * Math.cos(yaw), by + my, cz - mx * Math.sin(yaw), yaw, 0, Math.atan2(p1y - p0y, p1x - p0x));
    }
    block(cx, cz, R + 6);
    arches.push({ x: cx, z: cz, top: by + 1.25 * R + tube });
  }
  {
    // over the river: span across the flow
    const rp = RIVER.p; let bi = 0, bd = 1e9;
    for (let k = 1; k < rp.length / 3 - 1; k++) { const d = Math.abs(rp[k * 3 + 1] - 322); if (d < bd) { bd = d; bi = k; } }
    const dx = rp[bi * 3 + 3] - rp[bi * 3 - 3], dz = rp[bi * 3 + 4] - rp[bi * 3 - 2];
    arch(rp[bi * 3], rp[bi * 3 + 1], Math.atan2(-dx, -dz), 14, 3.2);   // span axis = (-dz, dx)
    arch(422, -398, 0.15, 15, 3.8);    // sea arch on the north shore
    arch(540, -206, 0.6, 10, 2.8);     // in the forest below Trollhällen
  }
  // a mast with a pennant at the back of the dive cliff (anchor above the plateau)
  {
    const x = 237, z = 92, gy = PLAT;
    add('built', paint(rodGeo(new THREE.Vector3(x, gy, z), new THREE.Vector3(x, gy + 16, z), 0.14, 6), '#d9d4c8'));
    add('built', put(paint(box(0.05, 1.2, 2.6), '#5fd3ff'), x, gy + 15.2, z - 1.35));
    G.addRod(bodyM, new THREE.Vector3(x, gy, z), new THREE.Vector3(x, gy + 16, z), 0.3);
  }

  // ---------- water: hanging lake, stream, falls, river, village lake ----------
  const riverTex = G.canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#3d7186'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 40;
      g.fillStyle = Math.random() < 0.3 ? 'rgba(240,170,130,0.45)' : 'rgba(200,232,240,0.38)';
      g.fillRect(x, y, 1 + Math.random() * 2.5, l); if (y + l > h) g.fillRect(x, y - h, 2, l);
    }
  });
  const riverMat = new THREE.MeshBasicMaterial({ map: riverTex });
  {
    const rp = RIVER.p, n = rp.length / 3;
    const rg = ribbon(rp, 0, n - 1, (k, acc) => 6 + 3.5 * Math.max(0, 1 - acc / 22), k => rp[k * 3 + 2], 12);
    const st = [522, FALL_Z, LAKE1.y - 0.2, 535, FALL_Z, LAKE1.y - 0.2, 546.5, FALL_Z, LAKE1.y - 0.2];
    const sg = ribbon(st, 0, 2, () => 4.4, k => st[k * 3 + 2], 12);
    const river = new THREE.Mesh(mergeGeometries([rg, sg]), riverMat);
    scene.add(river);
  }
  const lakeTex = G.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3b6b82'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) { g.fillStyle = Math.random() < 0.35 ? 'rgba(245,170,125,0.35)' : 'rgba(190,225,238,0.3)'; g.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 18, 1.5); }
  });
  lakeTex.repeat.set(5, 5);
  {
    const l1 = new THREE.CircleGeometry(31, 32).rotateX(-Math.PI / 2).translate(LAKE1.x, LAKE1.y, LAKE1.z);
    const l2 = new THREE.CircleGeometry(41, 40).rotateX(-Math.PI / 2).translate(LAKE2.x, LAKE2.y, LAKE2.z);
    const lakes = new THREE.Mesh(mergeGeometries([l1, l2]), new THREE.MeshBasicMaterial({ map: lakeTex }));
    scene.add(lakes);
  }
  // the falls follow the cliff they pour over
  const fallTex = G.canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = 'rgba(214,232,240,0.5)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 20 + Math.random() * 80;
      g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.55})`;
      g.fillRect(x, y, 1.5 + Math.random() * 3, l); if (y + l > h) g.fillRect(x, y - h, 2, l);
    }
  });
  const fallMat = new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  {
    const top = LAKE1.y - 0.2, bot = POOL.y + 0.2, N = 18, pos = [], uv = [], idx = [];
    let px = 544, acc = 0, prevY = top, prevX = 0;
    for (let k = 0; k <= N; k++) {
      const y = top + (bot - top) * Math.pow(k / N, 0.85);
      let x = px; while (x < 585 && hAt(x, FALL_Z) > y - 0.3) x += 0.25;
      px = x; const vx = x + 1.6 + (k ? 1.4 : 0);
      if (k) acc += Math.hypot(vx - prevX, y - prevY);
      prevX = vx; prevY = y;
      const hw = 4.2 + 1.3 * k / N;
      pos.push(vx, y, FALL_Z - hw, vx, y, FALL_Z + hw);
      uv.push(0, acc / 9, 1, acc / 9);
      if (k) { const o = (k - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    fg.setIndex(idx); fg.computeVertexNormals();
    const foam = new THREE.CircleGeometry(7, 18).rotateX(-Math.PI / 2).translate(prevX + 1.5, POOL.y + 0.12, FALL_Z);
    const falls = new THREE.Mesh(mergeGeometries([fg, foam]), fallMat);
    falls.renderOrder = 2;
    scene.add(falls);
    POOL.fx = prevX + 1.5;
  }
  // mist over the plunge pool
  const NM = 36, mistPh = [], mistAn = [], mistSp = [];
  for (let i = 0; i < NM; i++) { mistPh.push(rnd()); mistAn.push(rnd() * Math.PI * 2); mistSp.push(RR(0.08, 0.16)); }
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NM * 3), 3));
  const puff = G.canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, false);
  const mist = new THREE.Points(mistGeo, new THREE.PointsMaterial({ map: puff, size: 9, transparent: true, opacity: 0.32, depthWrite: false, color: '#fff4ec' }));
  mist.frustumCulled = false; scene.add(mist);

  // ---------- fight spots (before the trees, so the spots stay open) ----------
  const okSpot = (x, z) => hAt(x, z) > 0.5 && slopeAt(x, z) < 0.3 && !(x < 258 && z < 112);
  const wildSpots = [];
  for (const [x, z] of [[372, -24], [402, 26], [432, -26], [458, 20], [486, -30], [520, 14], [550, -40], [612, -42], [655, -12], [700, 30], [720, 160], [470, 60]]) {
    if (wildSpots.length < 11 && okSpot(x, z)) { wildSpots.push([x, hAt(x, z) + 0.3, z]); block(x, z, 9); }
  }
  for (let k = 8; wildSpots.length < 10 && k < ROAD.p.length / 3; k += 9) {   // the road itself is always open ground
    const x = ROAD.p[k * 3], z = ROAD.p[k * 3 + 1]; wildSpots.push([x, hAt(x, z) + 0.3, z]);
  }
  wildSpots.push([VS.x, vsRoof + 0.3, VS.z]);
  {
    const ja = 226 * Math.PI / 180, sx = LAKE2.x + Math.cos(ja) * 60, sz = LAKE2.z + Math.sin(ja) * 60;
    wildSpots.push([sx, hAt(sx, sz) + 0.3, sz]);
  }
  const summitSpots = [];
  for (const r of [13, 18]) for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2 + r * 0.1, x = OBS.x + Math.cos(a) * r, z = OBS.z + Math.sin(a) * r;
    if (Math.hypot(x - SS.x, z - SS.z) < 9 || Math.hypot(x - ANNEX.x, z - ANNEX.z) < 7.5 || Math.hypot(x - MAST.x, z - MAST.z) < 5) continue;
    if (Math.abs(hAt(x, z) - capY) > 2.5 || slopeAt(x, z) < 0 || slopeAt(x, z) > 0.45) continue;
    if (summitSpots.length < 12) summitSpots.push([x, hAt(x, z) + 0.3, z]);
  }
  summitSpots.push([SS.x, ssRoof + 0.3, SS.z], [ANNEX.x, hAt(ANNEX.x, ANNEX.z) + 4.7, ANNEX.z]);
  while (summitSpots.length < 8) { const a = summitSpots.length; summitSpots.push([OBS.x + Math.cos(a) * 11, capY + 0.3, OBS.z + Math.sin(a) * 11]); }

  // ---------- forests ----------
  const SPRUCE = ['#2f5a33', '#2a5230', '#36633a', '#3d5f2e', '#2c4e35'];
  const LEAF = ['#9db04a', '#c7a43a', '#d08a35', '#7fa645', '#b9b24c'];
  // Big trees you can swing in: 18-30 m spruces and 15-23 m broadleaves with real trunks and branch masses.
  // Colliders on the trunk AND the crown (static group 1: webs stick, you can land and climb in them), one
  // compound body per render chunk: every extra body costs each awake body a box test per substep (measured
  // ~2 µs), while shapes inside a body are only tested when its box overlaps (bounding-sphere early outs).
  const tTrunk = new THREE.CylinderGeometry(0.55, 1, 1, 6, 1, true);
  const tCone = new THREE.ConeGeometry(1, 1, 7);
  { // three's cone keeps a zero-area triangle per segment at the tip: drop them (a third of every tier)
    const ix = tCone.index.array, p = tCone.attributes.position, keep = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C2 = new THREE.Vector3();
    for (let i = 0; i < ix.length; i += 3) {
      A.fromBufferAttribute(p, ix[i]); B.fromBufferAttribute(p, ix[i + 1]); C2.fromBufferAttribute(p, ix[i + 2]);
      if (B.sub(A).cross(C2.sub(A)).lengthSq() > 1e-10) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    }
    tCone.setIndex(keep);
  }
  const tFar = new THREE.ConeGeometry(1, 1, 5, 1, true);
  const tBall = new THREE.IcosahedronGeometry(1, 0);
  const treeBodies = {};
  const tbody = (x, z) => treeBodies[ck(x, z)] ||= G.staticGroup();
  const farGeos = [];
  const cand = [];
  const roomy = (x, z, m) => !blocked(x, z) && !blocked(x + m, z) && !blocked(x - m, z) && !blocked(x, z + m) && !blocked(x, z - m);
  for (let gx = X0 + 6; gx < 894; gx += 13) for (let gz = -414; gz < 414; gz += 13) {
    const x = gx + RR(-5, 5), z = gz + RR(-5, 5);
    const f = forestN(x, z) + RR(-0.12, 0.12), lone = rnd() < 0.03;
    if (f < 0.1 && !lone) continue;
    const h = hAt(x, z); if (h < 1.8 || h > 200) continue;
    if (slopeAt(x, z) > (h > 120 ? 0.7 : 0.95)) continue;
    if (!roomy(x, z, 4)) continue;
    cand.push([x, z, h]);
  }
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
  cand.length = Math.min(cand.length, 900);
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  for (const [x, z, h] of cand) {
    const y = h - 0.4, key = ck(x, z), tb = tbody(x, z);
    const broad = (h < 14 && rnd() < 0.45) || rnd() < 0.08;
    if (!broad) {
      // spruce: a trunk you can wrap round, four stacked tiers
      const hgt = h > 130 ? RR(12, 18) : RR(18, 30), r1 = hgt * RR(0.2, 0.24), tr = hgt * 0.034, col = SPRUCE[Math.floor(rnd() * SPRUCE.length)];
      add(key, putS(paint(tTrunk.clone(), '#563a28', 0.1), x, y + hgt * 0.32, z, tr, hgt * 0.64, tr));
      for (let k = 0; k < 4; k++) {
        const b0 = hgt * (0.2 + k * 0.17), th = hgt * (0.34 - k * 0.025), r = r1 * (1 - k * 0.21);
        add(key, putS(paint(tCone.clone(), col, 0.08), x, y + b0 + th / 2, z, r, th, r, rnd() * 6));
      }
      farGeos.push(putS(paint(tFar.clone(), '#2b4a2d', 0.08), x, y + hgt * 0.56, z, r1 * 0.8, hgt * 0.78, r1 * 0.8));
      solid(tb, tr * 1.5, hgt * 0.64, tr * 1.5, x, y + hgt * 0.32, z);
      solid(tb, r1 * 1.15, hgt * 0.3, r1 * 1.15, x, y + hgt * 0.37, z, rnd() * 1.5);
      solid(tb, r1 * 0.7, hgt * 0.3, r1 * 0.7, x, y + hgt * 0.66, z, rnd() * 1.5);
    } else {
      // broadleaf: a stout trunk forking into branches that carry three or four leaf masses round a big crown
      const hgt = RR(15, 23), cr = hgt * RR(0.22, 0.26), tr = RR(0.45, 0.7), col = LEAF[Math.floor(rnd() * LEAF.length)];
      const birch = h < 14 && rnd() < 0.6, bark = birch ? '#e6e0d4' : '#5f4632';
      add(key, putS(paint(tTrunk.clone(), bark, 0.05), x, y + hgt * 0.33, z, tr, hgt * 0.66, tr));
      add(key, putS(paint(tBall.clone(), col, 0.1), x, y + hgt * 0.74, z, cr, cr * 0.95, cr, rnd() * 6));
      G.addPart(tb, new CANNON.Sphere(cr * 0.9), x, y + hgt * 0.74, z);
      const n = 3 + (rnd() < 0.5 ? 1 : 0), a0 = rnd() * 6;
      for (let k = 0; k < n; k++) {
        const a = a0 + k / n * Math.PI * 2 + RR(-0.3, 0.3), o = cr * RR(0.8, 1.0), r = cr * RR(0.55, 0.7);
        const bx = x + Math.cos(a) * o, bz = z + Math.sin(a) * o, by = y + hgt * RR(0.5, 0.62);
        add(key, putS(paint(tBall.clone(), col, 0.12), bx, by, bz, r, r * 0.85, r, rnd() * 6));
        detail(x, z, paint(rodGeo(_a.set(x, y + hgt * 0.38, z), _b.set(bx, by - r * 0.3, bz), tr * 0.45, 4), bark, 0.05));
        G.addPart(tb, new CANNON.Sphere(r * 0.85), bx, by, bz);
      }
      farGeos.push(putS(paint(tFar.clone(), col, 0.08), x, y + hgt * 0.62, z, cr * 1.2, hgt * 0.6, cr * 1.2));
      solid(tb, tr * 1.6, hgt * 0.66, tr * 1.6, x, y + hgt * 0.33, z);
    }
  }
  // boulders in meadows and along the shores
  for (let k = 0, n = 0; k < 1500 && n < 70; k++) {
    const x = RR(260, 890), z = RR(-410, 410), h = hAt(x, z);
    if (h < 0.3 || h > 160 || slopeAt(x, z) > 0.6 || blocked(x, z)) continue;
    const r = RR(1.2, 3.4);
    detail(x, z, put(paint(rocky(new THREE.DodecahedronGeometry(r, 0), r * 0.18), '#857a70', 0.1), x, h + r * 0.35, z, rnd() * 6));
    G.addPart(tbody(x, z), new CANNON.Sphere(r * 0.9), x, h + r * 0.35, z);
    n++;
  }
  [tTrunk, tCone, tFar, tBall].forEach(g => g.dispose());
  // far forest: one cheap cone per tree, hidden inside the near crowns when those are drawn
  if (farGeos.length) { const fm = new THREE.Mesh(mergeGeometries(farGeos), matT); scene.add(fm); farGeos.forEach(g => g.dispose()); }
  // near trees + small details, one mesh per 175 x 168 m chunk, hidden with distance
  for (const key of Object.keys(batches)) if (key[0] === 'c') flush(key, matT, 240);
  flush('built', matT);
  flush('lights', matL);

  // ---------- regions, landmarks, activity ----------
  G.addRegion({ key: 'wild', name: 'Vildmarken', center: [560, 20], radius: 330,
    spawn: [405, hAt(405, 0) + 0.3, 0], yaw: G.yawTo(1, 0.5), spots: wildSpots });
  G.addRegion({ key: 'summit', name: 'Observatoriet', center: [OBS.x, OBS.z], radius: 80,
    spawn: summitSpots[0], yaw: G.yawTo(OBS.x - summitSpots[0][0], OBS.z - summitSpots[0][2]), spots: summitSpots });
  const lm = (name, sub, x, z, r) => G.addLandmark({ name, sub, x, z, r });
  lm('Vildmarken', 'Skog, fjäll och forsar öster om bron', 405, 0, 45);
  lm('Örnberget', `Toppen, ${Math.round(peak.h)} meter över havet`, peak.x, peak.z, 60);
  lm('Klippkrönet', 'Trampolinen för Klippdyket', 222, 78, 26);
  lm('Forsen', 'Fjällsjön störtar hundra meter ner i älven', POOL.x, FALL_Z, 55);
  lm('Fjällsjön', 'Den hängande sjön under Örnberget', LAKE1.x, LAKE1.z, 40);
  lm('Sjöbyn', 'Stugor vid Lugnsjön', 660, 85, 55);
  lm('Linbanan', 'Gondolerna går upp till observatoriet', VS.x, VS.z, 30);
  lm('Observatoriet', 'Stjärnkikaren på Stjärnkullen', OBS.x, OBS.z, 45);
  if (deck) lm('Utsikten', 'Plattformen på Örnväggen', deck.x, deck.z - 4, 22);
  if (arches[0]) lm('Stenvalvet', 'En naturlig bro över älven', arches[0].x, arches[0].z, 30);
  if (arches[1]) lm('Havsvalvet', 'Berget som vadar ut i havet', arches[1].x, arches[1].z, 30);

  G.acts.push({ key: 'topptur', name: 'Toppturen', desc: 'Från brofästet upp till observatoriet på Stjärnkullen. Sväng, klättra eller ta linbanans vajrar – så snabbt du kan.',
    spawn: [402, hAt(402, 0) + 0.3, 0], yaw: G.yawTo(1, -0.8), bestFmt: v => G.fmt(v), better: 'low' });
  G.makeRun.topptur = () => ({
    t: 0,
    update(dt, p0, p1) {
      this.t += dt;
      if (Math.hypot(p1.x - OBS.x, p1.z - OBS.z) < 16 && p1.y > capY - 3)
        return G.finish('Toppen nådd!', `Tid ${G.fmt(this.t)}`, '#ffd36a', 'topptur', Math.round(this.t * 10) / 10);
    },
    status() { return `Till observatoriet · ${G.fmt(this.t)}`; }
  });
  G.renderActList?.();

  // ---------- animation ----------
  const gm = new THREE.Matrix4(), mp = mistGeo.attributes.position;
  // gondolas circulate: up on one rope, down on the other
  function moveGondolas(t, dt = 0) {
    for (let i = 0; i < NG; i++) {
      loopAt(loopPos(t + i * loopTab.T / NG), gp);
      gm.compose(gp, gq, ONE); gond.setMatrixAt(i, gm);
      if (dt > 0) gondVel[i].subVectors(gp, gondPrev[i]).divideScalar(dt);
      if (gondVel[i].lengthSq() > 400) gondVel[i].set(0, 0, 0);   // first frame after a pause: not motion
      gondPrev[i].copy(gp);
      rides.move(gondBodies[i], gp, gq, dt);
    }
    gond.instanceMatrix.needsUpdate = true;
  }
  moveGondolas(0);
  // the heightfield caches one convex pillar per touched cell (fast rays and contacts); drop the caches
  // of tiles far from the player now and then so memory stays bounded over a long session
  let cacheT = 0;
  // while playing the gondolas move here (after physics, before the hero/camera hooks), so carried and seated
  // riders are placed exactly where the frame is drawn; in the menu onFrame moves them
  G.onUpdate(dt => {
    rides.begin();
    const vp = G.player.position;
    if (Math.abs(vp.x - 700) < 800) moveGondolas(G.time, dt);
    seatGondolas(dt);
    if ((cacheT += dt) < 20) return;
    cacheT = 0;
    const p = G.player.position;
    for (const t of tiles) if (Math.hypot(t.x - p.x, t.z - p.z) > 260 && t.hf._cachedPillars) t.hf._cachedPillars = {};
  });
  G.onFrame(dt => {
    riverTex.offset.y -= dt * 0.35;
    fallTex.offset.y -= dt * 1.6;
    const t = G.time || 0;
    const on = (t % 1.6) < 0.25 ? 1 : 0.15;
    blinkMat.color.setRGB(on, on * 0.2, on * 0.15);
    const vp = G.playing ? G.player.position : G.menuCam.position;
    if (!G.playing && Math.abs(vp.x - 700) < 800) moveGondolas(t, 0);
    const near = (vp.x - POOL.x) ** 2 + (vp.z - POOL.z) ** 2 < 320 * 320;
    mist.visible = near;
    if (near) {
      for (let i = 0; i < NM; i++) {
        const f = (t * mistSp[i] + mistPh[i]) % 1, r = 2 + f * 10, a = mistAn[i] + f * 1.5;
        mp.setXYZ(i, POOL.fx + Math.cos(a) * r, POOL.y + 0.5 + f * 15, FALL_Z + Math.sin(a) * r);
      }
      mp.needsUpdate = true;
    }
  });
}
