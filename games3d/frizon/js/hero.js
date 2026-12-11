// Superheroes, brought over from Spindelstaden (its index.html player controller, js/armor.js, js/hero.js, js/fphands.js)
// onto FRIZON's player. Pick who you are in the start / pause menu (localStorage['frizon_hero']):
//  - 'none'  Vanlig: the ordinary person from the character creator, guns and all.
//  - 'web'   Nätsvingaren: a web from each wrist. Desktop: left / right mouse button = web from the left / right hand,
//            aimed where you look (aim assist: a cone search that prefers high anchors; people and cars can be webbed
//            and yanked). Hold to hang on, let go for a boost. Shift reels in. Space: hold to charge a super jump; in
//            the air Space tips you forward, X backward, Q twists (free flips with momentum), C dives head first.
//            Walk into a wall to climb it (W/S up and down, A/D run along it, Space leaps off where you look). R punches.
//  - 'jet'   Stålfalken: palm thrusters. Desktop: left / right mouse = left / right jet along the view (both = the
//            afterburner), Space lifts (let go: hover), Shift dives / air-brakes, C/X/Q flips, R = punch + repulsor.
// VR (js/vr.js): each trigger = the web (or the jet) of that hand, aimed where the controller points; grips reel in;
// A jumps (hold for a super jump) / tips forward in the air, B rights you in the air; the right stick turns on the
// ground and spins the body in the air; looking far down / up in the air rolls you over. Stålfalken: a jet pushes
// you away from where the hand points (hands down = lift, back = forward); a fresh trigger pull while the palm points
// at someone close = repulsor blast. Y gets in and out of vehicles.
// The physics is Spindelstaden's (gravity 9.82 + 6.5, ropes that only pull, a pump on the down-swing, the boost on
// release, drag, belly-to-earth glide, the armour's thrust and hover), worked out in sub-steps on FRIZON's colliders.
// The body is js/heroavatar.js, the first-person hands js/herohands.js. In vehicles, ragdolled or dead you are the
// FRIZON figure in the suit's colours (also what online players see).
import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { HALF, groundY } from './terrain.js';
import { resolveStatic, supportY, pointBlocked, rayStatic, staticNormal } from './collide.js';
import { loadLook, cleanLook } from './look.js';
import { camDir, addShake } from './player.js';
import { createAvatar, newState } from './heroavatar.js';
import { initHands, handsFrame, handsEvent } from './herohands.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { T, info } from './assets.js';
import { WEAPONS, inv } from './weapons.js';

export const HEROES = { none: 'Vanlig', web: 'Nätsvingaren', jet: 'Stålfalken' };
const SUIT = {
  web: { skin: 0x15191a, hair: 0x15191a, shirt: 0x2fa866, pants: 0x15191a, shoes: 0x2fa866, iris: 0x9dff6a, acc: 0x15191a, sleeve: 'long', bottom: 'trousers', on: [], helmet: false },
  jet: { skin: 0x353c48, hair: 0x353c48, shirt: 0x3c6fae, pants: 0x353c48, shoes: 0x1e232c, iris: 0x56eeff, acc: 0x3c6fae, sleeve: 'long', bottom: 'trousers', on: [], helmet: true },
};
const HELP = {
  web: 'Nätsvingaren: vänster/höger mus = nät från vänster/höger hand · Shift vinschar · håll mellanslag för superhopp · gå in i en vägg för att klättra · C dyk · Q skruv · R slag',
  jet: 'Stålfalken: vänster/höger mus = jet dit du tittar (båda = efterbrännkammare) · mellanslag lyfter (släpp = sväva) · Shift dyk/luftbroms · R slag + repulsor',
  none: 'Vanlig människa',
};
// Spindelstaden's numbers
const GX = 6.5, GDIVE = 18, G0 = 9.82, GRAV = G0 + GX, WEB_RANGE = 170, WEB_SPEED = 330;
const T_DESK = 22, T_HAND = 24, A_MAX = 58, BURN = 1.7, BOOM_V = 62, PIV = 1.2, ROPE_Y = 1.0;

const V3 = () => new THREE.Vector3();
const _t1 = V3(), _t2 = V3(), _t3 = V3(), _u = V3(), _w = V3(), _d = V3(), _n = V3(), _vt = V3(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _ax = V3(), UP = new THREE.Vector3(0, 1, 0);
const q2 = { x: 0, z: 0 };
const H = {
  kind: 'none', mode: 'off', vel: V3(), wallN: V3(), wallT: 0, clingCD: 0, climbUp: false, dive: false, aero: 1, glide: V3(), jumpCharge: 0, jumpT: -9,
  air: { q: new THREE.Quaternion(), w: V3(), pitchAcc: 0, twistAcc: 0, upright: false, invT: 0, invDone: false, loud: false }, landV: 0, cPrev: false, rPrev: false, spPrev: false, punchSide: 0, punchCD: 0,
};
// the armour (Stålfalken): smoothed throttles, afterburner, hover, thrust acceleration, the ignition kick and the boom
const A = { thr: [0, 0], burn: 0, hover: false, flying: false, acc: V3(), jet: [V3(), V3()], wasOn: false, launchCD: 0, boomed: false, boomCD: 0, flipT: 0, bcd: [0, 0], deskHand: 1, rollW: 0, dustT: 0 };
let scene = null, av = null, LS = null, hands = null, handList = [], webGeo, webMat, beams = [], built = false, retFlip = 0, wasActive = false;
export const heroKind = () => H.kind;

// ---------- setup ----------
export function initHero(sc) {
  scene = sc;
  let k = 'none'; try { k = localStorage.getItem('frizon_hero') || 'none'; } catch (e) { /* private mode */ }
  H.kind = HEROES[k] ? k : 'none'; G.hero = H.kind;
  G.heroStep = step; G.heroFrame = frame; G.heroReset = () => reset(G.player);
  G.heroDbg = () => ({ H, A, hands: handList, findTarget });   // (debugging in the console)
  G.heroReapply = () => { if (H.kind === 'none') return false; wear(); return true; };   // the character creator saved a new look: keep the suit on
  if (H.kind !== 'none') { build(); wear(); setTimeout(() => G.hud && G.hud.msg(HELP[H.kind]), 3500); }
}
function build() {
  if (built) return; built = true;
  try { av = createAvatar(); av.group.visible = false; av.group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); scene.add(av.group); LS = newState(); }
  catch (e) { console.error('hero avatar', e); av = null; }
  webGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); webGeo.translate(0, 0.5, 0);
  webMat = new THREE.MeshBasicMaterial({ color: 0xf3f6fb, transparent: true, opacity: 0.92 });
  const retMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const mk = side => {
    const glove = new THREE.Group(), holder = new THREE.Group(); glove.userData.nozzle = V3();
    holder.position.set(side === 'left' ? -0.26 : 0.26, -0.3, -0.6); holder.rotation.set(0.15, side === 'left' ? 0.12 : -0.12, 0); holder.add(glove); holder.visible = false;
    const ret = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 28), retMat()); ret.renderOrder = 999; ret.visible = false; ret.add(new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), ret.material)); scene.add(ret);
    const webMesh = new THREE.Mesh(webGeo, webMat); webMesh.visible = false; webMesh.frustumCulled = false; scene.add(webMesh);
    const splat = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), webMat); splat.visible = false; scene.add(splat);
    return { side, glove, holder, ctrl: null, source: null, ret, webMesh, splat, in: { trig: 0, grip: 0, a: false, b: false, stick: false, sx: 0, sy: 0 }, prev: { trig: 0, grip: 0, a: false, b: false, stick: false },
      pos: V3(), dir: V3(), aimO: V3(), aimD: V3(), vel: V3(), lastLocal: V3(), web: null, aimHit: null, yankT: 0, reeling: false };
  };
  hands = { left: mk('left'), right: mk('right') }; handList = [hands.left, hands.right];
  if (!G.camera.parent) scene.add(G.camera);   // the first-person hands ride on the camera
  for (const h of handList) G.camera.add(h.holder);
  const HG = {
    hands, S: { get grounded() { return H.mode === 'off' && G.player.onGround; }, get clinging() { return H.mode === 'cling'; }, get inWater() { return !!G.player.swim; } },
    get armor() { return H.kind === 'jet' ? A : null; }, pBody: { get velocity() { return H.mode === 'off' ? G.player.vel : H.vel; } },
    camDir: () => camDir, get inXR() { return !!G.vr; }, get character() { return H.kind === 'jet' ? 'armor' : H.kind === 'web' ? 'spider' : 'plain'; },
    plainColors: () => { const L = G.player.person.look; return { skin: L.skin, sleeve: L.shirt, long: L.sleeve === 'long' }; }, get playing() { return true; }, get thirdPerson() { return !G.fpNow && !G.vr; }, get keys() { return G.keys; },
  };
  try { initHands(HG); } catch (e) { console.error('hero hands', e); }
  for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x8ff6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.visible = false; m.frustumCulled = false; scene.add(m); beams.push({ m, t: 0 }); }
}
export function setHero(k) {
  if (!HEROES[k]) return; H.kind = k; G.hero = k; try { localStorage.setItem('frizon_hero', k); } catch (e) { /* private mode */ }
  if (!G.player) return;   // the start menu: put on when the game starts
  if (k !== 'none') build();
  reset(G.player); wear(); if (G.hud) G.hud.msg(HELP[k]);
}
function wear() {
  const p = G.player; if (!p) return;
  const base = loadLook(), s = SUIT[H.kind];
  const L = s ? cleanLook({ ...base, ...s, on: s.on.slice() }) : base;
  if (!p.setLook(L) && G.hud) G.hud.msg('Dräkten byts när du står på benen igen');
}
// back to plain FRIZON walking: webs dropped, the jets off (a fall carries on as an ordinary fall)
function reset(p) {
  if (!hands) return;
  for (const h of handList) { dropWeb(h, false); if (h.grab) throwGrab(h); }
  if (H.mode !== 'off' && p) { p.onGround = false; p.airT = 0.2; p.vy = H.vel.y; p.fx = H.vel.x; p.fz = H.vel.z; }
  H.mode = 'off'; H.dive = false; A.hover = false; A.flying = false; A.thr[0] = A.thr[1] = 0; H.air.q.identity(); H.air.w.set(0, 0, 0);
  G.heroAir = false; G.heroAirQ = null;
}

