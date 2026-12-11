// armor.js – "Stålfalken": the second playable hero, our own armoured flyer (gunmetal + steel-blue plates, teal
// thruster glow, falcon helmet – the looks live in hero.js / fphands.js). This module is the flying:
//  - VR: each trigger is that palm's jet (analog throttle). The jet fires where the hand points, so you are pushed
//    the other way: hands down = lift, hands back = forward. Two hands ≈ 1.8 × your weight, one hand steers; an
//    uneven push (one hand harder, or pointing differently) rolls / yaws you (barrel rolls).
//  - Desktop: left/right mouse = left/right jet along the view (both = boost, your weight is carried while a jet
//    burns), Space = lift (let go → hover), Shift = dive / drop out of the hover (with a jet: air brake), C = tip
//    forward (Space is lift), F/Q as usual. A stabiliser rights you after a flip while hovering.
//  - Repulsor blast: VR = point a palm at something close and pull the trigger; desktop = R (next to the punch).
//    Hits enemies (G.combat.hurt), story puzzle targets (prop.onWeb) and pushes loose props (crates, barrels…).
//  - Jet trails (one Points mesh), blast beams (2 meshes), one looping thruster sound modulated by the throttle.
// The page calls G.armor.control(dt, inAir) from controlPlayer() while the armour is the hero in play; the thrust is
// a force added every physics substep (preStep), so it is as smooth as gravity.
let G, THREE;

const T_HAND = 24;            // VR: max push per palm (m/s²)
const T_DESK = 22;            // desktop: per mouse button, along the view
const GRAV = 9.82 + 6.5;      // world gravity + the page's extra gravity on the player (G_EXTRA)
const A_MAX = 58;             // cap on the thrust acceleration
const BURN = 1.7;             // afterburner (both jets flat out) multiplier
const BOOM_V = 62;            // the "sound barrier": crossing this speed gives a boom
const TN = 220;               // jet trail particles

const A = {
  thr: [0, 0],                // smoothed throttle per hand (left, right) 0..1 – glow, sound, avatar
  jet: null,                  // per hand: world direction the exhaust blows (for the trails)
  acc: null,                  // thrust acceleration (world)
  vig: 0, flying: false, hover: false, rollW: 0, rollAcc: 0,
  bcd: [0, 0], deskHand: 1, prevR: false, buzzT: 0, ctlT: -1, trailDirty: false,
  burn: 0,                    // afterburner 0..1 (smoothed)
  wasOn: false, launchCD: 0,  // ignition kick from a standstill
  boomed: false, boomCD: 0, shake: 0, dustT: 0, speed: 0
};
let _q, _qi, _dq, _f, _r, _t, _o, _d, _Z, _cv;

