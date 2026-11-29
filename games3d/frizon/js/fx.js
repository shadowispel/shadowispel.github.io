import { THREE } from './util.js';
import { G } from './state.js';

const MAXP = 700;
const pos = new Float32Array(MAXP * 3), col = new Float32Array(MAXP * 4), size = new Float32Array(MAXP);
const P = []; for (let i = 0; i < MAXP; i++) P.push({ life: 0, max: 1, vx: 0, vy: 0, vz: 0, s: 1, grow: 0, grav: 0, a: 1 });
let cursor = 0, points, tracers = [], lights = [], shock;

export function initFx(scene) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('pcol', new THREE.BufferAttribute(col, 4)); g.setAttribute('psize', new THREE.BufferAttribute(size, 1));
  points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { scale: { value: 600 } },
    vertexShader: 'attribute vec4 pcol; attribute float psize; varying vec4 c; uniform float scale; void main(){ c = pcol; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = psize * scale / max(-mv.z, 0.1); }',
    fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || c.a < 0.01) discard; gl_FragColor = vec4(c.rgb, c.a * (1.0 - d * d)); }',
  }));
  points.frustumCulled = false; points.renderOrder = 5; scene.add(points);
  for (let i = 0; i < 28; i++) {
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const l = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0 })); l.frustumCulled = false; l.visible = false; l.userData.life = 0; scene.add(l); tracers.push(l);
  }
  for (let i = 0; i < 2; i++) { const l = new THREE.PointLight(0xffb060, 0, 60, 1.6); l.userData.life = 0; scene.add(l); lights.push(l); }
  shock = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, depthWrite: false })); shock.visible = false; scene.add(shock);
}

export function spawn(x, y, z, vx, vy, vz, life, s, grow, r, g, b, a = 1, grav = 0) {
  const i = cursor; cursor = (cursor + 1) % MAXP; const p = P[i];
  p.life = p.max = life; p.vx = vx; p.vy = vy; p.vz = vz; p.s = s; p.grow = grow; p.grav = grav; p.a = a;
  pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; col[i * 4] = r; col[i * 4 + 1] = g; col[i * 4 + 2] = b; col[i * 4 + 3] = a; size[i] = s;
}
const R = (a = 1) => (Math.random() - 0.5) * 2 * a;
export function smoke(p, dark = 0.25, s = 0.6) { spawn(p.x + R(0.3), p.y, p.z + R(0.3), R(0.4), 1.5 + Math.random(), R(0.4), 1.6, s, 1.6, dark, dark, dark, 0.55); }
export function fire(p) { spawn(p.x + R(0.5), p.y + R(0.2), p.z + R(0.5), R(0.5), 2 + Math.random() * 2, R(0.5), 0.5, 0.9, 0.6, 1, 0.5 + Math.random() * 0.3, 0.1, 0.9); }
export function sparks(p, n = 6, r = 1, g = 0.8, b = 0.4) { for (let i = 0; i < n; i++) spawn(p.x, p.y, p.z, R(4), Math.random() * 4, R(4), 0.35, 0.12, 0, r, g, b, 1, 12); }
export function dust(x, y, z, r = 0.6, g = 0.52, b = 0.4) { spawn(x + R(0.4), y + 0.2, z + R(0.4), R(0.6), 0.6 + Math.random() * 0.6, R(0.6), 1.0, 0.5, 1.4, r, g, b, 0.4); }
export function tracer(a, b) {
  const l = tracers.find(t => t.userData.life <= 0) || tracers[0], arr = l.geometry.attributes.position.array;
  arr[0] = a.x; arr[1] = a.y; arr[2] = a.z; arr[3] = b.x; arr[4] = b.y; arr[5] = b.z; l.geometry.attributes.position.needsUpdate = true;
  l.userData.life = 0.07; l.visible = true; l.material.opacity = 0.9;
}
export function flash(p, intensity = 60, life = 0.06, color = 0xffc880) {
  const l = lights[0].userData.life <= lights[1].userData.life ? lights[0] : lights[1];
  l.position.copy(p); l.intensity = intensity; l.color.set(color); l.userData.life = life; l.userData.max = life; l.userData.i = intensity;
}
export function boom(p, radius = 9) {
  for (let i = 0; i < 46; i++) { const sp = 4 + Math.random() * 10; spawn(p.x + R(1), p.y + Math.random(), p.z + R(1), R(sp), Math.random() * sp, R(sp), 0.5 + Math.random() * 0.5, 1.6, 2.5, 1, 0.45 + Math.random() * 0.35, 0.08, 1); }
  for (let i = 0; i < 26; i++) spawn(p.x + R(2), p.y + 1 + Math.random() * 2, p.z + R(2), R(3), 2 + Math.random() * 4, R(3), 2 + Math.random() * 1.5, 2.2, 2.4, 0.13, 0.13, 0.13, 0.7);
  sparks(p, 24);
  flash(p, 900, 0.35, 0xff9040);
  shock.position.copy(p); shock.visible = true; shock.userData.t = 0; shock.userData.r = radius;
}

export function updateFx(dt) {
  for (let i = 0; i < MAXP; i++) {
    const p = P[i]; if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) { col[i * 4 + 3] = 0; size[i] = 0; continue; }
    p.vy -= p.grav * dt; pos[i * 3] += p.vx * dt; pos[i * 3 + 1] += p.vy * dt; pos[i * 3 + 2] += p.vz * dt;
    p.s += p.grow * dt; size[i] = p.s; col[i * 4 + 3] = p.a * Math.min(1, p.life / p.max * 1.6);
  }
  const g = points.geometry; g.attributes.position.needsUpdate = g.attributes.pcol.needsUpdate = g.attributes.psize.needsUpdate = true;
  points.material.uniforms.scale.value = G.renderer.domElement.height / (2 * Math.tan(G.camera.fov * Math.PI / 360));
  for (const l of tracers) if (l.userData.life > 0) { l.userData.life -= dt; l.material.opacity = Math.max(0, l.userData.life / 0.07); if (l.userData.life <= 0) l.visible = false; }
  for (const l of lights) if (l.userData.life > 0) { l.userData.life -= dt; l.intensity = l.userData.life > 0 ? l.userData.i * l.userData.life / l.userData.max : 0; }
  if (shock.visible) { const u = shock.userData; u.t += dt * 3.5; shock.scale.setScalar(1 + u.t * u.r); shock.material.opacity = Math.max(0, 0.55 * (1 - u.t)); if (u.t >= 1) shock.visible = false; }
}