// ---------- input: mouse / keys on the desktop, the controllers in VR ----------
function readInput() {
  const xr = !!G.vr, k = G.keys, pads = G.vrPads || {};
  for (const h of handList) {
    Object.assign(h.prev, { trig: h.in.trig, grip: h.in.grip, a: h.in.a, b: h.in.b, stick: h.in.stick });
    const i = h.in;
    if (xr) {
      const gp = h.side === 'left' ? pads.L : pads.R;
      if (gp) {
        const bt = gp.buttons, ax = gp.axes;
        i.trig = bt[0] ? bt[0].value : 0; i.grip = bt[1] ? bt[1].value : 0; i.stick = !!(bt[3] && bt[3].pressed); i.a = !!(bt[4] && bt[4].pressed); i.b = !!(bt[5] && bt[5].pressed);
        i.sx = ax.length > 2 ? ax[2] : (ax[0] || 0); i.sy = ax.length > 3 ? ax[3] : (ax[1] || 0); if (Math.abs(i.sx) < 0.15) i.sx = 0; if (Math.abs(i.sy) < 0.15) i.sy = 0;
      } else Object.assign(i, { trig: 0, grip: 0, a: false, b: false, stick: false, sx: 0, sy: 0 });
    } else {
      i.trig = (h.side === 'left' ? G.mouse.left : G.mouse.right) ? 1 : 0;
      i.grip = k.ShiftLeft || k.ShiftRight ? 1 : 0;
      if (h.side === 'left') { i.sx = 0; i.sy = 0; i.a = false; i.b = false; i.stick = false; }
      else { i.sx = 0; i.sy = 0; i.a = !!k.Space; i.b = !!k.KeyX; i.stick = !!k.KeyQ; }
    }
  }
}
const pressed = (h, key) => h.in[key] && !h.prev[key];

// where each hand aims from: desktop = the camera (aim where you look), VR = the controller (aim where the hand points)
function handKinematics(dt) {
  const xr = !!G.vr, p = G.player;
  for (let i = 0; i < 2; i++) {
    const h = handList[i];
    if (xr && h.ctrl) {
      h.glove.updateWorldMatrix(true, false); h.glove.localToWorld(h.pos.copy(h.glove.userData.nozzle));
      h.ctrl.getWorldQuaternion(_q); h.dir.set(0, 0, -1).applyQuaternion(_q); h.aimO.copy(h.pos); h.aimD.copy(h.dir);
    } else {
      if (G.fpNow && h.holder.visible) { h.glove.updateWorldMatrix(true, false); h.glove.localToWorld(h.pos.copy(h.glove.userData.nozzle)); }
      else if (av && av.group.visible) av.handWorld(i, h.pos);
      else h.pos.copy(p.pos).add(_t1.set(0, 1.3, 0));
      h.dir.copy(camDir); h.aimO.copy(G.camera.position); h.aimD.copy(camDir);
    }
    _t1.copy(h.pos).sub(p.pos); if (dt > 0) { _t2.copy(_t1).sub(h.lastLocal).divideScalar(dt); h.vel.lerp(_t2, 0.5); } h.lastLocal.copy(_t1);
  }
}

// ---------- aim assist: people and cars in a cone, then a direct ray, then rings of rays that prefer high anchors ----------
function cast(o, d, far, step = 2) {
  const t = rayStatic(o.x, o.y, o.z, d.x, d.y, d.z, far, step);
  if (t >= far) return null;
  const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
  if (y < groundY(x, z) + 0.4 && y < o.y - 1.5) return null;   // not the street under you (Spindelstaden skips its ground plane too)
  return { point: new THREE.Vector3(x, y, z), distance: t };
}
function findTarget(o, dir, full) {
  let best = null, bs = 1;
  const test = (pos, r, ent) => {
    _t1.copy(pos).sub(o); const dist = _t1.length(); if (dist > 60 || dist < 1.5) return;
    const s = dir.angleTo(_t1) / Math.max(0.16, Math.atan(r * 2.4 / dist)); if (s >= bs) return;
    if (rayStatic(o.x, o.y, o.z, _t1.x / dist, _t1.y / dist, _t1.z / dist, Math.max(0.1, dist - r * 1.1), 1.5) < dist - r * 1.1) return;
    best = ent; bs = s;
  };
  for (const n of G.peds) if (!n.dead && n.pos.distanceToSquared(o) < 3600) test(_t3.copy(n.pos).setY(n.pos.y + 1), 0.45, { kind: 'ped', ped: n });
  for (const v of G.vehicles) if (v.active && !v.destroyed && v.driver !== 'player' && v.pos.distanceToSquared(o) < 3600) test(_t3.copy(v.pos).setY(v.pos.y + 0.8), v.spec.r * 0.6, { kind: 'veh', veh: v });
  const direct = cast(o, dir, WEB_RANGE, full ? 1.5 : 2.5);
  if (best && (!direct || bs < 0.6)) { const pt = best.kind === 'ped' ? best.ped.pos.clone().setY(best.ped.pos.y + 1) : best.veh.pos.clone().setY(best.veh.pos.y + 0.8); return { kind: best.kind, ped: best.ped, veh: best.veh, point: pt, dist: o.distanceTo(pt) }; }
  if (direct) return { kind: 'static', point: direct.point, dist: direct.distance };
  _u.set(0, 1, 0); if (Math.abs(dir.y) > 0.95) _u.set(1, 0, 0);
  _u.crossVectors(dir, _u).normalize(); _w.crossVectors(dir, _u).normalize();
  const rings = full ? [0.05, 0.1, 0.16, 0.23] : [0.08, 0.17], n = full ? 10 : 6;
  for (const a of rings) {
    let bh = null;
    for (let k = 0; k < n; k++) {
      const phi = k / n * Math.PI * 2 + a * 7;
      _d.copy(dir).multiplyScalar(Math.cos(a)).addScaledVector(_u, Math.cos(phi) * Math.sin(a)).addScaledVector(_w, Math.sin(phi) * Math.sin(a));
      const h = cast(o, _d, WEB_RANGE, full ? 1.5 : 2.5);
      if (h && (!bh || h.point.y > bh.point.y)) bh = h;   // prefer higher anchors: better swings
    }
    if (bh) return { kind: 'static', point: bh.point, dist: bh.distance };
  }
  // FRIZON's towns are lower and sparser than Spindelstaden's skyline: aimed upwards at open sky, the line still catches 40 m out
  if (full && dir.y > 0.15) return { kind: 'static', point: new THREE.Vector3().copy(o).addScaledVector(dir, 40), dist: 40, sky: true };
  return null;
}

