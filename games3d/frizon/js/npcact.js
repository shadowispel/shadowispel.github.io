// NPC activities and small NPC crimes. Civilians stop for a while to use the phone, make a call, shade their eyes, check the
// watch, stretch, wave, chat, use binoculars or take photos by the water, sit on benches, lean on walls and go shopping (out
// again with a bag). Drivers park at the kerb, get out, run an errand and come back. Now and then something happens: a fight,
// a pickpocket, a graffiti sprayer, a shoplifter, a car thief, a speeding driver - and the police react to what they see.
// Everything here is local to each player (nothing is sent online) and none of it ever gives the player stars.
// Cost: one small state machine per pedestrian (Ped.state 'stand' = an idle activity in Ped.act, 'act' = a job in Ped.job);
// a director looks at the people near the camera twice a second. Props are a handful of shared merged geometries with one
// material, pooled meshes hung on the hand bones.
import { THREE, clamp, angDiff, pick } from './util.js';
import { G } from './state.js';
import { groundY, nodes } from './terrain.js';
import { pointBlocked, lineOfSight, boxAt } from './collide.js';
import { veg } from './city.js';
const robNow = () => G.robNow ? G.robNow() : null;   // (js/economy.js; not imported: keeps the module graph free of cycles)
import { Ped, drivers, makeDriver, COP } from './npc.js';
import { Vehicle, removeVehicle } from './vehicles.js';
import { animate, seatH } from './rig.js';
import { camDir } from './player.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const v3 = new THREE.Vector3(), w3 = new THREE.Vector3(); export const JO = { tx: null, tz: 0, sp: 1.4, mode: 'idle', punch: 0, fx: null, fz: 0 };
const R = Math.random, rr = (a, b) => a + R() * (b - a), H = Math.hypot;
const FAL = 4, FAR = 6, COP_RUN = 6.2, CROOK_RUN = 4.6;
export const rain = () => !!G.weather && (G.weather.rain || 0) > 0.15;   // (the weather, js/weather.js: in the rain people put up umbrellas and stop less)
const sunny = () => G.night < 0.12 && G.time > 7 && G.time < 19.5 && !rain() && !(G.weather && (G.weather.cloud || 0) > 0.6);
const civ = n => !n.cop && !n.clerk && !n.dead && !n.rag && !n.rise && !n.removed;
export const stats = { idle: {}, jobs: {}, crimes: {}, arrests: 0, rewards: 0 };   // (counters for testing)
const count = (o, k) => { o[k] = (o[k] || 0) + 1; };

// car doors that close again a moment later (on game time)
const DQ = [];
function door(v, i, t) { v.doorT[i] = 1.12; DQ.push({ v, i, t: G.now + t }); }
function doors() { for (let k = DQ.length - 1; k >= 0; k--) if (G.now >= DQ[k].t) { DQ[k].v.doorT[DQ[k].i] = 0; DQ.splice(k, 1); } }

// ---------------------------------------------------------------- props
// Right-hand mount (rig.js): +z runs along the fingers, +y is the thumb side, +x the palm. One merged, vertex-coloured
// geometry per prop and one material for all of them.
let pmat = null; const GEO = {}, POOL = {};
function merge(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [g0, hex] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position, N = g.attributes.normal; c.set(hex); for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); return g;
}
const box = (w, h, d, x, y, z, c) => [new THREE.BoxGeometry(w, h, d).translate(x, y, z), c];
const cyl = (r0, r1, h, x, y, z, c, rx = 0, seg = 8, open = false) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg, 1, open); if (rx) g.rotateX(rx); return [g.translate(x, y, z), c]; };
function initProps() {
  pmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  GEO.phone = merge([box(0.07, 0.012, 0.145, 0, 0, 0, 0x16181c), box(0.06, 0.003, 0.125, 0, 0.0065, 0, 0x6fb6ee)]);   // screen on +y
  GEO.binoc = merge([cyl(0.032, 0.036, 0.15, 0.045, 0, 0, 0x1a1c1f, Math.PI / 2), cyl(0.032, 0.036, 0.15, -0.045, 0, 0, 0x1a1c1f, Math.PI / 2), box(0.06, 0.03, 0.05, 0, 0, 0, 0x2b2e33), cyl(0.026, 0.026, 0.01, 0.045, 0, -0.078, 0x3a6aa0, Math.PI / 2), cyl(0.026, 0.026, 0.01, -0.045, 0, -0.078, 0x3a6aa0, Math.PI / 2)]);   // barrels along z
  GEO.spray = merge([cyl(0.033, 0.033, 0.19, 0, 0, 0, 0xd8402c), cyl(0.018, 0.026, 0.035, 0, 0.11, 0, 0xe8e8e8), box(0.012, 0.012, 0.012, 0, 0.135, 0.012, 0x222222)]);   // upright along y
  const bag = (c, h) => merge([box(0.13, 0.27, 0.3, 0, 0, 0.21, c), box(0.012, 0.012, 0.16, 0.06, 0, 0.05, h), box(0.012, 0.012, 0.16, -0.06, 0, 0.05, h)]);   // hangs below the hand (along +z)
  GEO.bag = bag(0xc89a5a, 0x8a6a3a); GEO.bag2 = bag(0x2f7fe0, 0x1d4f90); GEO.bag3 = bag(0xe9e4da, 0x9a9a9a);
  const umb = c => merge([cyl(0.012, 0.012, 0.86, 0, 0.36, 0, 0x2a2a2a), cyl(0.02, 0.56, 0.24, 0, 0.88, 0, c, 0, 10, true), cyl(0.012, 0.012, 0.09, 0, 1.04, 0, 0x2a2a2a)]);   // stick along y
  GEO.umb = umb(0x1f4fa8); GEO.umb2 = umb(0xb3202a); GEO.umb3 = umb(0x26282c);
}
// mode -> [geometry, x, y, z, rx, ry, rz] on the right-hand mount
const PT = {   // (orientations measured on the poses in js/rig.js: binoculars in front of the eyes, the phone held up facing the person)
  phone: ['phone', 0.025, 0.035, 0.04, 0, 0, 0], call: ['phone', 0.035, 0.03, 0.03, 0, 0, 0], photo: ['phone', 0.03, 0.04, 0.07, -0.87, -0.275, -0.216],
  binoc: ['binoc', 0.022, -0.161, 0.005, 2.111, -0.364, 0.904], spray: ['spray', 0.03, 0, 0.05, -0.799, 0.287, -0.045], umb: ['umb', 0.02, 0, 0.04, -0.08, 0.036, -0.343],
};
const BUSY_L = { binoc: 1, photo: 1, stretch: 1, watch: 1, angry: 1, cower: 1, bench: 1 };
function mountL(Rp) {
  if (Rp.mountL) return Rp.mountL; const h = Rp.hand, m = new THREE.Object3D(); m.rotation.order = 'ZXY';
  m.position.set(-h.x, h.y, h.z + 0.03); m.rotation.set(Math.PI / 2, 0, Math.atan2(-h.x, -h.y)); Rp.bones[FAL].add(m); return Rp.mountL = m;
}
function take(k) { const a = POOL[k] || (POOL[k] = []); const m = a.pop() || new THREE.Mesh(GEO[k], pmat); m.userData.k = k; return m; }
function give(m) { if (!m) return; if (m.parent) m.parent.remove(m); POOL[m.userData.k].push(m); }
// called every animated frame: the right prop for what the person does now (only changes when the activity does)
export function syncProps(n, mode, carry) {
  if (!pmat) initProps();
  let kR = PT[mode] ? mode : carry & 2 ? 'umb' : null; if (kR === 'umb' && n.person.gun) kR = null;
  if (kR !== n.pRm) {
    if (kR === 'umb' && !n.umbK) n.umbK = pick(['umb', 'umb2', 'umb3']);
    const want = kR ? (kR === 'umb' ? n.umbK : PT[kR][0]) : null;
    if (n.pR && (!want || n.pR.userData.k !== want)) { give(n.pR); n.pR = null; }
    if (want) { const t = PT[kR], m = n.pR || (n.pR = take(want)); m.position.set(t[1], t[2], t[3]); m.rotation.set(t[4], t[5], t[6]); m.scale.setScalar(1 / n.person.scaleH); if (m.parent !== n.person.mount) n.person.mount.add(m); }
    n.pRm = kR;
  }
  const kL = carry & 1 && !BUSY_L[mode] ? n.bagK : null;
  if (kL !== (n.pL ? n.pL.userData.k : null)) { give(n.pL); n.pL = null; if (kL) { const m = n.pL = take(kL); m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1 / n.person.scaleH); mountL(n.person).add(m); } }
}
export function dropProps(n) { give(n.pR); give(n.pL); n.pR = n.pL = null; n.pRm = null; }

