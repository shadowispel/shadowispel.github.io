// Characters. Each person is ONE skinned mesh (1 draw call) driven by a small skeleton that is animated
// procedurally (walk / run / aim / sit / ...). Supports the smooth single-mesh Blender characters (char_*.glb,
// real skin weights, colour regions, optional hair / accessory / clothing overlays) and falls back to the
// older jointed-parts models. Every pedestrian gets its own outfit, hair, build and height.
import { THREE, clamp } from './util.js';
import { T } from './assets.js';

const BONES = ['hips', 'chest', 'head', 'upperarm_l', 'forearm_l', 'upperarm_r', 'forearm_r', 'thigh_l', 'shin_l', 'thigh_r', 'shin_r'];
const PARENT = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9];
const HI = 0, CH = 1, HD = 2, UAL = 3, FAL = 4, UAR = 5, FAR = 6, THL = 7, SHL = 8, THR = 9, SHR = 10, NB = 11, HY = NB * 3, NCH = NB * 3 + 1;
const DEF = { hips: [0, 0.95, 0], chest: [0, 1.08, 0], head: [0, 1.52, 0], upperarm_l: [0.21, 1.45, 0], forearm_l: [0.21, 1.16, 0], upperarm_r: [-0.21, 1.45, 0], forearm_r: [-0.21, 1.16, 0], thigh_l: [0.095, 0.92, 0], shin_l: [0.095, 0.48, 0], thigh_r: [-0.095, 0.92, 0], shin_r: [-0.095, 0.48, 0] };
export const CHARS = ['char_m_slim', 'char_m_avg', 'char_m_heavy', 'char_m_muscular', 'char_f_slim', 'char_f_avg', 'char_f_heavy'];
const OVERLAY = /^(hair|acc|top|skirt|beard)/;
const templates = {};
let mat = null;

function boneOf(o) { for (let a = o; a; a = a.parent) { const i = BONES.indexOf(a.name); if (i >= 0) return i; if (/hand|wrist|finger/.test(a.name)) return /_r|\.r|right/i.test(a.name) ? FAR : FAL; if (/foot|toe|ankle/.test(a.name)) return /_r|\.r|right/i.test(a.name) ? SHR : SHL; if (/neck/.test(a.name)) return HD; if (/spine|waist|abdomen/.test(a.name)) return CH; if (/cap|beanie|glasses|hair|beard|hat/.test(a.name)) return HD; if (/backpack|bag|jacket|top_/.test(a.name)) return CH; if (/skirt/.test(a.name)) return HI; } return -1; }

function buildTemplate(model) {
  const t = T[model]; t.updateMatrixWorld(true);
  const joints = BONES.map(n => { const o = t.getObjectByName(n); return o ? o.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(...DEF[n]); });
  const pos = [], nor = [], col = [], slot = [], si = [], sw = [], idx = [], ov = [], slots = [], overlays = [];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color(), M = new THREE.Matrix4();
  const children = BONES.map((_, b) => PARENT.map((p, i) => p === b ? i : -1).filter(i => i >= 0));
  let skinned = false; const hand = new THREE.Vector3(); let handD = 0;
  t.traverse(m => {
    if (!m.isMesh) return;
    let oid = 0; for (let a = m; a && a !== t; a = a.parent) if (OVERLAY.test(a.name)) { const n = a.name.replace(/_\d+$/, ''); oid = overlays.indexOf(n) + 1; if (!oid) { overlays.push(n); oid = overlays.length; } break; }
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, base = pos.length / 3;
    let s = slots.indexOf(m.material.name); if (s < 0) { slots.push(m.material.name); s = slots.length - 1; }
    M.copy(m.isSkinnedMesh ? m.bindMatrix : m.matrixWorld); nm.getNormalMatrix(M); c.copy(m.material.color);
    const SI = m.isSkinnedMesh && g.attributes.skinIndex, SW = g.attributes.skinWeight, map = SI ? m.skeleton.bones.map(b => Math.max(0, boneOf(b))) : null, rigid = SI ? -1 : Math.max(0, boneOf(m));
    if (SI) skinned = true;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); pos.push(v.x, v.y, v.z);
      if (SI) {
        const w = [0, 0, 0, 0], b = [0, 0, 0, 0]; let n = 0, tot = 0;
        for (let k = 0; k < 4; k++) { const wk = SW.getComponent(i, k); if (wk <= 0) continue; const bk = map[SI.getComponent(i, k)]; let f = -1; for (let q = 0; q < n; q++) if (b[q] === bk) f = q; if (f >= 0) w[f] += wk; else { b[n] = bk; w[n++] = wk; } tot += wk; }
        if (!tot) { w[0] = 1; tot = 1; }
        si.push(b[0], b[1], b[2], b[3]); sw.push(w[0] / tot, w[1] / tot, w[2] / tot, w[3] / tot);
        if (b[0] === FAR && w[0] / tot > 0.6) { const d = v.distanceTo(joints[FAR]); if (d > handD) { handD = d; hand.copy(v); } }
      } else {   // rigid part: soft blend close to the joints
        let b2 = rigid, w2 = 0; const R = rigid === CH || rigid === HI ? 0.09 : 0.07;
        if (!oid) { if (PARENT[rigid] >= 0) { const d = v.distanceTo(joints[rigid]); if (d < R) { b2 = PARENT[rigid]; w2 = 0.5 * (1 - d / R); } }
          if (!w2) for (const ch of children[rigid]) { const d = v.distanceTo(joints[ch]); if (d < R) { b2 = ch; w2 = 0.5 * (1 - d / R); break; } } }
        si.push(rigid, b2, 0, 0); sw.push(1 - w2, w2, 0, 0);
        if (rigid === FAR) { const d = v.distanceTo(joints[FAR]); if (d > handD) { handD = d; hand.copy(v); } }
      }
      if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); } else nor.push(0, 1, 0);
      col.push(c.r, c.g, c.b); slot.push(s); ov.push(oid);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(base + i);
  });
  // rest-pose arm angle (A-pose) so the animation can straighten the arms
  const ap = (s, e) => Math.atan2(joints[e].x - joints[s].x, joints[s].y - joints[e].y);
  const tpl = { model, joints, slots, overlays, slot, ov, idx, col, skinned, apL: ap(UAL, FAL), apR: ap(UAR, FAR), pool: [],
    hand: handD > 0.1 ? hand.sub(joints[FAR]).multiplyScalar(0.84) : new THREE.Vector3(0, -0.28, 0), female: /_f/.test(model),
    aPos: new THREE.Float32BufferAttribute(pos, 3), aNor: new THREE.Float32BufferAttribute(nor, 3), aSI: new THREE.Uint16BufferAttribute(si, 4), aSW: new THREE.Float32BufferAttribute(sw, 4) };
  return templates[model] = tpl;
}

