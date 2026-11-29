// Breakable street props: a fast vehicle knocks them over instead of stopping dead.
import { THREE } from './util.js';
import { G } from './state.js';
import { groundY } from './terrain.js';
import { T } from './assets.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const debris = [], M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
const axis = new THREE.Vector3(), dq = new THREE.Quaternion();
const sprays = [];

export function breakProp(c, vx, vz) {
  if (c.dead) return; c.dead = true;
  const m = c.meta, tpl = T[m.type]; let yaw = 0, sc = 1, y = groundY(c.x, c.z);
  if (m.ims && m.ims.length) {
    m.ims[0].getMatrixAt(m.i, M); M.decompose(P, Q, S); sc = S.x || 1; y = P.y; yaw = Math.atan2(2 * (Q.w * Q.y + Q.x * Q.z), 1 - 2 * (Q.y * Q.y + Q.x * Q.x));
    for (const im of m.ims) { im.setMatrixAt(m.i, Z); im.instanceMatrix.needsUpdate = true; }
  }
  P.set(c.x, y + 0.8, c.z); fx.sparks(P, m.type === 'streetlight' || m.type === 'traffic_light' ? 16 : 6);
  sfx.crash(0.5, G.camera.position.distanceTo(P));
  if (m.type === 'hydrant') sprays.push({ x: c.x, y, z: c.z, t: 9 });
  if (!tpl || debris.length > 40) return;
  const g = tpl.clone(true); g.position.set(c.x, y, c.z); g.rotation.y = yaw; g.scale.setScalar(sc); G.scene.add(g);
  const sp = Math.hypot(vx, vz) || 1;
  debris.push({ g, vx: vx * 0.75 + (Math.random() - 0.5) * 2, vz: vz * 0.75 + (Math.random() - 0.5) * 2, vy: 2.5 + Math.min(6, sp * 0.18), ax: vz / sp, az: -vx / sp, w: 2 + Math.min(7, sp * 0.3), ang: 0, t: 25, rest: false });
}

export function updateProps(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i], p = d.g.position; d.t -= dt;
    if (d.t <= 0 || p.distanceTo(G.player.pos) > 260) { G.scene.remove(d.g); debris.splice(i, 1); continue; }
    if (d.rest) continue;
    d.vy -= 20 * dt; p.x += d.vx * dt; p.y += d.vy * dt; p.z += d.vz * dt;
    if (d.ang < Math.PI / 2) { const st = Math.min(d.w * dt, Math.PI / 2 - d.ang); d.ang += st; axis.set(d.ax, 0, d.az); dq.setFromAxisAngle(axis, st); d.g.quaternion.premultiply(dq); }
    const gy = groundY(p.x, p.z) + 0.12;
    if (p.y <= gy) { p.y = gy; d.vy = d.vy < -3 ? -d.vy * 0.25 : 0; const k = Math.min(1, dt * 5); d.vx -= d.vx * k; d.vz -= d.vz * k; if (d.ang >= Math.PI / 2 && Math.abs(d.vx) + Math.abs(d.vz) < 0.2 && d.vy === 0) d.rest = true; }
  }
  for (let i = sprays.length - 1; i >= 0; i--) {
    const s = sprays[i]; s.t -= dt; if (s.t <= 0) { sprays.splice(i, 1); continue; }
    for (let k = 0; k < 3; k++) fx.spawn(s.x, s.y + 0.3, s.z, (Math.random() - 0.5) * 2.5, 9 + Math.random() * 4, (Math.random() - 0.5) * 2.5, 1.3, 0.3, 0.5, 0.75, 0.85, 1, 0.5, 14);
  }
}