// ---------------------------------------------------------------- places: benches, shops, walls, the sea
let benches = null; const BG = new Map(), bk = (x, z) => Math.floor(x / 48) * 65536 + Math.floor(z / 48);
function initBenches() { benches = []; for (const v of veg) if (v.type === 'bench' && v.y !== undefined) { const b = { x: v.x, z: v.z, y: v.y, s: v.s || 1, yaw: v.yaw, occ: null }; benches.push(b); const k = bk(b.x, b.z); let a = BG.get(k); if (!a) BG.set(k, a = []); a.push(b); } }
function benchNear(x, z, r) {
  if (!benches) initBenches(); let best = null, bd = r * r;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = BG.get(bk(x + i * 48, z + j * 48)); if (a) for (const b of a) { const d = (b.x - x) ** 2 + (b.z - z) ** 2; if (d < bd && !b.occ && !pointBlocked(b.x + Math.sin(b.yaw) * 0.9, b.y + 1, b.z + Math.cos(b.yaw) * 0.9) && pointBlocked(b.x, groundY(b.x, b.z) + 0.5, b.z)) { bd = d; best = b; } } }   // (still standing: its collider is there)
  return best;
}
// shops people can walk into (the robbable places with a room; the beach ice-cream kiosk is served through the hatch)
function shopNear(x, z, r) { let best = null, bd = r; for (const P of G.rooms || []) { const q = P.q; if (!q || q.room !== P || q.type === 'bank' || q.type === 'jewel') continue; const d = H(P.out[0] - x, P.out[2] - z); if (d < bd && P.d < 150) { bd = d; best = q; } } return best; }
function shoppersAt(q) { let k = 0; for (const n of G.peds) if (n.job && n.job.q === q) k++; return k; }
// open water (or a long way down) in some direction: the angle to look at, or null
function viewDir(p) {
  let best = null, bc = 0; for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.2, sx = Math.sin(a), sz = Math.cos(a); let c = 0; for (const d of [22, 45, 70]) { const y = groundY(p.x + sx * d, p.z + sz * d); if (y < -1.2 || y < p.y - d * 0.3) c++; } if (c > bc) { bc = c; best = a; } }   // the sea / a lake, or a long way down (a hill top)
  return bc >= 2 ? best : null;
}
// a building wall close by: { x, z, a } (a = the direction from the person to the wall), or null
function wallNear(p, maxR, out = {}) {
  for (let r = 0.8; r <= maxR; r += 0.9) for (let i = 0; i < 8; i++) {
    const a = i * 0.785, sx = Math.sin(a), sz = Math.cos(a), x = p.x + sx * r, z = p.z + sz * r, y = groundY(p.x, p.z);
    if (!boxAt(x, y + 1.4, z) || !boxAt(x, y + 3.2, z) || !boxAt(x + sz * 0.9, y + 1.4, z - sx * 0.9) || !boxAt(x - sz * 0.9, y + 1.4, z + sx * 0.9)) continue;
    let d = r; while (d > 0.1 && boxAt(p.x + sx * (d - 0.1), y + 1.4, p.z + sz * (d - 0.1))) d -= 0.1;   // the wall's surface
    if (pointBlocked(p.x + sx * (d - 0.6), y + 1, p.z + sz * (d - 0.6))) continue;
    out.x = p.x + sx * d; out.z = p.z + sz * d; out.a = a; return out;
  }
  return null;
}
// the traffic road segment a -> b closest to a parked car, driving the way the car points: { a, b, d }
function segNear(x, z, yaw) {
  let best = null, bd = 1e9; const sy = Math.sin(yaw), cy = Math.cos(yaw);
  for (const a of nodes) { if (!a.t || Math.abs(a.x - x) > 160 || Math.abs(a.z - z) > 160) continue;
    for (const b of a.links) { if (!b.t) continue; let dx = b.x - a.x, dz = b.z - a.z; const l = H(dx, dz) || 1; dx /= l; dz /= l; if (dx * sy + dz * cy < 0.3) continue;
      const t = clamp((x - a.x) * dx + (z - a.z) * dz, 0, l), d = H(a.x + dx * t - x, a.z + dz * t - z); if (d < bd) { bd = d; best = { a, b, d }; } } }
  return best;
}
const inView = (x, z, cosMin = 0.45) => { const c = G.camera.position, dx = x - c.x, dz = z - c.z, l = H(dx, dz) || 1; return (dx * camDir.x + dz * camDir.z) / l > cosMin; };

// ---------------------------------------------------------------- idle activities (state 'stand')
// at a street corner / path point: what to do for a while, by place, time of day and weather. Far from the camera: the old idle / phone.
export function pickIdle(n) {
  n.state = 'stand'; n.face = null; n.faceA = null;
  if (n.dist > 90) { n.act = R() < 0.4 ? 'phone' : 'idle'; n.timer = 4 + R() * 10; return; }
  const w = [['phone', 18], ['call', 12], ['watch', 5], ['stretch', 3], ['idle', 8]], p = n.pos;
  if (rain()) { w.length = 0; w.push(['phone', 3], ['call', 3], ['idle', 2]); }
  if (sunny()) w.push(['shade', 10]);
  const vd = R() < 0.6 ? viewDir(p) : null; if (vd !== null && !rain()) w.push(['binoc', 22], ['photo', 12]);
  let tot = 0; for (const e of w) tot += e[1]; let r = R() * tot, act = 'idle'; for (const e of w) if ((r -= e[1]) < 0) { act = e[0]; break; }
  if (act === 'idle' && !rain()) { const wl = wallNear(p, 1.2); if (wl) { act = 'lean'; n.faceA = wl.a + Math.PI; p.x = wl.x - Math.sin(wl.a) * 0.42; p.z = wl.z - Math.cos(wl.a) * 0.42; } }
  if ((act === 'binoc' || act === 'photo') && vd !== null) n.faceA = vd;
  n.act = act; n.timer = act === 'watch' ? 2.5 + R() * 1.5 : act === 'stretch' ? 4 + R() * 2 : act === 'binoc' ? 9 + R() * 10 : act === 'lean' ? 12 + R() * 16 : 5 + R() * 10;
  count(stats.idle, act);
}
// two people walking past each other stop to chat; someone waves at a person a bit away
function startChat(a, b) { for (const [x, y] of [[a, b], [b, a]]) { x.state = 'stand'; x.act = 'talk'; x.timer = 8 + R() * 10; x.face = y; x.faceA = null; } b.act = R() < 0.5 ? 'talk' : 'idle'; b.timer = a.timer; count(stats.idle, 'chat'); }
function startWave(a, b) { a.state = 'stand'; a.act = 'wave'; a.timer = 2.2 + R(); a.face = b; a.faceA = null; count(stats.idle, 'wave'); }