// ---- looks ----
const SKIN = [0xf3d0b0, 0xe8b88f, 0xd9a47a, 0xc68a5e, 0xa66f48, 0x8d5a3b, 0x6b4229, 0x4f2f1c];
const HAIR = [0x1a1410, 0x2b1d14, 0x3b2a1c, 0x5a3b22, 0x7a5230, 0xb08a4a, 0xd8b56a, 0x8a8a8a, 0xc8c8c8, 0x7a2a1a, 0x9a3a1a];
const SHIRT = [0xc94a3a, 0x2f66b0, 0x3f8f4e, 0xd9b53a, 0xe6e6e6, 0x222428, 0x7a45a5, 0xd97a2e, 0x2fa39e, 0xc75a8a, 0x8a9aa8, 0x5a3a2a, 0xf0ead8, 0x1c3a5c, 0x9ab84a, 0xb02a4a, 0x4a4a52];
const PANTS = [0x2a3550, 0x3a3a3e, 0x6b5a45, 0x1c1c20, 0x4a5a70, 0x7a7a6a, 0x34453a, 0x8a6a4a, 0x20283c, 0xc8bfa8];
const SHOES = [0x1a1a1c, 0x4a3324, 0xe8e8e8, 0x7a2a2a, 0x2a3a5a, 0x8a8a8a], IRIS = [0x3a2616, 0x4a3320, 0x2a4a6a, 0x3a5a3a, 0x5a4a2a];
export const PAL = { SKIN, HAIR, SHIRT, PANTS, SHOES, IRIS };   // (the creator's colour swatches)
export const templateOf = model => T[model] ? templates[model] || buildTemplate(model) : null;
const rp = a => a[Math.random() * a.length | 0], rr = (a, b) => a + Math.random() * (b - a);
const tmpC = new THREE.Color(), tmpC2 = new THREE.Color();
const mixHex = (a, b, t) => tmpC.set(a).lerp(tmpC2.set(b), t).getHex();

function randomLook(tpl) {
  const f = tpl.female, skin = rp(SKIN), hair = rp(HAIR), shirt = rp(SHIRT), pants = rp(PANTS), has = n => tpl.overlays.includes(n), r = Math.random;
  const sleeve = r() < 0.5 ? 'tee' : r() < 0.55 ? 'long' : 'tank', skirt = f && has('skirt') && r() < 0.32;
  const bottom = skirt ? 'skirt' : r() < 0.26 ? 'shorts' : 'trousers', on = [];
  const hats = ['acc_cap', 'acc_beanie'].filter(has), hat = hats.length && r() < 0.2 ? rp(hats) : null; if (hat) on.push(hat);
  const styles = (hat ? ['hair_short', 'hair_buzz', 'hair_long'] : f ? ['hair_long', 'hair_long', 'hair_bun', 'hair_ponytail', 'hair_curly', 'hair_short'] : ['hair_short', 'hair_short', 'hair_buzz', 'hair_curly', 'hair_long']).filter(has);
  if (styles.length && (f || hat || r() < 0.9)) on.push(rp(styles));
  if (!f && has('beard') && r() < 0.22) on.push('beard');
  for (const [n, p] of [['acc_glasses', 0.16], ['acc_backpack', 0.12], ['acc_bag', 0.12], ['top_jacket', 0.3]]) if (has(n) && r() < p && !(n === 'acc_bag' && on.includes('acc_backpack'))) on.push(n);
  if (skirt) on.push('skirt');
  return { skin, hair, shirt, pants, shoes: rp(SHOES), sleeve, bottom, acc: rp(SHIRT), jacket: r() < 0.5 ? rp(PANTS) : rp(SHIRT), skirtCol: rp(SHIRT), iris: rp(IRIS), on,
    h: rr(0.93, 1.07), w: clamp(1 + (r() + r() + r() - 1.5) * 0.16, 0.88, 1.22) };
}
function palette(L) {
  const s = L.skin, c = L.shirt, p = L.pants, dark = mixHex(L.hair, 0x000000, 0.3);
  return { skin: s, torso: c, shirt: c, upperarm: L.sleeve === 'tank' ? s : c, forearm: L.sleeve === 'long' ? c : s, pelvis: L.bottom === 'skirt' ? L.skirtCol : p, pants: p,
    thigh: L.bottom === 'skirt' ? s : p, shin: L.bottom === 'trousers' ? p : s, shoes: L.shoes, hair: L.hair, brows: dark, eyes: 0xf2f2ee, iris: L.iris ?? 0x3a2616, lips: mixHex(s, 0xa03a3a, 0.4), acc: L.acc ?? 0x22262c, jacket: L.jacket ?? 0x2a2e36, skirt: L.skirtCol ?? c };
}

function fillGeometry(tpl, g, L) {
  const pal = palette(L), n = tpl.slot.length, cols = tpl.slots.map(nm => pal[nm] != null && !(nm === 'eyes' && !tpl.slots.includes('iris')) ? tmpC.set(pal[nm]).toArray() : null);
  let ca = g.attributes.color; if (!ca) { ca = new THREE.BufferAttribute(new Float32Array(n * 3), 3); g.setAttribute('color', ca); }
  const a = ca.array;
  for (let i = 0; i < n; i++) { const p = cols[tpl.slot[i]]; if (p) { a[i * 3] = p[0]; a[i * 3 + 1] = p[1]; a[i * 3 + 2] = p[2]; } else { a[i * 3] = tpl.col[i * 3]; a[i * 3 + 1] = tpl.col[i * 3 + 1]; a[i * 3 + 2] = tpl.col[i * 3 + 2]; } }
  ca.needsUpdate = true;
  if (tpl.overlays.length) { const onId = tpl.overlays.map(nm => !!(L.on && L.on.includes(nm))); g.setIndex(tpl.idx.filter((v, i) => { const o = tpl.ov[tpl.idx[i - i % 3]]; return !o || onId[o - 1]; })); }
  else if (!g.index) g.setIndex(tpl.idx);
}

