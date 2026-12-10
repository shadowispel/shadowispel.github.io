// Superheroes: pick who you are in the start or pause menu (saved in localStorage['frizon_hero']).
//  - 'none'  Vanlig: the ordinary person from the character creator.
//  - 'web'   Nätsvingaren: a big jump, hold Space (HOPPA) in the air to shoot a line to a wall and swing on it, walk into a wall to
//            climb it (W up, S down, Space jumps off). Falls never hurt.
//  - 'jet'   Jetdräkten: Space in the air starts the jets. Flies where you look: W / the stick forward, Space up, C / Ctrl down,
//            Shift full speed. Lands by itself when it touches the ground going down. Falls never hurt.
// Both are this game's own heroes (own names, own suits). The suit is a look (js/look.js colours) put on the player with
// Player.setLook, so online players see it too; 'none' puts the saved look from the character creator back.
// js/player.js calls G.heroStep(player, dt, mx, mz) on foot; it returns true for the frames the hero moves the player itself.
import { THREE, clamp, angDiff } from './util.js';
import { G } from './state.js';
import { HALF, groundY } from './terrain.js';
import { resolveStatic, supportY, pointBlocked, rayStatic } from './collide.js';
import { animate } from './rig.js';
import { loadLook, cleanLook } from './look.js';
import { camDir } from './player.js';

export const HEROES = { none: 'Vanlig', web: 'Nätsvingaren', jet: 'Jetdräkten' };
const SUIT = {
  web: { skin: 0x15191a, hair: 0x15191a, shirt: 0x2fa866, pants: 0x15191a, shoes: 0x2fa866, iris: 0xeefcff, acc: 0x15191a, sleeve: 'long', bottom: 'trousers', on: [], helmet: false },
  jet: { skin: 0x56606a, hair: 0x56606a, shirt: 0x8d99a6, pants: 0x4b535d, shoes: 0x363c44, iris: 0x7fe9ff, acc: 0x8d99a6, sleeve: 'long', bottom: 'trousers', on: [], helmet: true },
};
const HELP = {
  web: 'Nätsvingaren: håll mellanslag i luften för att svinga · gå rakt in i en vägg för att klättra',
  jet: 'Jetdräkten: hoppa, tryck mellanslag igen för att flyga · W dit du tittar · Shift full fart · C sjunker',
  none: 'Vanlig människa',
};
const H = { kind: 'none', mode: 'off', vel: new THREE.Vector3(), anchor: new THREE.Vector3(), rope: 0, wx: 0, wz: 0, tilt: 0, roll: 0, spPrev: false, noAnchorT: 0 };
const q = { x: 0, z: 0 }, t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
let line, flames = [], scene;

export const heroKind = () => H.kind;
export function initHero(sc) {
  scene = sc;
  let k = 'none'; try { k = localStorage.getItem('frizon_hero') || 'none'; } catch (e) { /* private mode */ }
  H.kind = HEROES[k] ? k : 'none'; G.hero = H.kind;
  // the web line: one segment from the hand to the anchor
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xf4f7f2 })); line.frustumCulled = false; line.visible = false; scene.add(line);
  // the jets under the boots
  const cg = new THREE.ConeGeometry(0.075, 0.5, 8, 1, true); cg.rotateX(Math.PI); cg.translate(0, -0.25, 0);
  const cm = new THREE.MeshBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 2; i++) { const f = new THREE.Mesh(cg, cm); f.visible = false; f.frustumCulled = false; scene.add(f); flames.push(f); }
  G.heroStep = step;
  G.heroReapply = () => { if (H.kind === 'none') return false; wear(); return true; };   // the character creator saved a new look: keep the suit on
  if (H.kind !== 'none') { wear(); setTimeout(() => G.hud && G.hud.msg(HELP[H.kind]), 3500); }
}
export function setHero(k) {
  if (!HEROES[k]) return; H.kind = k; G.hero = k; try { localStorage.setItem('frizon_hero', k); } catch (e) { /* private mode */ }
  if (!G.player) return;   // the start menu: put on when the game starts
  stop(G.player); wear(); if (G.hud) G.hud.msg(HELP[k]);
}
function wear() {
  const p = G.player; if (!p) return;
  const base = loadLook(), s = SUIT[H.kind];
  const L = s ? cleanLook({ ...base, ...s, on: s.on.slice() }) : base;
  if (!p.setLook(L) && G.hud) G.hud.msg('Dräkten byts när du står på benen igen');
}
function stop(p) {
  if (H.mode === 'off') return;
  H.mode = 'off'; line.visible = false; for (const f of flames) f.visible = false;
  p.onGround = false; p.airT = 0.2; p.vy = H.vel.y; p.fx = H.vel.x; p.fz = H.vel.z;   // falls on as an ordinary person
}

