/**
 * Fjällracet – genvägar: smalare alternativa vägar som lämnar huvudbanan genom en öppning i räcket
 * och ansluter längre fram. Varje genväg är ett öppet stråk med samma frågegränssnitt som Track
 * (project, wallAt, frameAt, rampAt, limit, half, grip) så att bilfysiken kan köra på den direkt.
 * Genvägens framsteg mappas till huvudbanans s (mapS) så att varv, kontrollpunkter och placering fungerar.
 * Allt är deterministiskt (samma genvägar för alla spelare online).
 */
import * as THREE from 'three';
import * as TX from './textures.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth01 = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const wrapAng = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** Utseende per tema: vägbeläggning, kant, greppfaktor och skyltens text. */
function styleFor(th) {
  if (th.road === 'ice') return { road: 'ice', edge: 'snow', grip: 1, half: 4.4, sign: 'GENVÄG' };
  if (th.road === 'snow' || th.shoulder === 'snow') return { road: 'snow', edge: 'snow', grip: 0.86, half: 3.9, sign: 'GENVÄG' };
  if (th.barrier === 'neon' || th.barrier === 'concrete') return { road: th.road === 'neo' ? 'neo' : 'wet', edge: 'concrete', grip: 0.95, half: 3.7, sign: 'GENVÄG' };
  return { road: 'gravel', edge: th.barrier === 'bank' ? 'bank' : 'wood', grip: 0.86, half: 3.7, sign: 'GENVÄG' };
}