// ---------- webs ----------
function fireWeb(h) {
  if (h.web) dropWeb(h, false);
  const tgt = findTarget(h.aimO, h.aimD, true);
  h.web = { state: 'fly', tip: 0, dir: h.aimD.clone(), target: tgt, dist: tgt ? tgt.dist : 110, missT: 0 };
  sfx.swish(); handsEvent('webFire', { hand: h.side }); if (LS) LS.e[h.side === 'left' ? 'fireL' : 'fireR'] = G.now;
}
function attachWeb(h) {
  const w = h.web, tgt = w.target, p = G.player;
  if (tgt.kind === 'static') { w.kind = 'static'; w.anchor = tgt.point; w.len = Math.max(1.5, w.anchor.distanceTo(_t1.set(p.pos.x, p.pos.y + ROPE_Y, p.pos.z)) * 0.97); }
  else {   // a person or a car: yank it towards you, then the line lets go
    w.kind = tgt.kind; w.anchor = tgt.point; h.yankT = G.vr ? 1e9 : 0.3; h.yankCD = 0;
    if (!G.vr) yank(tgt, 1);   // desktop: the line yanks at once and lets go; VR: it holds until you let go, and you yank it (yankWebs)
  }
  w.state = 'attached'; sfx.click(); handsEvent('webAttach', { hand: h.side });
}
// pull a webbed person / car towards you (k = 0..1 strength)
function yank(tgt, k) {
  const p = G.player; _t1.set(p.pos.x - tgt.point.x, p.pos.y + 1 - tgt.point.y, p.pos.z - tgt.point.z).normalize();
  if (tgt.ped && !tgt.ped.dead) tgt.ped.hurt(6 * k, true, _t1.x, _t1.z, false, 11 * k + 2, 4 * k + 1);
  if (tgt.veh) { const m = Math.max(0.3, tgt.veh.spec.mass); tgt.veh.vel.x += _t1.x * 14 * k / m; tgt.veh.vel.y += 3 * k / m; tgt.veh.vel.z += _t1.z * 14 * k / m; if (tgt.veh.wake) tgt.veh.wake(); tgt.veh.byPlayer = true; }
  sfx.swish();
}
// VR: jerk your hand back towards you (or squeeze the trigger) while a line holds something: people and cars fly towards you,
// and on a wall / roof line it hauls you towards the anchor
function yankWebs(dt) {
  const p = G.player;
  for (const h of handList) {
    const w = h.web; h.yankCD = (h.yankCD || 0) - dt; if (!w || w.state !== 'attached' || h.yankCD > 0) continue;
    _t2.set(w.anchor.x - h.pos.x, w.anchor.y - h.pos.y, w.anchor.z - h.pos.z).normalize();   // from the hand towards what the line holds
    const pull = -h.vel.dot(_t2), trig = h.in.trig > 0.7 && h.prev.trig <= 0.7;
    if (pull < 2.6 && !(trig && w.kind !== 'static')) continue;
    h.yankCD = 0.45; const k = trig ? 0.8 : Math.min(1.3, pull / 5);
    if (w.kind === 'static') { H.vel.addScaledVector(_t2, Math.min(pull, 9) * 1.1); if (H.mode === 'off') { H.mode = 'air'; p.onGround = false; } sfx.swish(); }
    else yank(w.target, k);
  }
}
// ---------- VR hands on people: grab (the web hero), punch, swing the bat ----------
// grab: the grip with an empty hand right next to someone takes hold of the nearest part of the body; they go limp (ragdoll)
// and hang from your hand; let go of the grip and they fly off with your hand's speed
function grabTry(h) {
  let best = null, bd = 0.75;
  for (const n of G.peds) {
    if (n.dead && !n.rag) continue; if (Math.abs(n.pos.x - h.pos.x) > 2 || Math.abs(n.pos.z - h.pos.z) > 2) continue;
    const y = clamp(h.pos.y, n.pos.y + 0.2, n.pos.y + 1.8), d = Math.hypot(n.pos.x - h.pos.x, y - h.pos.y, n.pos.z - h.pos.z); if (d < bd) { bd = d; best = n; }
  }
  if (!best) return false;
  if (!best.rag) best.knock(0, 0.5, 0, 0);
  const g = best.rag; if (!g) return false;
  let bi = 0, bdd = 1e9; for (let i = 0; i < g.p.length / 3; i++) { const x = g.O.x + g.p[i * 3] * g.sx - h.pos.x, y = g.O.y + g.p[i * 3 + 1] * g.sy - h.pos.y, z = g.O.z + g.p[i * 3 + 2] * g.sx - h.pos.z, d = x * x + y * y + z * z; if (d < bdd) { bdd = d; bi = i; } }
  h.grab = { n: best, i: bi }; if (G.police && G.police.crime && !best.cop) G.police.crime(1);
  sfx.punch(); handsEvent('punch', { hand: h.side, strength: 0 }); return true;
}
function holdGrabs(dt) {
  for (const h of handList) {
    const gr = h.grab; if (!gr) continue; const n = gr.n, g = n.rag;
    if (!g || n.removed) { h.grab = null; continue; }
    const k = gr.i * 3, tx = (h.pos.x - g.O.x) / g.sx, ty = (h.pos.y - g.O.y) / g.sy, tz = (h.pos.z - g.O.z) / g.sx;
    if (dt > 0) { g.v[k] = (tx - g.p[k]) / dt; g.v[k + 1] = (ty - g.p[k + 1]) / dt; g.v[k + 2] = (tz - g.p[k + 2]) / dt; }
    g.p[k] = tx; g.p[k + 1] = ty; g.p[k + 2] = tz; g.asleep = false; g.restT = 0; n.downT = 0;
  }
}
function throwGrab(h) {
  const gr = h.grab; h.grab = null; if (!gr || !gr.n.rag) return;
  const p = G.player, vx = (h.vel.x + p.vel.x) * 2.2, vy = (h.vel.y + p.vel.y) * 2.2 + 2, vz = (h.vel.z + p.vel.z) * 2.2, s = Math.hypot(vx, vy, vz), c = s > 32 ? 32 / s : 1;
  const g = gr.n.rag; for (let i = 0; i < g.p.length / 3; i++) { g.v[i * 3] = vx * c / g.sx; g.v[i * 3 + 1] = vy * c / g.sy; g.v[i * 3 + 2] = vz * c / g.sx; }
  if (s > 8) { gr.n.hurt(10 + s, true, vx, vz, false, 0, 0); sfx.swish(); }
}
// punches and the bat: a fast hand (or the bat along it) that meets a body hits it, harder the faster you swing
function vrHits(dt) {
  const p = G.player, bat = gunModel === 'bat';
  for (const h of handList) {
    h.hitCD = (h.hitCD || 0) - dt; if (h.grab || h.hitCD > 0 || !h.ctrl) continue;
    const sp = h.vel.length(), isBat = bat && h === hands.right; if (sp < (isBat ? 2.6 : 3.2)) continue;
    let reach = 0, r = 0.42;
    if (isBat) { h.glove.getWorldQuaternion(_q); _d.set(0, 0.55, -0.83).applyQuaternion(_q); reach = 0.85; r = 0.38; }
    for (const n of G.peds) {
      if (n.dead || n.clerk && false) continue; if (Math.abs(n.pos.x - h.pos.x) > 2.5 || Math.abs(n.pos.z - h.pos.z) > 2.5) continue;
      let hit = false;
      for (let s = 0; s <= (isBat ? 4 : 0) && !hit; s++) { const t = isBat ? reach * (0.3 + 0.7 * s / 4) : 0, x = h.pos.x + _d.x * t, y = h.pos.y + _d.y * t, z = h.pos.z + _d.z * t, yy = clamp(y, n.pos.y + 0.2, n.pos.y + 1.8); if (Math.hypot(n.pos.x - x, yy - y, n.pos.z - z) < r) hit = true; }
      if (!hit) continue;
      const dmg = clamp((sp - 2.6) * (isBat ? 22 : 13), 8, isBat ? 95 : 55), l = Math.hypot(h.vel.x, h.vel.z) || 1;
      n.hurt(dmg, true, h.vel.x / l, h.vel.z / l, true, sp * (isBat ? 1.4 : 0.9), 1.5 + sp * 0.15);
      isBat ? sfx.hit() : sfx.punch(); addShake(0.05); h.hitCD = 0.35; inv.hit = 0.15; handsEvent('punch', { hand: h.side, strength: 0 }); break;
    }
  }
}
// the hero in the air: fling both hands up and you flip backwards, down and forwards, to the side and you twist
let flingCD = 0;
function handFlips(dt) {
  flingCD -= dt; if (flingCD > 0 || !hands.left.ctrl || !hands.right.ctrl) return null;
  const vy = (hands.left.vel.y + hands.right.vel.y) / 2, f = _t3.set(Math.sin(G.camYaw), 0, Math.cos(G.camYaw)), side = _w.set(-f.z, 0, f.x);
  const vs = ((hands.left.vel.x + hands.right.vel.x) * side.x + (hands.left.vel.z + hands.right.vel.z) * side.z) / 2;
  if (vy > 3) { flingCD = 0.35; return { p: clamp(vy * 0.45, 1.2, 3.5), t: 0 }; }   // arms up: back flip
  if (vy < -3) { flingCD = 0.35; return { p: -clamp(-vy * 0.45, 1.2, 3.5), t: 0 }; }   // arms down: front flip
  if (Math.abs(vs) > 3.2) { flingCD = 0.35; return { p: 0, t: -Math.sign(vs) * clamp(Math.abs(vs) * 0.6, 1.5, 4) }; }   // sideways: a twist
  return null;
}
function dropWeb(h, boost) {
  const w = h.web; if (!w) return;
  if (w.state === 'attached' && w.kind === 'static' && boost) {
    const v = H.vel, sp = v.length();
    if (w.len < 4) v.y += 9;
    else if (sp > 6 && H.mode !== 'off') { const k = 2.6 / sp; v.x += v.x * k; v.y += v.y * k + 3.6; v.z += v.z * k; }
    sfx.swish();
  }
  if (w.state === 'attached') handsEvent('webRelease', { hand: h.side });
  h.web = null; h.webMesh.visible = false; h.splat.visible = false;
}
const tautRope = p => handList.some(h => { const w = h.web; return w && w.state === 'attached' && w.kind === 'static' && _t1.set(p.pos.x, p.pos.y + ROPE_Y, p.pos.z).distanceTo(w.anchor) >= w.len * 0.995 && w.anchor.y > p.pos.y + ROPE_Y; });
const anyStaticRope = () => handList.some(h => h.web && h.web.state === 'attached' && h.web.kind === 'static');
function updateWebs(dt) {
  for (let i = 0; i < 2; i++) {
    const h = handList[i], w = h.web; if (!w) continue;
    const start = h.pos; let end;
    if (w.state === 'fly') {
      w.tip += WEB_SPEED * dt;
      if (w.target) { w.dist = h.aimO.distanceTo(w.target.point); end = _t2.copy(start).lerp(w.target.point, Math.min(1, w.tip / Math.max(0.01, w.dist))); if (w.tip >= w.dist) { attachWeb(h); end = _t2.copy(w.anchor); } }
      else { end = _t2.copy(start).addScaledVector(w.dir, Math.min(w.tip, w.dist)); if (w.tip >= w.dist) w.state = 'miss'; }
    } else if (w.state === 'miss') {
      w.missT += dt; if (w.missT > 0.18) { dropWeb(h, false); continue; }
      end = _t2.copy(start).addScaledVector(w.dir, w.dist * (1 - w.missT / 0.18));
    } else {
      if (w.kind !== 'static') { h.yankT -= dt; if (h.yankT <= 0) { dropWeb(h, false); continue; } if (w.target.ped) w.anchor.copy(w.target.ped.pos).setY(w.target.ped.pos.y + 1); else if (w.target.veh) w.anchor.copy(w.target.veh.pos).setY(w.target.veh.pos.y + 0.8); }
      end = _t2.copy(w.anchor);
    }
    if (!h.web) continue;
    const len = start.distanceTo(end); _t1.copy(end).sub(start).normalize();
    h.webMesh.position.copy(start); h.webMesh.quaternion.setFromUnitVectors(UP, _t1);
    const th = 0.018 + len * 0.00045; h.webMesh.scale.set(th, Math.max(0.01, len), th); h.webMesh.visible = true;
    h.splat.visible = h.web.state === 'attached'; if (h.splat.visible) { h.splat.position.copy(end); h.splat.scale.setScalar(0.3 + len * 0.004); }
  }
}
function updateReticles() {
  retFlip ^= 1;
  const xr = !!G.vr, cam = G.camera.position;
  for (let i = 0; i < 2; i++) {
    const h = handList[i];
    if (H.kind !== 'web' || (!xr && i === 1) || (h.web && h.web.state !== 'miss')) { h.ret.visible = false; continue; }   // desktop: one shared reticle
    if (i === retFlip || !xr) h.aimHit = findTarget(h.aimO, h.aimD, false);
    const t = h.aimHit; if (!t) { h.ret.visible = false; continue; }
    h.ret.visible = true; h.ret.position.copy(t.point); h.ret.lookAt(cam);
    const d = cam.distanceTo(t.point); h.ret.scale.setScalar(t.kind === 'static' ? d * 0.012 : Math.max(0.6, d * 0.016));
    h.ret.material.color.set(t.kind === 'static' ? 0xffffff : 0xffb054);
  }
}