// the anchor for a web line: up and ahead, the first wall / roof edge the line meets; out in the open a point in the air (it is a game)
function findAnchor(p) {
  const ox = p.pos.x, oy = p.pos.y + 1.6, oz = p.pos.z, yaw = G.camYaw;
  for (const el of [0.95, 0.75, 1.15, 0.6]) for (const da of [0, 0.35, -0.35]) {
    const a = yaw + da, c = Math.cos(el), dx = Math.sin(a) * c, dy = Math.sin(el), dz = Math.cos(a) * c;
    const d = rayStatic(ox, oy, oz, dx, dy, dz, 75, 1.5);
    if (d < 75 && d > 6) { H.anchor.set(ox + dx * d, oy + dy * d, oz + dz * d); return true; }
  }
  H.anchor.set(ox + Math.sin(yaw) * 26, Math.max(oy + 18, groundY(ox, oz) + 30), oz + Math.cos(yaw) * 26); return false;
}

// move with the hero's own velocity, out of walls, onto the ground; returns 'land', 'water' or ''
function move(p, dt, fly) {
  const V = H.vel, sp = V.length(), n = Math.min(8, Math.max(1, Math.ceil(sp * dt / 0.7))), h = dt / n;
  for (let i = 0; i < n; i++) {
    const oy = p.pos.y;
    p.pos.addScaledVector(V, h);
    q.x = p.pos.x; q.z = p.pos.z; const hit = resolveStatic(q, 0.38, p.pos.y);
    if (hit) { p.pos.x = q.x; p.pos.z = q.z; const vn = V.x * hit.nx + V.z * hit.nz; if (vn < 0) { V.x -= hit.nx * vn; V.z -= hit.nz * vn; } }
    if (V.y > 0 && pointBlocked(p.pos.x, p.pos.y + 1.85, p.pos.z)) { V.y = 0; p.pos.y = oy; }   // head against a ceiling / overhang
    p.pos.x = clamp(p.pos.x, -HALF + 30, HALF - 30); p.pos.z = clamp(p.pos.z, -HALF + 30, HALF - 30);
    const gy = supportY(p.pos.x, p.pos.z, oy + 0.3);
    if (gy < -1.3 && p.pos.y <= -1.15) { if (fly) { p.pos.y = -1.15; V.y = Math.max(0, V.y); } else return 'water'; }   // the jets skim the water; anyone else goes for a swim
    else if (p.pos.y <= gy) { p.pos.y = gy; if (!fly || V.y < -2 || p.airT > 0.6 && V.y <= 0.5 && Math.hypot(V.x, V.z) < 3) return 'land'; V.y = Math.max(0, V.y); }
  }
  return '';
}
function land(p, how) {
  const V = H.vel, hs = Math.hypot(V.x, V.z);
  H.mode = 'off'; line.visible = false; for (const f of flames) f.visible = false;
  p.vy = 0; p.fx = p.fz = 0; p.airT = 0; p.freefall = false;
  if (how === 'water') { p.pos.y = -1.15; p.swim = true; p.onGround = false; p.speedNow = 0; return; }
  p.onGround = true; p.speedNow = Math.min(8.2, hs); if (hs > 0.5) { p.mdx = V.x / hs; p.mdz = V.z / hs; }
}