// ---------- thrust ----------
function control(dt, inAir) {
  const S = G.S, b = G.pBody, v = b.velocity, xr = !!G.inXR, H = G.handList, keys = G.keys, acc = A.acc;
  A.ctlT = G.time;
  acc.set(0, 0, 0);
  const k = 1 - Math.exp(-9 * dt);
  let tq = 0, ty = 0, gc = 0;   // roll / yaw torque; gc: desktop weight carry, added after the comfort cap
  if (xr) {
    G.flipper.getWorldQuaternion(_q); _qi.copy(_q).invert();
    for (let i = 0; i < 2; i++) {
      const h = H[i], raw = h.in.trig > 0.06 ? h.in.trig : 0;
      A.thr[i] += (raw - A.thr[i]) * k;
      const t = Math.pow(A.thr[i], 1.2);
      A.jet[i].copy(h.dir);
      if (t < 0.01) continue;
      _f.copy(h.dir).multiplyScalar(-T_HAND * t * (1 + (BURN - 1) * A.burn));
      acc.add(_f);
      // torque from the sideways lever only: hands held in front must not pitch you over all the time
      _f.applyQuaternion(_qi);
      _r.copy(h.pos).sub(G.player.position).applyQuaternion(_qi);
      const x = (i ? 1 : -1) * Math.min(0.6, Math.max(0.15, Math.abs(_r.x)));
      tq += x * _f.y; ty -= x * _f.z;
    }
    // repulsor: a fresh trigger pull while the palm points at something close
    for (let i = 0; i < 2; i++) {
      const h = H[i];
      A.bcd[i] -= dt;
      if (h.in.trig > 0.7 && h.prev.trig <= 0.7 && A.bcd[i] <= 0) {
        if (blast(i, h.pos, h.dir, 16, 12, true)) A.bcd[i] = 0.45;
      }
    }
  } else {
    const mL = !!G.mouseL, mR = !!G.mouseR, space = !!keys.Space, shift = !!(keys.ShiftLeft || keys.ShiftRight);
    if (!inAir) A.hover = false;
    const lift = inAir && space && !mL && !mR, idle = inAir && A.hover ? 0.22 : 0;
    A.thr[0] += ((mL ? 1 : lift ? 0.65 : idle) - A.thr[0]) * k;
    A.thr[1] += ((mR ? 1 : lift ? 0.65 : idle) - A.thr[1]) * k;
    if (mL || mR) {
      const cd = G.camDir();
      acc.addScaledVector(cd, T_DESK * ((mL ? 1 : 0) + (mR ? 1 : 0)) * (1 + (BURN - 1) * A.burn));
      gc = GRAV;                         // flying where you look: the jets carry your weight
      if (inAir) A.hover = true;
      if (shift) { const d = Math.exp(-2.5 * dt); v.x *= d; v.y *= d; v.z *= d; }   // air brake
      A.jet[0].copy(cd).negate(); A.jet[1].copy(cd).negate();   // the exhaust blows back past you
    } else if (lift) {
      gc = GRAV; acc.y += G.clamp((9 - v.y) * 3, -12, 14);
      const d = Math.exp(-0.8 * dt); v.x *= d; v.z *= d;
      A.hover = true;
      A.jet[0].set(0, -1, 0); A.jet[1].set(0, -1, 0);
    } else if (inAir && A.hover && !shift && !S.inWater) {
      gc = GRAV; acc.y += G.clamp(-v.y * 3, -12, 14);   // hover: hold the height, drift to a stop
      const d = Math.exp(-0.9 * dt); v.x *= d; v.z *= d;
      A.jet[0].set(0, -1, 0); A.jet[1].set(0, -1, 0);
    }
    if (shift && !mL && !mR) A.hover = false;
    // the flight stabiliser rights you 0.7 s after the flip keys (C/F/Q) are let go, so a flip carries on for a
    // moment and then you come out upright – the page only drives air.upright from B in VR, on the desktop it's ours
    A.flipT = keys.KeyC || keys.KeyF || keys.KeyQ ? 0 : (A.flipT || 0) + dt;
    G.air.upright = inAir && A.hover && A.flipT > 0.7;
    // R: the punch (combat.js) plus a small repulsor blast, alternating hands
    const r = !!keys.KeyR;
    A.bcd[0] -= dt; A.bcd[1] -= dt;
    if (r && !A.prevR && A.bcd[0] <= 0) {
      A.deskHand ^= 1;
      const h = H[A.deskHand], cd = G.camDir();
      _o.copy(h.pos);
      blast(A.deskHand, _o, _d.copy(cd), 22, 6, false);
      A.bcd[0] = 0.3;
    }
    A.prevR = r;
  }
  const thrSum = A.thr[0] + A.thr[1];
  // afterburner: both jets (nearly) flat out for a moment lights the burners – more push, a higher top speed
  const both = xr ? Math.min(H[0].in.trig, H[1].in.trig) > 0.92 : (!!G.mouseL && !!G.mouseR);
  A.burn += ((both ? 1 : 0) - A.burn) * (1 - Math.exp(-(both ? 3 : 6) * dt));
  const al = acc.length(); if (al > A_MAX) acc.multiplyScalar(A_MAX / al);
  // jets burning in the air: a linear drag sized so full push tops out at ~70 m/s (~110 with the burners); the
  // floor keeps hovering forgiving
  if (inAir && thrSum > 0.05) {
    const w = Math.min(1, thrSum), kd = Math.max(0.25, Math.min(al, A_MAX) / (70 + 40 * A.burn));
    const d = Math.exp(-kd * w * dt);
    v.x *= d; v.z *= d; v.y *= Math.exp(-Math.max(kd, xr ? 0.8 : 0.3) * w * dt);
  }
  acc.y += gc;
  A.flying = inAir && (thrSum > 0.12 || A.hover);
  punch(dt, inAir, thrSum, al);
  // roll and yaw from an uneven push (VR); B (upright) and the ground stop it
  const air = G.air;
  if (inAir) {
    const dz = Math.sign(tq) * Math.max(0, Math.abs(tq) - 0.6);   // small dead zone: two roughly even hands don't roll
    A.rollW += dz * 0.7 * dt;
    air.w.y += Math.sign(ty) * Math.max(0, Math.abs(ty) - 0.6) * 0.5 * dt;
    A.rollW *= Math.exp(-(air.upright ? 12 : 1.6) * dt);
    A.rollW = G.clamp(A.rollW, -5, 5);
    if (Math.abs(A.rollW) > 0.01) {
      air.q.multiply(_dq.setFromAxisAngle(_Z, A.rollW * dt)).normalize();
      A.rollAcc += A.rollW * dt;
      if (Math.abs(A.rollAcc) >= Math.PI * 2) { A.rollAcc -= Math.sign(A.rollAcc) * Math.PI * 2; G.addTrick('Tunnelroll', 300); }
    }
  } else { A.rollW = 0; A.rollAcc = 0; }
  A.vig += (G.clamp((al - 20) / 40, 0, 0.3) + Math.min(0.3, Math.abs(A.rollW) * 0.1) - A.vig) * Math.min(1, dt * 4);
  // a faint rumble in the controllers while the jets burn
  if (xr) {
    A.buzzT -= dt;
    if (A.buzzT <= 0) { A.buzzT = 0.1; for (let i = 0; i < 2; i++) if (A.thr[i] > 0.15) buzz(H[i], 0.08 + 0.12 * A.thr[i], 90); }
  }
}
// ---------- the drama: ignition kick, sonic boom, ground wash, shake ----------
function punch(dt, inAir, thrSum, al) {
  const b = G.pBody, v = b.velocity, p = b.position, sfx = G.sfx, xr = !!G.inXR;
  const sp = v.length(); A.speed = sp;
  A.launchCD -= dt; A.boomCD -= dt;
  const on = thrSum > 0.9;
  // ignition: hitting the jets hard from (near) standstill kicks you off with a bang and a dust ring
  if (on && !A.wasOn && A.launchCD <= 0 && sp < 12) {
    A.launchCD = 1.2;
    _t.copy(A.acc); const l = _t.length();
    if (l > 1) { _t.multiplyScalar(1 / l); v.x += _t.x * 9; v.y += Math.max(_t.y * 9, inAir ? 2 : 7); v.z += _t.z * 9; }
    else v.y += inAir ? 4 : 9;
    G.particles(_o.set(p.x, p.y - G.PR + 0.1, p.z), 40, '#d9d2c4', 9, 0.5);
    G.particles(_o.set(p.x, p.y, p.z), 18, '#9ff8ff', 6, 0.25);
    if (sfx && sfx.ctx) { sfx.noise(0.9, 'lowpass', 900, 60, 0.8, 0.8, 0, 'ignite', 0.5); sfx.tone(70, 0.6, 'sine', 0.45, 34); }
    A.shake = Math.max(A.shake, 0.9);
    buzzBoth(0.9, 160);
  }
  A.wasOn = on;
  // the sound barrier: a boom, a white shock cone and a trick, once per crossing
  if (sp > BOOM_V && !A.boomed && A.boomCD <= 0) {
    A.boomed = true; A.boomCD = 3;
    _t.copy(v).multiplyScalar(-0.06);
    for (let i = 0; i < 3; i++) G.particles(_o.set(p.x + _t.x * i, p.y + _t.y * i, p.z + _t.z * i), 26, '#ffffff', 10 + i * 3, 0.35);
    if (sfx && sfx.ctx) { sfx.noise(1.4, 'lowpass', 1600, 40, 0.7, 1.0, 0, 'boom', 2); sfx.tone(52, 1.1, 'sine', 0.6, 26); sfx.noise(0.25, 'highpass', 3000, 6000, 0.7, 0.35, 0.02); }
    A.shake = Math.max(A.shake, 1.4);
    buzzBoth(1, 250);
    G.addTrick('Genom ljudvallen', 500);
    if (G.music && G.music.stinger) try { G.music.stinger('hit'); } catch (e) {}
  } else if (sp < BOOM_V * 0.75) A.boomed = false;
  // ground wash: jets blowing at the ground close below kick up dust (and a steam plume over water)
  A.dustT -= dt;
  if (inAir && thrSum > 0.4 && A.dustT <= 0) {
    const gy = G.groundY ? G.groundY(p.x, p.z, p.y) : -999, h = p.y - G.PR - gy;
    if (h > 0 && h < 9 && (A.jet[0].y < -0.4 || A.jet[1].y < -0.4)) {
      A.dustT = 0.07;
      const water = gy <= G.W + 0.05;
      const a = Math.random() * Math.PI * 2, r = 0.5 + h * 0.25;
      G.particles(_o.set(p.x + Math.cos(a) * r, gy + 0.15, p.z + Math.sin(a) * r), 5, water ? '#eaf6ff' : '#cbbfa8', 4 + thrSum * 2, 0.6);
    }
  }
  // a constant fine tremble while the jets burn, more with the burners and at speed (desktop camera only)
  A.shake = Math.max(A.shake * Math.exp(-4 * dt), xr ? 0 : Math.min(0.35, thrSum * 0.08 + A.burn * 0.15 + Math.max(0, sp - 40) / 300));
}
function buzzBoth(v, ms) { if (G.inXR) for (const h of G.handList) buzz(h, v, ms); }