// ---------- air rotation: free tumbling with momentum (the body only; the desktop camera stays level) ----------
function updateAir(dt, inAir, pitchIn, twistIn, kickP, kickT, lookRate) {
  const air = H.air;
  if (inAir) {
    if (lookRate) { air.q.multiply(_dq.setFromAxisAngle(_ax.set(1, 0, 0), lookRate * dt)); air.pitchAcc += lookRate * dt; }
    air.w.x += pitchIn * 11 * dt + kickP; air.w.y += twistIn * 11 * dt + kickT;
    air.w.multiplyScalar(Math.exp(-((pitchIn || twistIn) ? 0.25 : 0.7) * dt));
    air.w.x = clamp(air.w.x, -7, 7); air.w.y = clamp(air.w.y, -7, 7);
    air.q.multiply(_dq.setFromAxisAngle(_ax.set(1, 0, 0), air.w.x * dt)); air.q.multiply(_dq.setFromAxisAngle(UP, air.w.y * dt));
    air.pitchAcc += air.w.x * dt; air.twistAcc += air.w.y * dt;
    if (air.pitchAcc <= -Math.PI * 2) { air.pitchAcc += Math.PI * 2; trick('Framåtvolt'); }
    if (air.pitchAcc >= Math.PI * 2) { air.pitchAcc -= Math.PI * 2; trick('Bakåtvolt'); }
    if (Math.abs(air.twistAcc) >= Math.PI * 2) { air.twistAcc -= Math.sign(air.twistAcc) * Math.PI * 2; trick('Skruv'); }
    const spin = air.w.length(); if (spin > 4.5 && !air.loud) { sfx.swish(); air.loud = true; } else if (spin < 3) air.loud = false;
    if (anyStaticRope() && _t1.set(0, 1, 0).applyQuaternion(air.q).y < -0.3) { air.invT += dt; if (air.invT > 0.8 && !air.invDone) { air.invDone = true; trick('Upp-och-ner-sväng'); } } else air.invT = 0;
    if (!anyStaticRope()) air.invDone = false;
    if (air.upright) {   // spin killed, body eased back to standing
      air.w.multiplyScalar(Math.exp(-12 * dt)); air.pitchAcc = air.twistAcc = 0;
      const f = _ax.set(0, 0, -1).applyQuaternion(air.q); if (Math.hypot(f.x, f.z) < 0.25) { const u = _t1.set(0, 1, 0).applyQuaternion(air.q); f.set(-u.x, 0, -u.z); }
      air.q.slerp(_dq.setFromAxisAngle(UP, Math.atan2(-f.x, -f.z)), 1 - Math.exp(-6 * dt));
    }
  } else {
    air.w.set(0, 0, 0); air.pitchAcc = air.twistAcc = 0; air.invT = 0;
    air.q.slerp(_dq.identity(), 1 - Math.exp(-7 * dt));   // stand up again (FRIZON's heading follows the camera)
  }
  air.q.normalize();
}
let trickT = 0;
function trick(name) { if (G.now - trickT > 0.6 && G.hud) { trickT = G.now; G.hud.msg(name); } }