export class Shortcut {
  constructor(tr, pts, info, st, id) {
    this.main = tr; this.id = id; this.theme = tr.theme; this.st = st;
    this.side = info.side; this.a = info.sa; this.b = info.sb;
    this.half = st.half; this.shoulder = 0.9; this.limit = st.half + 0.9; this.gx = 9;
    this.grip = tr.grip * st.grip;
    const N = this.N = pts.length;
    this.ds = info.ds; this.L = (N - 1) * this.ds;
    const P = this.P = new Float32Array(N * 3);
    pts.forEach((p, i) => { P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2]; });
    this.mapSArr = info.mapS; this.k1 = info.k1; this.k2 = info.k2;
    this.tunnel = new Uint8Array(N); this.bridge = new Uint8Array(N);
    // ramar (dosering ärvs från huvudbanan vid in- och utfarten så att ytorna sammanfaller)
    const T = this.T = new Float32Array(N * 3), R = this.R = new Float32Array(N * 3), Nm = this.Nm = new Float32Array(N * 3);
    const v = new THREE.Vector3(), r0 = new THREE.Vector3(), n0 = new THREE.Vector3(), rr = new THREE.Vector3(), nn = new THREE.Vector3();
    const th = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3;
      v.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]).normalize();
      T[i * 3] = v.x; T[i * 3 + 1] = v.y; T[i * 3 + 2] = v.z; th[i] = Math.atan2(v.x, v.z);
      r0.crossVectors(v, UP).normalize(); n0.crossVectors(r0, v).normalize();
      const bk = info.bank[i], cb = Math.cos(bk), sb = Math.sin(bk);
      rr.copy(r0).multiplyScalar(cb).addScaledVector(n0, -sb).normalize();
      nn.crossVectors(rr, v).normalize();
      R[i * 3] = rr.x; R[i * 3 + 1] = rr.y; R[i * 3 + 2] = rr.z;
      Nm[i * 3] = nn.x; Nm[i * 3 + 1] = nn.y; Nm[i * 3 + 2] = nn.z;
    }
    const k = this.k = new Float32Array(N), kv = this.kv = new Float32Array(N);
    for (let i = 1; i < N - 1; i++) {
      k[i] = wrapAng(th[i + 1] - th[i - 1]) / (2 * this.ds);
      kv[i] = ((P[(i + 1) * 3 + 1] - P[i * 3 + 1]) - (P[i * 3 + 1] - P[(i - 1) * 3 + 1])) / (this.ds * this.ds);
    }
    // väggar: mot huvudbanan öppet där stråken går ihop, annars kant på båda sidor
    this.wallL = new Uint8Array(N); this.wallR = new Uint8Array(N);
    const near = info.near, far = info.far; // near/far: kant inom huvudbanans räckeslinje
    for (let i = 0; i < N; i++) {
      const nearSide = -this.side; // sidan som vetter mot huvudbanan
      const wNear = !near[i], wFar = !far[i];
      if (nearSide < 0) { this.wallL[i] = wNear; this.wallR[i] = wFar; } else { this.wallR[i] = wNear; this.wallL[i] = wFar; }
    }
    // AI: målfart längs genvägen
    const V = this.lineV = new Float32Array(N);
    const gRef = 13 * this.grip;
    for (let i = 0; i < N; i++) {
      let km = 0; for (let j = Math.max(0, i - 3); j <= Math.min(N - 1, i + 3); j++) km = Math.max(km, Math.abs(k[j]));
      V[i] = Math.min(Math.sqrt(gRef / Math.max(km, 1e-4)), 60);
    }
    this.ramps = info.ramps || [];
    for (const r of this.ramps) { const i0 = Math.floor(r.s0 / this.ds); for (let i = Math.max(0, i0 - 12); i < i0; i++) V[i] = Math.min(V[i], 30); }
    const dec = 11 * Math.min(1, this.grip * 1.2);
    for (let i = N - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] * V[i + 1] + 2 * dec * this.ds));
    // index för minikarta/AI
    this.mid = Math.floor(N / 2);
  }

  /* ---------- frågor (samma gränssnitt som Track) ---------- */
  wallAt(i, side) { return side < 0 ? !!this.wallL[i] : !!this.wallR[i]; }
  project(pos, hint, out) {
    const P = this.P, N = this.N;
    let best = 0, bestD = Infinity, bestT = 0;
    let i0 = 0, i1 = N - 2;
    if (hint != null && hint >= 0) { i0 = Math.max(0, hint - 6); i1 = Math.min(N - 2, hint + 10); }
    for (let i = i0; i <= i1; i++) {
      const a = i * 3, b = a + 3;
      const sx = P[b] - P[a], sy = P[b + 1] - P[a + 1], sz = P[b + 2] - P[a + 2];
      const px = pos.x - P[a], py = pos.y - P[a + 1], pz = pos.z - P[a + 2];
      const sl = sx * sx + sy * sy + sz * sz;
      let t = (px * sx + py * sy + pz * sz) / sl; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - sx * t, dy = py - sy * t, dz = pz - sz * t;
      const d2 = dx * dx + dy * dy * 2.5 + dz * dz;
      if (d2 < bestD) { bestD = d2; best = i; bestT = t; }
    }
    return this._fill(best, bestT, pos, out);
  }
  _fill(i, t, pos, out) {
    const a = i * 3, b = a + 3, P = this.P, T = this.T, R = this.R, Nm = this.Nm;
    out.i = i; out.t = t; out.s = (i + t) * this.ds;
    out.c.set(P[a] + (P[b] - P[a]) * t, P[a + 1] + (P[b + 1] - P[a + 1]) * t, P[a + 2] + (P[b + 2] - P[a + 2]) * t);
    out.T.set(T[a] + (T[b] - T[a]) * t, T[a + 1] + (T[b + 1] - T[a + 1]) * t, T[a + 2] + (T[b + 2] - T[a + 2]) * t).normalize();
    out.R.set(R[a] + (R[b] - R[a]) * t, R[a + 1] + (R[b + 1] - R[a + 1]) * t, R[a + 2] + (R[b + 2] - R[a + 2]) * t).normalize();
    out.N.set(Nm[a] + (Nm[b] - Nm[a]) * t, Nm[a + 1] + (Nm[b + 1] - Nm[a + 1]) * t, Nm[a + 2] + (Nm[b + 2] - Nm[a + 2]) * t).normalize();
    if (pos) {
      const px = pos.x - out.c.x, py = pos.y - out.c.y, pz = pos.z - out.c.z;
      out.d = px * out.R.x + py * out.R.y + pz * out.R.z;
      out.h = px * out.N.x + py * out.N.y + pz * out.N.z;
    } else { out.d = 0; out.h = 0; }
    out.kv = this.kv[i];
    return out;
  }
  frameAt(s, out) {
    const f = clamp(s / this.ds, 0, this.N - 1.0001), i = Math.min(this.N - 2, Math.floor(f));
    return this._fill(i, f - i, null, out);
  }
  rampAt(s, d) {
    const rs = this.ramps; if (!rs.length) return null;
    for (let k = 0; k < rs.length; k++) {
      const r = rs[k], u = (s - r.s0) / r.len;
      if (u < 0 || u > 1 || Math.abs(d - r.d0) > r.w / 2) continue;
      const q = this._rq || (this._rq = {});
      q.r = r; q.u = u; q.h = r.h * (0.3 * u + 0.7 * u * u); q.slope = r.h * (0.3 + 1.4 * u) / r.len;
      return q;
    }
    return null;
  }
  /** Huvudbanans s för en punkt på genvägen (index + bråkdel). */
  mapS(i, t) { const m = this.mapSArr; const j = Math.min(this.N - 1, i + 1); return m[i] + (m[j] - m[i]) * t; }
  /** Genvägens index närmast huvudbanans s (för in-/utfart). */
  hintFor(s) {
    const m = this.mapSArr; let best = 0, bd = Infinity;
    for (let i = 0; i < this.N; i += 2) { const d = Math.abs(m[i] - s); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  /** Ligger huvudbanans s i in- eller utfartszonen? */
  inZone(s) { return (s > this.zA0 && s < this.zA1) || (s > this.zB0 && s < this.zB1); }
  /** Skriver huvudbanans framstegsram (main-ramen) utifrån genvägsramen. */
  syncMain(bp, tp) {
    const tr = this.main, s = this.mapS(bp.i, bp.t);
    tp.s = s; const f = s / tr.ds; tp.i = ((Math.floor(f) % tr.N) + tr.N) % tr.N; tp.t = f - Math.floor(f);
    tp.c.copy(bp.c); tp.T.copy(bp.T); tp.R.copy(bp.R); tp.N.copy(bp.N); tp.d = bp.d; tp.h = bp.h; tp.kv = bp.kv;
  }
  /** Avstånd (xz) från punkt till genvägens mittlinje – grovt, för landskapet. */
  dist(x, z) {
    const bb = this.bb; if (x < bb[0] || x > bb[1] || z < bb[2] || z > bb[3]) return 1e9;
    const P = this.P; let best = 1e9;
    for (let i = 0; i < this.N; i++) { const dx = x - P[i * 3], dz = z - P[i * 3 + 2], d = dx * dx + dz * dz; if (d < best) best = d; }
    return Math.sqrt(best);
  }

  /* ---------- mesh ---------- */
  build(group, mat, ribbon, buildRamps) {
    const st = this.st, th = this.theme, h = this.half, lim = this.limit, N = this.N;
    const all = []; for (let i = 0; i < N; i++) all.push(i);
    const PO = (f) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
    let rm;
    if (st.road === 'ice') rm = new THREE.MeshStandardMaterial(Object.assign({ map: TX.groundTex('ice'), color: 0xcfe4ff, roughness: 0.22, metalness: 0.12 }, PO(-3)));
    else if (st.road === 'snow') rm = new THREE.MeshStandardMaterial(Object.assign({ map: TX.snowRoadTex(), color: 0xf4f8ff, roughness: 0.75 }, PO(-3)));
    else if (st.road === 'neo' || st.road === 'wet') rm = new THREE.MeshStandardMaterial(Object.assign({ map: TX.asphaltTex(st.road), roughnessMap: TX.puddleTex(), color: 0x9a9aa6, roughness: 0.6, metalness: 0.2 }, PO(-3)));
    else rm = new THREE.MeshStandardMaterial(Object.assign({ map: TX.gravelRoadTex(), color: 0xe8d8bc, roughness: 1 }, PO(-3)));
    mat(rm);
    const road = new THREE.Mesh(ribbon(this, all, [{ d: -h, h: 0.02, u: 0 }, { d: 0, h: 0.03, u: 0.5 }, { d: h, h: 0.02, u: 1 }], st.road === 'ice' ? 10 : 12), rm);
    road.receiveShadow = true; road.name = 'shortcut'; group.add(road);
    const shMat = mat(new THREE.MeshStandardMaterial(Object.assign({ map: TX.groundTex(th.shoulder), roughness: 0.95 }, PO(-2))));
    for (const sd of [-1, 1]) {
      const cols = sd > 0 ? [{ d: h, h: 0.02, u: 0 }, { d: lim + 1.8, h: -0.12, u: 0.6 }] : [{ d: -lim - 1.8, h: -0.12, u: 0.6 }, { d: -h, h: 0.02, u: 0 }];
      const m = new THREE.Mesh(ribbon(this, all, cols, 4), shMat); m.receiveShadow = true; group.add(m);
    }
    // kanter
    const woodMat = mat(new THREE.MeshStandardMaterial({ map: TX.woodTex(), roughness: 0.9 }));
    const concMat = mat(new THREE.MeshStandardMaterial({ map: TX.concreteTex(), roughness: 0.85 }));
    const snowMat = mat(new THREE.MeshStandardMaterial({ map: TX.groundTex('snow'), roughness: 0.9 }));
    const bankMat = mat(new THREE.MeshStandardMaterial({ map: TX.groundTex(th.shoulder === 'moss' ? 'moss' : 'gravel'), color: th.bankColor || 0x8a7a60, roughness: 1 }));
    const glow = th.edgeGlow ? mat(new THREE.MeshBasicMaterial({ color: new THREE.Color(...th.edgeGlow).multiplyScalar(1.4) })) : null;
    const prof = (idx, sd, p, vs, m) => {
      let cols = []; let u = 0;
      p.forEach((q, k) => { if (k > 0) u += Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]); cols.push({ d: sd * (lim + q[0]), h: q[1], u: u / 2 }); });
      if (sd < 0) cols = cols.reverse();
      const mm = new THREE.Mesh(ribbon(this, idx, cols, vs), m); mm.castShadow = true; mm.receiveShadow = true; group.add(mm);
    };
    for (const sd of [-1, 1]) {
      const w = sd < 0 ? this.wallL : this.wallR;
      let cur = null; const runs = [];
      for (let i = 0; i < N; i++) { if (w[i]) { if (!cur) runs.push(cur = []); cur.push(i); } else cur = null; }
      for (const r of runs) {
        if (r.length < 2) continue;
        if (st.edge === 'wood') { for (const y of [0.35, 0.78]) prof(r, sd, [[0, y], [0, y + 0.18], [0.09, y + 0.18], [0.09, y]], 3, woodMat); }
        else if (st.edge === 'concrete') { prof(r, sd, [[0, -0.05], [0, 0.3], [0.16, 0.85], [0.42, 0.85], [0.46, -0.05]], 6, concMat); if (glow) prof(r, sd, [[0.18, 0.85], [0.18, 0.9], [0.4, 0.9], [0.4, 0.85]], 4, glow); }
        else if (st.edge === 'snow') prof(r, sd, [[-0.3, -0.05], [0.2, 0.6], [0.8, 1.05], [1.6, 1.1], [2.6, 0.6], [3.4, -0.2]], 6, snowMat);
        else prof(r, sd, [[-0.4, -0.08], [0.1, 0.4], [0.7, 0.85], [1.5, 0.95], [2.4, 0.6], [3.2, -0.2]], 5, bankMat);
      }
      // stolpar till trästaketet
      if (st.edge === 'wood') {
        const list = []; for (const r of runs) for (let k = 0; k < r.length; k += 2) list.push(r[k]);
        if (list.length) {
          const g = new THREE.BoxGeometry(0.14, 1.15, 0.14); g.translate(0, 0.5, 0);
          const im = new THREE.InstancedMesh(g, woodMat, list.length); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), basis = new THREE.Matrix4(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
          list.forEach((i, n) => {
            const R = this.R, P = this.P, T = this.T, d = sd * (lim + 0.05);
            p.set(P[i * 3] + R[i * 3] * d, P[i * 3 + 1] + R[i * 3 + 1] * d - 0.05, P[i * 3 + 2] + R[i * 3 + 2] * d);
            basis.makeBasis(new THREE.Vector3(R[i * 3], 0, R[i * 3 + 2]).normalize(), UP, new THREE.Vector3(T[i * 3], 0, T[i * 3 + 2]).normalize());
            q.setFromRotationMatrix(basis); m4.compose(p, q, one); im.setMatrixAt(n, m4);
          });
          im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); mat(im);
        }
      }
    }
    if (this.ramps.length) buildRamps(this, group, mat);
    this._buildSign(group, mat);
  }
  /** Liten skylt "GENVÄG" med pil på huvudbanans kant strax före infarten. */
  _buildSign(group, mat) {
    const tr = this.main, c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    const city = this.st.edge === 'concrete';
    g.fillStyle = city ? '#15182a' : '#6b4524'; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = city ? '#39d5ff' : '#f2d7a0'; g.lineWidth = 8; g.strokeRect(6, 6, 244, 116);
    g.fillStyle = city ? '#39d5ff' : '#ffe9b8'; g.font = 'bold 46px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(this.st.sign, 128, 46);
    // pil åt det håll genvägen viker av (skylten ses framifrån: höger sida = +side)
    const dir = this.side;
    g.beginPath(); g.moveTo(128 + dir * 70, 96); g.lineTo(128 + dir * 40, 78); g.lineTo(128 + dir * 40, 88); g.lineTo(128 - dir * 70, 88); g.lineTo(128 - dir * 70, 104); g.lineTo(128 + dir * 40, 104); g.lineTo(128 + dir * 40, 114); g.closePath(); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = mat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: tr.theme.night ? 0.7 : 0.08 }));
    mat(tex);
    const postM = mat(new THREE.MeshStandardMaterial({ color: city ? 0x30333d : 0x5a3c22, roughness: 0.8 }));
    const f = tr.constructor.makeFrame();
    tr.frameAt(this.a - 38, f);
    const d = this.side * (tr.limit + 1.4);
    const p = f.c.clone().addScaledVector(f.R, d);
    const sg = new THREE.Group();
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), m); board.position.y = 1.9;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), postM); post.position.y = 0.75;
    board.castShadow = post.castShadow = true;
    sg.add(board, post); sg.position.copy(p);
    sg.rotation.y = Math.atan2(-f.T.x, -f.T.z); // vänd mot föraren
    group.add(sg);
  }
}