// ---- body proportions (the character creator, js/creator.js) ----
// Multipliers around 1 on top of the overall height / girth: head size, shoulder width, chest width, torso depth (front to back),
// torso length, hip width, arm length, upper-arm and forearm (+ hand) thickness, leg length, thigh and calf (+ foot) thickness.
// They are bone scales and joint offsets; a scale-cancelling node sits between every parent bone and its children, so a
// stretched or widened part never shears or fattens the parts hanging from it. Only people with proportions get those nodes.
export const BODY = ['head', 'shoulder', 'chest', 'depth', 'torso', 'hip', 'arm', 'uarm', 'farm', 'leg', 'thigh', 'calf'];
export const bodyRange = k => k === 'head' ? [0.8, 1.25] : [0.75, 1.35];
// clamped copy, or null when every value is 1 (= the plain figure)
export function cleanBody(b) {
  if (!b || typeof b !== 'object') return null; const o = {}; let any = false;
  for (const k of BODY) { const r = bodyRange(k), v = +b[k]; o[k] = Number.isFinite(v) ? clamp(Math.round(v * 1000) / 1000, r[0], r[1]) : 1; if (o[k] !== 1) any = true; }
  return any ? o : null;
}
const _v = new THREE.Vector3();
// height of the group below the hip joint when seated (seat y + 0.1 - seatH). For the player and other online players (o.fit) the
// hips are lifted / lowered so that thicker thighs or a taller figure sit on the seat instead of sinking into it (and the
// opposite); measured on the seat poses: 'sit' rests on the thighs, the saddles ('ride', 'quad', 'cycle') on the pelvis. NPCs: hipsH as always.
export const seatH = (R, mode) => { if (!R.fit) return R.hipsH; const h = R.look.h, th = R.look.body ? R.look.body.thigh : 1; return R.hipsH - (mode === 'sit' ? 0.118 * (h * th - 1) : 0.087 * (h * Math.sqrt(th) - 1)); };
// how much higher the shoulders of the player / an online player are than the default figure's (the parachute lines end there); 0 for NPCs
export const shoulderLift = R => { if (!R.fit) return 0; const d = R.J[UAL].y * R.look.h - 1.431; return Math.abs(d) < 0.02 ? 0 : d; };
// (re)apply L.body to a person from makePerson(); also used live by the creator's preview
export function setBody(R, body) {
  const B = R.bones, tpl = R.tpl, J = tpl.joints, L = R.look, b = L.body = cleanBody(body), g = k => b ? b[k] : 1;
  if (!R.comp) {
    R.comp = [null]; for (let i = 1; i < NB; i++) { const c = new THREE.Object3D(); B[i].parent.add(c); c.add(B[i]); R.comp.push(c); }
    R.mc = new THREE.Object3D(); B[FAR].add(R.mc); R.mc.add(R.mount); R.J = J.map(j => j.clone()); R.hand = tpl.hand.clone();
  }
  const hk = Math.pow(L.h / L.w, 0.75), hd = g('head'), ua = [g('uarm'), g('arm'), g('uarm')], fa = [g('farm'), g('arm'), g('farm')], th = [g('thigh'), g('leg'), g('thigh')], sh = [g('calf'), g('leg'), g('calf')];
  const S = R.bsc = [[g('hip'), 1, 1 + (g('depth') - 1) * 0.5], [g('chest'), g('torso'), g('depth')], [hk * hd, hd, hk * hd], ua, fa, ua, fa, th, sh, th, sh];
  const hy = J[0].y + J[THL].y * (g('leg') - 1);   // the soles stay at y = 0 (where they are in every template)
  B[0].scale.fromArray(S[0]); B[0].position.set(J[0].x, hy, J[0].z); R.J[0].copy(B[0].position);
  for (let i = 1; i < NB; i++) {
    const s = S[PARENT[i]]; B[i].scale.fromArray(S[i]); R.comp[i].scale.set(1 / s[0], 1 / s[1], 1 / s[2]);
    B[i].position.copy(J[i]).sub(J[PARENT[i]]).multiply(_v.fromArray(s)); if (i === UAL || i === UAR) B[i].position.x *= g('shoulder');
    R.J[i].copy(R.J[PARENT[i]]).add(B[i].position);
  }
  R.hand.copy(tpl.hand).multiply(_v.fromArray(fa));
  const d = J[FAL].clone().sub(J[UAL]); R.apL = Math.atan2(d.x * ua[0], -d.y * ua[1]); R.apR = -R.apL;   // rest arm angle after the stretch (straightened by animate)
  R.mc.position.copy(tpl.hand); R.mc.position.z += 0.03; R.mc.scale.set(1 / fa[0], 1 / fa[1], 1 / fa[2]);   // the gun keeps its size and sits in the hand
  R.mount.position.set(0, 0, 0); R.mount.rotation.set(Math.PI / 2, 0, Math.atan2(R.hand.x, -R.hand.y));
  R.hipsY = hy; R.hipsH = hy * L.h; R.legK = g('leg'); R.ragRest = null; R.fresh = true;
}
// overall height / girth and the proportions, in place (the creator's preview drags sliders without rebuilding)
export function reshape(R, h, w, body) {
  const L = R.look; L.h = h; L.w = w; R.group.scale.set(w, h, w); R.scaleH = h;
  if (R.comp || cleanBody(body)) setBody(R, body); else { const hk = Math.pow(h / w, 0.75); R.bones[HD].scale.set(hk, 1, hk); R.hipsH = R.hipsY * h; }
}