// ---------- Stålfalken: thrust ----------
function armorControl(dt, inAir, p) {
  const xr = !!G.vr, k = G.keys, acc = A.acc, v = H.vel, kk = 1 - Math.exp(-9 * dt);
  acc.set(0, 0, 0); let gc = 0, tq = 0;
  if (xr) {
    for (let i = 0; i < 2; i++) {
      const h = handList[i], raw = h.in.trig > 0.06 ? h.in.trig : 0;
      A.thr[i] += (raw - A.thr[i]) * kk; const t = Math.pow(A.thr[i], 1.2); A.jet[i].copy(h.dir);
      if (t < 0.01) continue;
      _t1.copy(h.dir).multiplyScalar(-T_HAND * t * (1 + (BURN - 1) * A.burn)); acc.add(_t1);
      tq += (i ? 1 : -1) * 0.35 * _t1.y;
    }
    for (let i = 0; i < 2; i++) { const h = handList[i]; A.bcd[i] -= dt; if (h.in.trig > 0.7 && h.prev.trig <= 0.7 && A.bcd[i] <= 0 && blast(i, h.pos, h.dir, 16, 30, true)) A.bcd[i] = 0.45; }
  } else {
    const mL = !!G.mouse.left, mR = !!G.mouse.right, space = !!k.Space, shift = !!(k.ShiftLeft || k.ShiftRight);
    if (!inAir) A.hover = false;
    const lift = inAir && space && !mL && !mR, idle = inAir && A.hover ? 0.22 : 0;
    A.thr[0] += ((mL ? 1 : lift ? 0.65 : idle) - A.thr[0]) * kk; A.thr[1] += ((mR ? 1 : lift ? 0.65 : idle) - A.thr[1]) * kk;
    if (mL || mR) {
      acc.addScaledVector(camDir, T_DESK * ((mL ? 1 : 0) + (mR ? 1 : 0)) * (1 + (BURN - 1) * A.burn)); gc = GRAV;   // flying where you look: the jets carry your weight
      if (inAir) A.hover = true;
      if (shift) v.multiplyScalar(Math.exp(-2.5 * dt));   // air brake
      A.jet[0].copy(camDir).negate(); A.jet[1].copy(camDir).negate();
    } else if (lift) { gc = GRAV; acc.y += clamp((9 - v.y) * 3, -12, 14); const d = Math.exp(-0.8 * dt); v.x *= d; v.z *= d; A.hover = true; A.jet[0].set(0, -1, 0); A.jet[1].set(0, -1, 0); }
    else if (inAir && A.hover && !shift && !p.swim) { gc = GRAV; acc.y += clamp(-v.y * 3, -12, 14); const d = Math.exp(-0.9 * dt); v.x *= d; v.z *= d; A.jet[0].set(0, -1, 0); A.jet[1].set(0, -1, 0); }
    if (shift && !mL && !mR) A.hover = false;
    A.flipT = k.KeyC || k.KeyX || k.KeyQ ? 0 : A.flipT + dt;
    H.air.upright = inAir && A.hover && A.flipT > 0.7;
  }
  const thrSum = A.thr[0] + A.thr[1], both = xr ? Math.min(handList[0].in.trig, handList[1].in.trig) > 0.92 : (!!G.mouse.left && !!G.mouse.right);
  A.burn += ((both ? 1 : 0) - A.burn) * (1 - Math.exp(-(both ? 3 : 6) * dt));
  const al = acc.length(); if (al > A_MAX) acc.multiplyScalar(A_MAX / al);
  if (inAir && thrSum > 0.05) {   // jets burning: a linear drag sized so full push tops out at ~70 m/s (~110 with the burners)
    const w = Math.min(1, thrSum), kd = Math.max(0.25, Math.min(al, A_MAX) / (70 + 40 * A.burn)), d = Math.exp(-kd * w * dt);
    v.x *= d; v.z *= d; v.y *= Math.exp(-Math.max(kd, xr ? 0.8 : 0.3) * w * dt);
  }
  acc.y += gc;
  A.flying = inAir && (thrSum > 0.12 || A.hover);
  // the drama: ignition kick from (near) standstill, the sound barrier, dust under the jets
  const sp = v.length(), on = thrSum > 0.9; A.launchCD -= dt; A.boomCD -= dt;
  let launched = false;
  if (on && !A.wasOn && A.launchCD <= 0 && sp < 12) {
    A.launchCD = 1.2; _t1.copy(acc); const l = _t1.length();
    if (l > 1) { _t1.multiplyScalar(1 / l); v.x += _t1.x * 9; v.y += Math.max(_t1.y * 9, inAir ? 2 : 7); v.z += _t1.z * 9; } else v.y += inAir ? 4 : 9;
    for (let i = 0; i < 24; i++) fx.dust(p.pos.x + (Math.random() - 0.5) * 2, p.pos.y, p.pos.z + (Math.random() - 0.5) * 2, 0.85, 0.82, 0.77);
    if (sfx.rumble) sfx.rumble(0.6, 0); addShake(0.4); launched = true;
  }
  A.wasOn = on;
  if (sp > BOOM_V && !A.boomed && A.boomCD <= 0) { A.boomed = true; A.boomCD = 3; for (let i = 0; i < 30; i++) fx.spawn(p.pos.x, p.pos.y + 1, p.pos.z, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, 0.5, 0.6, 2.5, 1, 1, 1, 0.6); sfx.boom(30); addShake(0.8); trick('Genom ljudvallen'); }
  else if (sp < BOOM_V * 0.75) A.boomed = false;
  A.dustT -= dt;
  if (inAir && thrSum > 0.4 && A.dustT <= 0) { const gy = supportY(p.pos.x, p.pos.z, p.pos.y), hh = p.pos.y - gy; if (hh > 0 && hh < 9 && (A.jet[0].y < -0.4 || A.jet[1].y < -0.4)) { A.dustT = 0.07; const a = Math.random() * 6.28, r = 0.5 + hh * 0.25; fx.dust(p.pos.x + Math.cos(a) * r, Math.max(gy, -1.1), p.pos.z + Math.sin(a) * r, 0.8, 0.77, 0.7); } }
  if (inAir) { A.rollW += Math.sign(tq) * Math.max(0, Math.abs(tq) - 0.6) * 0.7 * dt; A.rollW *= Math.exp(-(H.air.upright ? 12 : 1.6) * dt); A.rollW = clamp(A.rollW, -5, 5); if (Math.abs(A.rollW) > 0.01) H.air.q.multiply(_dq.setFromAxisAngle(_ax.set(0, 0, 1), A.rollW * dt)).normalize(); } else A.rollW = 0;
  return launched;
}
// repulsor blast: the person or car closest to where the palm points (wider up close); without one (desktop) the beam hits the wall
function blast(i, o, dir, range, dmg, needTarget) {
  let best = null, bs = 1; const bp = V3();
  const test = (pos, r, ent) => { _t1.copy(pos).sub(o); const d = _t1.length(); if (d > range || d < 0.3) return; const s = dir.angleTo(_t1) / Math.max(0.13, Math.atan(r * 2.2 / d)); if (s >= bs) return; if (rayStatic(o.x, o.y, o.z, _t1.x / d, _t1.y / d, _t1.z / d, Math.max(0.1, d - r), 1) < d - r) return; best = ent; bs = s; bp.copy(pos); };
  for (const n of G.peds) if (!n.dead) test(_t3.copy(n.pos).setY(n.pos.y + 1), 0.5, n);
  for (const v of G.vehicles) if (v.active && !v.destroyed && v.driver !== 'player') test(_t3.copy(v.pos).setY(v.pos.y + 0.8), v.spec.r * 0.6, v);
  if (!best && needTarget) return false;
  const end = _t2;
  if (best) {
    end.copy(bp); _t1.copy(end).sub(o).normalize();
    if (best.hurt) best.hurt(dmg, true, _t1.x, _t1.z, false, 9, 4);
    else { best.damage(dmg * 1.2, true); const m = Math.max(0.3, best.spec.mass); best.vel.x += _t1.x * 10 / m; best.vel.y += 3 / m; best.vel.z += _t1.z * 10 / m; if (best.wake) best.wake(); if (G.onVehicleShot) G.onVehicleShot(best); }
  } else { const t = rayStatic(o.x, o.y, o.z, dir.x, dir.y, dir.z, range, 1); end.copy(o).addScaledVector(dir, t); }
  const bm = beams[i]; _t1.copy(end).sub(o); const len = _t1.length();
  if (len > 0.05) { bm.m.position.copy(o); bm.m.quaternion.setFromUnitVectors(UP, _t1.multiplyScalar(1 / len)); bm.m.scale.set(0.03, len, 0.03); bm.t = 0.16; bm.m.visible = true; }
  for (let k = 0; k < (best ? 18 : 8); k++) fx.spawn(end.x, end.y, end.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 0.3, 0.12, 0.6, 0.5, 0.95, 1, 1);
  sfx.ping(0); sfx.swish(); handsEvent('armorBlast', { hand: i ? 'right' : 'left' }); if (G.onGunfire) G.onGunfire(o);
  return true;
}
// punch (R): the nearest person in front (a car gets a dent)
function punch(p) {
  if (H.punchCD > 0) return; H.punchCD = 0.28; H.punchSide ^= 1;
  if (LS) { LS.e.punch = G.now; LS.e.punchH = H.punchSide; }
  handsEvent('punch', { hand: H.punchSide ? 'right' : 'left', strength: 0 });
  const fx_ = Math.sin(G.camYaw), fz = Math.cos(G.camYaw);
  for (const n of G.peds) { if (n.dead) continue; const dx = n.pos.x - p.pos.x, dz = n.pos.z - p.pos.z, d = Math.hypot(dx, dz); if (d < 2.4 && Math.abs(n.pos.y - p.pos.y) < 1.6 && (dx * fx_ + dz * fz) / (d || 1) > 0.3) { n.hurt(45, true, fx_, fz, true); sfx.hit(); addShake(0.08); return; } }
  for (const v of G.vehicles) if (v.active && Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) < v.spec.r + 0.9) { v.damage(25, true); sfx.punch(); return; }
  sfx.swish();
}