/**
 * Letar upp genvägar på banan: par av punkter (a, b) där huvudbanan gör en lång omväg medan
 * en mjuk kurva (Hermite) mellan dem är mycket kortare och inte kommer nära banan någon annanstans.
 */
export function findShortcuts(tr) {
  const want = tr.def.shortcuts | 0; if (!want) return [];
  const st = styleFor(tr.theme);
  const N = tr.N, ds = tr.ds, P = tr.P, T = tr.T, R = tr.R, L = tr.L;
  const bh = st.half, blim = bh + 0.9;
  const step = Math.max(1, Math.round(6 / ds));
  const bad = (i) => tr.tunnel[i] || tr.bridge[i] || tr.openL[i] || tr.openR[i];
  const badNear = (i, m) => { for (let k = -Math.round(m / ds); k <= Math.round(m / ds); k++) if (bad(((i + k) % N + N) % N)) return true; return false; };
  const out = [], f = tr.constructor.makeFrame(), tmp = new THREE.Vector3();
  // korta omvägar först; hittas inget, tillåt längre
  for (const maxArc of [620, 850, 1100]) {
    const cands = [];
    for (let ia = Math.round(150 / ds); ia < N - Math.round(260 / ds); ia += step) {
      if (badNear(ia, 70)) continue;
      const tax = T[ia * 3], taz = T[ia * 3 + 2], tal = Math.hypot(tax, taz);
      for (let ib = ia + Math.round(200 / ds); ib < Math.min(N - Math.round(70 / ds), ia + Math.round(maxArc / ds)); ib += step) {
        const arc = (ib - ia) * ds;
        const cx = P[ib * 3] - P[ia * 3], cz = P[ib * 3 + 2] - P[ia * 3 + 2], cl = Math.hypot(cx, cz);
        if (cl < 70 || cl > arc * 0.7) continue;
        const tbx = T[ib * 3], tbz = T[ib * 3 + 2], tbl = Math.hypot(tbx, tbz);
        const ca = (tax * cx + taz * cz) / (tal * cl), cb = (tbx * cx + tbz * cz) / (tbl * cl);
        if (ca < 0.4 || cb < 0.4) continue;
        cands.push({ ia, ib, arc, cl, score: Math.min(arc - cl, 320) - Math.max(0, arc - 620) * 0.3 });
      }
    }
    cands.sort((p, q) => q.score - p.score);
    let tries = 0;
    for (const c of cands) {
      if (out.length >= want || tries > 1500) break;
      if (out.some(o => !(c.ib * ds + 120 < o.a || c.ia * ds - 120 > o.b))) continue;
      tries++;
      const sc = build(tr, c, st, f, tmp, out.length);
      if (sc) out.push(sc);
    }
    if (out.length >= want) break;
  }
  return out;
}