export function makePerson(o = {}) {
  const avail = CHARS.filter(n => T[n]);
  let model = o.model && T[o.model] ? o.model : null;
  if (!model && avail.length) { const sex = o.sex || (Math.random() < 0.5 ? 'm' : 'f'), pool = avail.filter(n => n.includes('_' + sex + '_')); model = rp(pool.length ? pool : avail); }
  if (!model) model = T.person_m && (o.sex === 'm' || Math.random() < 0.5 || !T.person_f) ? 'person_m' : 'person_f';
  const tpl = templates[model] || buildTemplate(model);
  const L = Object.assign(randomLook(tpl), o);
  if (o.on) L.on = o.on.filter(n => tpl.overlays.includes(n));
  if (o.fixed) { L.h = 1; L.w = 1; }
  L.body = o.body ? cleanBody(o.body) : null;
  let geo = tpl.pool.pop();
  if (!geo) { geo = new THREE.BufferGeometry(); geo.setAttribute('position', tpl.aPos); geo.setAttribute('normal', tpl.aNor); geo.setAttribute('skinIndex', tpl.aSI); geo.setAttribute('skinWeight', tpl.aSW); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2); }
  fillGeometry(tpl, geo, L);
  if (!mat) mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });   // hair / skirt / jacket are single-layer shells
  const bones = BONES.map(n => { const b = new THREE.Bone(); b.name = n; return b; }), J = tpl.joints;
  bones.forEach((b, i) => { const p = PARENT[i]; if (p >= 0) { bones[p].add(b); b.position.copy(J[i]).sub(J[p]); } else b.position.copy(J[i]); });
  const group = new THREE.Group(), mesh = new THREE.SkinnedMesh(geo, mat);
  group.add(bones[0]); group.add(mesh); group.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones)); mesh.castShadow = true; mesh.frustumCulled = false;
  // build: height and girth. The head keeps (most of) its size so heavy people do not get wide faces.
  group.scale.set(L.w, L.h, L.w); const hk = Math.pow(L.h / L.w, 0.75); bones[HD].scale.set(hk, 1, hk);
  const mount = new THREE.Object3D(); mount.position.copy(tpl.hand); mount.position.z += 0.03; mount.rotation.order = 'ZXY'; mount.rotation.set(Math.PI / 2, 0, Math.atan2(tpl.hand.x, -tpl.hand.y)); bones[FAR].add(mount);
  const R = { group, mesh, bones, mount, gun: null, tpl, look: L, hipsY: J[0].y, hipsH: J[0].y * L.h, scaleH: L.h, cur: new Float32Array(NCH), tgt: new Float32Array(NCH), fresh: true, seed: Math.random() * 100, step: false, lastS: 0,
    J, hand: tpl.hand, apL: tpl.apL, apR: tpl.apR, legK: 1, fit: !!o.fit };   // (J / hand / apL / apR: rest joints, hand offset and arm angle of this figure - the template's unless it has proportions)
  if (L.body) setBody(R, L.body);
  if (o.helmet) setGear(R, 'helmet', true);   // cosmetic helmet (the creator); not armour
  return R;
}
// give the geometry back when a person is removed (it is reused for the next one)
export function freePerson(R) { if (R && R.mesh && !R.freed) { R.freed = true; R.tpl.pool.push(R.mesh.geometry); } }