// ---------- the step: called by js/player.js on foot; true = the hero moved the player this frame ----------
function step(p, dt, mx, mz) {
  G.heroHands = H.kind !== 'none';
  if (H.kind === 'none' || !hands || p.chute) { if (H.mode !== 'off') reset(p); return false; }
  readInput(); handKinematics(dt);
  const xr = !!G.vr, k = G.keys, L = hands.left, R = hands.right, web = H.kind === 'web', jet = H.kind === 'jet';
  H.punchCD -= dt; H.clingCD -= dt;
  if (!xr && k.KeyR && !H.rPrev) { punch(p); if (jet) { A.deskHand ^= 1; blast(A.deskHand, handList[A.deskHand].pos, camDir, 22, 20, false); } }
  H.rPrev = !!k.KeyR;
  // webs (the armour's triggers are thrusters)
  for (const h of handList) {
    if (!web) { if (h.web) dropWeb(h, false); h.reeling = false; continue; }
    const fire = xr ? h.in.grip : h.in.trig, fireP = xr ? h.prev.grip : h.prev.trig, reel = xr ? h.in.trig : h.in.grip;   // VR: the grip shoots, the trigger reels in
    if (fire > 0.7 && fireP <= 0.7 && !(xr && G.vrNearHead && G.vrNearHead[h.side]) && !(xr && grabTry(h))) fireWeb(h);   // (a hand at the forehead: the grip is for the goggles)
    if (fire < 0.35 && fireP >= 0.35) { if (h.grab) throwGrab(h); else if (h.web) dropWeb(h, true); }
    h.reeling = !!(h.web && h.web.state === 'attached' && h.web.kind === 'static' && reel > 0.5);
    if (h.reeling) h.web.len = Math.max(1.5, h.web.len - 24 * dt);
  }
  if (xr && web) yankWebs(dt);
  const ropes = anyStaticRope();
  const sy = Math.sin(G.camYaw), cy = Math.cos(G.camYaw), mvx = sy * mz - cy * mx, mvz = cy * mz + sy * mx, mag = Math.min(1, Math.hypot(mx, mz));
  // ----- on the ground (FRIZON walks): the hero jump, a taut web or the jets take off, a wall starts a climb -----
  if (H.mode === 'off') {
    const jumpBtn = xr ? R.in.a : !!k.Space, jumpPrev = xr ? R.prev.a : H.spPrev; H.spPrev = !!k.Space;
    let go = false;
    if ((p.onGround || p.swim) && jumpBtn) H.jumpCharge = Math.min(1, H.jumpCharge + dt);
    if ((p.onGround || p.swim) && !jumpBtn && jumpPrev && H.jumpCharge > 0) {   // hold to charge, let go to jump
      H.vel.set(p.vel.x + mvx * 4 * H.jumpCharge, p.swim ? 9 : 7.5 + 12 * H.jumpCharge, p.vel.z + mvz * 4 * H.jumpCharge); H.jumpT = G.now; H.jumpCharge = 0; sfx.swish(); go = true;
    }
    if (!jumpBtn) H.jumpCharge = 0;
    if (!go && ropes) for (const h of handList) { const w = h.web; if (w && w.state === 'attached' && w.kind === 'static' && _t1.set(p.pos.x, p.pos.y + ROPE_Y, p.pos.z).distanceTo(w.anchor) > w.len - 0.05) { go = true; H.vel.copy(p.vel); H.vel.y = Math.max(0, p.vy); } }
    if (!go && jet) { H.vel.copy(p.vel); if (armorControl(dt, false, p)) go = true; }
    if (!go && web && !p.swim && p.onGround && mag > 0.3 && H.clingCD <= 0) {   // walking into a wall: climb it
      const l = Math.hypot(mvx, mvz) || 1, dx = mvx / l, dz = mvz / l;
      if (pointBlocked(p.pos.x + dx * 0.6, p.pos.y + 1.0, p.pos.z + dz * 0.6) && pointBlocked(p.pos.x + dx * 0.6, p.pos.y + 1.7, p.pos.z + dz * 0.6)) {
        const t = rayStatic(p.pos.x, p.pos.y + 1.2, p.pos.z, dx, 0, dz, 1.5, 0.1); staticNormal(p.pos.x + dx * t, p.pos.y + 1.2, p.pos.z + dz * t, dx, 0, dz, H.wallN); H.wallN.y = 0;
        if (H.wallN.lengthSq() < 0.1) H.wallN.set(-dx, 0, -dz); H.wallN.normalize(); H.mode = 'cling'; H.wallT = G.now; H.vel.set(0, 3, 0); H.climbUp = true;
      }
    }
    if (!go && H.mode === 'off' && !p.onGround && !p.swim && p.airT > 0.08) { go = true; H.vel.set(p.vel.x, p.vy, p.vel.z); }   // off a roof edge
    if (go) { H.mode = 'air'; p.onGround = false; }
    else if (H.mode === 'off') { G.heroAir = false; updateAir(dt, false, 0, 0, 0, 0, 0); return false; }
  }
  // ----- in the air / on a wall: Spindelstaden's controller -----
  const inAir = H.mode === 'air', v = H.vel;
  G.heroAir = true;
  H.dive = inAir && !ropes && (xr ? (L.in.trig > 0.6 && R.in.trig > 0.6 && !L.grab && !R.grab) : jet ? (!!(k.ShiftLeft || k.ShiftRight) && !G.mouse.left && !G.mouse.right && !k.Space) : !!k.KeyC);
  if (H.mode === 'cling') {
    const n = H.wallN, side = _t1.set(0, 1, 0).cross(n).normalize(), camR = _t2.set(-cy, 0, sy), sx = (xr ? L.in.sx : mx) * Math.sign(side.dot(camR) || 1), sp = mag > 0.95 ? 8.5 : 5;
    const up = xr ? -L.in.sy : mz;
    v.set(side.x * sx * sp - n.x * 1.2, Math.max(up * sp, H.climbUp ? 3 : -99), side.z * sx * sp - n.z * 1.2); H.climbUp = false;
    if (xr ? pressed(R, 'a') : (k.Space && !H.spPrev)) {   // leap where you look, always with a push away from the wall
      const into = Math.min(0, camDir.x * n.x + camDir.z * n.z);
      v.set(n.x * 6 + (camDir.x - n.x * into) * 9, 4 + Math.max(0, camDir.y) * 8, n.z * 6 + (camDir.z - n.z * into) * 9);
      H.clingCD = 0.45; H.mode = 'air'; H.jumpT = G.now; sfx.swish();
    }
    if (ropes) H.mode = 'air';
  }
  H.spPrev = !!k.Space;
  // tumbling: Space (A) = forward, X (B) = backward, Q = twist; VR: the right stick, B = upright, steering by looking
  let pitchIn = 0, twistIn = 0, kickP = 0, kickT = 0, lookRate = 0;
  const airA = H.mode === 'air' && G.now - H.jumpT > 0.15;
  if (H.mode === 'air') {
    const deskAr = jet && !xr, tipA = deskAr ? !!k.KeyC : R.in.a, tipKick = deskAr ? (!!k.KeyC && !H.cPrev) : pressed(R, 'a');
    if (airA && tipA) pitchIn -= 0.45;
    if (airA && tipKick) kickP -= 1.4;
    if (xr) { const fl = handFlips(dt); if (fl) { kickP += fl.p; kickT += fl.t; } H.air.upright = R.in.b || (jet && H.air.upright); pitchIn += R.in.sy; twistIn -= R.in.sx; const hp = Math.asin(clamp(camDir.y, -1, 1)); lookRate = H.air.upright ? 0 : Math.sign(hp) * clamp((Math.abs(hp) - 0.85) / 0.55, 0, 1) * 2.4; }
    else { if (R.in.b) pitchIn += 0.45; if (pressed(R, 'b')) kickP += 1.4; if (k.KeyQ) twistIn -= 1; if (pressed(R, 'stick')) kickT -= 3.5; if (web) H.air.upright = false; }
  }
  H.cPrev = !!k.KeyC;
  if (jet) armorControl(dt, H.mode === 'air', p); else A.acc.set(0, 0, 0);
  updateAir(dt, H.mode === 'air', clamp(pitchIn, -1, 1), clamp(twistIn, -1, 1), kickP, kickT, lookRate);
  // skydive: belly to earth brakes and glides (looking at the ground), head first is fast
  H.aero = 1; H.glide.set(0, 0, 0);
  if (H.mode === 'air' && !ropes && v.y < -6) {
    const bu = _t1.set(0, 1, 0).applyQuaternion(H.air.q), headDown = clamp((-bu.y - 0.4) / 0.5, 0, 1), belly = clamp((-camDir.y - 0.45) / 0.4, 0, 1) * (1 - headDown);
    H.aero = (1 + 3.4 * belly) * (1 - 0.6 * headDown);
    const hl = Math.hypot(camDir.x, camDir.z); if (hl > 0.1) H.glide.set(camDir.x / hl, 0, camDir.z / hl).multiplyScalar(belly * 6);
  }
  // integrate in sub-steps: gravity, drag, glide, air control, the pump, reeling, thrust; then the ropes, the walls, the ground
  const sp0 = v.length(), n = Math.min(12, Math.max(4, Math.ceil(sp0 * dt / 0.4))), h = dt / n, cling = H.mode === 'cling';
  let res = '', wall = false;
  for (let s = 0; s < n && !res; s++) {
    const sp = v.length();
    if (!cling) {
      v.y -= (G0 + (H.dive ? GDIVE : GX)) * h;
      const kd = (H.dive ? 0.0005 : 0.0012 * H.aero) * sp; v.addScaledVector(v, -kd * h);
      v.x += H.glide.x * h; v.z += H.glide.z * h;
      const acc = H.dive ? 14 : 9; v.x += mvx * acc * h; v.z += mvz * acc * h;
      v.addScaledVector(A.acc, h);
      for (const hd of handList) {
        const w = hd.web; if (!w || w.state !== 'attached' || w.kind !== 'static') continue;
        _n.set(w.anchor.x - p.pos.x, w.anchor.y - p.pos.y - ROPE_Y, w.anchor.z - p.pos.z); const dist = _n.length(); if (dist < 0.01) continue; _n.multiplyScalar(1 / dist);
        if (hd.reeling) v.addScaledVector(_n, 30 * h);
        if (dist >= w.len * 0.98 && sp < 42 && v.y < 0) { const vr = v.dot(_n); _vt.copy(v).addScaledVector(_n, -vr); const tl = _vt.length(); if (tl > 1) v.addScaledVector(_vt, 3.6 * h / tl); }   // pump on the down-swing only
      }
    }
    const oy = p.pos.y; p.pos.addScaledVector(v, h);
    for (const hd of handList) {   // the ropes only pull
      const w = hd.web; if (!w || w.state !== 'attached' || w.kind !== 'static') continue;
      _n.set(p.pos.x - w.anchor.x, p.pos.y + ROPE_Y - w.anchor.y, p.pos.z - w.anchor.z); const dist = _n.length();
      if (dist > w.len) { _n.multiplyScalar(1 / dist); p.pos.set(w.anchor.x + _n.x * w.len, w.anchor.y + _n.y * w.len - ROPE_Y, w.anchor.z + _n.z * w.len); const vr = v.dot(_n); if (vr > 0) v.addScaledVector(_n, -vr); }
    }
    q2.x = p.pos.x; q2.z = p.pos.z; const hit = resolveStatic(q2, 0.38, p.pos.y);
    if (hit) { p.pos.x = q2.x; p.pos.z = q2.z; const vn = v.x * hit.nx + v.z * hit.nz; if (vn < 0) { v.x -= hit.nx * vn; v.z -= hit.nz * vn; } wall = true; if (!cling) H.wallN.set(hit.nx, 0, hit.nz); }
    if (v.y > 0 && pointBlocked(p.pos.x, p.pos.y + 1.85, p.pos.z)) { v.y = 0; p.pos.y = oy; }
    p.pos.x = clamp(p.pos.x, -HALF + 30, HALF - 30); p.pos.z = clamp(p.pos.z, -HALF + 30, HALF - 30);
    const gy = supportY(p.pos.x, p.pos.z, oy + 0.3);
    if (gy < -1.3 && p.pos.y <= -1.15) { if (A.flying && v.y > -3) { p.pos.y = -1.15; v.y = Math.max(0, v.y); } else res = 'water'; }
    else if (p.pos.y <= gy) {
      p.pos.y = gy; H.landV = Math.max(H.landV, -v.y); if (v.y < 0) v.y = 0;
      if (cling) { if (mz < -0.2) res = 'land'; }
      else if (!tautRope(p) && !(A.flying && v.length() > 6)) res = 'land';   // feet on the ground and no line pulling: walking again
      else if (!A.flying) { const f = Math.exp(-4 * h); v.x *= f; v.z *= f; }   // dragged along the street: friction
    }
  }
  const s2 = v.length(); if (s2 > 80) v.multiplyScalar(80 / s2);
  // the wall: keep clinging while it is there; flying into a wall (no ropes, not diving): grab on
  if (cling) {
    const n2 = H.wallN; if (pointBlocked(p.pos.x - n2.x * 0.6, p.pos.y + 1.0, p.pos.z - n2.z * 0.6) || pointBlocked(p.pos.x - n2.x * 0.6, p.pos.y + 0.3, p.pos.z - n2.z * 0.6)) H.wallT = G.now;
    if (G.now - H.wallT > 0.15) { H.mode = 'air'; if (v.y > 0) { v.y = Math.max(v.y, 6.5); v.x -= n2.x * 4; v.z -= n2.z * 4; } }   // over the top: vault onto the roof
  } else if (web && wall && !ropes && !H.dive && H.clingCD <= 0 && H.mode === 'air' && G.now - H.jumpT > 0.2) { H.mode = 'cling'; H.wallT = G.now; v.set(0, 0, 0); H.air.w.set(0, 0, 0); }
  if (res) { land(p, res); return true; }
  p.onGround = false; p.airT += dt; p.freefall = false; p.swim = false; p.speedNow = 0; p.moving = false; p.sprint = false; p.vy = v.y; p.vel.copy(v); p.fx = p.fz = 0;
  p.yaw = Math.atan2(camDir.x, camDir.z);
  p.person.group.position.copy(p.pos);
  return true;
}
function land(p, how) {
  const v = H.vel, hs = Math.hypot(v.x, v.z);
  if (LS) { LS.e.land = G.now; LS.e.landV = H.landV; }
  if (H.landV > 22) addShake(0.25);
  H.mode = 'off'; H.landV = 0; A.hover = false; A.flying = false; G.heroAir = false;
  for (const h of handList) if (h.web && h.web.state !== 'attached') dropWeb(h, false);
  p.vy = 0; p.fx = p.fz = 0; p.airT = 0; p.freefall = false;
  if (how === 'water') { p.pos.y = -1.15; p.swim = true; p.onGround = false; p.speedNow = 0; for (const h of handList) dropWeb(h, false); return; }
  p.onGround = true; p.speedNow = Math.min(9.5, hs); if (hs > 0.5) { p.mdx = v.x / hs; p.mdz = v.z / hs; }
}