function step(p, dt, mx, mz) {
  if (H.kind === 'none' || p.chute) { if (H.mode !== 'off') stop(p); return false; }
  const k = G.keys, sp = !!k.Space, spEdge = sp && !H.spPrev; H.spPrev = sp;
  const V = H.vel, yaw = G.camYaw, sy = Math.sin(yaw), cy = Math.cos(yaw);
  if (H.mode === 'off') {
    if (p.swim) return false;
    if (p.onGround) {
      if (spEdge) {   // the hero jump
        V.set((p.mdx || 0) * p.speedNow, H.kind === 'web' ? 13 : 9, (p.mdz || 0) * p.speedNow); H.mode = 'air'; p.onGround = false; p.airT = 0;
      } else if (H.kind === 'web' && mz > 0.5 && mx * mx < 0.25) {   // walking straight into a wall: climb it
        const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
        if (pointBlocked(p.pos.x + fx * 0.6, p.pos.y + 1.0, p.pos.z + fz * 0.6) && pointBlocked(p.pos.x + fx * 0.6, p.pos.y + 1.7, p.pos.z + fz * 0.6)) { H.mode = 'climb'; H.wx = fx; H.wz = fz; V.set(0, 0, 0); }
        else return false;
      } else return false;
    } else if (p.airT > 0.08) { V.set(p.vel.x, p.vy, p.vel.z); H.mode = 'air'; }   // off a roof edge or after a jump: the hero takes the fall
    else return false;
  }
  let res = '', mode = 'air', tilt = 0, roll = 0;
  if (H.mode === 'climb') {
    p.yaw += angDiff(Math.atan2(H.wx, H.wz), p.yaw) * Math.min(1, dt * 12);
    const rx = -H.wz, rz = H.wx;   // sideways along the wall
    p.pos.y += (mz > 0.2 ? 4.5 : mz < -0.2 ? -4.5 : 0) * dt; p.pos.x += rx * -mx * 2.5 * dt; p.pos.z += rz * -mx * 2.5 * dt;
    const ax = p.pos.x + H.wx * 0.6, az = p.pos.z + H.wz * 0.6;
    if (spEdge) { V.set(-H.wx * 6, 8, -H.wz * 6); H.mode = 'air'; }
    else if (!pointBlocked(ax, p.pos.y + 0.6, az)) {   // over the top: up onto the roof
      p.pos.x += H.wx * 0.9; p.pos.z += H.wz * 0.9; p.pos.y = Math.max(p.pos.y, supportY(p.pos.x, p.pos.z, p.pos.y + 1.2)); V.set(H.wx * 2, 2, H.wz * 2); land(p, 'land'); return false;
    } else if (!pointBlocked(ax, p.pos.y + 1.4, az) && mz > 0.2) { p.pos.y += 3 * dt; }
    const gy = supportY(p.pos.x, p.pos.z, p.pos.y + 0.3); if (p.pos.y <= gy) { p.pos.y = gy; land(p, 'land'); return false; }
    q.x = p.pos.x; q.z = p.pos.z; resolveStatic(q, 0.38, p.pos.y); p.pos.x = q.x; p.pos.z = q.z;
    p.phase += dt * 7 * (Math.abs(mz) + Math.abs(mx) > 0.2 ? 1 : 0); mode = 'climb'; tilt = -0.15; V.set(0, 0, 0);
  } else if (H.kind === 'web') {
    if (H.mode === 'air' && sp && (spEdge || H.vel.y < 0)) {   // shoot a line
      findAnchor(p); const room = H.anchor.y - supportY(H.anchor.x, H.anchor.z, H.anchor.y - 3) - 2.5;   // the lowest point of the swing stays off the street
      H.rope = clamp(p.pos.distanceTo(t1.copy(H.anchor).setY(H.anchor.y - 1.5)) * 0.9, 6, Math.max(6, room)); H.mode = 'swing';
    } else if (H.mode === 'swing' && !sp) { H.mode = 'air'; V.y += 3.5; V.x += sy * 3; V.z += cy * 3; }   // let go: a little flick forward
    V.y -= 24 * dt;
    if (H.mode === 'swing') {
      V.x += sy * 15 * dt * (mz > -0.2 ? 1 : 0); V.z += cy * 15 * dt * (mz > -0.2 ? 1 : 0); V.x += -cy * mx * -6 * dt; V.z += sy * mx * -6 * dt;   // pump forward, lean sideways
      H.rope = Math.max(6, H.rope - dt * 2.5);
      res = move(p, dt, false);
      t1.set(p.pos.x, p.pos.y + 1.5, p.pos.z).sub(H.anchor); const L = t1.length();
      if (L > H.rope) { t1.multiplyScalar(1 / L); p.pos.addScaledVector(t1, H.rope - L); const vr = V.dot(t1); if (vr > 0) V.addScaledVector(t1, -vr); }
      const s = V.length(); if (s > 62) V.multiplyScalar(62 / s);
      const hs0 = Math.hypot(V.x, V.z) || 1, ahead = ((p.pos.x - H.anchor.x) * V.x + (p.pos.z - H.anchor.z) * V.z) / hs0;
      if (ahead > H.rope * 0.45 && V.y > 1) { H.mode = 'air'; V.y += 4; V.x += V.x / hs0 * 4; V.z += V.z / hs0 * 4; }   // past the anchor and rising: let go by itself, the next line goes out at the top of the arc
      line.visible = H.mode === 'swing'; const a = line.geometry.attributes.position; a.setXYZ(0, p.pos.x + Math.cos(p.yaw) * -0.25, p.pos.y + 1.55, p.pos.z - Math.sin(p.yaw) * -0.25); a.setXYZ(1, H.anchor.x, H.anchor.y, H.anchor.z); a.needsUpdate = true;
      tilt = clamp(Math.hypot(V.x, V.z) * 0.02, 0, 0.6);
    } else {
      line.visible = false;
      const want = (mz || mx) ? 1 : 0; V.x += (sy * mz - cy * mx) * 6 * dt * want; V.z += (cy * mz + sy * mx) * 6 * dt * want;   // a little air control
      res = move(p, dt, false); tilt = clamp(-V.y * 0.02, -0.3, 0.5);
    }
    const hs = Math.hypot(V.x, V.z); if (hs > 2) p.yaw += angDiff(Math.atan2(V.x, V.z), p.yaw) * Math.min(1, dt * 6);
    mode = H.mode === 'swing' ? 'air' : V.y < -14 ? 'skydive' : 'air'; if (mode === 'skydive') tilt = 1.1;
  } else {   // jet
    if (H.mode === 'air') {
      if (spEdge) H.mode = 'fly';
      V.y -= 24 * dt; V.x += (sy * mz - cy * mx) * 5 * dt; V.z += (cy * mz + sy * mx) * 5 * dt;
      res = move(p, dt, false); tilt = 0;
      if (Math.hypot(V.x, V.z) > 2) p.yaw += angDiff(Math.atan2(V.x, V.z), p.yaw) * Math.min(1, dt * 6);
    } else {
      const top = k.ShiftLeft ? 62 : 24, up = (sp ? 1 : 0) - (k.KeyC || k.ControlLeft ? 1 : 0);
      t1.set(sy * mz - cy * mx * 0.6, 0, cy * mz + sy * mx * 0.6).multiplyScalar(top);
      if (mz > 0) t1.y = camDir.y * mz * top;   // forward goes where you look, up and down too
      t1.y += up * 12;
      V.lerp(t1, Math.min(1, dt * (k.ShiftLeft ? 1.6 : 2.6)));
      res = move(p, dt, true);
      p.yaw += angDiff(yaw, p.yaw) * Math.min(1, dt * 8);
      const hs = Math.hypot(V.x, V.z); mode = hs > 14 && mz > 0 ? 'skydive' : 'air'; roll = clamp(-mx * 0.4, -0.5, 0.5);
      tilt = mode === 'skydive' ? clamp(1.25 + camDir.y * 0.9, 0.4, 1.9) : clamp(hs / 50, 0, 0.3) * (mz >= 0 ? 1 : -1);   // lying flat in fast flight, nose up or down with the view
      // the flames under the boots
      const P = p.person, g = P.group;
      for (let i = 0; i < 2; i++) {
        const f = flames[i]; f.visible = g.visible || G.fpNow;
        t2.set(i ? -0.11 : 0.11, 0.04, mode === 'skydive' ? -0.1 : 0).applyQuaternion(g.quaternion).multiplyScalar(g.scale.x); f.position.copy(g.position).add(t2); f.quaternion.copy(g.quaternion);
        const fl = (0.8 + Math.random() * 0.45) * (0.7 + Math.min(1, V.length() / 30) * 0.8); f.scale.set(1, fl, 1);
      }
    }
  }
  if (res) { land(p, res); return false; }
  H.tilt += (tilt - H.tilt) * Math.min(1, dt * 5); H.roll += (roll - H.roll) * Math.min(1, dt * 5);
  p.onGround = false; p.airT += dt; p.freefall = false; p.swim = false; p.speedNow = 0; p.moving = false; p.sprint = false;
  p.vy = V.y; p.vel.copy(V); p.fx = p.fz = 0;
  const P = p.person, aiming = G.mouse.right || p.aimT > 0;
  if (aiming || G.fpNow) p.yaw += angDiff(G.camYaw, p.yaw) * Math.min(1, dt * 20);
  animate(P, dt, { mode: mode === 'climb' ? 'run' : mode, phase: p.phase, time: G.now, aim: aiming && mode !== 'skydive' && !(p.reloadP > 0), aimPitch: G.camPitch, punch: p.punchT, reload: p.reloadP || 0, throwing: p.throwT || 0 });
  P.group.position.copy(p.pos); P.group.rotation.set(H.tilt, p.yaw, H.roll, 'YXZ');
  if (H.mode === 'fly') P.group.updateMatrixWorld();
  return true;
}
