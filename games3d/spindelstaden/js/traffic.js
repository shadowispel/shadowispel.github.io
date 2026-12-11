// Trafik – cars, taxis, vans and buses on the street network, pedestrians on the sidewalks.
// Everything is instanced (7 draw calls in total) and only simulated near the player: vehicles live within
// ~270 m of him and are re-placed in a ring ahead/behind when they fall out of it, pedestrians within ~230 m.
// The network (lanes, curved connectors through intersections, timed signals) is built from the known road
// layouts: the city grid (page), the city bridge + the mountain road (mountain.js), Kronbron + Kronön's grid
// (world-island.js) and the harbour link bridge (world-harbor.js). Right-hand traffic, as in Sweden.
//
// Vehicles near the player get velocity-zero static bodies (group 4: webs and ground rays only see group 1)
// that are teleported every frame, so you can land on a bus roof and ride it, and get bumped by a car.

export async function init(G) {
  const { THREE, CANNON, scene, world } = G;
  const pb = G.pBody, PR = G.PR || 0.35, rnd = Math.random;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const DEBUG = location.hash.includes('trafficcheck');

  // =====================================================================================================
  // street network
  // =====================================================================================================
  const NODES = [], nodeMap = new Map(), EDGES = [], LANES = [], CONNS = [];
  function N(x, z, r = 8) {
    const k = x + ',' + z;
    let n = nodeMap.get(k);
    if (!n) { n = { x, z, r, edges: [], inL: [], outL: [], connOcc: [], sig: null }; nodeMap.set(k, n); NODES.push(n); }
    return n;
  }
  // f: lane offsets a->b (inner first, + = right of the centre line), b: offsets b->a (null = one-way)
  function E(a, b, o) {
    const e = { id: EDGES.length, a, b, via: o.via || [], f: o.f, bk: o.b === undefined ? o.f : o.b, v: o.v || 11,
      h: o.h || null, y: o.y || 0, step: o.step || 8 };
    EDGES.push(e); a.edges.push(e); b.edges.push(e);
    return e;
  }

  // ---- city (page): blocks at x = -100-60i, z = ±(50+60j), 46 m plates, the avenue (z ±27) has the bridge
  // ramp in its median, so it is two one-way carriageways (z +20 eastbound, z -20 westbound)
  const XS = [-69, -130, -190, -250, -310, -370, -430, -500];
  const ZS = [20, 80, 140, 200, 260, 330];
  const ST = [3.2], AV = [-2.5, 2.5], BR = [3.2, 7.8];
  for (const sg of [-1, 1]) {
    for (const x of XS) for (let k = 0; k + 1 < ZS.length; k++) E(N(x, sg * ZS[k]), N(x, sg * ZS[k + 1]), { f: ST, v: 11 });
    for (let k = 1; k < ZS.length; k++) {
      const z = sg * ZS[k], row = z === -330 ? [-69, -130, -190, -250, -280, -310, -370, -430, -500] : XS;
      for (let i = 0; i + 1 < row.length; i++) E(N(row[i], z), N(row[i + 1], z), { f: ST, v: 11 });
    }
    for (let i = 0; i + 1 < XS.length; i++) {
      if (sg > 0) E(N(XS[i + 1], 20), N(XS[i], 20), { f: AV, b: null, v: 13.5 });
      else E(N(XS[i], -20), N(XS[i + 1], -20), { f: AV, b: null, v: 13.5 });
    }
  }
  // median crossings (not under the low end of the ramp at x -190, nor at -430 where a parked prop car stands)
  for (const x of [-69, -130, -310, -370]) E(N(x, 20), N(x, -20), { f: ST, v: 10 });
  // the bridge: flat along the median from x -250, ramp -200..-60, deck y 30, ramp 250..390, then the mountain road
  const hBridge = x => x <= -200 ? 0 : x < -60 ? (x + 200) * 30 / 140 : x <= 250 ? 30 : x < 390 ? (390 - x) * 30 / 140 : 0.05;
  const M = N(-250, 0);
  E(N(-250, 20), M, { f: ST, v: 10 }); E(M, N(-250, -20), { f: ST, v: 10 });
  const EB = N(398, 0);
  E(M, EB, { f: BR, v: 17, h: x => hBridge(x), step: 6 });
  // mountain road (same Catmull-Rom as mountain.js, from where the bridge lands to the village)
  {
    const P = [[312, 0], [420, 0], [478, -5], [535, -15], [582, -10], [622, 22], [646, 60]], via = [];
    for (let i = 0; i + 1 < P.length; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      const m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 4));
      for (let k = 0; k < m; k++) {
        const t = k / m, t2 = t * t, t3 = t2 * t, q = [];
        for (let c = 0; c < 2; c++) q.push(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3));
        if (q[0] > 412) via.push(q);
      }
    }
    const end = via.pop();
    const hM = (x, z) => {
      const T = G.terrainHeight;
      if (!T || x < T.x0 || x > T.x1 || z < T.z0 || z > T.z1) return 0.05;
      return Math.max(T.h(x, z), T.h(x + 2, z), T.h(x - 2, z), T.h(x, z + 2), T.h(x, z - 2)) + 0.12;
    };
    if (end) E(EB, N(end[0], end[1], 7), { via, f: [1.8], v: 12, h: hM, step: 4 });
  }
  // harbour link bridge (world-harbor.js): x -280 from the city edge street to the quay
  const hHarbor = (x, z) => z > -338 ? 0 : z > -380 ? 6 * (-338 - z) / 42 : z > -462 ? 6 : z > -480 ? 6 - 4 * (-462 - z) / 18 : 2;
  E(N(-280, -330), N(-280, -484, 6), { f: [2.8], v: 10, h: hHarbor, step: 4 });
  // Kronbron (world-island.js): city edge x -560 -> island x -1040, deck y 25
  const hKron = x => { const s = x >= -680 ? 25 * (-560 - x) / 120 : x >= -920 ? 25 : 25 * (x + 1040) / 120; return Math.max(0, s) + (x < -1040 ? 0.08 : 0.04); };
  const K = N(-548, 0), B = N(-1056, 0, 9);
  E(K, B, { f: [2.6, 6.8], v: 17, h: hKron, step: 6 });
  E(K, N(-500, 20), { f: [0], b: null, v: 10 });
  E(N(-500, -20), K, { f: [0], b: null, v: 10 });
  // ---- Kronön: avenues x -1350/-1190/-1030 (20 m), streets z -302/-214/218 (16 m), boulevard z 0
  {
    const IA = [3.4, 7.0], IS = [3], y = 0.08;   // inner lanes clear the monorail pillars on the avenue centre lines
    const hump = (x, z) => z > -270 && z < -230 ? (z < -256 ? 1.6 * (z + 270) / 14 : z <= -244 ? 1.6 : 1.6 * (-230 - z) / 14) + 0.02 : y;
    const AVZ = {
      '-1350': [-425, -302, -214, 0, 218, 425],
      '-1190': [-425, -302, -214, -62, null, 62, 218, 425],
      '-1030': [-425, -302, -214, -26, null, 26, 218, 425]
    };
    const ends = new Set(['-1350,-425', '-1350,425', '-1190,-425', '-1190,425', '-1030,-425', '-1030,425', '-1190,-62', '-1190,62']);
    const IN = (x, z) => N(x, z, ends.has(x + ',' + z) ? 7 : (x === -1030 && Math.abs(z) === 26) ? 6 : 11);
    for (const [ax, zs] of Object.entries(AVZ)) for (let i = 0; i + 1 < zs.length; i++) {
      if (zs[i] === null || zs[i + 1] === null) continue;
      // monorail pillars stand in a few lanes (x -1190 at z 120; the loop's curves cross x -1030 near z -148 and 94)
      const z0 = zs[i];
      E(IN(+ax, z0), IN(+ax, zs[i + 1]), { f: ax === '-1030' && (z0 === -214 || z0 === 26) ? [7.0] : IA, b: ax === '-1190' && z0 === 62 ? [2.8] : IA, v: 13, h: hump, y });
    }
    for (const z of [-302, -214, 218]) {
      const xs = [-1420, -1350, -1190, -1030, -910];
      for (let i = 0; i + 1 < xs.length; i++) E(N(xs[i], z, i === 0 ? 7 : 11), N(xs[i + 1], z, i + 1 === xs.length - 1 ? 7 : 11), { f: IS, v: 11, y });
    }
    E(N(-1420, 0, 7), IN(-1350, 0), { f: IA, v: 12, y });
    E(IN(-1350, 0), N(-1250, 0, 7), { f: IA, v: 12, y });
    E(N(-1130, 0, 7), B, { f: IA, v: 12, y });
    // Kronbron's ramp lands across avenue x -1030, so the avenue ends either side and links round the ramp's foot
    for (const s of [-1, 1]) E(IN(-1030, s * 26), B, { via: [[-1040, s * 17], [-1047, s * 12.5]], f: [2.6], v: 9, y, step: 3 });
  }

  // ---- lanes: offset the centre line, trim it by the node radii, resample
  function cumOf(xs, zs) { const c = [0]; for (let i = 1; i < xs.length; i++) c.push(c[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1])); return c; }
  function at(xs, zs, c, s, o) {
    let i = 0; while (i < c.length - 2 && c[i + 1] < s) i++;
    const L = c[i + 1] - c[i] || 1, t = (s - c[i]) / L;
    o[0] = xs[i] + (xs[i + 1] - xs[i]) * t; o[1] = zs[i] + (zs[i + 1] - zs[i]) * t;
  }
  function finishPath(P, xyz) {
    const n = xyz.length / 3; P.pts = new Float32Array(xyz); P.cum = new Float32Array(n);
    for (let i = 1; i < n; i++) P.cum[i] = P.cum[i - 1] + Math.hypot(xyz[i * 3] - xyz[i * 3 - 3], xyz[i * 3 + 1] - xyz[i * 3 - 2], xyz[i * 3 + 2] - xyz[i * 3 - 1]);
    P.len = P.cum[n - 1];
    return P;
  }
  const tmp2 = [0, 0];
  for (const e of EDGES) {
    const cx = [e.a.x, ...e.via.map(p => p[0]), e.b.x], cz = [e.a.z, ...e.via.map(p => p[1]), e.b.z];
    for (const [key, offs, from, to, X, Z] of [['f', e.f, e.a, e.b, cx, cz], ['b', e.bk, e.b, e.a, cx.slice().reverse(), cz.slice().reverse()]]) {
      if (!offs) continue;
      offs.forEach((off, idx) => {
        const n = X.length, ox = [], oz = [];
        for (let i = 0; i < n; i++) {
          const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
          let tx = X[b] - X[a], tz = Z[b] - Z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          ox.push(X[i] - tz * off); oz.push(Z[i] + tx * off);
        }
        const c = cumOf(ox, oz), L = c[c.length - 1];
        let r0 = from.r, r1 = to.r;
        if (r0 + r1 > L - 2) { const k = Math.max(0, L - 2) / (r0 + r1); r0 *= k; r1 *= k; }
        const len = L - r0 - r1, m = Math.max(1, Math.ceil(len / e.step)), xyz = [];
        for (let k = 0; k <= m; k++) {
          at(ox, oz, c, r0 + len * k / m, tmp2);
          xyz.push(tmp2[0], e.h ? e.h(tmp2[0], tmp2[1]) : e.y, tmp2[1]);
        }
        const P = finishPath({ isConn: false, E: e, key: e.id + key, idx, n: offs.length, from, node: to, speed: e.v, occ: [], exits: [], wsum: 0 }, xyz);
        const q = P.pts, j = (q.length / 3 - 2) * 3;
        P.ax = Math.abs(q[j + 3] - q[j]) >= Math.abs(q[j + 5] - q[j + 2]) ? 'x' : 'z';
        LANES.push(P); from.outL.push(P); to.inL.push(P);
      });
    }
  }
  // ---- connectors: a cubic Bézier from each lane's end to the lanes it may turn into
  function endDir(P, start, o) {
    const q = P.pts, j = start ? 0 : (q.length / 3 - 2) * 3;
    const dx = q[j + 3] - q[j], dz = q[j + 5] - q[j + 2], l = Math.hypot(dx, dz) || 1;
    o[0] = dx / l; o[1] = dz / l;
  }
  const d0 = [0, 0], d1 = [0, 0];
  function connect(Lin, Lout, node, w, uturn) {
    const q = Lin.pts, j = q.length - 3, r = Lout.pts;
    endDir(Lin, false, d0); endDir(Lout, true, d1);
    const x0 = q[j], y0 = q[j + 1], z0 = q[j + 2], x3 = r[0], y3 = r[1], z3 = r[2];
    const ch = Math.hypot(x3 - x0, z3 - z0), k = uturn ? Math.max(4.5, node.r * 0.8) : ch * 0.42;
    const x1 = x0 + d0[0] * k, z1 = z0 + d0[1] * k, x2 = x3 - d1[0] * k, z2 = z3 - d1[1] * k;
    const n = Math.max(4, Math.ceil(ch * (uturn ? 3 : 1.3) / 1.2)), xyz = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      xyz.push(a * x0 + b * x1 + c * x2 + d * x3, y0 + (y3 - y0) * t, a * z0 + b * z1 + c * z2 + d * z3);
    }
    const C = finishPath({ isConn: true, node, from: Lin, to: Lout, occ: [] }, xyz);
    const turn = Math.abs(Math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0[0] * d1[0] + d0[1] * d1[1]));
    C.speed = turn < 0.15 ? Math.min(Lin.speed, Lout.speed) : clamp(Math.sqrt(2.6 * C.len / turn), 3.5, Math.min(Lin.speed, Lout.speed));
    Lin.exits.push({ C, w }); Lin.wsum += w; CONNS.push(C);
  }
  for (const n of NODES) {
    const groups = new Map();
    for (const L of n.outL) { if (!groups.has(L.key)) groups.set(L.key, []); groups.get(L.key).push(L); }
    for (const Lin of n.inL) {
      endDir(Lin, false, d0);
      const pass = strict => {
        for (const outs of groups.values()) {
          if (outs[0].E === Lin.E) continue;
          endDir(outs[0], true, d1);
          const ang = Math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0[0] * d1[0] + d0[1] * d1[1]);
          let t = null, w = 1;
          if (Math.abs(ang) < 0.5) { t = outs[Math.min(Lin.idx, outs.length - 1)]; w = 3; }
          else if (ang > 0) { if (!strict || Lin.idx === Lin.n - 1) { t = outs[outs.length - 1]; w = 1.3; } }
          else if (!strict || Lin.idx === 0) t = outs[0];
          if (t) connect(Lin, t, n, w, false);
        }
      };
      pass(true);
      if (!Lin.exits.length) pass(false);
      if (!Lin.exits.length) for (const outs of groups.values()) if (outs[0].E === Lin.E) { connect(Lin, outs[0], n, 1, true); break; }
    }
    // timed signals where roads of both axes meet
    if (n.edges.length >= 3 && n.inL.some(L => L.ax === 'x') && n.inL.some(L => L.ax === 'z')) n.sig = { off: rnd() * 24 };
  }
  let clock = 0;
  // 0..10 s x-axis green, 2 s all red, 12..22 s z-axis green, 2 s all red
  function phase(n) { if (!n.sig) return 'any'; const t = (clock + n.sig.off) % 24; return t < 10 ? 'x' : t < 12 ? '' : t < 22 ? 'z' : ''; }

  // =====================================================================================================
  // models
  // =====================================================================================================
  const _c = new THREE.Color();
  // a box with a vertex colour and flags: x = takes the paint colour, y = light type (1 head, 2 tail, 3 sign)
  function part(list, w, h, d, x, y, z, col, paint = 0, glow = 0, rotZ = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotZ) g.rotateZ(rotZ);
    g.translate(x, y, z); return tag(g, list, col, paint, glow);
  }
  function wheel(list, x, z, r, w) {
    const g = new THREE.CylinderGeometry(r, r, w, 8); g.rotateX(Math.PI / 2); g.translate(x, r, z);
    return tag(g, list, '#141414', 0, 0);
  }
  function tag(g, list, col, paint, glow) {
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, c = new Float32Array(n * 3), f = new Float32Array(n * 2);
    _c.set(col);
    for (let i = 0; i < n; i++) { c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b; f[i * 2] = paint; f[i * 2 + 1] = glow; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aFlag', new THREE.BufferAttribute(f, 2));
    list.push(g); return g;
  }
  const GLASS = '#1c2531', DARK = '#2a2c30', HEAD = '#fff2cf', TAIL = '#ff2416';
  function carModel(L, cabL, cabX, wb, taxi) {
    const g = [], h = L / 2;
    part(g, L, 0.6, 1.84, 0, 0.64, 0, '#ffffff', 1);
    part(g, L * 0.96, 0.08, 1.86, 0, 0.36, 0, DARK);
    for (const s of [-1, 1]) part(g, 0.14, 0.28, 1.86, s * (h + 0.02), 0.5, 0, DARK);
    part(g, cabL, 0.58, 1.64, cabX, 1.23, 0, GLASS);
    part(g, cabL - 0.3, 0.08, 1.6, cabX - 0.05, 1.55, 0, '#ffffff', 1);
    part(g, 0.5, 0.3, 1.5, cabX + cabL / 2 + 0.05, 1.0, 0, GLASS, 0, 0, 0.9);   // windscreen slope
    for (const s of [-1, 1]) {
      part(g, 0.06, 0.16, 0.36, h + 0.05, 0.8, s * 0.62, HEAD, 0, 1);
      part(g, 0.06, 0.16, 0.42, -h - 0.05, 0.82, s * 0.6, TAIL, 0, 2);
      for (const ax of [-wb, wb]) wheel(g, ax, s * 0.84, 0.34, 0.26);
    }
    if (taxi) part(g, 0.36, 0.2, 0.8, cabX - 0.1, 1.69, 0, '#fff3a0', 0, 3);
    return G.mergeGeometries(g);
  }
  function vanModel() {
    const g = [];
    part(g, 4.3, 2.0, 2.0, -0.55, 1.38, 0, '#ffffff', 1);
    part(g, 1.1, 1.45, 1.96, 2.15, 1.1, 0, '#ffffff', 1);
    part(g, 0.5, 0.62, 1.8, 2.5, 1.62, 0, GLASS, 0, 0, 0.5);
    part(g, 0.9, 0.5, 1.98, 2.05, 1.58, 0, GLASS);
    part(g, 5.5, 0.1, 2.04, 0, 0.42, 0, DARK);
    part(g, 4.32, 0.25, 2.02, -0.55, 1.05, 0, '#e8e8e8');   // stripe
    for (const s of [-1, 1]) {
      part(g, 0.06, 0.18, 0.36, 2.72, 0.85, s * 0.66, HEAD, 0, 1);
      part(g, 0.06, 0.3, 0.2, -2.72, 1.0, s * 0.85, TAIL, 0, 2);
      wheel(g, 1.85, s * 0.9, 0.38, 0.28); wheel(g, -1.75, s * 0.9, 0.38, 0.28);
    }
    return G.mergeGeometries(g);
  }
  function busModel() {
    const g = [];
    part(g, 12, 2.75, 2.5, 0, 1.73, 0, '#ffffff', 1);
    for (const s of [-1, 1]) part(g, 10.6, 0.95, 0.04, -0.4, 2.2, s * 1.26, '#d9c38a', 0, 1);   // lit windows
    part(g, 0.06, 1.25, 2.3, 6.01, 2.05, 0, GLASS);
    part(g, 0.08, 0.32, 1.8, 6.02, 2.88, 0, '#ffb02e', 0, 3);   // destination sign
    part(g, 12.04, 0.16, 2.54, 0, 1.2, 0, '#f2f2f2');
    part(g, 3.2, 0.3, 1.6, -1, 3.25, 0, '#9aa0a8');
    part(g, 12.06, 0.12, 2.52, 0, 0.42, 0, DARK);
    for (const s of [-1, 1]) {
      part(g, 0.06, 0.2, 0.4, 6.02, 0.75, s * 0.95, HEAD, 0, 1);
      part(g, 0.06, 0.4, 0.22, -6.02, 0.95, s * 1.05, TAIL, 0, 2);
      part(g, 0.9, 1.9, 0.04, 4.6, 1.35, s * 1.265, GLASS);   // doors
      part(g, 0.9, 1.9, 0.04, -0.6, 1.35, s * 1.265, GLASS);
      wheel(g, 4.3, s * 1.05, 0.5, 0.32); wheel(g, -3.6, s * 1.05, 0.5, 0.32);
    }
    return G.mergeGeometries(g);
  }
  const CAR_COLS = ['#c8ccd2', '#1f2228', '#8e1b1b', '#2c4f8a', '#e8e8e6', '#5a6068', '#2f6b4a', '#b8862e', '#6a2f5a', '#d0d3d8', '#3a3f47', '#7a1f2b', '#4d7fb8'];
  // len, half width, roof, max speed, how many, body boxes [hx, hy, hz, ox, oy, oz]
  const TYPES = [
    { name: 'sedan', geo: carModel(4.4, 2.2, -0.2, 1.38), len: 4.4, hw: 0.93, roof: 1.6, vmax: 13, n: 32, cols: CAR_COLS, pool: 4,
      boxes: [[2.2, 0.32, 0.92, 0, 0.64, 0], [1.1, 0.31, 0.82, -0.2, 1.27, 0]] },
    { name: 'hatch', geo: carModel(3.9, 2.0, -0.45, 1.2), len: 3.9, hw: 0.92, roof: 1.6, vmax: 12.5, n: 18, cols: CAR_COLS, pool: 3,
      boxes: [[1.95, 0.32, 0.92, 0, 0.64, 0], [1.0, 0.31, 0.82, -0.45, 1.27, 0]] },
    { name: 'taxi', geo: carModel(4.4, 2.2, -0.2, 1.38, true), len: 4.4, hw: 0.93, roof: 1.6, vmax: 13.5, n: 9, cols: ['#f2c21b'], pool: 2,
      boxes: [[2.2, 0.32, 0.92, 0, 0.64, 0], [1.1, 0.31, 0.82, -0.2, 1.27, 0]] },
    { name: 'van', geo: vanModel(), len: 5.5, hw: 1.0, roof: 2.4, vmax: 11.5, n: 10, cols: ['#eeeeee', '#d6d6d6', '#c43a2c', '#2d5fa8', '#2f7d4f', '#e8b52f'], pool: 2,
      boxes: [[2.15, 1.0, 1.0, -0.55, 1.38, 0], [0.56, 0.73, 0.98, 2.15, 1.1, 0]] },
    { name: 'bus', geo: busModel(), len: 12, hw: 1.27, roof: 3.1, vmax: 10.5, n: 8, cols: ['#c8282e', '#c8282e', '#1f5fae'], pool: 3,
      boxes: [[6, 1.375, 1.25, 0, 1.725, 0]] }
  ];

  // one shared Lambert material: paint from the instance, lamps glow (tail lights brighter when braking)
  const vehMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  vehMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFlag;\nattribute vec4 iPaint;\nvarying vec2 vGlow;')
      .replace('#include <color_vertex>', `vColor = mix(color.xyz, color.xyz * iPaint.rgb, aFlag.x);
        vGlow = vec2(aFlag.y > 0.5 ? 1.0 : 0.0, aFlag.y > 1.5 && aFlag.y < 2.5 ? 0.45 + 0.9 * iPaint.a : 1.15);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGlow;')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * vGlow.y, vGlow.x);\n#include <opaque_fragment>');
  };
  vehMat.customProgramCacheKey = () => 'traffic-veh-1';

  const VEH = [];
  for (const T of TYPES) {
    const m = new THREE.InstancedMesh(T.geo, vehMat, T.n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    T.paint = new THREE.InstancedBufferAttribute(new Float32Array(T.n * 4), 4); T.paint.setUsage(THREE.DynamicDrawUsage);
    T.geo.setAttribute('iPaint', T.paint);
    m.count = 0; m.frustumCulled = false; scene.add(m); T.mesh = m;
  }
  // headlight pools on the road (additive, no fog: only drawn up close)
  const GLOW_MAX = 48;
  const glowGeo = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0.2, 0.06, -0.9, 0.2, 0.06, 0.9, 11, 0.06, -3.4, 11, 0.06, 3.4]), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([0.42, 0.38, 0.28, 0.42, 0.38, 0.28, 0, 0, 0, 0, 0, 0]), 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return g;
  })();
  const glowMesh = new THREE.InstancedMesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), GLOW_MAX);
  glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); glowMesh.count = 0; glowMesh.frustumCulled = false; glowMesh.renderOrder = 2;
  scene.add(glowMesh);

  // ---- pedestrians: one instanced figure, legs/arms swing in the vertex shader
  const PED_MAX = 130;
  const pedGeo = (() => {
    const g = [];
    const pp = (w, h, d, x, y, z, col, prt, slot) => {
      const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); b.deleteAttribute('uv');
      const n = b.attributes.position.count, c = new Float32Array(n * 3), f = new Float32Array(n * 2);
      _c.set(col);
      for (let i = 0; i < n; i++) { c[i * 3] = _c.r; c[i * 3 + 1] = _c.g; c[i * 3 + 2] = _c.b; f[i * 2] = prt; f[i * 2 + 1] = slot; }
      b.setAttribute('color', new THREE.BufferAttribute(c, 3)); b.setAttribute('aPS', new THREE.BufferAttribute(f, 2)); g.push(b);
    };
    for (const s of [-1, 1]) {
      const leg = s < 0 ? 1 : 2, arm = s < 0 ? 3 : 4;
      pp(0.17, 0.84, 0.17, 0, 0.5, s * 0.11, '#ffffff', leg, 2);
      pp(0.27, 0.1, 0.16, 0.04, 0.05, s * 0.11, '#1d1d1f', leg, 0);
      pp(0.13, 0.56, 0.13, 0, 1.17, s * 0.29, '#ffffff', arm, 1);
      pp(0.11, 0.1, 0.11, 0, 0.84, s * 0.29, '#ffffff', arm, 3);
    }
    pp(0.26, 0.6, 0.44, 0, 1.2, 0, '#ffffff', 0, 1);
    pp(0.08, 0.08, 0.1, 0, 1.53, 0, '#ffffff', 0, 3);
    pp(0.23, 0.26, 0.21, 0.01, 1.7, 0, '#ffffff', 0, 3);
    pp(0.25, 0.09, 0.23, -0.01, 1.85, 0, '#3a2a1e', 0, 4);
    pp(0.08, 0.16, 0.22, -0.11, 1.75, 0, '#3a2a1e', 0, 4);
    return G.mergeGeometries(g);
  })();
  const pShirt = new THREE.InstancedBufferAttribute(new Float32Array(PED_MAX * 3), 3);
  const pPants = new THREE.InstancedBufferAttribute(new Float32Array(PED_MAX * 4), 4);
  const pWalk = new THREE.InstancedBufferAttribute(new Float32Array(PED_MAX * 3), 3);
  for (const a of [pShirt, pPants, pWalk]) a.setUsage(THREE.DynamicDrawUsage);
  pedGeo.setAttribute('iShirt', pShirt); pedGeo.setAttribute('iPants', pPants); pedGeo.setAttribute('iWalk', pWalk);
  const pedMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  pedMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aPS;\nattribute vec3 iShirt;\nattribute vec4 iPants;\nattribute vec3 iWalk;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
        if (aPS.x > 0.5) {
          float sw = sin(iWalk.x);
          float a = aPS.x < 1.5 ? sw * iWalk.y : aPS.x < 2.5 ? -sw * iWalk.y : aPS.x < 3.5 ? -sw * iWalk.z : sw * iWalk.z;
          vec2 pv = vec2(0.0, aPS.x < 2.5 ? 0.92 : 1.42);
          vec2 d = transformed.xy - pv; float c = cos(a), s = sin(a);
          transformed.xy = pv + vec2(c * d.x - s * d.y, s * d.x + c * d.y);
        }`)
      .replace('#include <color_vertex>', `vColor = color.xyz;
        if (aPS.y > 0.5 && aPS.y < 1.5) vColor = iShirt;
        else if (aPS.y > 1.5 && aPS.y < 2.5) vColor = iPants.rgb;
        else if (aPS.y > 2.5 && aPS.y < 3.5) vColor = mix(vec3(0.93, 0.70, 0.55), vec3(0.30, 0.18, 0.11), iPants.a);
        else if (aPS.y > 3.5) vColor = color.xyz * (0.4 + 1.6 * fract(iPants.a * 7.3));`);
  };
  pedMat.customProgramCacheKey = () => 'traffic-ped-1';
  const pedMesh = new THREE.InstancedMesh(pedGeo, pedMat, PED_MAX);
  pedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pedMesh.count = 0; pedMesh.frustumCulled = false;
  scene.add(pedMesh);

  // =====================================================================================================
  // vehicles
  // =====================================================================================================
  for (let t = 0; t < TYPES.length; t++) {
    const T = TYPES[t];
    for (let i = 0; i < T.n; i++) {
      _c.set(T.cols[Math.floor(rnd() * T.cols.length)]).multiplyScalar(0.85 + rnd() * 0.25);
      VEH.push({ t, T, len: T.len, half: T.len / 2, hw: T.hw, roof: T.roof, vmax: T.vmax * (0.85 + rnd() * 0.25), cr: _c.r, cg: _c.g, cb: _c.b,
        path: null, s: 0, v: 0, next: null, go: false, seg: 0, x: 0, y: -999, z: 0, fx: 1, fy: 0, fz: 0, brake: 0, stuck: 0, ghost: 0,
        acc: 0, d2: 1e12, body: null, honk: 0, idx: VEH.length });
    }
  }
  function rm(arr, o) { const i = arr.indexOf(o); if (i >= 0) { arr[i] = arr[arr.length - 1]; arr.pop(); } }
  function pickExit(L) {
    if (!L.exits.length) return null;
    let r = rnd() * L.wsum;
    for (let i = 0; i < L.exits.length; i++) { r -= L.exits[i].w; if (r <= 0) return L.exits[i].C; }
    return L.exits[L.exits.length - 1].C;
  }
  function vehRemove(v) {
    if (!v.path) return;
    rm(v.path.occ, v); if (v.path.isConn) rm(v.path.node.connOcc, v);
    v.path = null; v.next = null; v.y = -999;
  }
  function vehPlace(v, L, s) {
    vehRemove(v);
    v.path = L; v.s = s; L.occ.push(v); v.next = pickExit(L); v.go = false; v.seg = 0;
    v.v = Math.min(L.speed, v.vmax) * (0.5 + rnd() * 0.4); v.stuck = 0; v.ghost = 0; v.acc = 0;
    pose(v, 0, true);
  }
  function advance(v) {
    const P = v.path; v.s -= P.len; rm(P.occ, v);
    let Q;
    if (P.isConn) { rm(P.node.connOcc, v); Q = P.to; }
    else { Q = v.next; if (!Q) { v.path = null; v.y = -999; return false; } Q.node.connOcc.push(v); }
    v.path = Q; Q.occ.push(v); v.seg = 0;
    if (!Q.isConn) { v.next = pickExit(Q); v.go = false; }
    return true;
  }
  function canEnter(C, v) {
    const n = C.node, busy = !n.sig && n.edges.length >= 3;
    for (let i = 0; i < n.connOcc.length; i++) {
      const o = n.connOcc[i]; if (o === v) continue;
      const oc = o.path; if (oc.from === C.from) continue;   // same approach: plain following handles it
      if (oc.to === C.to || busy) return false;
    }
    const occ = C.to.occ;   // don't block the box when the exit is queued up
    for (let i = 0; i < occ.length; i++) { const o = occ[i]; if (o.v < 3 && o.s - o.half < v.len + 1.5) return false; }
    return true;
  }
  function pose(v, dt, snap) {
    const P = v.path, p = P.pts, c = P.cum, n = c.length;
    let i = v.seg;
    while (i < n - 2 && c[i + 1] < v.s) i++;
    while (i > 0 && c[i] > v.s) i--;
    v.seg = i;
    const j = i * 3, L = c[i + 1] - c[i], t = L > 0 ? clamp((v.s - c[i]) / L, 0, 1) : 0;
    const dx = p[j + 3] - p[j], dy = p[j + 4] - p[j + 1], dz = p[j + 5] - p[j + 2];
    v.x = p[j] + dx * t; v.y = p[j + 1] + dy * t; v.z = p[j + 2] + dz * t;
    const l = Math.hypot(dx, dy, dz) || 1, k = snap ? 1 : Math.min(1, dt * 9);
    let fx = v.fx + (dx / l - v.fx) * k, fy = v.fy + (dy / l - v.fy) * k, fz = v.fz + (dz / l - v.fz) * k;
    const m = Math.hypot(fx, fy, fz) || 1; v.fx = fx / m; v.fy = fy / m; v.fz = fz / m;
  }
  // encounters (fights, crime scenes) are no-go zones for spawning, and traffic stops before them
  function inFight(x, z, pad) {
    const en = G.combat && G.combat.encounters; if (!en) return false;
    for (let i = 0; i < en.length; i++) { const e = en[i], dx = x - e.x, dz = z - e.z, r = (e.radius || 10) + pad; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }
  const ref = { x: 0, y: 0, z: 0 };
  function vehStep(v, dt) {
    const P = v.path, ghost = v.ghost > 0;
    let gap = 1e9;
    if (!ghost) for (let i = 0; i < P.occ.length; i++) { const o = P.occ[i]; if (o !== v && o.s > v.s) { const d = o.s - v.s - o.half - v.half; if (d < gap) gap = d; } }
    const rem = P.len - v.s;
    let vt = Math.min(P.speed, v.vmax);
    if (P.isConn) {
      const occ = P.to.occ;
      if (!ghost) for (let i = 0; i < occ.length; i++) { const o = occ[i], d = rem + o.s - o.half - v.half; if (d < gap) gap = d; }
    } else if (v.next) {
      const C = v.next, front = rem - v.half;
      if (front < 60) {
        if (!v.go) {
          const ph = phase(P.node), ok = (ph === 'any' || ph === P.ax) && canEnter(C, v), stopD = v.v * v.v / 12;
          if (ok) { if (front < stopD + 4) v.go = true; }
          else if (stopD < front + 1.5 || ghost) { if (front - 0.4 < gap) gap = front - 0.4; }
          else v.go = true;   // too late to stop
        }
        if (!ghost) {
          for (let i = 0; i < C.occ.length; i++) { const o = C.occ[i], d = rem + o.s - o.half - v.half; if (d < gap) gap = d; }
          if (rem + C.len < 70) { const occ = C.to.occ; for (let i = 0; i < occ.length; i++) { const o = occ[i], d = rem + C.len + o.s - o.half - v.half; if (d < gap) gap = d; } }
        }
        const al = Math.sqrt(C.speed * C.speed + 6 * Math.max(0, front));   // slow down for the turn
        if (al < vt) vt = al;
      }
    }
    // the player standing in the road ahead, and fights
    if (v.d2 < 3600) {
      const rx = ref.x - v.x, rz = ref.z - v.z, h = Math.hypot(v.fx, v.fz) || 1, al = (rx * v.fx + rz * v.fz) / h, lat = (rz * v.fx - rx * v.fz) / h;
      if (al > v.half - 0.5 && al < v.half + 26 && Math.abs(lat) < v.hw + 1.1 && ref.y - PR < v.y + 1.4 && ref.y > v.y - 1) {
        const d = al - v.half - 1.2; if (d < gap) gap = d;
        if (v.v > 3 && d < 14 && v.honk <= 0) { v.honk = 4; honk(v); }
      }
    }
    if (v.d2 < 40000 && ((v.idx + frame) & 7) === 0) v.fight = inFight(v.x + v.fx * (v.half + 9), v.z + v.fz * (v.half + 9), 2) && !inFight(v.x, v.z, 0);
    if (v.fight && 7 < gap) gap = 7;
    const free = gap - 2.2, vs = free <= 0 ? 0 : Math.sqrt(10 * free);
    if (vs < vt) vt = vs;
    const dv = vt - v.v;
    v.v = Math.max(0, v.v + (dv > 0 ? Math.min(dv, 2.4 * dt) : Math.max(dv, -11 * dt)));
    v.brake += ((dv < -0.6 || v.v < 0.4 ? 1 : 0) - v.brake) * Math.min(1, dt * 10);
    if (v.v < 0.2) { v.stuck += dt; if (v.stuck > 30) { v.ghost = 4; v.stuck = 0; } } else v.stuck = 0;
    if (v.ghost > 0) v.ghost -= dt;
    if (v.honk > 0) v.honk -= dt;
    v.s += v.v * dt;
    while (v.path && v.s > v.path.len) if (!advance(v)) return;
    pose(v, dt, false);
  }
  let honkCD = 0;
  function honk(v) {
    const sfx = G.sfx; if (!sfx || !sfx.ctx || honkCD > 0) return;
    honkCD = 1.2;
    const d = Math.sqrt(v.d2), vol = 0.05 * clamp(1 - d / 60, 0, 1);
    if (vol < 0.005) return;
    try { const f = v.t === 4 ? 220 : 400 + rnd() * 80; sfx.tone(f, 0.28, 'square', vol); sfx.tone(f * 1.26, 0.28, 'square', vol * 0.8); } catch (e) {}
  }

  // ---- spawn points: every 12 m along each lane
  const vSpawn = [];
  LANES.forEach((L, li) => { for (let s = 7; s < L.len - 7; s += 12) { const j = Math.min(L.pts.length / 3 - 1, Math.round(s / L.len * (L.pts.length / 3 - 1))); vSpawn.push(li, s, L.pts[j * 3], L.pts[j * 3 + 2]); } });
  function trySpawnVeh(v, rMin, rMax, cdx, cdz) {
    for (let k = 0; k < 24; k++) {
      const i = Math.floor(rnd() * vSpawn.length / 4) * 4, x = vSpawn[i + 2], z = vSpawn[i + 3];
      const dx = x - ref.x, dz = z - ref.z, d2 = dx * dx + dz * dz;
      let lo = rMin;
      if (cdx !== 0 || cdz !== 0) { const dd = Math.sqrt(d2) || 1; if ((dx * cdx + dz * cdz) / dd < -0.3) lo = Math.min(lo, 45); }   // behind the camera: may come closer
      if (d2 < lo * lo || d2 > rMax * rMax) continue;
      const L = LANES[vSpawn[i]], s = vSpawn[i + 1];
      if (v.t === 4 && L.E.f.length === 1 && L.speed < 10) continue;   // no buses on the narrowest bits
      let free = true;
      for (let q = 0; q < L.occ.length; q++) if (Math.abs(L.occ[q].s - s) < 10 + v.len) { free = false; break; }
      if (!free || inFight(x, z, 20)) continue;
      vehPlace(v, L, s);
      return true;
    }
    return false;
  }

  // ---- physics: a few teleported static bodies for the vehicles near the player
  const BODY_R = 60, rideTag = {};
  const pools = TYPES.map(T => {
    const arr = [];
    for (let i = 0; i < T.pool; i++) {
      const b = new CANNON.Body({ mass: 0, material: G.defMat });
      b.collisionFilterGroup = 4;
      for (const [hx, hy, hz, ox, oy, oz] of T.boxes) b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), new CANNON.Vec3(ox, oy, oz));
      b.position.set(0, -600 - arr.length * 10 - TYPES.indexOf(T) * 40, 0);
      b.__traffic = rideTag; world.addBody(b);
      arr.push({ b, v: null });
    }
    return arr;
  });
  let touch = null, stamp = -1, rider = null, wasRider = null;
  const launch = new CANNON.Vec3(), rel = new CANNON.Vec3(), iq = new CANNON.Quaternion();
  world.addEventListener('postStep', () => {
    if (stamp !== frame) { stamp = frame; touch = null; }
    if (touch || !enabled || !G.playing) return;
    const cs = world.contacts;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i]; let o, ny;
      if (c.bi === pb) { o = c.bj; ny = -c.ni.y; } else if (c.bj === pb) { o = c.bi; ny = c.ni.y; } else continue;
      if (o.__traffic === rideTag && ny > 0.55) { touch = o; return; }
    }
  });
  function parkBody(e, k) { if (e.v) e.v.body = null; e.v = null; e.b.position.set(0, -600 - k * 10, 0); e.b.aabbNeedsUpdate = true; }
  function assignBodies() {
    for (let t = 0; t < pools.length; t++) {
      const pool = pools[t];
      for (let k = 0; k < pool.length; k++) {
        const e = pool[k];
        if (e.v && (!e.v.path || e.v.d2 > (BODY_R + 15) ** 2) && e.b !== rider) parkBody(e, t * 4 + k);
      }
      for (let i = 0; i < VEH.length; i++) {
        const v = VEH[i];
        if (v.t !== t || v.body || !v.path || v.d2 > BODY_R * BODY_R) continue;
        let free = null; for (let k = 0; k < pool.length; k++) if (!pool[k].v) { free = pool[k]; break; }
        if (!free) break;
        free.v = v; v.body = free.b; moveBody(free.b, v, 0, true);
      }
    }
  }
  function moveBody(b, v, dt, snap) {
    // yaw then pitch: local +x -> the driving direction
    const h = Math.hypot(v.fx, v.fz) || 1, th = Math.atan2(-v.fz, v.fx), ph = Math.asin(clamp(v.fy, -1, 1));
    const a = Math.sin(th / 2), bb = Math.cos(th / 2), c = Math.sin(ph / 2), d = Math.cos(ph / 2);
    if (!snap && b === rider && dt > 0) {
      pb.position.vsub(b.position, rel);
      b.quaternion.conjugate(iq); iq.vmult(rel, rel);
      b.quaternion.set(a * c, a * d, bb * c, bb * d); b.quaternion.vmult(rel, rel);
      const dx = v.x + rel.x - pb.position.x, dy = v.y + rel.y - pb.position.y, dz = v.z + rel.z - pb.position.z;
      pb.position.set(pb.position.x + dx, pb.position.y + dy, pb.position.z + dz);
      G.player.position.set(pb.position.x, pb.position.y, pb.position.z);
      launch.set(dx / dt, dy / dt, dz / dt);
      const l = launch.length(); if (l > 30) launch.scale(30 / l, launch);
    }
    b.position.set(v.x, v.y, v.z); b.quaternion.set(a * c, a * d, bb * c, bb * d);
    b.aabbNeedsUpdate = true;
    // pushed by a moving vehicle instead of passing through it (and knocked over by a fast one)
    if (snap || !G.playing) return;
    const p = pb.position, rx = p.x - v.x, rz = p.z - v.z, fx = v.fx / h, fz = v.fz / h;
    const lx = rx * fx + rz * fz, lz = rz * fx - rx * fz, ly = p.y - v.y;
    const ex = v.half + PR, ez = v.hw + PR;
    if (Math.abs(lx) >= ex || Math.abs(lz) >= ez || ly < -0.4 || ly > v.roof - 0.45 || b === rider) return;
    const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
    let nx, nz, dep;
    if (pz < px) { const s = lz > 0 ? 1 : -1; nx = -fz * s; nz = fx * s; dep = pz; }
    else { const s = lx > 0 ? 1 : -1; nx = fx * s; nz = fz * s; dep = px; }
    p.x += nx * dep; p.z += nz * dep;
    const vel = pb.velocity, vn = vel.x * nx + vel.z * nz;
    if (lx > 0 && px <= pz && v.v > 4 && G.time - lastKnock > 1) {
      lastKnock = G.time;
      vel.set(fx * v.v * 1.1 + nx * 1.5, 2.5 + v.v * 0.25, fz * v.v * 1.1 + nz * 1.5);
      v.v *= 0.35;
      try { G.sfx && G.sfx.thud && G.sfx.thud(); } catch (e) {}
      try { G.audio && G.audio.impact && G.audio.impact(0.6); } catch (e) {}
      try { G.particles(_pv.set(p.x, p.y + 0.5, p.z), 14, '#e8e2d6', 4, 0.5); } catch (e) {}
      G.fire('trafficHit', { speed: v.v / 0.35, type: v.T.name });
    } else if (vn < v.v * 0.5) { vel.x += nx * (v.v * 0.5 - vn); vel.z += nz * (v.v * 0.5 - vn); }
    G.player.position.set(p.x, p.y, p.z);
  }
  let lastKnock = -9;
  const _pv = new THREE.Vector3();

  // =====================================================================================================
  // pedestrians
  // =====================================================================================================
  const PATHS = [];
  function pedPath(xyz, loop, w, extra) {
    const P = finishPath({ loop, w, corners: null, occ: 0, ...extra }, xyz);
    PATHS.push(P); return P;
  }
  // city blocks: a loop around each block on the 1.7 m pavement between the building and the plate edge
  const H = 22.15, blockLoop = new Map();
  for (let i = 0; i < 7; i++) for (const sg of [-1, 1]) for (let j = 0; j < 5; j++) {
    const bx = -100 - i * 60, bz = sg * (50 + j * 60), y = 0.26;
    const P = pedPath([bx - H, y, bz - H, bx + H, y, bz - H, bx + H, y, bz + H, bx - H, y, bz + H, bx - H, y, bz - H], true, 0.45,
      { side: 2 * H, corners: [[], [], [], []], bx, bz });
    blockLoop.set(i + ',' + sg + ',' + j, P);
  }
  // street crossings between neighbouring blocks, at the corners (pedestrians wait for their green)
  const CDX = [-1, 1, 1, -1], CDZ = [-1, -1, 1, 1];
  function nearNode(x, z, axis, want) {
    let best = null, bd = 1e9;
    for (const n of NODES) {
      if (axis === 'x' ? Math.abs(n.x - x) > 1 : Math.abs(n.z - z) > 1) continue;
      const d = axis === 'x' ? Math.abs(n.z - want) : Math.abs(n.x - want);
      if (d < bd) { bd = d; best = n; }
    }
    return bd < 16 ? best : null;
  }
  for (const [key, P] of blockLoop) {
    const [i, sg, j] = key.split(',').map(Number);
    for (let c = 0; c < 4; c++) {
      const dx = CDX[c], dz = CDZ[c], cx = P.bx + dx * H, cz = P.bz + dz * H;
      // across the north-south street (walking along x)
      const ni = i - dx;
      if (ni >= 0 && ni < 7) {
        const T = blockLoop.get(ni + ',' + sg + ',' + j), tc = [1, 0, 3, 2][c];
        const sx = P.bx + dx * 30, n = nearNode(sx, 0, 'x', P.bz + dz * 30);
        P.corners[c].push({ x0: cx, z0: cz, x1: T.bx - dx * H, z1: cz, to: T, toS: tc * T.side, node: n, ax: 'x' });
      }
      // across the east-west street (walking along z), never across the avenue
      const nj = j + dz * sg;
      if (nj >= 0 && nj < 5 && !(j === 0 && dz === -sg)) {
        const T = blockLoop.get(i + ',' + sg + ',' + nj), tc = [3, 2, 1, 0][c];
        const sz = P.bz + dz * 30, n = nearNode(0, sz, 'z', P.bx + dx * 30);
        P.corners[c].push({ x0: cx, z0: cz, x1: cx, z1: T.bz - dz * H, to: T, toS: tc * T.side, node: n, ax: 'z' });
      }
    }
  }
  // Nöjesbron (world-amusement.js): the pedestrian suspension bridge to the amusement island
  {
    const xyz = [];
    for (let z = 352; z <= 508; z += 4) { const t = (z - 352) / 156; xyz.push(-275, 0.05 + t * 0.95 + 6 * Math.sin(Math.PI * t) + 0.02, z); }
    pedPath(xyz, false, 1.5);
  }
  // Kronön pavements along the avenues and streets, cut where something is in the way (checked once with rays)
  {
    const ray = new CANNON.RaycastResult(), A = new CANNON.Vec3(), Bv = new CANNON.Vec3(), opt = { collisionFilterMask: 1, skipBackfaces: true };
    const blocked = (x0, z0, x1, z1, y) => {
      A.set(x0, y + 1.0, z0); Bv.set(x1, y + 1.0, z1); ray.reset();
      if (world.raycastClosest(A, Bv, opt, ray)) return true;
      const gy = G.groundY(x1, z1, y + 1.5);
      return Math.abs(gy - y) > 0.5;
    };
    const line = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 4);
      let run = [];
      const flush = () => { if (run.length >= 7 * 3) pedPath(run, false, 0.6); run = []; };
      for (let k = 0; k <= n; k++) {
        const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n;
        if (k > 0 && blocked(x0 + (x1 - x0) * (k - 1) / n, z0 + (z1 - z0) * (k - 1) / n, x, z, 0.1)) { flush(); continue; }
        if (!run.length && G.groundY(x, z, 1.6) < -0.4) continue;
        run.push(x, Math.max(0.1, G.groundY(x, z, 1.6)) + 0.02, z);
      }
      flush();
    };
    try {
      for (const ax of [-1350, -1190, -1030]) for (const s of [-1, 1]) for (const [z0, z1] of [[-430, -272], [-228, 430]]) line(ax + s * 13.6, z0, ax + s * 13.6, z1);
      for (const z of [-302, -214, 218]) for (const s of [-1, 1]) for (const [x0, x1] of [[-1425, -1364], [-1336, -1204], [-1176, -1044], [-1016, -905]]) line(x0, z + s * 10, x1, z + s * 10);
    } catch (e) { console.warn('traffic: Kronön pavements skipped', e); }
  }
  const pSpawn = [];
  PATHS.forEach((P, pi) => { for (let s = 2; s < P.len - 2; s += 5) { const j = Math.min(P.pts.length / 3 - 1, Math.round(s / P.len * (P.pts.length / 3 - 1))); pSpawn.push(pi, s, P.pts[j * 3], P.pts[j * 3 + 2]); } });

  const SHIRTS = ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#8e44ad', '#ecf0f1', '#2c3e50', '#e67e22', '#d35490', '#16a085', '#7f8c8d', '#a04000', '#1abc9c', '#f5b7b1', '#34495e'];
  const PANTS = ['#1f2a44', '#2b2b2b', '#4a3b2a', '#5d6d7e', '#283747', '#6e2c00', '#1b4f72', '#c9b38f'];
  const WALK = 0, IDLE = 1, WAIT = 2, CROSS = 3;
  const PEDS = [];
  for (let i = 0; i < PED_MAX; i++) {
    PEDS.push({ path: null, s: 0, dir: 1, lat: 0, spd: 1.3, st: WALK, t: 0, run: 0, cr: null, u: 0, seg: 0, x: 0, y: -999, z: 0,
      fx: 1, fz: 0, tfx: 1, tfz: 0, ph: rnd() * 6.3, la: 0, aa: 0, sc: 1, d2: 1e12, thx: 0, thz: 0, idx: i });
    _c.set(SHIRTS[i % SHIRTS.length]).multiplyScalar(0.75 + rnd() * 0.35); pShirt.setXYZ(i, _c.r, _c.g, _c.b);
    _c.set(PANTS[Math.floor(rnd() * PANTS.length)]).multiplyScalar(0.8 + rnd() * 0.3); pPants.setXYZW(i, _c.r, _c.g, _c.b, rnd());
  }
  // ped attributes are indexed by slot so colours stay put; matrices are packed below in visible order
  const pedOrder = new Int32Array(PED_MAX);
  function pedPlace(p, P, s, st) {
    if (p.path) p.path.occ--;
    p.path = P; P.occ++; p.s = s; p.dir = rnd() < 0.5 ? 1 : -1; p.lat = (rnd() * 2 - 1) * P.w; p.spd = 1.05 + rnd() * 0.6;
    p.st = st; p.t = st === IDLE ? 6 + rnd() * 18 : 0; p.run = 0; p.cr = null; p.seg = 0; p.sc = 0.9 + rnd() * 0.18;
    pedPose(p, 0, true);
  }
  function pedRemove(p) { if (p.path) p.path.occ--; p.path = null; p.y = -999; p.cr = null; }
  function trySpawnPed(p, rMin, rMax, cdx, cdz) {
    for (let k = 0; k < 20; k++) {
      const i = Math.floor(rnd() * pSpawn.length / 4) * 4, x = pSpawn[i + 2], z = pSpawn[i + 3];
      const dx = x - ref.x, dz = z - ref.z, d2 = dx * dx + dz * dz;
      let lo = rMin;
      if (cdx !== 0 || cdz !== 0) { const dd = Math.sqrt(d2) || 1; if ((dx * cdx + dz * cdz) / dd < -0.2) lo = Math.min(lo, 25); }
      if (d2 < lo * lo || d2 > rMax * rMax || inFight(x, z, 15)) continue;
      const P = PATHS[pSpawn[i]];
      if (P.occ > Math.max(3, P.len / 12)) continue;
      pedPlace(p, P, pSpawn[i + 1], rnd() < 0.12 ? IDLE : WALK);
      // now and then two friends stop for a chat
      if (rnd() < 0.2) {
        let q = null; for (let n = 0; n < PEDS.length; n++) if (!PEDS[n].path) { q = PEDS[n]; break; }
        if (q) {
          p.st = IDLE; p.t = 8 + rnd() * 20; pedPlace(q, P, p.s, IDLE); q.t = p.t + rnd() * 3; q.s = Math.min(P.len - 0.1, p.s + 0.85);
          q.lat = p.lat; pedPose(p, 0, true); pedPose(q, 0, true);
          p.tfx = q.x - p.x; p.tfz = q.z - p.z; q.tfx = -p.tfx; q.tfz = -p.tfz;
          const l = Math.hypot(p.tfx, p.tfz) || 1; p.fx = p.tfx /= l; p.fz = p.tfz /= l; q.fx = q.tfx /= l; q.fz = q.tfz /= l;
        }
      }
      return true;
    }
    return false;
  }
  function pedPose(p, dt, snap) {
    if (p.cr) {
      const c = p.cr; p.x = c.x0 + (c.x1 - c.x0) * p.u; p.z = c.z0 + (c.z1 - c.z0) * p.u; p.y = c.to.pts[1];
    } else {
      const P = p.path, q = P.pts, c = P.cum, n = c.length;
      let i = p.seg;
      while (i < n - 2 && c[i + 1] < p.s) i++;
      while (i > 0 && c[i] > p.s) i--;
      p.seg = i;
      const j = i * 3, L = c[i + 1] - c[i] || 1, t = clamp((p.s - c[i]) / L, 0, 1);
      const dx = q[j + 3] - q[j], dz = q[j + 5] - q[j + 2], l = Math.hypot(dx, dz) || 1;
      p.x = q[j] + dx * t - dz / l * p.lat; p.z = q[j + 2] + dz * t + dx / l * p.lat; p.y = q[j + 1] + (q[j + 4] - q[j + 1]) * t;
      if (p.st === WALK || p.run) { p.tfx = dx / l * p.dir; p.tfz = dz / l * p.dir; }
    }
    const k = snap ? 1 : Math.min(1, dt * 7);
    let fx = p.fx + (p.tfx - p.fx) * k, fz = p.fz + (p.tfz - p.fz) * k;
    const m = Math.hypot(fx, fz) || 1; p.fx = fx / m; p.fz = fz / m;
  }
  function flee(p, tx, tz, time) {
    p.thx = tx; p.thz = tz; p.run = time; p.spd = 4 + rnd() * 1.2;
    if (p.cr) return;   // finish crossing the street at a run
    if (p.st === WAIT) p.st = WALK;
    p.st = WALK;
    const P = p.path, j = p.seg * 3, q = P.pts;
    const dx = q[j + 3] - q[j], dz = q[j + 5] - q[j + 2];
    p.dir = (dx * (p.x - tx) + dz * (p.z - tz)) >= 0 ? 1 : -1;
  }
  function pedStep(p, dt) {
    const P = p.path;
    if (p.run > 0) {
      p.run -= dt;
      if (p.run <= 0) { const dx = p.x - p.thx, dz = p.z - p.thz; if (dx * dx + dz * dz < 400) p.run = 1; else p.spd = 1.05 + rnd() * 0.6; }
    }
    if (p.cr && p.st === CROSS) {
      const c = p.cr, L = Math.abs(c.x1 - c.x0) + Math.abs(c.z1 - c.z0);
      p.u += p.spd * 1.1 * dt / L;
      if (p.u >= 1) { const T = c.to, s = c.toS; p.cr = null; P.occ--; p.path = T; T.occ++; p.s = s; p.seg = 0; p.dir = rnd() < 0.5 ? 1 : -1; p.st = WALK; }
    } else if (p.st === WALK) {
      const prev = p.s;
      p.s += p.dir * p.spd * dt;
      if (P.loop) {
        if (p.s < 0) p.s += P.len; else if (p.s >= P.len) p.s -= P.len;
        if (P.corners && !p.run) {
          const ci = Math.floor(prev / P.side) & 3, cn = Math.floor(p.s / P.side) & 3;
          if (ci !== cn) {
            const c = p.dir > 0 ? cn : ci, opts = P.corners[c];
            if (opts.length && rnd() < 0.35) { p.cr = opts[Math.floor(rnd() * opts.length)]; p.s = c * P.side; p.st = WAIT; p.t = 0; p.u = 0; }
          }
        }
      } else if (p.s < 0 || p.s > P.len) { p.s = clamp(p.s, 0, P.len); p.dir = -p.dir; }
      if (!p.run && rnd() < dt * 0.012) { p.st = IDLE; p.t = 2 + rnd() * 6; }
    } else if (p.st === IDLE) {
      p.t -= dt; if (p.t <= 0) p.st = WALK;
    }
    if (p.st === WAIT && p.cr) {
      // stand at the kerb until the cars on that street have red
      const c = p.cr; p.t += dt;
      const ph = c.node ? phase(c.node) : 'any';
      if (ph === 'any' || ph === c.ax || p.t > 25 || p.run) { p.st = CROSS; p.u = 0; p.tfx = Math.sign(c.x1 - c.x0); p.tfz = Math.sign(c.z1 - c.z0); }
      else { p.x = c.x0; p.z = c.z0; p.tfx = Math.sign(c.x1 - c.x0); p.tfz = Math.sign(c.z1 - c.z0); }
    }
    if (p.st === WAIT) { pedPose2(p, dt); return; }
    pedPose(p, dt, false);
    // animation: stride with speed, chat gestures when standing
    const moving = p.st === WALK || p.st === CROSS;
    if (moving) { p.ph += dt * p.spd * 5.2; p.la = p.run > 0 ? 0.85 : 0.5; p.aa = p.run > 0 ? 1.0 : 0.45; }
    else { p.ph += dt * 2.2; p.la += (0 - p.la) * Math.min(1, dt * 8); p.aa = p.st === IDLE ? 0.22 : 0.05; }
  }
  function pedPose2(p, dt) {
    const k = Math.min(1, dt * 7); let fx = p.fx + (p.tfx - p.fx) * k, fz = p.fz + (p.tfz - p.fz) * k; const m = Math.hypot(fx, fz) || 1; p.fx = fx / m; p.fz = fz / m;
    p.y = p.cr.to.pts[1]; p.ph += dt * 1.5; p.la *= 0.8; p.aa = 0.04;
  }
  // scatter when the hero lands among them
  G.on('land', d => {
    if (!enabled) return;
    const R = d && d.speed > 20 ? 24 : 14, R2 = R * R, x = pb.position.x, z = pb.position.z;
    for (let i = 0; i < PEDS.length; i++) {
      const p = PEDS[i]; if (!p.path) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz < R2 && Math.abs(p.y - (pb.position.y - PR)) < 6) flee(p, x, z, 3 + rnd() * 2);
    }
  });
  function threats() {
    // fights nearby: run from the crooks (and from the hero dashing past at speed)
    const en = G.combat && G.combat.enemies;
    const vel = pb.velocity, fast = vel.x * vel.x + vel.z * vel.z > 64;
    for (let i = 0; i < PEDS.length; i++) {
      const p = PEDS[i]; if (!p.path || p.d2 > 90 * 90) continue;
      if (fast) { const dx = p.x - pb.position.x, dz = p.z - pb.position.z; if (dx * dx + dz * dz < 9 && Math.abs(p.y - pb.position.y) < 3) { flee(p, pb.position.x, pb.position.z, 2); continue; } }
      if (en && en.length) for (let k = 0; k < en.length; k++) {
        const e = en[k]; if (!e.inUse || !e.body || e.state === 'ko') continue;
        const dx = p.x - e.body.position.x, dz = p.z - e.body.position.z;
        if (dx * dx + dz * dz < 28 * 28) { flee(p, e.body.position.x, e.body.position.z, 3); break; }
      }
      if (p.run <= 0 && inFight(p.x, p.z, 12)) { const es = G.combat.encounters; for (let k = 0; k < es.length; k++) { flee(p, es[k].x, es[k].z, 3); break; } }
    }
  }

  // =====================================================================================================
  // update + render
  // =====================================================================================================
  let enabled = true, frame = 0, spawnT = 0, bodyT = 0, threatT = 0, first = true;
  const counts = { vehicles: 0, pedestrians: 0, visibleVehicles: 0, visiblePeds: 0, bodies: 0, ms: 0, lanes: LANES.length, connectors: CONNS.length, nodes: NODES.length, pedPaths: PATHS.length };
  // vehicles live within 270 m (spawned 130..230 m ahead, from 45 m behind the camera; fog starts at 220 m),
  // so the fleet stays dense where you can see it
  const VEH_FAR = 400, VEH_LIVE = 270, PED_FAR = 230, PED_DRAW = 170;   // pedestrians are a few pixels tall past ~170 m

  function writeMat(arr, o, fx, fy, fz, x, y, z, sc) {
    // columns: local x -> f, local y -> up', local z -> side (f x up)
    let sx = -fz, sz = fx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
    const ux = -sz * fy, uy = sz * fx - sx * fz, uz = sx * fy;
    arr[o] = fx * sc; arr[o + 1] = fy * sc; arr[o + 2] = fz * sc; arr[o + 3] = 0;
    arr[o + 4] = ux * sc; arr[o + 5] = uy * sc; arr[o + 6] = uz * sc; arr[o + 7] = 0;
    arr[o + 8] = sx * sc; arr[o + 9] = 0; arr[o + 10] = sz * sc; arr[o + 11] = 0;
    arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
  }
  const cnt = new Int32Array(TYPES.length);

  function step(dt) {
    if (!enabled) return;
    const playing = G.playing;
    // which vehicle does the player stand on? (contacts were stamped with this frame number during physics)
    if (playing) {
      rider = stamp === frame ? touch : null;
      if (wasRider && !rider && !G.S.grounded) pb.velocity.vadd(launch, pb.velocity);   // jumped or fell off
      wasRider = rider;
    } else rider = null;
    frame++; clock += dt; honkCD -= dt;
    const rp = playing ? pb.position : G.menuCam.position;
    ref.x = rp.x; ref.y = rp.y; ref.z = rp.z;
    let cdx = 0, cdz = 0;
    if (playing) { try { const cd = G.camDir(); const l = Math.hypot(cd.x, cd.z) || 1; cdx = cd.x / l; cdz = cd.z / l; } catch (e) {} }

    // ---- (re)spawning: keep the ring around the player populated
    spawnT -= dt;
    if (spawnT <= 0 || first) {
      spawnT = 0.25;
      let budget = first ? 1000 : 8;
      for (let i = 0; i < VEH.length && budget > 0; i++) {
        const v = VEH[i];
        if (v.path) { const dx = v.x - ref.x, dz = v.z - ref.z; if (dx * dx + dz * dz > VEH_LIVE * VEH_LIVE) vehRemove(v); else continue; }
        budget--; trySpawnVeh(v, first ? 25 : 130, VEH_LIVE - 40, cdx, cdz);
      }
      budget = first ? 1000 : 10;
      for (let i = 0; i < PEDS.length && budget > 0; i++) {
        const p = PEDS[i];
        if (p.path) { const dx = p.x - ref.x, dz = p.z - ref.z; if (dx * dx + dz * dz > PED_FAR * PED_FAR) pedRemove(p); else continue; }
        budget--; trySpawnPed(p, first ? 8 : 50, 200, cdx, cdz);
      }
      first = false;
    }

    // ---- vehicles: near ones every frame, far ones every 4th frame (staggered)
    let nv = 0;
    for (let i = 0; i < VEH.length; i++) {
      const v = VEH[i]; if (!v.path) continue;
      nv++;
      const dx = v.x - ref.x, dz = v.z - ref.z; v.d2 = dx * dx + dz * dz;
      v.acc += dt;
      if (v.d2 < 160 * 160 || ((i + frame) & 3) === 0) { vehStep(v, Math.min(v.acc, 0.2)); v.acc = 0; }
    }
    bodyT -= dt;
    if (bodyT <= 0) { bodyT = 0.2; assignBodies(); }
    let nb = 0;
    for (let t = 0; t < pools.length; t++) for (let k = 0; k < pools[t].length; k++) {
      const e = pools[t][k];
      if (!e.v) continue;
      if (!e.v.path) { parkBody(e, t * 4 + k); continue; }
      moveBody(e.b, e.v, dt, false); nb++;
    }

    // ---- pedestrians
    threatT -= dt;
    if (threatT <= 0) { threatT = 0.3; threats(); }
    let np = 0;
    for (let i = 0; i < PEDS.length; i++) {
      const p = PEDS[i]; if (!p.path) continue;
      np++;
      const dx = p.x - ref.x, dz = p.z - ref.z; p.d2 = dx * dx + dz * dz;
      if (p.d2 < 90 * 90 || ((i + frame) % 3) === 0) pedStep(p, p.d2 < 90 * 90 ? dt : Math.min(dt * 3, 0.15));
    }
    render();
    counts.vehicles = nv; counts.pedestrians = np; counts.bodies = nb;
  }

  function render() {
    cnt.fill(0);
    let ng = 0, vis = 0;
    const ga = glowMesh.instanceMatrix.array;
    for (let i = 0; i < VEH.length; i++) {
      const v = VEH[i]; if (!v.path || v.d2 > VEH_FAR * VEH_FAR) continue;
      const T = v.T, k = cnt[v.t]++;
      writeMat(T.mesh.instanceMatrix.array, k * 16, v.fx, v.fy, v.fz, v.x, v.y, v.z, 1);
      const pa = T.paint.array; pa[k * 4] = v.cr; pa[k * 4 + 1] = v.cg; pa[k * 4 + 2] = v.cb; pa[k * 4 + 3] = v.brake;
      vis++;
      if (ng < GLOW_MAX && v.d2 < 130 * 130) writeMat(ga, (ng++) * 16, v.fx, v.fy, v.fz, v.x + v.fx * v.half, v.y + v.fy * v.half, v.z + v.fz * v.half, 1);
    }
    for (let t = 0; t < TYPES.length; t++) {
      const T = TYPES[t]; T.mesh.count = cnt[t];
      if (cnt[t]) { T.mesh.instanceMatrix.needsUpdate = true; T.paint.needsUpdate = true; }
    }
    glowMesh.count = ng; if (ng) glowMesh.instanceMatrix.needsUpdate = true;
    // pedestrians: matrices packed in visible order, colours re-packed alongside
    let n = 0;
    const pa = pedMesh.instanceMatrix.array, sh = pShirt.array, pn = pPants.array, wk = pWalk.array;
    for (let i = 0; i < PEDS.length; i++) {
      const p = PEDS[i]; if (!p.path || p.d2 > PED_DRAW * PED_DRAW) continue;
      writeMat(pa, n * 16, p.fx, 0, p.fz, p.x, p.y, p.z, p.sc);
      wk[n * 3] = p.ph; wk[n * 3 + 1] = p.la; wk[n * 3 + 2] = p.aa;
      if (pedOrder[n] !== i) { pedOrder[n] = i; const c = pedCols[i]; sh[n * 3] = c[0]; sh[n * 3 + 1] = c[1]; sh[n * 3 + 2] = c[2]; pn[n * 4] = c[3]; pn[n * 4 + 1] = c[4]; pn[n * 4 + 2] = c[5]; pn[n * 4 + 3] = c[6]; pShirt.needsUpdate = pPants.needsUpdate = true; }
      n++;
    }
    pedMesh.count = n;
    if (n) { pedMesh.instanceMatrix.needsUpdate = true; pWalk.needsUpdate = true; }
    counts.visibleVehicles = vis; counts.visiblePeds = n;
  }
  // per-ped colours, kept by ped (the buffers above are repacked when the visible order changes)
  const pedCols = PEDS.map((p, i) => [pShirt.array[i * 3], pShirt.array[i * 3 + 1], pShirt.array[i * 3 + 2], pPants.array[i * 4], pPants.array[i * 4 + 1], pPants.array[i * 4 + 2], pPants.array[i * 4 + 3]]);
  pedOrder.fill(-1);

  function setEnabled(on) {
    enabled = !!on;
    if (!enabled) {
      for (const T of TYPES) T.mesh.count = 0;
      glowMesh.count = 0; pedMesh.count = 0;
      pools.forEach((pool, t) => pool.forEach((e, k) => parkBody(e, t * 4 + k)));
      for (const v of VEH) vehRemove(v);
      for (const p of PEDS) pedRemove(p);
      rider = wasRider = touch = null;
    } else first = true;
  }

  const timed = dt => { const t0 = performance.now(); step(dt); counts.ms += (performance.now() - t0 - counts.ms) * 0.05; };
  G.onUpdate(timed);
  G.onFrame(dt => { if (!G.playing) timed(dt); });

  // ---- dev check (#debug-trafficcheck): rays along every lane find anything solid in the vehicles' way
  function check() {
    const ray = new CANNON.RaycastResult(), A = new CANNON.Vec3(), Bv = new CANNON.Vec3(), opt = { collisionFilterMask: 1, skipBackfaces: true }, bad = [];
    for (const P of [...LANES, ...CONNS]) {
      const q = P.pts, n = q.length / 3;
      seg: for (let i = 0; i + 1 < n; i++) {
        const dx = q[i * 3 + 3] - q[i * 3], dz = q[i * 3 + 5] - q[i * 3 + 2], l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l;
        for (const h of [0.6, 2.6]) for (const o of [-0.9, 0, 0.9]) {
          A.set(q[i * 3] + sx * o, q[i * 3 + 1] + h, q[i * 3 + 2] + sz * o); Bv.set(q[i * 3 + 3] + sx * o, q[i * 3 + 4] + h, q[i * 3 + 5] + sz * o); ray.reset();
          if (world.raycastClosest(A, Bv, opt, ray)) { bad.push([Math.round(ray.hitPointWorld.x), Math.round(ray.hitPointWorld.y), Math.round(ray.hitPointWorld.z), P.isConn ? 'conn' : 'lane']); break seg; }
        }
      }
    }
    return bad;
  }
  if (DEBUG) console.log('traffic check: blocked', check());

  G.traffic = {
    setEnabled, get enabled() { return enabled; }, counts,
    check, _veh: VEH, _peds: PEDS, _lanes: LANES, _nodes: NODES
  };
}