// VR: each hand model rides on its controller (out of VR back in its first-person holder on the camera)
function vrAttach() {
  for (const h of handList) {
    if (G.vr) { const c = (G.vrCtrls || []).find(c => c.userData.hand === h.side); if (c && h.ctrl !== c) { h.ctrl = c; c.add(h.glove); h.glove.position.set(0, 0, 0.03); } if (!c && h.ctrl) { h.ctrl = null; h.holder.add(h.glove); h.glove.position.set(0, 0, 0); } h.glove.visible = !!h.ctrl; }
    else { if (h.ctrl) { h.ctrl = null; h.holder.add(h.glove); h.glove.position.set(0, 0, 0); } h.glove.visible = true; }
  }
}
// VR: the weapon you carry sits in your right hand and fires along its own barrel (js/weapons.js reads G.vrAim), with a laser sight
let gunObj = null, gunModel = '', gunMesh = null, laser = null, laserDot = null;
const aimO = V3(), aimD = V3();
function vrGun(model) {
  const R = hands && hands.right; model = model || '';
  if (model !== gunModel) {
    gunModel = model; if (gunObj && gunObj.parent) gunObj.parent.remove(gunObj); gunObj = gunMesh = null; if (R) R.holding = false;
    if (model && T[model] && R) {
      gunObj = new THREE.Group(); gunMesh = T[model].clone(true); gunObj.add(gunMesh);
      if (model === 'bat') { gunMesh.rotation.set(-1.25, 0, 0); gunObj.position.set(0, -0.02, 0.02); }   // the bat points up and forward out of the fist
      else {   // the barrel along the controller (-z), and the grip (low at the back of the gun) in the middle of the hand
        gunMesh.rotation.set(0, Math.PI, 0); const bb = new THREE.Box3().setFromObject(T[model]), L = bb.max.z - bb.min.z, hgt = bb.max.y - bb.min.y;
        const gz = bb.min.z + L * (model === 'gun_pistol' ? 0.22 : 0.3), gy = bb.min.y + hgt * 0.3, gx = (bb.min.x + bb.max.x) / 2;
        gunObj.position.set(gx, -0.028 - gy, -0.005 + gz);   // Ry(π) turns the grip point (gx, gy, gz) to (-gx, gy, -gz): this puts it at the palm
      }
      gunObj.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); R.glove.add(gunObj); R.holding = true;
    }
    if (!laser) {
      laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(), V3(0, 0, 1)]), new THREE.LineBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.45, depthWrite: false }));
      laser.frustumCulled = false; laserDot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 })); scene.add(laser); scene.add(laserDot);
    }
  }
  const aim = !!(gunMesh && gunModel !== 'bat' && hands.right.ctrl && G.vr);
  if (laser) laser.visible = laserDot.visible = aim;
  if (!aim) { G.vrAim = null; return; }
  gunMesh.updateWorldMatrix(true, false);
  const mz = info[gunModel] ? info[gunModel].max.z : 0.3;
  gunMesh.localToWorld(aimO.set(0, 0.03, mz)); gunMesh.getWorldQuaternion(_q); aimD.set(0, 0, 1).applyQuaternion(_q).normalize();
  G.vrAim = { o: aimO, d: aimD };
  const t = rayStatic(aimO.x, aimO.y, aimO.z, aimD.x, aimD.y, aimD.z, 80, 0.5), a = laser.geometry.attributes.position;
  a.setXYZ(0, aimO.x, aimO.y, aimO.z); a.setXYZ(1, aimO.x + aimD.x * t, aimO.y + aimD.y * t, aimO.z + aimD.z * t); a.needsUpdate = true;
  laserDot.position.set(aimO.x + aimD.x * t, aimO.y + aimD.y * t, aimO.z + aimD.z * t); laserDot.visible = t < 80; laserDot.scale.setScalar(0.5 + t * 0.03);
}