// ---------------------------------------------------------------- jobs (state 'act')
function setJob(n, job) { if (n.job) endJob(n); n.job = job; job.t = 0; n.state = 'act'; n.st0 = 'act'; n.face = null; count(stats.jobs, job.k); return job; }
// a job is over (done, or the person was scared off / held up / knocked down): clean up whatever it holds
export function endJob(n) {
  const J = n.job; if (!J) return; n.job = null; n.shopper = false; n.hands = false; n.cuffed = false;
  if (J.bench && J.bench.occ === n) { J.bench.occ = null; if (J.step === 'sit') { n.pos.x = J.bench.x + Math.sin(J.bench.yaw) * 0.8; n.pos.z = J.bench.z + Math.cos(J.bench.yaw) * 0.8; } }
  if (J.v && J.step === 'in') J.v.doorT[0] = 0;
  if (n.state === 'act') { n.state = 'walk'; n.target = null; }
  if (J.other && J.other.job && J.other.job.other === n && J.k === 'fight' && J.other.job.step !== 'leave') endJob(J.other);
}
// the frame's walk target / pose for a person with a job; returns true when it placed and animated the body itself
export function stepJob(n, dt) {
  const J = n.job, o = JO, p = n.pos; J.t += dt; o.tx = null; o.sp = 1.45; o.mode = 'idle'; o.punch = 0; o.fx = null;
  const go = (x, z, sp = 1.45) => { o.tx = x; o.tz = z; o.sp = sp; return H(x - p.x, z - p.z); };
  const face = (x, z) => { o.fx = x; o.fz = z; };
  switch (J.k) {
    case 'sit': {   // walk to a free bench, sit down, get up after a while
      const b = J.bench;
      if (J.step === 'go') { if (go(b.x + Math.sin(b.yaw) * 0.85, b.z + Math.cos(b.yaw) * 0.85) < 0.45 || (J.t > 6 && H(b.x - p.x, b.z - p.z) < 1.6)) { J.step = 'sit'; J.t = 0; J.dur = 15 + R() * 30; } else if (J.t > 25) endJob(n); return false; }
      const g = n.person.group, k = Math.min(1, J.t / 0.6); n.yaw += angDiff(b.yaw, n.yaw) * Math.min(1, dt * 10);
      p.x = b.x + Math.sin(b.yaw) * (0.85 - 0.75 * k); p.z = b.z + Math.cos(b.yaw) * (0.85 - 0.75 * k);
      if (n.dist < 120) animate(n.person, dt, { mode: k < 1 ? 'idle' : 'bench', time: G.now }, 6);
      g.position.set(p.x, Math.max(groundY(p.x, p.z), b.y + 0.02) * (1 - k) + (b.y + 0.48 * b.s - 0.44) * k, p.z); g.rotation.set(0, n.yaw, 0);
      if (n.dist < 120) syncProps(n, 'bench', 0);
      if (J.t > J.dur) endJob(n);
      return true;
    }
    case 'shop': case 'errand': return stepErrand(n, J, dt, go, face);
    case 'fight': return stepFight(n, J, dt, go, face);
    case 'thief': {   // sneak up behind someone, snatch the bag / wallet, run
      const v = J.victim;
      if (J.step === 'stalk') {
        if (!v || v.removed || v.dead || v.rag || v.state === 'flee' || J.t > 30) { endJob(n); return false; }
        const fx_ = Math.sin(v.yaw), fz = Math.cos(v.yaw), d = go(v.pos.x - fx_ * 0.7, v.pos.z - fz * 0.7, Math.max(1.9, (v.speed || 1.4) * 1.5));
        if (d < 0.55 || H(v.pos.x - p.x, v.pos.z - p.z) < 0.8) { J.step = 'snatch'; J.t = 0; n.punchT = 1; snatched(n, v); }
      } else if (J.step === 'snatch') { o.mode = 'reach'; if (J.t > 0.45) { J.step = 'run'; J.t = 0; } }
      else { const f = J.from, dx = p.x - f.x, dz = p.z - f.z, l = H(dx, dz) || 1; go(p.x + dx / l * 8 + Math.sin(J.wig + J.t) * 2, p.z + dz / l * 8 + Math.cos(J.wig + J.t) * 2, CROOK_RUN); if (J.t > 18) endJob(n); }
      return false;
    }
    case 'robbed': {   // the victim: angry, then phones the police
      if (J.t < 2.6) { o.mode = 'angry'; face(J.at.pos.x, J.at.pos.z); } else { o.mode = 'call'; if (!J.called) { J.called = true; crime(J.at, 'thief', n); } }
      if (J.t > 9) endJob(n); return false;
    }
    case 'graffiti': {
      if (J.step === 'go') { if (go(J.x, J.z) < 0.35 || J.t > 25) { J.step = 'spray'; J.t = 0; J.dur = 10 + R() * 5; n.crook = { kind: 'graffiti', t: G.now }; count(stats.crimes, 'graffiti'); crime(n, 'graffiti'); } }
      else if (J.step === 'spray') {
        o.mode = 'spray'; face(J.wx, J.wz);
        if ((J.puff -= dt) <= 0 && n.dist < 90) { J.puff = 0.07; const s = Math.sin(G.now * 2.6), c = J.col; v3.set(J.wx - Math.sin(J.a) * 0.08 + Math.cos(J.a) * (Math.sin(G.now * 1.7) * 0.35), groundY(p.x, p.z) + 1.35 + s * 0.3, J.wz - Math.cos(J.a) * 0.08 - Math.sin(J.a) * (Math.sin(G.now * 1.7) * 0.35)); fx.spawn(v3.x, v3.y, v3.z, (R() - 0.5) * 0.3, (R() - 0.5) * 0.2, (R() - 0.5) * 0.3, 0.9, 0.07, 0.25, c[0], c[1], c[2], 0.85); }
        if (J.t > J.dur) { J.step = 'off'; J.t = 0; }
      } else { const dx = p.x - J.wx, dz = p.z - J.wz, l = H(dx, dz) || 1; go(p.x + dx / l * 6 + Math.sin(J.a) * 4, p.z + dz / l * 6 + Math.cos(J.a) * 4, 1.9); if (J.t > 12) endJob(n); }
      return false;
    }
    case 'evade': {   // running from the officer; gives up after a while when they are close
      const c = J.from, dx = p.x - c.pos.x, dz = p.z - c.pos.z, l = H(dx, dz) || 1; go(p.x + dx / l * 8, p.z + dz / l * 8, CROOK_RUN);
      if (c.removed || c.dead) endJob(n); else if (J.t > 14 && c.cop) { if (l < 14) setJob(n, { k: 'surrender' }); else if (J.t > 30) endJob(n); } else if (J.t > 25) endJob(n);
      return false;
    }
    case 'cuffed': return stepCuffed(n, J, dt, go, face);
    case 'surrender': { o.mode = 'idle'; n.hands = true; if (J.t > 25) endJob(n); return false; }
    case 'arrest': return stepCop(n, J, dt, go, face);
    case 'angry': return stepAngry(n, J, dt, go, face);
    case 'cartheft': return stepCarTheft(n, J, dt, go, face);
    case 'hide': {   // a customer in a shop that is being robbed: hands up or down on the floor, then out of there
      if (J.up) { n.hands = true; face(G.player.pos.x, G.player.pos.z); } else o.mode = 'cower';
      if (J.t > J.dur) { endJob(n); n.scare(G.player.pos, 9); } return false;
    }
    case 'film': { o.mode = J.call ? 'call' : 'photo'; const t = J.at; if (t && !t.removed) face(t.pos.x, t.pos.z); if (J.t > J.dur) endJob(n); return false; }
  }
  endJob(n); return false;
}