// ---------- speed lines: streaks rushing past the camera, faster and denser with speed ----------
const SL = 48;
let slMesh = null, slPos = null, slSeed = null;
function buildSpeedLines() {
  slPos = new Float32Array(SL * 6); slSeed = new Float32Array(SL * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(slPos, 3));
  slMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#dff8ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  slMesh.frustumCulled = false; slMesh.renderOrder = 3; slMesh.visible = false;
  for (let i = 0; i < SL; i++) resetLine(i, true);
  G.scene.add(slMesh);
}
function resetLine(i, any) {
  // a point on a cylinder around the flight path, ahead of the hero (in velocity space)
  const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 6;
  slSeed[i * 3] = Math.cos(a) * r; slSeed[i * 3 + 1] = Math.sin(a) * r; slSeed[i * 3 + 2] = any ? Math.random() * 60 : 50 + Math.random() * 15;
}
const _sx = { f: null, u: null, s: null };
function updateSpeedLines(dt) {
  const sp = A.speed, on = G.playing && G.character === 'armor' && A.flying && sp > 25;
  const target = on ? Math.min(G.inXR ? 0.4 : 0.75, (sp - 25) / 60) : 0;
  const m = slMesh.material; m.opacity += (target - m.opacity) * Math.min(1, dt * 5);
  slMesh.visible = m.opacity > 0.02;
  if (!slMesh.visible) return;
  const v = G.pBody.velocity, f = _sx.f.set(v.x, v.y, v.z); if (sp < 0.1) return; f.multiplyScalar(1 / sp);
  const u = _sx.u.set(0, 1, 0); if (Math.abs(f.y) > 0.95) u.set(1, 0, 0);
  const s = _sx.s.crossVectors(f, u).normalize(); u.crossVectors(s, f);
  G.camera.getWorldPosition(_o);
  const len = 0.6 + sp * 0.05, adv = sp * dt;
  for (let i = 0; i < SL; i++) {
    let z = slSeed[i * 3 + 2] - adv;
    if (z < -6) { resetLine(i, false); z = slSeed[i * 3 + 2]; }
    slSeed[i * 3 + 2] = z;
    const x = slSeed[i * 3], y = slSeed[i * 3 + 1], k = i * 6;
    slPos[k] = _o.x + s.x * x + u.x * y + f.x * z; slPos[k + 1] = _o.y + s.y * x + u.y * y + f.y * z; slPos[k + 2] = _o.z + s.z * x + u.z * y + f.z * z;
    slPos[k + 3] = slPos[k] - f.x * len; slPos[k + 4] = slPos[k + 1] - f.y * len; slPos[k + 5] = slPos[k + 2] - f.z * len;
  }
  slMesh.geometry.attributes.position.needsUpdate = true;
}
// desktop: the view widens with speed and shakes with the jets (restored the moment you stop being the armour)
let baseFov = 0, fovAdd = 0;
function updateCamFx(dt) {
  const cam = G.camera;
  if (!baseFov) baseFov = cam.fov;
  const want = !G.inXR && G.playing && G.character === 'armor' ? Math.min(20, Math.max(0, A.speed - 18) * 0.28) + A.burn * 4 : 0;
  fovAdd += (want - fovAdd) * Math.min(1, dt * 3);
  const f = baseFov + fovAdd;
  if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
  if (!G.inXR && !G.thirdPerson && G.playing && G.character === 'armor' && A.shake > 0.01) {
    const s = A.shake * 0.006;
    cam.rotation.z = (Math.random() - 0.5) * s * 2;
    cam.position.x = (Math.random() - 0.5) * s * 4; cam.position.y = 1.6 + (Math.random() - 0.5) * s * 4;
    A.shook = true;
  } else if (A.shook) { cam.rotation.z = 0; cam.position.x = 0; cam.position.y = 1.6; A.shook = false; }
}