// ---------- every frame (js/main.js, after the camera): body, hands, webs, reticles, beams ----------
const face = { y: 0, U: null, aw: 0 };
function frame(dt) {
  const p = G.player; if (!p) return;
  if (G.vr && !built) build();   // VR: everybody gets hands
  const active = H.kind !== 'none' && !!hands && !p.vehicle && !p.seq && !p.rag && !p.rise && !p.dead && !G.mpRideV && !G.trainRide;
  G.heroHands = active;
  if (!active) {
    if (wasActive) { reset(p); if (av) av.group.visible = false; for (const h of handList) { h.holder.visible = false; h.ret.visible = false; dropWeb(h, false); } if (!p.vehicle) p.person.group.visible = !G.fpNow; }
    wasActive = false; G.heroAirQ = null;
    if (G.vr && hands) {   // VR, an ordinary person (or anyone in a vehicle): your own hands on the controllers, a gun in the right one
      readInput(); vrAttach(); handKinematics(dt); for (const h of handList) h.holder.visible = false;
      const w = WEAPONS[inv.cur], m = !p.vehicle && !p.dead && !p.rag && w && !w.thrown ? (w.model && T[w.model] ? w.model : w.alt) : null;
      vrGun(H.kind === 'none' || p.vehicle ? m : null); if (!p.vehicle && !p.dead && !p.rag) vrHits(dt); handsFrame(dt);
    } else vrGun(null);
    return;
  }
  vrGun(null);
  wasActive = true;
  if (H.mode === 'off') handKinematics(dt);
  if (G.vr) { holdGrabs(dt); vrHits(dt); }
  updateWebs(dt); updateReticles();
  for (const b of beams) if (b.t > 0) { b.t -= dt; b.m.material.opacity = Math.max(0, b.t / 0.16); if (b.t <= 0) b.m.visible = false; }
  // first person (and VR): the hands; third person: the body
  const fp = !!(G.fpNow || G.vr);
  for (const h of handList) h.holder.visible = fp && !G.vr;
  vrAttach();
  handsFrame(dt);
  p.person.group.visible = false;
  G.heroAirQ = H.mode !== 'off' ? H.air.q : null;   // VR: the view tumbles with the body (js/vr.js)
  if (!av) return;
  av.group.visible = !fp;
  if (fp) return;
  // the avatar's state (Spindelstaden's localState, desktop)
  const S = LS, v = H.mode === 'off' ? p.vel : H.vel, hs = Math.hypot(v.x, v.z);
  S.t = G.now; S.v.copy(v); S.g = H.mode === 'off' && !p.swim; S.c = H.mode === 'cling'; S.wa = !!p.swim; S.d = H.dive; S.x = false;
  S.spin = H.air.w.length(); S.ch = H.kind === 'jet' ? 1 : 0; S.fl = A.flying; S.tL = clamp(A.thr[0], 0, 1); S.tR = clamp(A.thr[1], 0, 1);
  const inAir = !S.g && !S.c && !S.wa, rigYaw = G.camYaw;
  if (S.g && hs > 1.2) face.y += angDiff(Math.atan2(v.x, v.z), face.y) * (1 - Math.exp(-10 * dt)); else if (inAir || S.c) face.y = rigYaw; else face.y += angDiff(rigYaw, face.y) * (1 - Math.exp(-3 * dt));
  // rig: turned with the camera, tumbled by air.q round the belly; the body turned towards where it faces
  _q.setFromAxisAngle(UP, rigYaw + Math.PI).multiply(H.air.q);
  S.q.copy(_q).multiply(_dq.setFromAxisAngle(UP, angDiff(face.y, rigYaw)));
  S.p.set(0, -PIV, 0).applyQuaternion(_q).add(_t1.set(p.pos.x, p.pos.y + PIV, p.pos.z));
  S.hy = clamp(angDiff(rigYaw, face.y), -1.3, 1.3); S.hp = -G.camPitch * 0.8; S.cy = 0;
  if (S.c) { const n2 = H.wallN; S.q.setFromAxisAngle(UP, Math.atan2(n2.x, n2.z)); S.p.copy(p.pos).addScaledVector(n2, -0.1); S.hy = 0; S.hp = 0.25; }
  let ax = 0, ay = 0, az = 0, na = 0;
  for (let i = 0; i < 2; i++) {
    const h = handList[i], w = h.web; S.wS[i] = 0; if (!w || w.state === 'miss') continue;
    const Aw = S.wA[i]; if (w.anchor) Aw.copy(w.anchor); else if (w.target) Aw.copy(w.target.point); else Aw.copy(h.pos).addScaledVector(w.dir, Math.min(w.tip, w.dist));
    S.wS[i] = w.state === 'attached' ? 2 : 1; if (w.state === 'attached' && w.kind === 'static') { ax += Aw.x; ay += Aw.y; az += Aw.z; na++; }
  }
  S.sw = na; S.sk = inAir && !na && v.y < -6 ? clamp((H.aero - 1) / 3.4, 0, 1) : 0;
  // whole-body alignment: hang below the web, head first in a dive, lean into fast flight, belly down in free fall
  let aw = 0; const lu = _t2.set(0, 1, 0).applyQuaternion(S.q), lt = _t3;
  if (inAir) {
    if (na) { lt.set(ax / na, ay / na, az / na).sub(_w.copy(lu).multiplyScalar(1.1).add(S.p)); aw = 0.85; }
    else if (S.d && v.lengthSq() > 9) { lt.copy(v); aw = 1; }
    else if (S.fl && v.lengthSq() > 100) { lt.copy(v); aw = clamp((v.length() - 10) / 14, 0, 0.85); }
    else if (S.sk > 0.05) { lt.set(0, 0, -1).applyQuaternion(S.q); lt.y = 0; aw = lt.lengthSq() > 0.01 ? S.sk : 0; }
    aw *= clamp(1 - (S.spin - 2) / 2, 0, 1);
  }
  if (!face.U) face.U = V3().copy(lu);
  if (aw > 0 && lt.lengthSq() > 1e-6) face.U.lerp(lt.normalize(), 1 - Math.exp(-8 * dt)); else face.U.lerp(lu, 1 - Math.exp(-4 * dt));
  if (face.U.lengthSq() < 1e-6) face.U.copy(lu); face.U.normalize();
  face.aw += (aw - face.aw) * (1 - Math.exp(-6 * dt));
  if (face.aw > 0.01) {
    _dq.setFromUnitVectors(lu, face.U); _q3.identity().slerp(_dq, face.aw);
    _w.set(0, 1.1, 0).applyQuaternion(S.q).add(S.p); S.q.premultiply(_q3).normalize(); S.p.copy(_w).sub(_t1.set(0, 1.1, 0).applyQuaternion(S.q));
    S.hp *= 1 - face.aw; S.hy *= 1 - 0.5 * face.aw;
  }
  av.apply(S, dt);
}