// ---- shopping, and the errand of a driver who parked (a shop or a short stroll + an idle activity, then back to the car) ----
// steps: (out of the car) -> go -> enter -> browse -> leave -> (back -> in) ; hatch kiosks: go -> browse
function stepErrand(n, J, dt, go, face) {
  const o = JO, p = n.pos, q = J.q, P = q && q.room, v = J.v;
  switch (J.step) {
    case 'out': {   // from the seat to the door
      const g = n.person.group, k = Math.min(1, J.t / 0.5); v.doorT[0] = 1.15; if (J.t < 0.05 && n.dist < 60) sfx.door();
      v.seatWorld(v3); v3.y += 0.1 - seatH(n.person, 'sit'); v.doorPoint(1, w3); w3.y = groundY(w3.x, w3.z);
      g.position.lerpVectors(v3, w3, k); g.position.y += Math.sin(k * Math.PI) * 0.15; n.yaw = v.yaw + 0.9 * k; g.rotation.set(0, n.yaw, 0);
      if (n.dist < 120) animate(n.person, dt, { mode: k < 0.5 ? 'sit' : 'idle', time: G.now, recline: v.recline }, 9);
      p.set(w3.x, w3.y, w3.z);
      if (k >= 1) { J.step = J.q ? 'go' : 'stroll'; J.t = 0; J.door = 0.6; if (!J.q) { const a = v.yaw + Math.PI / 2 + rr(-0.6, 0.6), d = rr(10, 20); J.x = p.x + Math.sin(a) * d; J.z = p.z + Math.cos(a) * d; for (let i = 0; i < 6 && pointBlocked(J.x, groundY(J.x, J.z) + 1, J.z); i++) { const b = v.yaw + rr(-2.5, 2.5); J.x = p.x + Math.sin(b) * d; J.z = p.z + Math.cos(b) * d; } } }
      return true;
    }
    case 'stroll': if (go(J.x, J.z) < 0.6 || J.t > 20) { J.step = 'idle'; J.t = 0; J.act = pick(['phone', 'call', 'phone', 'watch', 'idle']); J.dur = J.act === 'watch' ? 4 : 6 + R() * 8; } break;
    case 'idle': o.mode = J.act; if (J.t > J.dur) { J.step = 'back'; J.t = 0; } break;
    case 'go': {
      if (!P) { endJob(n); return false; }
      if (go(P.out[0], P.out[2]) < 0.7 || (J.t > 40)) {
        J.t = 0; if (P.hatch) { J.step = 'browse'; J.dur = 5 + R() * 4; }
        else if (shoppersAt(q) > 3 || robNow()) { J.step = v ? 'back' : 'done'; }
        else { J.step = 'enter'; n.shopper = true; const lx = clamp(rr(-2, 2), P.xa + 1.2, P.xb - 1.2), lz = P.z0 + 1.3 + R() * 1.6, w = P.B.w(lx, 0, lz); J.x = w[0]; J.z = w[2]; }
      }
      break;
    }
    case 'enter': n.shopper = true; if (go(J.x, J.z, 1.3) < 0.5 || J.t > 14) { J.step = 'browse'; J.t = 0; J.dur = 7 + R() * 9; J.fa = R() * 6.28; } break;
    case 'browse':
      o.mode = P && P.hatch ? 'idle' : J.t % 5 < 0.6 ? 'reach' : 'idle';
      if (P && P.hatch) face(P.dc[0], P.dc[2]); else { o.fx = p.x + Math.sin(J.fa + Math.sin(J.t * 0.2) * 1.5); o.fz = p.z + Math.cos(J.fa + Math.sin(J.t * 0.2) * 1.5); }
      if (J.t > J.dur) { J.t = 0; if (P.hatch) { J.step = v ? 'back' : 'done'; } else { J.step = 'leave'; if (J.lift) { n.crook = { kind: 'shoplift', t: G.now, q }; n.tough = false; count(stats.crimes, 'shoplift'); } } }
      break;
    case 'leave': {
      n.shopper = true; const lift = J.lift;
      if (go(P.out[0], P.out[2], lift ? CROOK_RUN : 1.45) < 0.8 || J.t > 25) {
        n.shopper = false; if (!P.hatch && !lift) { n.bag = true; n.bagK = pick(['bag', 'bag2', 'bag3']); }
        if (lift) { if (n.dist < 50) G.hud.msg('»Stoppa tjuven!« – någon snattade i ' + q.name); crime(n, 'shoplift'); setJob(n, { k: 'evade', from: { pos: { x: P.inn[0], z: P.inn[2] } } }); return false; }
        J.step = v ? 'back' : 'done'; J.t = 0;
      }
      break;
    }
    case 'back': {
      if (!v || v.destroyed || v.driver || !G.vehicles.includes(v) || H(v.pos.x - J.px, v.pos.z - J.pz) > 2.5) { setJob(n, { k: 'angry', at: v && !v.destroyed ? v : null, x: J.px, z: J.pz, dur: 4 }); return false; }   // the car is gone (stolen? you!)
      if (J.stay) { endJob(n); return false; }
      v.doorPoint(1, v3); if (go(v3.x, v3.z) < 0.35 || (J.t > 30 && H(v3.x - p.x, v3.z - p.z) < 2)) { J.step = 'in'; J.t = 0; J.from = p.clone(); J.y0 = n.yaw; }
      break;
    }
    case 'in': {   // door open, into the seat, drive off
      if (v.driver || v.destroyed) { endJob(n); return false; }
      const g = n.person.group, k = Math.min(1, J.t / 0.5); v.doorT[0] = 1.15; v.wake(); if (J.t < 0.05 && n.dist < 60) sfx.door();
      v.seatWorld(v3); v3.y += 0.1 - seatH(n.person, 'sit'); g.position.lerpVectors(J.from, v3, k); g.position.y += Math.sin(k * Math.PI) * 0.18;
      g.rotation.set(0, J.y0 + angDiff(v.yaw, J.y0) * k, 0); if (n.dist < 120) animate(n.person, dt, { mode: k > 0.4 ? 'sit' : 'idle', time: G.now, recline: v.recline }, 10);
      if (k >= 1) { v.kerb = false; const look = { ...n.person.look, model: n.person.tpl.model }; J.step = 'gone'; n.job = null; n.state = 'walk'; n.remove(); const d = makeDriver(v, J.prev, J.next, look); d.wait = 1.2; door(v, 0, 0.35); if (n.dist < 60) sfx.door();  }
      return true;
    }
    default: endJob(n); return false;
  }
  if (v && J.door > 0 && (J.door -= dt) <= 0) { v.doorT[0] = 0; if (n.dist < 60) sfx.door(); }
  return false;
}
function stepAngry(n, J, dt, go, face) {   // looking at the dent / at whoever did it, shaking a fist, then back in (or walk off)
  const o = JO, a = J.at, v = J.v;
  if (J.step === 'look') { const d = go(J.x, J.z); if (d < 0.5 || J.t > 6) { J.step = 'inspect'; J.t = 0; } return false; }
  if (J.step === 'inspect') { o.mode = 'inspect'; if (v) face(v.pos.x, v.pos.z); if (J.t > 2.5) { J.step = 'shout'; J.t = 0; } return false; }
  o.mode = 'angry'; const t = J.who && !J.who.dead ? J.who : null;
  if (t) face(t.pos.x, t.pos.z); else if (a) face(a.pos.x, a.pos.z); else face(J.x, J.z);
  if (J.t > (J.dur || 4)) { if (v && J.prev && !v.driver && !v.destroyed && G.vehicles.includes(v)) setJob(n, { k: 'errand', v, step: 'back', prev: J.prev, next: J.next, px: v.pos.x, pz: v.pos.z }); else endJob(n); }
  return false;
}

// ---------------------------------------------------------------- drivers: park at the kerb, run an errand, come back
// A traffic car close to the camera pulls in at the kerb (a free stretch away from junctions, only on streets wide enough to keep a
// lane open past it), the driver gets out (door, seat -> street), goes to a shop or strolls a bit, comes back and drives off - or
// leaves the car (it goes away with the normal clean-up). Parked cars are skipped by the traffic's "car ahead" check.
const kerbs = () => { let k = 0; for (const v of G.vehicles) if (v.kerb) k++; return k; };
function kerbOff(a, b) {   // lane offset of the kerb lane on segment a -> b, or 0 = no room to park there
  if (a.lane == null) return a.city && b.city && Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 40 ? 5.6 : 0;   // island: the city streets (long straight blocks) have parking lanes at 4.3-6.8 m
  const off = a.lane / 0.24 / 2 - 1.15; return off - a.lane >= 1.9 ? off : -(a.lane / 0.24 / 2 + 1.3);   // Gnesta: lane = 0.24 x road width; a narrow street: off the road on the verge (negative = check the ground there)
}
function tryPark() {
  if (kerbs() >= 3) return false; const pl = G.player.pos;
  for (let tries = 0; tries < 6; tries++) {
    const d = pick(drivers); if (!d || d.park || d.chase || d.reckless > 0 || d.v.cop || d.v.kind !== 'car' || !d.v.active || d.v.style || d.v.owned) continue;
    const v = d.v, dist = H(v.pos.x - pl.x, v.pos.z - pl.z); if (dist < 25 || dist > 150) continue;
    // follow the road ahead (no junction on the way, nor for 18 m after the spot) to a point 28-43 m ahead
    let A = d.prev, B = d.next, dx = B.x - A.x, dz = B.z - A.z, l = H(dx, dz) || 1; dx /= l; dz /= l;
    let pos = clamp((v.pos.x - A.x) * dx + (v.pos.z - A.z) * dz, 0, l), need = 28 + R() * 15, ok = true, x = 0, z = 0, sA = null, sB = null, sdx = 0, sdz = 0;
    for (let k = 0; k < 40; k++) {
      const rest = l - pos;
      if (!sA && need <= rest) { x = A.x + dx * (pos + need); z = A.z + dz * (pos + need); sA = A; sB = B; sdx = dx; sdz = dz; need = 18 - (rest - need); if (need <= 0) break; }
      else if (sA) { need -= rest; if (need <= 0) break; } else need -= rest;
      if (B.links.length !== 2) { ok = false; break; }   // a junction (or a dead end): not here
      const C = B.links[0] === A ? B.links[1] : B.links[0]; if (!C.t) { ok = false; break; }
      A = B; B = C; dx = B.x - A.x; dz = B.z - A.z; l = H(dx, dz) || 1; dx /= l; dz /= l; pos = 0;
    }
    if (!ok || !sA) continue;
    let off = kerbOff(sA, sB); if (!off) continue; const verge = off < 0; off = Math.abs(off);
    const lane = sA.lane ?? 3.3, lx = x - sdz * lane, lz = z + sdx * lane; x -= sdz * off; z += sdx * off; const y = groundY(x, z);
    if (verge) { const ly = groundY(lx, lz); let flat = y > -0.4 && Math.abs(y - ly) < 0.3; for (const k of [-2.4, 2.4]) flat = flat && Math.abs(groundY(x + sdx * k, z + sdz * k) - ly) < 0.35; if (!flat) continue; }   // (flat, dry ground level with the road)
    if (G.vehicles.some(o => o !== v && H(o.pos.x - x, o.pos.z - z) < 8.5) || pointBlocked(x, y + 1, z) || pointBlocked(x + sdx * 2.4, y + 1, z + sdz * 2.4) || pointBlocked(x - sdx * 2.4, y + 1, z - sdz * 2.4)) continue;
    d.park = { x, z, off }; count(stats.jobs, 'park'); return true;
  }
  return false;
}
// called by the Driver (js/npc.js) when the car stands still at the kerb: the driver gets out
export function parked(d) {
  const v = d.v, i = drivers.indexOf(d); if (i >= 0) drivers.splice(i, 1);
  const look = v.rider ? { ...v.rider.look, model: v.rider.tpl.model } : undefined;
  v.driver = null; v.input.t = 0; v.input.s = 0; v.input.hb = true; v.kerb = true; v.removeRider();
  v.seatWorld(v3); const n = new Ped(v3.x, v3.z, { look }); n.tough = false;
  const pl = G.player.pos, q = R() < 0.55 ? shopNear(v.pos.x, v.pos.z, 70) : null;
  setJob(n, { k: 'errand', v, step: 'out', prev: d.prev, next: d.next, px: v.pos.x, pz: v.pos.z, q: q && q.room && !q.room.hatch ? q : null, stay: R() < 0.3 });
  n.dist = H(n.pos.x - pl.x, n.pos.z - pl.z);
}
// a driver whose car you rammed (or that you block) gets out to look at the damage and tell you off
let angryT = 0;
export function rammed(v, imp) {
  const d = v && v.driver; if (!d || !d.pickNext || v.cop || v.kind !== 'car' || G.now < angryT || imp < 6) return;
  if (H(v.pos.x - G.player.pos.x, v.pos.z - G.player.pos.z) > 45 || R() < 0.35) return;
  d.angry = 1.2;   // (js/npc.js: brakes, then calls angryOut)
}
export function blocked(d) { if (G.now < angryT || d.v.cop || d.v.kind !== 'car' || R() < 0.6) { d.stuckT = 0; return; } d.angry = 0.3; d.stuckT = 0; }
export function angryOut(d) {
  const v = d.v, i = drivers.indexOf(d); if (i >= 0) drivers.splice(i, 1); angryT = G.now + 25;
  const look = v.rider ? { ...v.rider.look, model: v.rider.tpl.model } : undefined;
  v.driver = null; v.input.t = 0; v.input.s = 0; v.input.hb = true; v.removeRider(); door(v, 0, 0.9);
  v.doorPoint(1, v3); const n = new Ped(v3.x, v3.z, { look }); n.tough = false; n.yaw = v.yaw + Math.PI / 2;
  const pl = G.player, src = pl.vehicle || pl, dx = src.pos.x - v.pos.x, dz = src.pos.z - v.pos.z, l = H(dx, dz) || 1, r = v.spec.r * 0.9 + 0.6;
  setJob(n, { k: 'angry', v, at: v, who: pl, step: 'look', x: v.pos.x + dx / l * r, z: v.pos.z + dz / l * r, prev: d.prev, next: d.next, dur: 3.5 + R() * 2 });
  if (n.dist < 40) sfx.door();
}