export const DBG = {};
const rej = (w) => { DBG[w] = (DBG[w] || 0) + 1; return null; };
function build(tr, c, st, f, tmp, id) {
  const N = tr.N, ds = tr.ds, P = tr.P, T = tr.T, R = tr.R;
  const bh = st.half, blim = bh + 0.9;
  const ia = c.ia, ib = c.ib;
  // sida: åt vilket håll ligger kordan?
  const cx = P[ib * 3] - P[ia * 3], cz = P[ib * 3 + 2] - P[ia * 3 + 2];
  const latA = cx * R[ia * 3] + cz * R[ia * 3 + 2];
  const side = latA >= 0 ? 1 : -1;
  const d0 = side * (tr.half - bh - 0.3);
  const ax = P[ia * 3] + R[ia * 3] * d0, az = P[ia * 3 + 2] + R[ia * 3 + 2] * d0;
  const bx = P[ib * 3] + R[ib * 3] * d0, bz = P[ib * 3 + 2] + R[ib * 3 + 2] * d0;
  const cl = Math.hypot(bx - ax, bz - az), m = cl * 1.05;
  const tA = [T[ia * 3], T[ia * 3 + 2]], tB = [T[ib * 3], T[ib * 3 + 2]];
  const nA = Math.hypot(tA[0], tA[1]), nB = Math.hypot(tB[0], tB[1]);
  tA[0] /= nA; tA[1] /= nA; tB[0] /= nB; tB[1] /= nB;
  // Hermite tätt samplad → omsamplad efter båglängd
  const raw = []; const M = 600;
  for (let k = 0; k <= M; k++) {
    const t = k / M, t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    raw.push([h00 * ax + h10 * m * tA[0] + h01 * bx + h11 * m * tB[0], h00 * az + h10 * m * tA[1] + h01 * bz + h11 * m * tB[1]]);
  }
  const cum = [0]; for (let k = 1; k <= M; k++) cum.push(cum[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]));
  const len = cum[M];
  const save = c.arc - len;
  if (save < Math.max(120, c.arc * 0.2) || save > Math.min(340, tr.L * 0.16)) return rej('len');
  const n = Math.max(20, Math.round(len / 2)), sds = len / n;
  const xz = []; let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = k * sds; while (j < M - 1 && cum[j + 1] < s) j++;
    const u = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    xz.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * u, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * u]);
  }
  const NB = xz.length;
  // krökning: minsta radie
  for (let k = 2; k < NB - 2; k++) {
    const h1 = Math.atan2(xz[k][0] - xz[k - 2][0], xz[k][1] - xz[k - 2][1]), h2 = Math.atan2(xz[k + 2][0] - xz[k][0], xz[k + 2][1] - xz[k][1]);
    if (Math.abs(wrapAng(h2 - h1)) / (2 * sds) > 1 / 32) return rej('curv');
  }
  // projektion mot huvudbanan från båda ändar (följer banan med hint)
  const sp = new Float32Array(NB).fill(NaN), dp = new Float32Array(NB).fill(NaN), hy = new Float32Array(NB), bk = new Float32Array(NB);
  const zoneMax = tr.limit + blim + 9;
  let k1 = -1, k2 = NB;
  let hint = ia;
  for (let k = 0; k < NB; k++) {
    tmp.set(xz[k][0], P[hint * 3 + 1], xz[k][1]);
    tr.project(tmp, hint, f); hint = f.i;
    if (Math.abs(f.d) > zoneMax || f.i > ib) { k1 = k; break; }
    sp[k] = f.s; dp[k] = f.d * side; hy[k] = f.c.y + f.R.y * f.d; bk[k] = tr.bank[f.i];
  }
  hint = ib;
  for (let k = NB - 1; k >= 0; k--) {
    tmp.set(xz[k][0], P[hint * 3 + 1], xz[k][1]);
    tr.project(tmp, hint, f); hint = f.i;
    if (Math.abs(f.d) > zoneMax || f.i < ia) { k2 = k; break; }
    sp[k] = f.s; dp[k] = f.d * side; hy[k] = f.c.y + f.R.y * f.d; bk[k] = tr.bank[f.i];
  }
  if (k1 < 3 || k2 > NB - 4 || k2 - k1 < 15) return rej('zone');
  // ingen annan del av banan får komma nära (korsningar, broar osv.)
  const okA0 = ia - Math.round(40 / ds), okA1 = ia + Math.round((k1 * sds + 60) / ds);
  const okB0 = ib - Math.round(((NB - k2) * sds + 60) / ds), okB1 = ib + Math.round(40 / ds);
  const clear2 = (tr.limit + blim + 10) ** 2;
  for (let k = 0; k < NB; k += 2) {
    const x = xz[k][0], z = xz[k][1];
    for (let i = 0; i < N; i += 2) {
      if ((i >= okA0 && i <= okA1 && k < NB / 2) || (i >= okB0 && i <= okB1 && k > NB / 2)) continue;
      const dx = P[i * 3] - x, dz = P[i * 3 + 2] - z;
      if (dx * dx + dz * dz < clear2) return rej('clear');
    }
  }
  // ramper på huvudbanan i in-/utfarten → inte här
  const zA0 = sp[0] - 10, zA1 = sp[k1 - 1] + 10, zB0 = sp[k2 + 1] - 10, zB1 = sp[NB - 1] + 10;
  for (const r of tr.ramps || []) if ((r.s0 + r.len > zA0 - 40 && r.s0 < zA1 + 20) || (r.s0 + r.len > zB0 - 40 && r.s0 < zB1 + 20)) return rej('ramp');
  // höjdprofil: exakt huvudbanans plan vid ändarna, mjuk övergång i mitten
  const Y = new Float32Array(NB), wN = new Float32Array(NB);
  const yA = hy[k1 - 1], yB = hy[k2 + 1], uA = (k1 - 1) * sds, uB = (k2 + 1) * sds;
  for (let k = 0; k < NB; k++) {
    const u = k * sds;
    const lin = yA + (yB - yA) * clamp((u - uA) / (uB - uA), 0, 1);
    if (k < k1) { Y[k] = hy[k]; }
    else if (k > k2) { Y[k] = hy[k]; }
    else Y[k] = lin;
    // vikt för huvudbanans dosering
    const e = k < k1 || k > k2 ? Math.abs(dp[k]) : 99;
    wN[k] = 1 - smooth01((e - tr.half) / (blim * 2 + 6));
  }
  // jämna ut övergången (inte där stråken delar yta med huvudbanan)
  for (let p = 0; p < 6; p++) {
    const Y2 = Y.slice();
    for (let k = 1; k < NB - 1; k++) { const lock = wN[k] > 0.6 ? 1 : 0; if (!lock) Y2[k] = (Y[k - 1] + Y[k] * 2 + Y[k + 1]) / 4; }
    Y.set(Y2);
  }
  for (let k = 1; k < NB; k++) if (Math.abs(Y[k] - Y[k - 1]) / sds > 0.15) return rej('slope');
  const bank = new Float32Array(NB); for (let k = 0; k < NB; k++) bank[k] = (bk[k] || 0) * wN[k];
  // framsteg: huvudbanans s vid ändarna, linjärt i mitten
  const mapS = new Float32Array(NB);
  for (let k = 0; k < NB; k++) {
    if (k < k1 || k > k2) mapS[k] = sp[k];
    else mapS[k] = sp[k1 - 1] + (sp[k2 + 1] - sp[k1 - 1]) * (k - (k1 - 1)) / ((k2 + 1) - (k1 - 1));
  }
  for (let k = 1; k < NB; k++) if (mapS[k] < mapS[k - 1]) mapS[k] = mapS[k - 1];
  // kanter inom huvudbanans räckeslinje → öppet (där stråken går ihop)
  const near = new Uint8Array(NB), far = new Uint8Array(NB);
  for (let k = 0; k < NB; k++) {
    if (k >= k1 && k <= k2) continue;
    const e = dp[k];
    near[k] = e - blim < tr.limit + 1.2 ? 1 : 0;
    far[k] = e + blim < tr.limit + 0.3 ? 1 : 0;
  }
  const pts = xz.map((p, k) => [p[0], Y[k], p[1]]);
  // ett litet hopp mitt på genvägen om den är rak nog
  const ramps = [];
  const kMid = Math.floor((k1 + k2) / 2), need = Math.round(60 / sds);
  if (k2 - k1 > need * 2 + 10 && st.edge !== 'concrete') {
    let straight = true;
    for (let k = kMid - 8; k <= kMid + need && k < NB - 2; k++) {
      const h1 = Math.atan2(xz[k][0] - xz[k - 2][0], xz[k][1] - xz[k - 2][1]), h2 = Math.atan2(xz[k + 2][0] - xz[k][0], xz[k + 2][1] - xz[k][1]);
      if (Math.abs(wrapAng(h2 - h1)) / (2 * sds) > 1 / 140) { straight = false; break; }
    }
    if (straight) ramps.push({ s0: kMid * sds, len: 11, h: 1.3, w: bh * 2 - 0.3, d0: 0 });
  }
  const sc = new Shortcut(tr, pts, { side, sa: sp[0], sb: sp[NB - 1], ds: sds, mapS, k1, k2, bank, near, far, ramps }, st, id);
  sc.zA0 = zA0; sc.zA1 = zA1; sc.zB0 = zB0; sc.zB1 = zB1;
  sc.saving = c.arc - len; sc.arc = c.arc;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of xz) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const pad = 60; sc.bb = [x0 - pad, x1 + pad, z0 - pad, z1 + pad];
  // öppning i huvudbanans räcke där genvägen korsar räckeslinjen
  const gap = side < 0 ? tr.gapL : tr.gapR;
  for (let k = 0; k < NB; k++) {
    if (k >= k1 && k <= k2) continue;
    const e = dp[k];
    if (e + blim > tr.limit - 0.6 && e - blim < tr.limit + 1.5) {
      const i0 = Math.floor(sp[k] / ds);
      for (let q = i0 - 2; q <= i0 + 3; q++) gap[((q % N) + N) % N] = 1;
    }
  }
  return sc;
}