const wantDive = () => !G.inXR && !!(G.keys.ShiftLeft || G.keys.ShiftRight) && !G.mouseL && !G.mouseR && !G.keys.Space;
function buzz(h, v, ms) {
  try { const a = h && h.source && h.source.gamepad && h.source.gamepad.hapticActuators; if (a && a[0] && a[0].pulse) a[0].pulse(v, ms); } catch (e) {}
}
function preStep() {
  if (!G.playing || A.ctlT < 0 || G.time - A.ctlT > 0.2 || G.character !== 'armor') return;
  const b = G.pBody, m = b.mass, a = A.acc;
  b.force.x += a.x * m; b.force.y += a.y * m; b.force.z += a.z * m;
}

// ---------- repulsor blast ----------
const BEAMS = [];
function blast(i, o, dir, range, dmg, needTarget) {
  let best = null, bestS = 1;
  const props = G.props;
  for (let k = 0; k < props.length; k++) {
    const p = props[k];
    if (!p.active || !p.body) continue;
    if (p.isEnemy ? (!p.inUse || p.state === 'ko') : (!p.story && (!p.inWorld || p.mass > 5000))) continue;
    const bp = p.body.position;
    _t.set(bp.x - o.x, bp.y - o.y, bp.z - o.z);
    const d = _t.length(); if (d > range || d < 0.3) continue;
    const s = dir.angleTo(_t) / Math.max(0.13, Math.atan((p.radius || 0.5) * 2.2 / d));   // ≥ 7.5°, wider up close
    if (s >= bestS) continue;
    if (G.castStatic(o, _t.multiplyScalar(1 / d), Math.max(0.1, d - (p.radius || 0.5) * 1.1))) continue;
    best = p; bestS = s;
  }
  if (!best && needTarget) return false;
  const h = G.handList[i], end = _r;
  if (best) {
    const bp = best.body.position; end.set(bp.x, bp.y, bp.z);
    _t.copy(end).sub(o).normalize();
    if (best.isEnemy) {
      if (G.combat && G.combat.hurt) G.combat.hurt(best, dmg, _t.x * 6, 3, _t.z * 6, 'blast');
    } else if (best.story) {
      best.blastT = G.time;
      if (best.onWeb) best.onWeb(h);   // story puzzles treat a blast like a web hit
    } else {
      const pb = best.body, s = Math.min(14, 2600 / Math.max(20, best.mass));
      pb.wakeUp();
      pb.velocity.x += _t.x * s; pb.velocity.y += _t.y * s + s * 0.35; pb.velocity.z += _t.z * s;
      pb.angularVelocity.x += (Math.random() - 0.5) * 4; pb.angularVelocity.z += (Math.random() - 0.5) * 4;
    }
  } else {
    const hit = G.castStatic(o, dir, range);
    if (hit) end.copy(hit.point); else end.copy(o).addScaledVector(dir, range);
  }
  // beam + sparks + sound + recoil
  const bm = BEAMS[i];
  _t.copy(end).sub(o); const len = _t.length();
  if (len > 0.05) {
    bm.mesh.position.copy(o); bm.mesh.quaternion.setFromUnitVectors(_cv.set(0, 1, 0), _t.multiplyScalar(1 / len));
    bm.mesh.scale.set(0.03, len, 0.03); bm.t = 0.16; bm.mesh.visible = true;
  }
  G.particles(end, best ? 22 : 10, '#7ff4ff', best ? 6 : 3, 0.3);
  const sfx = G.sfx;
  if (sfx && sfx.ctx) { sfx.noise(0.28, 'bandpass', 2400, 280, 1.4, 0.38, 0, 'repulsor', 0.06); sfx.tone(1250, 0.16, 'sawtooth', 0.05, 240); }
  if (G.inXR) buzz(h, 0.6, 60);
  G.fire('armorBlast', { hand: h.side, target: best || null });
  return true;
}