// ---------------------------------------------------------------- fights
function stepFight(n, J, dt, go, face) {
  const o = JO, b = J.other, p = n.pos;
  if (!b || b.removed || b.dead) { endJob(n); return false; }
  if (J.role === 'b') {   // the one who gets hit: waits, argues back, then gets away
    face(b.pos.x, b.pos.z); o.mode = J.step === 'argue' ? (J.t % 2 < 1.1 ? 'angry' : 'talk') : 'idle';
    if (J.t > 25) endJob(n); return false;
  }
  if (J.step === 'approach') { if (go(b.pos.x, b.pos.z, 1.7) < 1.05) { J.step = 'argue'; J.t = 0; if (b.job && b.job.other === n) { b.job.step = 'argue'; b.job.t = 0; } } else if (J.t > 18) endJob(n); return false; }
  if (J.step === 'argue') { o.mode = 'angry'; face(b.pos.x, b.pos.z); if (J.t > 3.2) { J.step = 'hit'; J.t = 0; J.hits = 0; J.next = 0; n.crook = { kind: 'fight', t: G.now }; crime(n, 'fight'); } return false; }
  if (J.step === 'hit') {
    face(b.pos.x, b.pos.z); o.punch = n.punchT; const d = H(b.pos.x - p.x, b.pos.z - p.z);
    if (d > 1.15 && !b.rag) go(b.pos.x, b.pos.z, 2.2);
    if (J.t >= J.next && d < 1.4 && !b.rag) {
      n.punchT = 1; J.next = J.t + 0.95; J.hits++;
      J.land = J.t + 0.16;   // the fist lands a moment later
    }
    if (J.land && J.t >= J.land) {
      J.land = 0;
      if (!b.removed && !b.dead && !b.rag && !n.rag) { sfx.punch(); const dx = b.pos.x - n.pos.x, dz = b.pos.z - n.pos.z, l = H(dx, dz) || 1;
        b.hp = Math.max(18, b.hp - 9); b.hitFrom = n.pos;
        if (J.hits >= 2 && R() < 0.65) b.knock(dx / l * 3.4, 1.4, dz / l * 3.4, 0.65);
        else { b.stagT = 0.7; b.stagFwd = false; b.vx += dx / l * 2.6; b.vz += dz / l * 2.6; }
        if (J.hits === 1) bystanders(n, b); }
    }
    if (J.hits >= 2 && J.t > J.next - 0.2) { J.step = 'leave'; J.t = 0; if (b.job && b.job.other === n) { const bj = b.job; b.job = null; b.state = 'walk'; if (!b.rag) b.scare(n.pos, 7); else b.hitFrom = n.pos; bj.other = null; } }
    return false;
  }
  // walk off (quickly) away from the victim
  const dx = p.x - b.pos.x, dz = p.z - b.pos.z, l = H(dx, dz) || 1; go(p.x + dx / l * 6 + Math.sin(J.wig) * 3, p.z + dz / l * 6 + Math.cos(J.wig) * 3, 2.6); if (J.t > 14) endJob(n);
  return false;
}
// people around a fight / a theft: some film it with the phone, some back off, some run
function bystanders(a, b) {
  for (const n of G.peds) {
    if (n === a || n === b || !civ(n) || n.job || n.state === 'report' || n.state === 'flee' || n.state === 'held') continue;
    const d = H(n.pos.x - a.pos.x, n.pos.z - a.pos.z); if (d > 20) continue; const r = R();
    if (r < 0.4 && d > 3) setJob(n, { k: 'film', at: a, dur: 6 + R() * 6 });
    else if (r < 0.8) n.scare(a.pos, d < 6 ? 5 : 2.5);
  }
}