// ---- worn gear: body-armour vest / helmet ----
// A shell cut out of the character's own torso (or scalp) triangles, pushed out along the smoothed normals and skinned
// to the same skeleton, so it follows every animation and the ragdoll exactly. One geometry per body template, one
// material for everyone, one extra draw call per wearer.
const gearMats = {};
function gearGeo(tpl, kind) {
  const key = 'gear_' + kind; if (tpl[key] !== undefined) return tpl[key];
  const P = tpl.aPos.array, N = tpl.aNor.array, SI = tpl.aSI.array, sl = tpl.slots, n = tpl.slot.length;
  let neck = 9, brow = -9; for (let i = 0; i < n; i++) { if (tpl.ov[i]) continue; const s = sl[tpl.slot[i]], y = P[i * 3 + 1]; if (s === 'skin' && SI[i * 4] === CH) neck = Math.min(neck, y); if (s === 'brows') brow = Math.max(brow, y); }
  if (neck > 8) neck = tpl.joints[HD].y - 0.02; if (brow < -8) brow = tpl.joints[HD].y + 0.17;
  const vest = kind === 'vest', sel = i => !tpl.ov[i] && (vest ? sl[tpl.slot[i]] === 'torso' && P[i * 3 + 1] < neck - 0.015 : (sl[tpl.slot[i]] === 'skin' || sl[tpl.slot[i]] === 'brows') && SI[i * 4] === HD && P[i * 3 + 1] > brow + 0.004 - 0.075 * Math.min(1, Math.max(0, (0.06 - P[i * 3 + 2]) / 0.1)));   // helmet: down to the brows in front, over the ears and the back of the head
  const idx = []; for (let i = 0; i < tpl.idx.length; i += 3) { const a = tpl.idx[i], b = tpl.idx[i + 1], c = tpl.idx[i + 2]; if (sel(a) && sel(b) && sel(c)) idx.push(a, b, c); }
  if (!idx.length) return tpl[key] = null;
  // smoothed normals (seams share a position) so the pushed-out shell has no cracks
  const acc = new Map(), k3 = i => Math.round(P[i * 3] * 500) + ',' + Math.round(P[i * 3 + 1] * 500) + ',' + Math.round(P[i * 3 + 2] * 500);
  for (const i of idx) { const k = k3(i); let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); a[0] += N[i * 3]; a[1] += N[i * 3 + 1]; a[2] += N[i * 3 + 2]; }
  const used = [...new Set(idx)], remap = new Map(), pos = [], nor = [], si = [], sw = [], off = vest ? 0.028 : 0.032;
  for (const i of used) {
    const a = acc.get(k3(i)), l = Math.hypot(a[0], a[1], a[2]) || 1, nx = a[0] / l, ny = a[1] / l, nz = a[2] / l, y = P[i * 3 + 1];
    const o = vest ? off + Math.max(0, 0.05 - Math.abs(y - (neck - 0.015))) * 0.12 : off + Math.max(0, ny) * 0.012;   // a little thicker over the shoulders / crown
    remap.set(i, pos.length / 3); pos.push(P[i * 3] + nx * o, y + ny * o * (vest ? 0.6 : 1), P[i * 3 + 2] + nz * o); nor.push(nx, ny, nz);
    for (let q = 0; q < 4; q++) { si.push(SI[i * 4 + q]); sw.push(tpl.aSW.array[i * 4 + q]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(idx.map(i => remap.get(i)));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 1.2);
  return tpl[key] = g;
}
// on: show / hide the gear piece ('vest' or 'helmet') on a person from makePerson()
export function setGear(R, kind, on) {
  let m = R[kind];
  if (!m) {
    if (!on) return; const g = gearGeo(R.tpl, kind); if (!g) return;
    const mt = gearMats[kind] ||= new THREE.MeshStandardMaterial({ color: kind === 'vest' ? 0x3c4247 : 0x24282d, roughness: kind === 'vest' ? 0.92 : 0.55, metalness: 0, side: THREE.DoubleSide });
    m = R[kind] = new THREE.SkinnedMesh(g, mt); m.bind(R.mesh.skeleton, R.mesh.bindMatrix); m.frustumCulled = false; m.castShadow = true; R.group.add(m);
  }
  m.visible = !!on;
}
export const setVest = (R, on) => setGear(R, 'vest', on);
export const setHelmet = (R, on) => setGear(R, 'helmet', on);

const SHORT = { gun_pistol: 1, grenade: 1, bat: 1 };
// hands up (held up / robbed), blended (k) on top of whatever animate() posed this frame
export function handsUp(R, k) {
  const b = R.bones, tpl = R.tpl, set = (i, x, y, z, ap = 0) => { const r = b[i].rotation; r.x += (x - r.x) * k; r.y += (y - r.y) * k; r.z += (z - ap - r.z) * k; };
  set(3, -2.55, 0, 0.45, R.apL ?? tpl.apL); set(5, -2.55, 0, -0.45, R.apR ?? tpl.apR); set(4, -0.85, 0, 0); set(6, -0.85, 0, 0); set(2, -0.12, 0, 0); set(1, -0.06, 0, 0);
}
export function setGun(R, model, scale = 1) {
  if (R.gun) { R.mount.remove(R.gun); R.gun = null; }
  R.gunLong = false; R.melee = false; R.gunModel = null;
  if (!model || !T[model]) return; R.gunModel = model; R.gunScale = scale;   // (remembered so a rebuilt figure can take the same weapon, js/player.js setLook)
  R.gun = T[model].clone(true); R.gun.scale.setScalar(scale / R.scaleH); R.gunLong = !SHORT[model]; R.melee = model === 'bat';
  if (R.melee) R.gun.rotation.x = -2.0;   // the bat points up and forward out of the fist
  R.mount.add(R.gun);
}

// two-bone chain hanging down from joint b1 (rotation.x only): reach (ty, tz) relative to the joint, bending forward at the knee (bend = 1) or back at the elbow (-1)
function ik(t, b1, b2, ty, tz, l1, l2, bend) {
  const D = clamp(Math.hypot(ty, tz), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002), al = Math.atan2(-tz, -ty);
  t[b1 * 3] = al - bend * Math.acos(clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1)); t[b2 * 3] = bend * (Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2), -1, 1)));
}
// s: { mode, phase, time, aim, aimPitch, punch (1..0), guard, reload (0..1), throwing (1..0), steer, recline, crank / cyc / seat (bicycle) }   rate: smoothing speed (0 = snap)
export function animate(R, dt, s, rate = 14) {
  const t = R.tgt; t.fill(0);
  const ph = s.phase || 0, sn = Math.sin(ph), time = (s.time || 0) + R.seed;
  const leg = (th, sh, p, hipA, hipB, kneeB, kneeA, pw) => { t[th * 3] = -(hipA * Math.sin(p)) - hipB; t[sh * 3] = kneeB + kneeA * Math.pow(Math.max(0, Math.cos(p + 0.35)), pw); };
  t[UAL * 3 + 2] = 0.07; t[UAR * 3 + 2] = -0.07;
  switch (s.mode) {
    case 'walk': {
      leg(THL, SHL, ph, 0.5, 0.04, 0.1, 0.85, 1.4); leg(THR, SHR, ph + Math.PI, 0.5, 0.04, 0.1, 0.85, 1.4);
      t[UAL * 3] = 0.45 * sn; t[UAR * 3] = -0.45 * sn; t[FAL * 3] = -(0.18 + 0.28 * Math.max(0, -sn)); t[FAR * 3] = -(0.18 + 0.28 * Math.max(0, sn));
      t[HI * 3 + 1] = 0.09 * sn; t[HI * 3 + 2] = 0.035 * sn; t[CH * 3 + 1] = -0.2 * sn; t[CH * 3] = 0.04; t[HD * 3 + 1] = 0.1 * sn;
      t[HY] = -0.02 - 0.018 * Math.cos(2 * ph); break;
    }
    case 'run': {
      leg(THL, SHL, ph, 0.95, 0.22, 0.3, 1.5, 1.15); leg(THR, SHR, ph + Math.PI, 0.95, 0.22, 0.3, 1.5, 1.15);
      t[UAL * 3] = 1.0 * sn + 0.15; t[UAR * 3] = -1.0 * sn + 0.15; t[FAL * 3] = -1.45; t[FAR * 3] = -1.45;
      t[HI * 3 + 1] = 0.16 * sn; t[CH * 3 + 1] = -0.34 * sn; t[CH * 3] = 0.26; t[HD * 3] = -0.16; t[HD * 3 + 1] = 0.16 * sn;
      t[HY] = -0.05 - 0.04 * Math.cos(2 * ph); break;
    }
    case 'air': t[THL * 3] = -0.7; t[SHL * 3] = 1.0; t[THR * 3] = -0.15; t[SHR * 3] = 0.55; t[UAL * 3] = t[UAR * 3] = -0.5; t[UAL * 3 + 2] = 0.9; t[UAR * 3 + 2] = -0.9; t[FAL * 3] = t[FAR * 3] = -0.6; break;
    case 'swim': t[UAL * 3] = -2.6 + 0.9 * sn; t[UAR * 3] = -2.6 - 0.9 * sn; t[FAL * 3] = t[FAR * 3] = -0.3; t[THL * 3] = 0.3 * sn; t[THR * 3] = -0.3 * sn; t[SHL * 3] = t[SHR * 3] = 0.25; t[HD * 3] = -0.7; break;
    case 'sit': { const rc = s.recline || 0;
      t[THL * 3] = t[THR * 3] = -1.42; t[SHL * 3] = t[SHR * 3] = 1.25; t[UAL * 3] = t[UAR * 3] = -1.1 + rc * 0.92; t[UAL * 3 + 2] = 0.1; t[UAR * 3 + 2] = -0.1; t[FAL * 3] = t[FAR * 3] = -0.5 - rc * 0.25;   // the chest leans back by rc, so the arms come down by as much to stay on the wheel t[CH * 3] = -0.1 - rc; t[HD * 3] = 0.08 + rc * 0.85;
      t[UAL * 3] += (s.steer || 0) * 0.25; t[UAR * 3] -= (s.steer || 0) * 0.25; break; }
    case 'cycle': if (s.cyc) {   // pedalling: the feet follow the pedals and the hands hold the grips (IK in the bicycle's frame, see SPECS.bicycle.cyc)
      const J = R.J, L = R.look, C = s.cyc, S = s.seat, gy = S[1] + 0.1 - seatH(R, 'cycle'), a = s.crank || 0, lean = 0.42, cl = Math.cos(lean), sl = Math.sin(lean);
      t[CH * 3] = lean; t[HD * 3] = -0.34; t[CH * 3 + 2] = -(s.steer || 0) * 0.06;
      for (let i = 0; i < 2; i++) {
        const th = i ? THR : THL, sh = th + 1, b = a + i * Math.PI;
        ik(t, th, sh, (C.bb[0] + Math.cos(b) * C.cr - gy) / L.h - J[th].y, (C.bb[1] + Math.sin(b) * C.cr - S[2]) / L.w - J[th].z, J[th].y - J[sh].y, J[sh].y - 0.06, 1);
      }
      const l2 = Math.hypot(R.hand.x, R.hand.y, R.hand.z);
      for (let i = 0; i < 2; i++) {
        const ua = i ? UAR : UAL, ry = J[ua].y - J[CH].y, rz = J[ua].z - J[CH].z, shy = J[CH].y + ry * cl - rz * sl, shz = J[CH].z + ry * sl + rz * cl;   // shoulder after the lean
        const hy = (C.bar[1] - gy) / L.h - shy, hz = (C.bar[2] - S[2]) / L.w - shz, ly = hy * cl + hz * sl, lz = -hy * sl + hz * cl;   // grip seen from the leaning chest
        const dx = C.bar[0] / L.w - Math.abs(J[ua].x), l1 = J[ua].y - J[ua + 1].y, D = Math.hypot(ly, lz, dx), g = Math.asin(clamp(dx / D, -0.6, 0.6)), k = Math.cos(g);
        ik(t, ua, ua + 1, ly, lz, l1 * k, l2 * k, -1); t[ua * 3 + 2] = i ? -g : g;
      }
      break; }   // (no targets: the motorcycle pose)
    case 'ride': t[THL * 3] = t[THR * 3] = -1.0; t[THL * 3 + 2] = 0.32; t[THR * 3 + 2] = -0.32; t[SHL * 3] = t[SHR * 3] = 1.5; t[CH * 3] = 0.48; t[HD * 3] = -0.4; t[UAL * 3] = t[UAR * 3] = -1.1; t[UAL * 3 + 2] = 0.22; t[UAR * 3 + 2] = -0.22; t[FAL * 3] = t[FAR * 3] = -0.3;
      t[CH * 3 + 2] = -(s.steer || 0) * 0.12; break;
    case 'quad': t[THL * 3] = t[THR * 3] = -1.15; t[THL * 3 + 2] = 0.42; t[THR * 3 + 2] = -0.42; t[SHL * 3] = t[SHR * 3] = 1.3; t[CH * 3] = 0.22; t[HD * 3] = -0.18; t[UAL * 3] = t[UAR * 3] = -1.0; t[UAL * 3 + 2] = 0.2; t[UAR * 3 + 2] = -0.2; t[FAL * 3] = t[FAR * 3] = -0.45; break;
    case 'dead': t[UAL * 3 + 2] = 0.9; t[UAR * 3 + 2] = -0.6; t[UAL * 3] = -0.4; t[THL * 3] = -0.25; t[SHL * 3] = 0.5; t[THR * 3 + 2] = -0.15; t[HD * 3 + 1] = 0.5; break;
    case 'getup': { const u = 1 - clamp(s.k || 0, 0, 1);   // u = 1: down on one knee, 0: standing
      t[THL * 3] = -1.35 * u; t[SHL * 3] = 2.18 * u; t[THR * 3] = -0.25 * u; t[SHR * 3] = 1.8 * u; t[CH * 3] = 0.6 * u; t[HD * 3] = -0.3 * u;
      t[UAL * 3] = -0.7 * u; t[UAR * 3] = -0.35 * u; t[FAL * 3] = -0.5 * u; t[FAR * 3] = -0.3 * u; t[HY] = -0.5 * u; break; }
    case 'stagger': { const u = clamp(s.k ?? 1, 0, 1);   // knocked backwards, catching the balance with small steps
      leg(THL, SHL, ph, 0.5 * u, -0.1 * u, 0.25 * u, 0.7 * u, 1.3); leg(THR, SHR, ph + Math.PI, 0.5 * u, -0.1 * u, 0.25 * u, 0.7 * u, 1.3);
      t[CH * 3] = (s.fwd ? 0.5 : -0.42) * u; t[CH * 3 + 1] = 0.3 * u * Math.sin(time * 9); t[HD * 3] = -0.3 * u; t[HD * 3 + 1] = 0.35 * u;
      t[UAL * 3] = (-0.9 + 0.5 * sn) * u; t[UAR * 3] = (-0.7 - 0.5 * sn) * u; t[UAL * 3 + 2] = 0.07 + 0.95 * u; t[UAR * 3 + 2] = -0.07 - 0.8 * u; t[FAL * 3] = t[FAR * 3] = -0.7 * u; t[HY] = -0.06 * u; break; }
    case 'chute': t[UAL * 3] = t[UAR * 3] = -2.75; t[UAL * 3 + 2] = 0.3; t[UAR * 3 + 2] = -0.3; t[FAL * 3] = t[FAR * 3] = -0.35; t[THL * 3] = -0.2 + 0.05 * Math.sin(time * 1.3); t[THR * 3] = -0.1; t[SHL * 3] = 0.45; t[SHR * 3] = 0.3; t[HD * 3] = 0.15; break;   // hanging in the harness, hands on the risers
    case 'skydive': t[UAL * 3 + 2] = 1.35; t[UAR * 3 + 2] = -1.35; t[UAL * 3] = t[UAR * 3] = 0.25; t[FAL * 3] = t[FAR * 3] = -1.2; t[THL * 3] = t[THR * 3] = 0.4; t[THL * 3 + 2] = 0.3; t[THR * 3 + 2] = -0.3; t[SHL * 3] = t[SHR * 3] = 1.0; t[HD * 3] = -0.7; t[CH * 3] = -0.25; break;   // belly to earth
    case 'reach': t[UAR * 3] = -1.15; t[FAR * 3] = -0.35; t[CH * 3 + 1] = 0.25; t[THL * 3] = -0.08; t[SHL * 3] = 0.15; break;
    case 'talk': t[UAR * 3] = -0.5 + 0.2 * Math.sin(time * 3.1); t[FAR * 3] = -1.3 + 0.3 * Math.sin(time * 4.3); t[HD * 3 + 1] = 0.15 * Math.sin(time * 0.9); t[CH * 3] = 0.03 * Math.sin(time * 1.5); t[FAL * 3] = -0.15; t[HI * 3 + 2] = 0.03 * Math.sin(time * 0.7); break;
    // ---- NPC activities (js/npcact.js): the right hand holds the prop (phone, binoculars, spray can) ----
    case 'phone': t[UAR * 3] = -0.4; t[UAR * 3 + 2] = 0.22; t[FAR * 3] = -1.75 + 0.05 * Math.sin(time * 11); t[FAR * 3 + 1] = 0.1 * Math.sin(time * 7.3); t[HD * 3] = 0.42; t[CH * 3] = 0.06; t[FAL * 3] = -0.2; break;   // scrolling with the thumb
    case 'call': t[UAR * 3] = -0.7; t[UAR * 3 + 2] = -0.3; t[UAR * 3 + 1] = 0.9; t[FAR * 3] = -2.5; t[HD * 3 + 1] = 0.2 * Math.sin(time * 0.5); t[HD * 3 + 2] = -0.12; t[FAL * 3] = -0.25 - 0.15 * Math.max(0, Math.sin(time * 1.3)); t[HI * 3 + 2] = 0.03 * Math.sin(time * 0.4); break;   // hand at the ear
    case 'shade': t[UAR * 3] = -1.75; t[UAR * 3 + 2] = -0.35; t[UAR * 3 + 1] = 1.2; t[FAR * 3] = -2.0; t[HD * 3] = -0.12; t[HD * 3 + 1] = 0.5 * Math.sin(time * 0.45); t[CH * 3 + 1] = 0.15 * Math.sin(time * 0.45); t[FAL * 3] = -0.15; break;   // a hand over the eyes, looking around
    case 'watch': t[UAL * 3] = -0.45; t[UAL * 3 + 1] = -1.0; t[FAL * 3] = -1.75; t[HD * 3] = 0.45; t[HD * 3 + 1] = 0.12; t[FAR * 3] = -0.15; break;
    case 'stretch': { const k = 0.5 + 0.5 * Math.sin(time * 1.3); t[UAL * 3] = t[UAR * 3] = -2.75 - 0.2 * k; t[UAL * 3 + 2] = 0.25; t[UAR * 3 + 2] = -0.25; t[FAL * 3] = t[FAR * 3] = -0.35 * (1 - k); t[CH * 3] = -0.14 * k; t[HD * 3] = -0.25 * k; t[HY] = 0.01 * k; break; }
    case 'wave': t[UAR * 3] = -0.3; t[UAR * 3 + 2] = -2.35 + 0.28 * Math.sin(time * 9); t[FAR * 3] = -0.55; t[HD * 3] = -0.05; t[FAL * 3] = -0.15; break;
    case 'binoc': t[UAR * 3] = -1.1; t[UAR * 3 + 1] = 1.1; t[UAR * 3 + 2] = -0.4; t[FAR * 3] = -2.3; t[UAL * 3] = -1.1; t[UAL * 3 + 1] = -1.1; t[UAL * 3 + 2] = 0.4; t[FAL * 3] = -2.3; t[HD * 3] = -0.06; t[CH * 3] = -0.03; break;
    case 'photo': t[UAR * 3] = -1.35; t[UAR * 3 + 1] = 0.45; t[FAR * 3] = -1.0; t[FAL * 3] = -0.2; t[HD * 3] = -0.04; t[CH * 3 + 1] = 0.04 * Math.sin(time * 0.8); t[UAR * 3 + 2] = 0.04 * Math.sin(time * 1.1); break;   // phone held up (a photo / filming)
    case 'bench': t[THL * 3] = t[THR * 3] = -1.5; t[SHL * 3] = t[SHR * 3] = 1.45; t[THL * 3 + 2] = 0.06; t[THR * 3 + 2] = -0.06; t[UAL * 3] = t[UAR * 3] = -0.45; t[FAL * 3] = t[FAR * 3] = -0.75; t[UAL * 3 + 2] = -0.05; t[UAR * 3 + 2] = 0.05; t[CH * 3] = -0.04; t[HD * 3 + 1] = 0.3 * Math.sin(time * 0.3) * Math.sin(time * 0.13); t[HY] = -0.43; break;   // sitting on a bench (seat ~0.45 m)
    case 'angry': t[UAR * 3] = -1.4 + 0.22 * Math.sin(time * 9); t[UAR * 3 + 2] = 0.05; t[FAR * 3] = -0.3 - 0.2 * Math.max(0, Math.sin(time * 9)); t[UAL * 3] = 0.1; t[UAL * 3 + 1] = -0.9; t[UAL * 3 + 2] = 0.55; t[FAL * 3] = -1.5; t[CH * 3] = 0.1; t[HD * 3] = 0.05 + 0.06 * Math.sin(time * 9); t[HD * 3 + 1] = 0.12 * Math.sin(time * 2.7); break;   // pointing and telling someone off, the other hand on the hip
    case 'spray': t[UAR * 3] = -1.55 + 0.3 * Math.sin(time * 2.6); t[UAR * 3 + 2] = 0.1 + 0.25 * Math.sin(time * 1.7); t[FAR * 3] = -0.15; t[HD * 3] = -0.05 - 0.15 * Math.sin(time * 2.6); t[FAL * 3] = -0.3; t[CH * 3 + 1] = 0.1 * Math.sin(time * 1.7); break;
    case 'cower': t[THL * 3] = t[THR * 3] = -1.45; t[THL * 3 + 2] = 0.12; t[THR * 3 + 2] = -0.12; t[SHL * 3] = t[SHR * 3] = 2.25; t[CH * 3] = 0.65; t[HD * 3] = 0.35; t[UAL * 3] = t[UAR * 3] = -2.3; t[UAL * 3 + 2] = 0.3; t[UAR * 3 + 2] = -0.3; t[FAL * 3] = t[FAR * 3] = -2.1; t[HY] = -0.45; break;
    case 'inspect': t[CH * 3] = 0.75; t[HD * 3] = 0.25; t[THL * 3] = t[THR * 3] = -0.35; t[SHL * 3] = t[SHR * 3] = 0.45; t[UAL * 3] = t[UAR * 3] = -0.5; t[FAL * 3] = t[FAR * 3] = -0.4; t[HY] = -0.06; t[HD * 3 + 1] = 0.25 * Math.sin(time * 0.9); break;   // bent over, looking at the dent
    case 'lean': t[THL * 3] = -0.25; t[SHL * 3] = 0.5; t[CH * 3] = -0.08; t[UAL * 3] = t[UAR * 3] = -0.2; t[FAL * 3] = t[FAR * 3] = -1.6; t[UAL * 3 + 2] = -0.25; t[UAR * 3 + 2] = 0.25; t[HD * 3 + 1] = 0.3 * Math.sin(time * 0.3); break;   // arms crossed
    default:   // idle: breathing, tiny weight shifts, looking around
      t[CH * 3] = 0.02 + 0.018 * Math.sin(time * 1.7); t[HI * 3 + 2] = 0.025 * Math.sin(time * 0.6); t[CH * 3 + 2] = -0.02 * Math.sin(time * 0.6);
      t[HD * 3 + 1] = 0.3 * Math.sin(time * 0.37) * Math.sin(time * 0.11); t[FAL * 3] = t[FAR * 3] = -0.14 - 0.03 * Math.sin(time * 1.7); t[THL * 3] = -0.03; t[SHL * 3] = 0.06;
  }
  if (s.carry) {   // (js/npcact.js) 1: shopping bag in the left hand, 2: umbrella up in the right hand (+1), 4: hands behind the back (arrested)
    if (s.carry & 1) { t[UAL * 3] *= 0.35; t[UAL * 3 + 2] = 0.16; t[FAL * 3] = -0.12; }
    if (s.carry & 2) { t[UAR * 3] = -0.45; t[UAR * 3 + 2] = 0.12; t[FAR * 3] = -1.45; }
    if (s.carry & 4) { t[UAL * 3] = t[UAR * 3] = 0.5; t[UAL * 3 + 2] = -0.28; t[UAR * 3 + 2] = 0.28; t[FAL * 3] = t[FAR * 3] = -1.25; t[HD * 3] = 0.25; }
  }
  if (s.guard) { t[UAL * 3] = -0.7; t[FAL * 3] = -1.9; t[UAR * 3] = -0.55; t[FAR * 3] = -1.9; t[CH * 3 + 1] = -0.25; }
  const seated = s.mode === 'sit' || s.mode === 'ride' || s.mode === 'quad' || s.mode === 'cycle';
  if (R.gun && R.gunLong && !s.aim && !seated && s.mode !== 'swim' && s.mode !== 'dead') {   // low ready: both hands on the weapon
    const sw = s.mode === 'run' ? 0.12 * sn : 0.04 * sn;
    t[UAR * 3] = -0.3 + sw; t[UAR * 3 + 2] = -0.05; t[FAR * 3] = -1.05; t[UAL * 3] = -0.75 + sw; t[UAL * 3 + 2] = -0.55; t[FAL * 3] = -1.1; t[CH * 3 + 1] += -0.15;
  }
  if (R.melee && !s.punch) { t[UAR * 3] = -0.25; t[FAR * 3] = -1.5; }
  if (s.throwing > 0) { const k = Math.sin(s.throwing * Math.PI); t[UAR * 3] = -2.6 + 1.9 * (1 - s.throwing); t[FAR * 3] = -1.2 * k; t[CH * 3 + 1] = -0.5 + 1.0 * (1 - s.throwing); t[CH * 3] = 0.15 * (1 - s.throwing); }
  if (s.punch > 0 && R.melee) { const k = 1 - s.punch; t[UAR * 3] = -2.5 + 2.1 * k; t[UAR * 3 + 2] = -0.5 + 0.9 * k; t[FAR * 3] = -1.3 + 1.0 * k; t[CH * 3 + 1] = -0.6 + 1.25 * k; t[UAL * 3] = -0.5; t[FAL * 3] = -1.2; }
  else if (s.punch > 0) { const k = Math.sin(s.punch * Math.PI); t[UAR * 3] = -0.6 - 0.9 * k; t[FAR * 3] = -1.9 * (1 - k); t[CH * 3 + 1] = 0.55 * k; t[UAR * 3 + 2] = 0.1 * k; t[UAL * 3] = -0.6; t[FAL * 3] = -1.8; }
  if (s.aim && R.gun) {
    const p = clamp(s.aimPitch || 0, -0.9, 0.9);
    if (R.gunLong) { t[CH * 3 + 1] = -0.22; t[UAR * 3] = -1.38 + p; t[UAR * 3 + 1] = 0.22; t[UAR * 3 + 2] = 0; t[FAR * 3] = -0.2; t[UAL * 3] = -1.28 + p; t[UAL * 3 + 2] = -0.62; t[FAL * 3] = -0.55; }
    else { t[UAR * 3] = -1.5 + p; t[UAR * 3 + 2] = 0.06; t[FAR * 3] = -0.06; t[CH * 3 + 1] += 0.12; }
    t[HD * 3] += p * 0.4;
  }
  if (s.reload > 0 && R.gun) {   // pull the weapon in, left hand works the magazine
    const k = Math.sin(Math.min(1, s.reload) * Math.PI);
    t[UAR * 3] = -0.55; t[UAR * 3 + 2] = -0.1; t[FAR * 3] = -1.45; t[UAL * 3] = -0.6 - 0.35 * k; t[UAL * 3 + 2] = -0.6; t[FAL * 3] = -1.5 + 0.5 * Math.sin(s.reload * Math.PI * 3); t[HD * 3] = 0.3; t[CH * 3 + 1] = -0.1;
  }
  const c = R.cur, k = rate <= 0 || R.fresh ? 1 : 1 - Math.exp(-dt * rate); R.fresh = false;
  for (let i = 0; i < NCH; i++) c[i] += (t[i] - c[i]) * k;
  const B = R.bones; for (let i = 0; i < NB; i++) B[i].rotation.set(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
  B[UAL].rotation.z -= R.apL; B[UAR].rotation.z -= R.apR;   // straighten the rest-pose (A-pose) arms
  B[0].position.y = R.hipsY + c[HY] * R.legK;   // (legK: leg length of a figure with proportions; the hips dip less on short legs)
  R.step = (s.mode === 'walk' || s.mode === 'run') && (sn >= 0) !== (R.lastS >= 0); R.lastS = sn;
}