// ---------- jet trails: one additive Points mesh, no allocations per frame ----------
let tPos, tCol, tVel, tLife, tGeo, tNext = 0;
const emitAcc = [0, 0];
function buildTrails() {
  tPos = new Float32Array(TN * 3); tCol = new Float32Array(TN * 3); tVel = new Float32Array(TN * 3); tLife = new Float32Array(TN);
  for (let i = 0; i < TN; i++) tPos[i * 3 + 1] = -9999;
  tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const pts = new THREE.Points(tGeo, new THREE.PointsMaterial({ size: 0.24, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pts.frustumCulled = false; pts.renderOrder = 2;
  G.scene.add(pts);
}
const LIFE = 0.28;
function updateTrails(dt) {
  // desktop first person: the exhaust would stream straight through the camera, so trails only in VR / third person
  const on = G.playing && G.character === 'armor' && (G.inXR || G.thirdPerson);
  if (on) {
    const H = G.handList, pv = G.pBody.velocity;
    for (let i = 0; i < 2; i++) {
      const t = A.thr[i]; if (t < 0.12) { emitAcc[i] = 0; continue; }
      emitAcc[i] += dt * (30 + 60 * t + 70 * A.burn);
      const h = H[i], j = A.jet[i];
      while (emitAcc[i] >= 1) {
        emitAcc[i] -= 1;
        const n = tNext; tNext = (tNext + 1) % TN;
        const sp = 5 + 7 * t + 9 * A.burn;
        tPos[n * 3] = h.pos.x + j.x * 0.06; tPos[n * 3 + 1] = h.pos.y + j.y * 0.06; tPos[n * 3 + 2] = h.pos.z + j.z * 0.06;
        tVel[n * 3] = j.x * sp + pv.x * 0.9 + (Math.random() - 0.5) * 1.2;
        tVel[n * 3 + 1] = j.y * sp + pv.y * 0.9 + (Math.random() - 0.5) * 1.2;
        tVel[n * 3 + 2] = j.z * sp + pv.z * 0.9 + (Math.random() - 0.5) * 1.2;
        tLife[n] = LIFE * (0.6 + 0.4 * t + 0.7 * A.burn);
      }
    }
  }
  let any = false;
  const f = Math.exp(-3 * dt);
  for (let i = 0; i < TN; i++) {
    if (tLife[i] <= 0) continue;
    tLife[i] -= dt;
    if (tLife[i] <= 0) { tPos[i * 3 + 1] = -9999; tCol[i * 3] = tCol[i * 3 + 1] = tCol[i * 3 + 2] = 0; continue; }
    any = true;
    tVel[i * 3] *= f; tVel[i * 3 + 1] *= f; tVel[i * 3 + 2] *= f;
    tPos[i * 3] += tVel[i * 3] * dt; tPos[i * 3 + 1] += tVel[i * 3 + 1] * dt; tPos[i * 3 + 2] += tVel[i * 3 + 2] * dt;
    const a = tLife[i] / LIFE;   // white-hot core fading to teal (additive: darker = more transparent)
    tCol[i * 3] = 0.25 * a * a + 0.05 * a; tCol[i * 3 + 1] = 0.55 * a + 0.3 * a * a; tCol[i * 3 + 2] = 0.65 * a + 0.3 * a * a;
  }
  if (any || A.trailDirty) { tGeo.attributes.position.needsUpdate = true; tGeo.attributes.color.needsUpdate = true; }
  A.trailDirty = any;
}

// ---------- sound: one looping noise source through a band-pass, gain and pitch follow the throttle ----------
// two layers from one noise source: the hiss/roar of the jets (band-pass) and a deep rumble you feel (low-pass);
// the burners open the roar up and add a howl
const SND = { gain: null, filt: null, rg: null, rf: null, last: -1 };
function updateSound() {
  const sfx = G.sfx; if (!sfx || !sfx.ctx || !sfx.noiseBuf || !sfx.master) return;
  if (!SND.gain) {
    const c = sfx.ctx, src = c.createBufferSource(); src.buffer = sfx.noiseBuf; src.loop = true;
    SND.filt = c.createBiquadFilter(); SND.filt.type = 'bandpass'; SND.filt.frequency.value = 400; SND.filt.Q.value = 0.9;
    SND.gain = c.createGain(); SND.gain.gain.value = 0;
    SND.rf = c.createBiquadFilter(); SND.rf.type = 'lowpass'; SND.rf.frequency.value = 110; SND.rf.Q.value = 1.2;
    SND.rg = c.createGain(); SND.rg.gain.value = 0;
    src.connect(SND.filt); SND.filt.connect(SND.gain); SND.gain.connect(sfx.master);
    src.connect(SND.rf); SND.rf.connect(SND.rg); SND.rg.connect(sfx.master);
    src.start();
  }
  const on = G.playing && G.character === 'armor';
  const th = on ? Math.min(1, (A.thr[0] + A.thr[1]) * 0.6) : 0, bu = on ? A.burn : 0;
  const key = th + bu * 2;
  if (Math.abs(key - SND.last) < 0.01) return;
  SND.last = key;
  const t = sfx.ctx.currentTime;
  SND.gain.gain.setTargetAtTime(th * th * 0.42 + (th > 0.02 ? 0.03 : 0) + bu * 0.12, t, 0.08);
  SND.filt.frequency.setTargetAtTime(300 + 1400 * th + 1300 * bu, t, 0.12);
  SND.filt.Q.setTargetAtTime(0.9 + bu * 2.2, t, 0.2);
  SND.rg.gain.setTargetAtTime(th * 1.6 + bu * 0.8, t, 0.1);
  SND.rf.frequency.setTargetAtTime(90 + 80 * th + 60 * bu, t, 0.15);
}

function frame(dt) {
  for (const bm of BEAMS) {
    if (!bm.mesh.visible) continue;
    bm.t -= dt;
    if (bm.t <= 0) { bm.mesh.visible = false; continue; }
    bm.mat.opacity = Math.min(1, bm.t / 0.16) * 0.9;
    bm.mesh.scale.x = bm.mesh.scale.z = 0.012 + 0.02 * (bm.t / 0.16);
  }
  if (!(G.playing && G.character === 'armor')) {
    A.thr[0] = A.thr[1] = 0; A.acc.set(0, 0, 0); A.hover = false; A.flying = false; A.rollW = 0; A.vig = 0;
    A.burn = 0; A.speed = 0; A.shake = 0; A.wasOn = false;
    if (!G.inXR && G.air.upright) G.air.upright = false;   // don't leave our stabiliser on for the spider
  }
  updateTrails(dt);
  updateSpeedLines(dt);
  updateCamFx(dt);
  updateSound();
}

export async function init(g) {
  G = g; THREE = G.THREE;
  const V3 = () => new THREE.Vector3();
  _q = new THREE.Quaternion(); _qi = new THREE.Quaternion(); _dq = new THREE.Quaternion();
  _f = V3(); _r = V3(); _t = V3(); _o = V3(); _d = V3(); _cv = V3(); _Z = new THREE.Vector3(0, 0, 1);
  A.acc = V3(); A.jet = [new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, -1, 0)];
  buildTrails();
  _sx.f = V3(); _sx.u = V3(); _sx.s = V3();
  buildSpeedLines();
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); beamGeo.translate(0, 0.5, 0);
  for (let i = 0; i < 2; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: '#8ff6ff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const mesh = new THREE.Mesh(beamGeo, mat); mesh.visible = false; mesh.frustumCulled = false; G.scene.add(mesh);
    BEAMS.push({ mesh, mat, t: 0 });
  }
  G.world.addEventListener('preStep', () => { try { preStep(); } catch (e) { /* never break the physics step */ } });
  G.onFrame(dt => { try { frame(dt); } catch (e) { console.warn('armor', e); } });
  G.armor = {
    control, wantDive, blast,
    get thr() { return A.thr; },
    get flying() { return A.flying; },
    get hover() { return A.hover; },
    get vig() { return A.vig; },
    get acc() { return A.acc; }
  };
}