// ---------------------------------------------------------------- crimes (the director starts one now and then)
function snatched(t, v) {
  t.crook = { kind: 'thief', t: G.now, victim: v }; t.tough = false; t.job.from = { x: v.pos.x, z: v.pos.z }; t.job.wig = R() * 6;
  if (v.job) endJob(v); setJob(v, { k: 'robbed', at: t }); sfx.punch && v.dist < 40 && sfx.punch();
  if (t.dist < 55) G.hud.msg('»Stoppa tjuven!« – en ficktjuv springer iväg');
  count(stats.crimes, 'thief');
}
const near = (cMin, dMin, dMax) => { const a = []; for (const n of G.peds) if (civ(n) && n.state === 'walk' && !n.job && !n.crook && n.dist > dMin && n.dist < dMax && !n.mugged && (cMin < -1 || inView(n.pos.x, n.pos.z, cMin))) a.push(n); return a.length || cMin < -1 ? a : near(-2, dMin, dMax * 0.8); };   // (in view of the camera if possible)
function startFight() {
  for (const n of near(0.5, 12, 55)) for (const m of G.peds) {
    if (m === n || !civ(m) || m.state !== 'walk' || m.job || m.crook) continue; const d = H(m.pos.x - n.pos.x, m.pos.z - n.pos.z); if (d < 3 || d > 14) continue;
    setJob(n, { k: 'fight', role: 'a', other: m, step: 'approach', wig: R() * 6 }); n.tough = false; setJob(m, { k: 'fight', role: 'b', other: n, step: 'wait' });
    count(stats.crimes, 'fight'); return true;
  }
  for (const n of near(0.5, 12, 55)) {   // nobody close enough: somebody comes along the path behind them
    const bx = n.pos.x - Math.sin(n.yaw) * 9, bz = n.pos.z - Math.cos(n.yaw) * 9; if (pointBlocked(bx, groundY(bx, bz) + 1, bz) || groundY(bx, bz) < -0.5) continue;
    const m = new Ped(bx, bz); m.dist = n.dist; m.yaw = n.yaw; setJob(m, { k: 'fight', role: 'a', other: n, step: 'approach', wig: R() * 6 }); m.tough = false; setJob(n, { k: 'fight', role: 'b', other: m, step: 'wait' });
    count(stats.crimes, 'fight'); return true;
  }
  return false;
}
function startThief() {
  const vs = near(0.5, 10, 50); if (!vs.length) return false; const v = pick(vs);
  // the thief: somebody walking close behind, or a new person coming round the corner behind the victim
  let t = null; for (const n of G.peds) if (n !== v && civ(n) && n.state === 'walk' && !n.job && !n.crook && H(n.pos.x - v.pos.x, n.pos.z - v.pos.z) < 18) { t = n; break; }
  if (!t) { const bx = v.pos.x - Math.sin(v.yaw) * 9, bz = v.pos.z - Math.cos(v.yaw) * 9; if (pointBlocked(bx, groundY(bx, bz) + 1, bz)) return false; t = new Ped(bx, bz, { look: { shirt: 0x222428, sleeve: 'long', on: ['acc_beanie'] } }); t.dist = v.dist; }
  setJob(t, { k: 'thief', victim: v, step: 'stalk' }); t.tough = false; return true;
}
function startGraffiti() {
  const W = {};
  for (const n of near(0.4, 10, 50)) { const w = wallNear(n.pos, 6, W); if (!w) continue; const cols = [[0.95, 0.2, 0.6], [0.2, 0.8, 0.95], [1, 0.85, 0.1], [0.4, 0.95, 0.3]];
    setJob(n, { k: 'graffiti', step: 'go', x: w.x - Math.sin(w.a) * 0.55, z: w.z - Math.cos(w.a) * 0.55, wx: w.x, wz: w.z, a: w.a, puff: 0, col: pick(cols) }); n.tough = false; return true; }
  return false;
}
function startShoplift() {
  for (const n of near(-2, 8, 70)) { const q = shopNear(n.pos.x, n.pos.z, 60); if (!q || q.room.hatch || shoppersAt(q) > 2) continue; setJob(n, { k: 'shop', q, step: 'go', lift: true }); return true; }
  return false;
}
function startSpeeder() {
  const pl = G.player.pos; for (let k = 0; k < 8; k++) { const d = pick(drivers); if (!d || d.v.cop || d.park || d.chase || d.reckless > 0 || d.v.kind === 'cycle') continue; const dist = H(d.v.pos.x - pl.x, d.v.pos.z - pl.z); if (dist < 50 || dist > 220) continue; d.reckless = 45; d.v.crookCar = { kind: 'speed', t: G.now }; count(stats.crimes, 'speed'); return true; }
  return false;
}
function startCarTheft() {
  const pl = G.player.pos; let car = null, bd = 1e9;
  for (const v of G.vehicles) {
    if (v.driver || v.destroyed || v.cop || v.kind !== 'car' || !v.active || v.owned || v.style || v.bought || v.hp < v.maxHp * 0.6 || !(v.kerb || v.home) || v.home && v.home.roof || v.tow) continue;
    const d = H(v.pos.x - pl.x, v.pos.z - pl.z); if (d < 12 || d > 90) continue; const sc = d + (inView(v.pos.x, v.pos.z, 0.3) ? 0 : 60);   // (in view if possible)
    if (sc < bd) { const sg = segNear(v.pos.x, v.pos.z, v.yaw); if (sg && sg.d < 12) { bd = sc; car = v; car.seg = sg; } }
  }
  if (!car) return false; car.doorPoint(1, v3); if (pointBlocked(v3.x, v3.y + 1, v3.z)) return false;
  let t = null; for (const n of G.peds) if (civ(n) && n.state === 'walk' && !n.job && !n.crook && H(n.pos.x - car.pos.x, n.pos.z - car.pos.z) < 40) { t = n; break; }
  if (!t) { for (let i = 0; i < 6 && !t; i++) { const a = R() * 6.28, x = car.pos.x + Math.sin(a) * 14, z = car.pos.z + Math.cos(a) * 14; if (!pointBlocked(x, groundY(x, z) + 1, z) && groundY(x, z) > -0.5 && !inView(x, z, 0.5)) { t = new Ped(x, z, { look: { shirt: 0x2a2e36, sleeve: 'long', on: ['acc_cap'] } }); t.dist = H(x - pl.x, z - pl.z); } } }
  if (!t) return false; setJob(t, { k: 'cartheft', v: car, step: 'go' }); t.tough = false; return true;
}
function stepCarTheft(n, J, dt, go, face) {
  const v = J.v, o = JO;
  if (!v || v.driver || v.destroyed || !G.vehicles.includes(v)) { endJob(n); return false; }
  v.doorPoint(1, v3);
  if (J.step === 'go') { if (go(v3.x, v3.z, 1.7) < 0.4 || (J.t > 25 && H(v3.x - n.pos.x, v3.z - n.pos.z) < 1.5)) { J.step = 'open'; J.t = 0; n.crook = { kind: 'cartheft', t: G.now }; } else if (J.t > 35) endJob(n); return false; }
  if (J.step === 'open') {   // fiddles with the lock, the alarm goes off
    o.mode = 'reach'; face(v.pos.x, v.pos.z); n.pos.x = v3.x; n.pos.z = v3.z;
    if (J.t > 0.8 && !J.alarm) { J.alarm = 1; v.doorT[0] = 1.15; if (n.dist < 60) sfx.door(); count(stats.crimes, 'cartheft'); if (n.dist < 60) G.hud.msg('En biltjuv tar en bil!'); }
    if (J.alarm && n.dist < 120 && (J.honk = (J.honk || 0) - dt) <= 0) { J.honk = 0.55; sfx.horn(G.camera.position.distanceTo(v.pos)); }
    if (J.t > 2.2) { J.step = 'in'; J.t = 0; J.from = n.pos.clone(); J.y0 = n.yaw; }
    return false;
  }
  const g = n.person.group, k = Math.min(1, J.t / 0.45); v.wake(); v.seatWorld(w3); w3.y += 0.1 - seatH(n.person, 'sit');
  g.position.lerpVectors(J.from, w3, k); g.rotation.set(0, J.y0 + angDiff(v.yaw, J.y0) * k, 0); if (n.dist < 120) animate(n.person, dt, { mode: 'sit', time: G.now, recline: v.recline }, 10);
  if (k >= 1) {
    const sg = v.seg || segNear(v.pos.x, v.pos.z, v.yaw), nn = sg && sg.a, next = sg && sg.b;
    if (!sg) { endJob(n); return false; }
    const look = { ...n.person.look, model: n.person.tpl.model }; v.kerb = false; if (v.home) { v.npc = true; v.npcHome = v.home; v.home = null; }   // (js/vehicles.js puts a new car back at its parking spot later)
    n.job = null; n.state = 'walk'; n.remove(); door(v, 0, 0.3); const d = makeDriver(v, nn, next, look); d.reckless = 60; d.panic = 3; v.crookCar = { kind: 'cartheft', t: G.now }; crime(v, 'cartheft');
    return true;
  }
  return true;
}

// ---------------------------------------------------------------- the police
// One NPC case at a time. Who saw it: a police officer on foot or a patrol car close by with a clear view - otherwise a witness
// phones it in and a car is sent from out of sight. The car drives up with flashing lights (the shared light-bar materials, as
// for another online player's chase), an officer gets out, runs the suspect down (a little faster than they run), hands up,
// walks them to the car and they drive away. A car (speeder / car thief) is followed until it pulls over.
let PU = null, dispT = 0; const CASES = [];
function crime(s, kind, witness) {   // s: the suspect (a Ped, or a Vehicle for the drivers)
  if (PU || G.wanted > 0 || !s || s.removed) return;
  const x = s.pos.x, z = s.pos.z; let cop = null, car = null, bd = 1e9;
  for (const n of G.peds) if (n.cop && !n.dead && !n.rag && !n.job) { const d = H(n.pos.x - x, n.pos.z - z); if (d < 55 && d < bd && lineOfSight(n.pos.x, n.pos.y + 1.6, n.pos.z, x, s.pos.y + 1.2, z)) { bd = d; cop = n; } }
  if (!cop) for (const d of drivers) { const v = d.v; if (!v.patrol || !v.cop || v.destroyed || !v.active || d.chase || v.kind !== 'car') continue; const dd = H(v.pos.x - x, v.pos.z - z); if (dd < 110 && dd < bd && lineOfSight(v.pos.x, v.pos.y + 1.4, v.pos.z, x, s.pos.y + 1.2, z)) { bd = dd; car = d; } }
  if (!cop && !car) {
    if (kind === 'speed') return;   // nobody saw it
    if (kind !== 'thief' && R() < 0.35) return;
    if (!witness) { for (const n of G.peds) if (civ(n) && n !== s && !n.job && n.state !== 'flee' && H(n.pos.x - x, n.pos.z - z) < 25) { witness = n; break; } if (witness) setJob(witness, { k: 'film', at: s, dur: 5 }).call = true; }
    PU = { s, kind, step: 'call', t: 0, wait: 5 + R() * 4 };
  } else PU = { s, kind, step: cop ? 'foot' : 'drive', t: 0, cop, d: car, v: car && car.v };
  if (PU.cop) setJob(PU.cop, { k: 'arrest', s }); if (PU.d) PU.d.chase = PU;
  count(stats.crimes, 'reported');
}
// a patrol car sent to the case: comes out of sight from the road network 110-200 m away
function dispatch() {
  const s = PU.s, x = s.pos.x, z = s.pos.z, pl = G.player.pos; let best = null;
  for (let i = 0; i < 300; i++) { const n = nodes[R() * nodes.length | 0]; if (!n.t) continue; const d = H(n.x - x, n.z - z), dp = H(n.x - pl.x, n.z - pl.z); if (d < 110 || d > 210 || dp < 90 || inView(n.x, n.z, 0.3) || G.vehicles.some(v => H(v.pos.x - n.x, v.pos.z - n.z) < 9)) continue; best = n; break; }
  if (!best) return false; const o = best.links.filter(m => m.t); if (!o.length) return false;
  let next = o[0], bs = -9; for (const m of o) { const s2 = (m.x - best.x) * (x - best.x) + (m.z - best.z) * (z - best.z); if (s2 > bs) { bs = s2; next = m; } }
  const v = new Vehicle('police', best.x, best.z, Math.atan2(next.x - best.x, next.z - best.z)); v.cop = true; v.patrol = true; G.vehicles.push(v);
  const d = makeDriver(v, best, next, COP); PU.d = d; PU.v = v; d.chase = PU; PU.step = 'drive'; PU.t = 0; return true;
}
// a police Driver (js/npc.js) on a case: straight for the suspect, feelers for walls, stop a little way off
export function chaseDrive(d, dt) {
  const v = d.v, p = v.pos, inp = v.input, C = d.chase;
  if (C !== PU || !C.s || C.step !== 'drive') { d.chase = null; inp.t = 0; return; }
  const s = C.s, car = !!s.spec, tp = s.pos, dx = tp.x - p.x, dz = tp.z - p.z, dist = H(dx, dz), sp = v.fwdSpeed, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
  const diff = angDiff(Math.atan2(dx, dz), v.yaw); let st = clamp(diff * 2.6, -1, 1);
  const blk = (a, L) => { const x = p.x + Math.sin(v.yaw + a) * L, z = p.z + Math.cos(v.yaw + a) * L; return groundY(x, z) < -0.8 || pointBlocked(x, p.y + 1.2, z); }, L = 6 + Math.abs(sp) * 0.5;
  const bl = blk(0.45, L), br = blk(-0.45, L); if (bl && !br) st = -1; else if (br && !bl) st = 1; else if (blk(0, L * 0.8)) st = diff > 0 ? 1 : -1;
  if (d.revT > 0) { d.revT -= dt; inp.t = -1; inp.s = d.revS; inp.hb = false; return; }
  const stopD = car ? 9 : 11, lim = car ? clamp(s.speed + 9, 10, 34) : clamp((dist - 8) * 0.7, 3, 15);
  if (dist < stopD && (!car || s.speed < 1.5)) { inp.t = sp > 0.5 ? -1 : 0; inp.hb = true; inp.s = 0; if (Math.abs(sp) < 0.6) C.there = true; return; }
  inp.hb = Math.abs(diff) > 1.2 && sp > 12; inp.s = st; inp.t = sp < lim ? 1 : sp > lim + 3 ? -0.7 : 0.1;
  if (Math.abs(sp) < 1 && inp.t > 0) { d.stuckT += dt; if (d.stuckT > 1.4) { d.stuckT = 0; d.revT = 1.2; d.revS = -st || 1; } } else d.stuckT = 0;
}
function copOut(v, side, crew) {   // an officer gets out of the police car
  v.toWorld(side * (v.spec.r * 0.55 + 0.9), 0, v.spec.seat[2], v3); const n = new Ped(v3.x, v3.z, { cop: true }); n.yaw = v.yaw + side * Math.PI / 2; n.dist = H(v3.x - G.player.pos.x, v3.z - G.player.pos.z);
  door(v, side > 0 ? 0 : 1, 0.9); if (n.dist < 60) sfx.door(); return n;
}
const CROOK = { thief: 'tjuven', shoplift: 'snattaren', fight: 'slagskämpen', graffiti: 'klottraren', cartheft: 'biltjuven', speed: 'fartdåren' };
function stepCop(n, J, dt, go, face) {   // run the suspect down, hands up, walk them to the car; then back in and off on patrol
  const o = JO;
  if (J.back !== undefined) {
    const v = J.back; if (!v || v.destroyed || v.driver || !G.vehicles.includes(v) || G.wanted > 0) { endJob(n); return false; }
    v.doorPoint(1, v3); if (go(v3.x, v3.z) < 0.5 || (J.t > 25 && H(v3.x - n.pos.x, v3.z - n.pos.z) < 3)) {
      n.job = null; n.remove(); door(v, 0, 0.7); if (n.dist < 60) sfx.door();
      const sg = segNear(v.pos.x, v.pos.z, v.yaw) || segNear(v.pos.x, v.pos.z, v.yaw + Math.PI); if (sg) { const d2 = makeDriver(v, sg.a, sg.b, COP); v.patrol = true; d2.wait = 1.5; }
    } else if (J.t > 40) endJob(n);
    return false;
  }
  const C = PU, s = J.s;
  if (!C || C.cop !== n || !s || s.removed || s.dead) { endJob(n); return false; }
  if (C.step === 'foot') {
    const ds = H(s.pos.x - n.pos.x, s.pos.z - n.pos.z), d = go(s.pos.x, s.pos.z, ds > 4 ? COP_RUN : 2.5);
    if ((!s.job || (s.job.k !== 'evade' && s.job.k !== 'cuffed' && s.job.k !== 'surrender')) && d < 22 && !s.rag && !s.rise && !J.ran) { J.ran = 1; setJob(s, { k: 'evade', from: n }); }   // the suspect notices and runs (once)
    if (d < 1.3 && !s.rag && !s.rise) { setJob(s, { k: 'cuffed', cop: n, step: 'up' }); C.step = 'escort'; C.t = 0; o.tx = null; }
    if (J.t > 60) endCase('lost');
    return false;
  }
  if (C.step === 'escort') {   // a step behind the suspect
    if (!s.job || s.job.k !== 'cuffed') { C.step = 'foot'; return false; }   // (got away: knocked over, scared off - catch them again)
    const dx = n.pos.x - s.pos.x, dz = n.pos.z - s.pos.z, l = H(dx, dz) || 1;
    if (l > 1.6) go(s.pos.x + dx / l * 1.2, s.pos.z + dz / l * 1.2, l > 4 ? COP_RUN : 1.5); else face(s.pos.x, s.pos.z);
    return false;
  }
  face(s.pos.x, s.pos.z); return false;
}
function stepCuffed(n, J, dt, go, face) {   // hands up, then hands behind the back and walked to the car
  const C = PU, c = J.cop;
  if (!C || C.s !== n || !c || c.removed || c.dead) { endJob(n); return false; }
  if (J.step === 'up') { n.hands = true; face(c.pos.x, c.pos.z); if (J.t > 2) { J.step = 'walk'; J.t = 0; n.hands = false; n.cuffed = true; if (n.dist < 70) G.hud.msg('Polisen grep ' + (CROOK[n.crook && n.crook.kind] || 'en misstänkt')); } return false; }
  n.cuffed = true; const v = C.v;
  if (!v || v.destroyed || !G.vehicles.includes(v) || v.driver) { go(n.pos.x + Math.sin(n.yaw) * 4, n.pos.z + Math.cos(n.yaw) * 4, 1.2); if (J.t > 14 && (n.dist > 35 || !inView(n.pos.x, n.pos.z, 0.2))) { stats.arrests++; n.job = null; n.remove(); endCase('done'); } return false; }   // (no car: they walk off together)
  v.doorPoint(-1, v3);
  if (go(v3.x, v3.z, 1.3) < 0.45 || (J.t > 30 && H(v3.x - n.pos.x, v3.z - n.pos.z) < 2.5)) { door(v, 1, 0.9); if (n.dist < 60) sfx.door(); stats.arrests++; n.job = null; n.remove(); endCase('done'); }
  return false;
}
function endCase(why) {
  const C = PU; if (!C) return; PU = null; G.npcSiren = false;
  if (C.d && C.d.chase === C) C.d.chase = null;
  const s = C.s; if (s && !s.removed && !s.spec && s.job && (s.job.k === 'cuffed' || s.job.k === 'evade' || s.job.k === 'surrender')) endJob(s);
  if (s && s.spec && s.driver && s.driver.pull) s.driver.pull = false;
  if (C.cop && !C.cop.removed && !C.cop.dead) { endJob(C.cop); if (C.v && !C.v.destroyed && !C.v.driver && G.vehicles.includes(C.v) && G.wanted === 0) setJob(C.cop, { k: 'arrest', back: C.v }); }
  CASES.push(why);
}
function updateCase(dt) {
  const C = PU; if (!C) return; C.t += dt;
  if (G.wanted > 0) { endCase('wanted'); return; }   // your own chase comes first: the officers turn to you (js/npc.js)
  const s = C.s;
  if (!s || s.removed || s.dead || (s.spec && (s.destroyed || !G.vehicles.includes(s) || !s.driver || s.driver === 'player'))) { endCase('gone'); return; }
  G.npcSiren = C.step === 'drive' || C.step === 'foot'; G.npcSirenNear = G.npcSiren && C.v && H(C.v.pos.x - G.player.pos.x, C.v.pos.z - G.player.pos.z) < 160;
  if (C.step === 'call') { if (C.t > C.wait) { if (!dispatch()) { if (C.t > C.wait + 10) endCase('nocar'); } } return; }
  if (C.step === 'drive') {
    const v = C.v; if (!v || v.destroyed || !G.vehicles.includes(v) || v.driver !== C.d) { endCase('car'); return; }
    if (C.t > 70) { endCase('slow'); return; }
    if (s.spec) {   // following a car: close behind for a moment -> it pulls over
      const dd = H(s.pos.x - v.pos.x, s.pos.z - v.pos.z); if (dd < 18) C.close = (C.close || 0) + dt; if (C.close > 1.5 && s.driver && s.driver.pickNext) { s.driver.pull = true; s.driver.reckless = 0; }
      C.stopT = s.speed < 0.8 && dd < 28 && (C.there || v.speed < 0.6) ? (C.stopT || 0) + dt : 0;
      if (C.stopT > 1) {   // both stopped: officer out, the driver out with the hands up
        const d = s.driver, look = s.rider ? { ...s.rider.look, model: s.rider.tpl.model } : undefined; if (d && d.pickNext) { const i = drivers.indexOf(d); if (i >= 0) drivers.splice(i, 1); }
        s.driver = null; s.removeRider(); s.input.t = 0; s.input.hb = true; s.tow = true; s.crookCar = null;
        s.doorPoint(1, v3); const n = new Ped(v3.x, v3.z, { look }); n.tough = false; n.crook = { kind: C.kind, t: G.now }; n.dist = H(v3.x - G.player.pos.x, v3.z - G.player.pos.z); door(s, 0, 0.9);
        const i2 = drivers.indexOf(C.d); if (i2 >= 0) drivers.splice(i2, 1); v.driver = null; v.removeRider(); v.input.t = 0; v.input.hb = true;
        const cop = copOut(v, 1); C.s = n; C.cop = cop; C.step = 'foot'; C.t = 0; setJob(n, { k: 'surrender' }); setJob(cop, { k: 'arrest', s: n });
      }
    } else if (C.there || H(s.pos.x - v.pos.x, s.pos.z - v.pos.z) < 9 || (C.stuck = v.speed < 0.5 && H(s.pos.x - v.pos.x, s.pos.z - v.pos.z) < 45 ? (C.stuck || 0) + dt : 0) > 3) {   // (stuck behind something: out and on foot)
      const i = drivers.indexOf(C.d); if (i >= 0) drivers.splice(i, 1); v.driver = null; v.removeRider(); v.input.t = 0; v.input.hb = true; C.d.chase = null;
      const cop = copOut(v, 1); C.cop = cop; C.step = 'foot'; C.t = 0; setJob(cop, { k: 'arrest', s });
    }
    return;
  }
  if (C.step === 'foot' && (!C.cop || C.cop.removed || C.cop.dead || C.cop.job == null)) { endCase('cop'); return; }
  if (C.t > 90) endCase('time');
}

// ---------------------------------------------------------------- the player stops a thief
// a thief (pickpocket / shoplifter / car thief on foot) hit, knocked down or run over by you: the victim thanks you
export function stopped(n) {
  const c = n.crook; if (!c || c.paid) return; c.paid = true;
  if ((c.kind === 'thief' || c.kind === 'shoplift') && G.now - c.t < 90) {   // (while it is still news)
    const amt = c.kind === 'thief' ? 150 + (R() * 16 | 0) * 10 : 100 + (R() * 11 | 0) * 10; stats.rewards++;
    if (G.addMoney) G.addMoney(amt); G.hud.msg(c.kind === 'thief' ? '»Tack för att du stoppade tjuven!« +' + amt + ' kr' : 'Butiken tackar för att du stoppade snattaren: +' + amt + ' kr');
  }
  if (!n.dead && !n.rag && !n.rise && !(n.job && n.job.k === 'cuffed')) setJob(n, { k: 'surrender' });   // gives up: hands up until the police come (knocked down: when back up, see up())
}
// a crook getting up after being knocked down by you gives up (hands up) instead of running from you
export function up(n) { if (n.crook && n.crook.paid && !n.dead) { setJob(n, { k: 'surrender' }); return true; } return false; }

// ---------------------------------------------------------------- the director
let dirT = 0, eventT = 40, parkT = 12;
const EVENTS = [['fight', startFight, 22], ['thief', startThief, 24], ['graffiti', startGraffiti, 14], ['shoplift', startShoplift, 12], ['speed', startSpeeder, 14], ['cartheft', startCarTheft, 12]];
export function force(kind) { if (kind === 'park') return tryPark(); const e = EVENTS.find(e => e[0] === kind); return e ? e[1]() : false; }
export function updateActivities(dt) {
  updateCase(dt); if (DQ.length) doors();
  const rob = robNow();
  dirT -= dt; if (dirT > 0) return; dirT = 0.4;
  // a robbery in a shop with customers: hands up, then they get out
  if (rob && rob.q.room && G.roomAt) for (const n of G.peds) if (civ(n) && n.robSeen !== rob && G.roomAt(n.pos.x, n.pos.y + 0.5, n.pos.z) === rob.q.room) { n.robSeen = rob; setJob(n, { k: 'hide', up: R() < 0.5, dur: 2.5 + R() * 3 }); }
  // tidy up: cars left by an arrest go when nobody looks
  for (const v of G.vehicles) if (v.tow && !v.driver && (H(v.pos.x - G.player.pos.x, v.pos.z - G.player.pos.z) > 70 || !inView(v.pos.x, v.pos.z, 0.2))) { removeVehicle(v); break; }
  if (G.player.dead || G.inRoom && G.wanted > 0) return;
  // everyday things for one person near the camera
  const cand = near(-2, 0, 85); if (cand.length) {
    const n = pick(cand), r = R(), p = n.pos;
    if (r < 0.22) { const b = !rain() && benchNear(p.x, p.z, 26); if (b) { b.occ = n; setJob(n, { k: 'sit', bench: b, step: 'go' }); } }
    else if (r < 0.34) { const q = shopNear(p.x, p.z, 50); if (q && shoppersAt(q) < 3 && !robNow()) setJob(n, { k: 'shop', q, step: 'go' }); }
    else if (r < 0.5) { for (const m of cand) if (m !== n && H(m.pos.x - p.x, m.pos.z - p.z) < 3.2) { startChat(n, m); break; } }
    else if (r < 0.54) { for (const m of G.peds) { const d = H(m.pos.x - p.x, m.pos.z - p.z); if (m !== n && civ(m) && d > 6 && d < 16) { startWave(n, m); break; } } }
    else if (r < 0.7) pickIdle(n);
  }
  if (!PU) for (const d of drivers) if (d.reckless > 0 && d.v.crookCar && d.v.active) { crime(d.v, d.v.crookCar.kind); if (PU) break; }   // a speeder / car thief passing a patrol car
  parkT -= 0.4; if (parkT <= 0) parkT = tryPark() ? 30 + R() * 30 : 5;
  eventT -= 0.4;
  if (eventT <= 0) {
    let tot = 0; for (const e of EVENTS) tot += e[2]; let r = R() * tot, e0 = EVENTS[0]; for (const e of EVENTS) if ((r -= e[2]) < 0) { e0 = e; break; }
    eventT = e0[1]() ? 55 + R() * 50 : 4;
  }
}
G.npcAct = { force, stats, stopped, up, rammed, cases: CASES, get case() { return PU; }, endCase, pickIdle, setJob, benchNear, shopNear, wallNear, tryPark };   // (for testing in the console)
