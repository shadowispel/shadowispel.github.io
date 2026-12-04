// Weather: a simple random schedule (mostly fine weather, a change every few game hours) with smooth transitions.
// Rain and snow are one camera-following particle volume each (GPU-animated in the vertex shader, one draw call, size by quality),
// splashes round your feet, lightning + thunder (delayed by distance), wet / snowy ground (two shared uniforms patched into the
// world's standard materials once at start: no new materials), sounds, and G.weather for the rest of the game:
// grip (js/vehicles.js), umbrellas (js/npc.js), the HUD clock, admin buttons (js/admin.js), online sync from the host (js/online.js).
// The sky, light and fog follow it in js/env.js (updateEnv calls updateWeather first).
import { THREE, clamp, lerp, smoothstep } from './util.js';
import { G } from './state.js';
import { sfx, weatherAudio } from './audio.js';
import { GN } from './gnesta_map.js';
import { getH, groundY } from './terrain.js';

export const TYPES = ['clear', 'partly', 'overcast', 'rain', 'storm', 'fog', 'snow'];
const NAMES = ['Klart', 'Halvklart', 'Mulet', 'Regn', 'Åska', 'Dimma', 'Snö'];
const ICONS = ['☀️', '⛅', '☁️', '🌧️', '⛈️', '🌫️', '❄️'];
const KEYS = ['cloud', 'rain', 'snow', 'fog', 'wind', 'storm'];
// per type: cloud cover, rain, snow, fog, wind, thunderstorm (all 0..1)
const P = [[0.08, 0, 0, 0, 0.15, 0], [0.45, 0, 0, 0, 0.3, 0], [0.88, 0, 0, 0.1, 0.4, 0], [0.95, 0.5, 0, 0.18, 0.45, 0], [1, 1, 0, 0.25, 0.85, 1], [0.5, 0, 0, 1, 0.05, 0], [0.92, 0, 0.85, 0.3, 0.3, 0]];
// how long a type stays (game hours: 1 game hour = 50 s), min..max
const HOURS = [[2, 5], [2, 4.5], [1.5, 3], [1, 2.5], [0.6, 1.2], [1, 2], [1.5, 3]];
const LS = 'frizon_wx';   // '0' = weather effects off (pause menu)

// wet / snow on the world's materials (uWet, uSnowC); uUpV = world up in view space, uWxHor = the sky's horizon colour (env.js)
export const WXU = { uWet: { value: 0 }, uSnowC: { value: 0 }, uUpV: { value: new THREE.Vector3(0, 1, 0) }, uWxHor: { value: new THREE.Color(0.5, 0.6, 0.7) } };

const W = G.weather = {
  type: 'clear', target: 'clear', cloud: P[0][0], rain: 0, snow: 0, fog: 0, wind: P[0][4], storm: 0, wet: 0, cover: 0, grip: 1, flash: 0, dir: 0.7,
  remote: false,   // true while a host's weather is followed (js/online.js)
  fx: lsGetFx(),     // particles on/off (pause menu "Väder: på/av"); the light, fog and sound stay
  TYPES, NAMES,
  set(type, secs = 45) { setType(typeof type === 'number' ? type : TYPES.indexOf(type), secs); },
  next() { setType(pickNext(), 60); },
  name() { return NAMES[TYPES.indexOf(this.type)] || ''; },
  icon() { const i = TYPES.indexOf(this.type); return i === 0 && (G.night || 0) > 0.5 ? '🌙' : i === 1 && (G.night || 0) > 0.5 ? '☁️' : ICONS[i] || ''; },
  save() { return { f: from.slice(), to, tr, dur: trDur, n: untilNext, wet: W.wet, cover: W.cover }; },
  load(s) { if (!s) return; picked = true; from = s.f.slice(); to = s.to; tr = s.tr; trDur = s.dur; untilNext = s.n; W.wet = s.wet; W.cover = s.cover; tick(0); },
  // online (js/online.js): the host sends netState() every 2 s, everybody else follows it (late joiners snap to it)
  // { t: target type, c: [the 6 values the transition started from, wet, snow cover], p: progress 0..1, d: transition seconds }
  netState() { return { t: to, c: [...from, W.wet, W.cover].map(x => Math.round(clamp(x, 0, 1) * 1000) / 1000), p: Math.round(tr * 1000) / 1000, d: Math.round(Math.min(600, trDur) * 10) / 10 }; },
  netApply(m, snap) {
    W.remote = true; picked = true; from = m.c.slice(0, 6); to = clamp(m.t | 0, 0, TYPES.length - 1); trDur = Math.max(0.01, m.d); tr = clamp(m.p, 0, 1); untilNext = 1e9;
    if (snap) { W.wet = m.c[6]; W.cover = m.c[7]; } else { W.wet += (m.c[6] - W.wet) * 0.5; W.cover += (m.c[7] - W.cover) * 0.5; }
    tick(0);
  },
  netHost() { if (W.remote) { W.remote = false; untilNext = dur(to); } },   // this player became the host: carry on from here
  setFx(on) { W.fx = on; try { localStorage.setItem(LS, on ? '1' : '0'); } catch (e) { /* private mode */ } },
};
function lsGetFx() { try { return localStorage.getItem(LS) !== '0'; } catch (e) { return true; } }

let picked = false, from = P[0].slice(), to = 0, tr = 1, trDur = 1, untilNext = 200;
const cur = () => { const k = smoothstep(0, 1, tr), b = P[to]; return from.map((a, i) => a + (b[i] - a) * k); };
const dur = i => lerp(HOURS[i][0], HOURS[i][1], Math.random()) * 50;
function setType(i, secs) {
  if (!(i >= 0 && i < TYPES.length)) return;
  picked = true; from = cur(); to = i; tr = 0; trDur = Math.max(0.01, secs); untilNext = dur(i); W.target = TYPES[i];
  if (secs <= 0.02) { tr = 1; tick(0); }
}
// mostly fine; fog only in the morning; snow only in Gnesta (Sweden) and rarely; never the same rain twice in a row
function pickNext() {
  const h = G.time, w = [34, 30, 12, 10, 5, h >= 3 && h <= 9 ? 12 : 0, GN ? 3 : 0];
  if (to >= 3 && to <= 4) { w[3] *= 0.3; w[4] = 0; } if (to === 5) w[5] = 0; if (to === 6) w[6] *= 0.3;
  let s = 0; for (const x of w) s += x; let r = Math.random() * s;
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i; } return 0;
}
function tick(dt) {
  if (tr < 1) tr = Math.min(1, tr + dt / trDur);
  const c = cur(); for (let i = 0; i < KEYS.length; i++) W[KEYS[i]] = c[i];
  W.type = TYPES[tr >= 0.5 ? to : nearest(from)]; W.target = TYPES[to];
}
const nearest = f => { let b = 0, bd = 1e9; P.forEach((p, i) => { let d = 0; for (let k = 0; k < 6; k++) d += (p[k] - f[k]) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };

// ---------- the world's materials: wet and snowy ----------
// One shared onBeforeCompile for every opaque MeshStandardMaterial in the scene at start (the program count does not change):
// darker, glossier and reflecting the horizon on upward faces when wet, white on upward faces under snow. Nothing runs when dry.
const PATCH = sh => {
  Object.assign(sh.uniforms, WXU);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet, uSnowC; uniform vec3 uUpV, uWxHor;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uWet + uSnowC > 0.002) { float wUp = clamp(dot(normal, uUpV), 0.0, 1.0), sn = uSnowC * smoothstep(0.55, 0.9, wUp), wt = uWet * (1.0 - sn);
  float gl = wt * wUp * (1.0 - smoothstep(0.86, 0.95, roughnessFactor));   // only hard surfaces (asphalt, paving, roofs) get glossy, not grass
  diffuseColor.rgb *= 1.0 - wt * (0.12 + 0.2 * wUp) - gl * 0.25; roughnessFactor = mix(roughnessFactor, 0.42, gl * 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.85, 0.9), sn * 0.88); roughnessFactor = mix(roughnessFactor, 0.8, sn);
  float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 5.0); totalEmissiveRadiance += uWxHor * fr * 0.2 * gl; }`);
};
function patchWorld(scene) {
  const seen = new Set(); let n = 0;
  for (const o of scene.children) {   // the static world is added straight to the scene; vehicles, people and trains are groups (stay dry)
    if (!o.isMesh || o.isSkinnedMesh || o.userData.veh || o.userData.glass) continue;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || seen.has(m)) continue; seen.add(m);
      if (!m.isMeshStandardMaterial || m.transparent || Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) continue;
      m.onBeforeCompile = PATCH; m.needsUpdate = true; n++;
    }
  }
  W.patched = n;
}

// ---------- particles ----------
let rain = null, snow = null, splash = null, bolt = null, boltT = 0, strikeT = 6, flashQ = [], thunderQ = [], t0 = 0, inited = false;
const RN = { low: 1400, medium: 3600, high: 7000, ultra: 7000 }, SN = { low: 0, medium: 160, high: 320, ultra: 320 };
const BOX = new THREE.Vector3(30, 22, 30);
function seeds(n, per) {
  const p = new Float32Array(n * per * 3); for (let i = 0; i < n; i++) { const a = Math.random(), b = Math.random(), c = Math.random(); for (let k = 0; k < per; k++) p.set([a, b, c], (i * per + k) * 3); }
  return p;
}
function initParticles(scene) {
  const q = G.quality, nR = RN[q] || 3600, nS = SN[q] || 0;
  const U = { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uWind: { value: new THREE.Vector2() }, uBox: { value: BOX }, uCol: { value: new THREE.Color(0.6, 0.65, 0.7) }, uA: { value: 0.3 }, uScale: { value: 600 } };
  // rain: line streaks (2 vertices per drop with the same seed; e = 0 head, 1 tail), wrapped into a box round the camera
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(seeds(nR, 2), 3));
  const e = new Float32Array(nR * 2); for (let i = 0; i < nR; i++) e[i * 2 + 1] = 1; rg.setAttribute('e', new THREE.BufferAttribute(e, 1));
  rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute float e; uniform vec3 uCam, uBox; uniform vec2 uWind; uniform float uT; varying float vA;
      void main(){ float sp = 15.0 * (0.85 + 0.3 * position.y); vec3 vel = vec3(uWind.x, -sp, uWind.y);
        vec3 p = position * uBox + vel * uT; p = uCam + mod(p - uCam, uBox) - uBox * 0.5; vec3 r = (p - uCam) / uBox;
        vA = (1.0 - smoothstep(0.3, 0.5, max(abs(r.x), abs(r.z)))) * (1.0 - smoothstep(0.32, 0.5, abs(r.y)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p - vel * (0.1 * e), 1.0); }`,
    fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(uCol, uA * vA); }' }));
  rain.frustumCulled = false; rain.renderOrder = 6; rain.visible = false; scene.add(rain);
  // snow: soft points drifting and wobbling
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(seeds(Math.round(nR * 0.6), 1), 3));
  snow = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: { ...U, uCol: { value: new THREE.Color(1, 1, 1) } }, transparent: true, depthWrite: false,
    vertexShader: `uniform vec3 uCam, uBox; uniform vec2 uWind; uniform float uT, uScale; varying float vA;
      void main(){ vec3 s = position; float sp = 1.1 + 0.8 * s.x; vec3 p = s * uBox + vec3(uWind.x * 0.5, -sp, uWind.y * 0.5) * uT;
        p.x += sin(uT * 1.3 + s.z * 40.0) * 0.6; p.z += cos(uT * 1.1 + s.y * 40.0) * 0.6;
        p = uCam + mod(p - uCam, uBox) - uBox * 0.5; vec3 r = (p - uCam) / uBox;
        vA = (1.0 - smoothstep(0.3, 0.5, max(abs(r.x), abs(r.z)))) * (1.0 - smoothstep(0.32, 0.5, abs(r.y)));
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(22.0, uScale * (0.08 + 0.06 * s.z) / max(-mv.z, 0.3)); }`,
    fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(uCol, uA * vA * (1.0 - d * d)); }' }));
  snow.frustumCulled = false; snow.renderOrder = 6; snow.visible = false; scene.add(snow);
  // splashes: growing rings on the ground round the player, re-placed every cycle (Medel / Hög)
  if (nS) {
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(seeds(nS, 1), 3));
    splash = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: { ...U, uGround: { value: new THREE.Vector3() } }, transparent: true, depthWrite: false,
      vertexShader: `uniform vec3 uGround; uniform float uT, uScale; varying float vA;
        void main(){ float c = uT * 2.3 + position.z, ph = fract(c), k = floor(c);
          vec2 h = fract(sin(vec2(k * 12.9898 + position.x * 78.233, k * 39.346 + position.y * 11.135)) * 43758.5453);
          vec3 p = vec3(uGround.x + (h.x - 0.5) * 28.0, uGround.y + 0.06, uGround.z + (h.y - 0.5) * 28.0); vA = 1.0 - ph;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(40.0, uScale * (0.05 + 0.2 * ph) / max(-mv.z, 0.5)); }`,
      fragmentShader: 'uniform vec3 uCol; uniform float uA; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float r = smoothstep(0.55, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d)); if (r < 0.01) discard; gl_FragColor = vec4(uCol, uA * 0.9 * vA * r); }' }));
    splash.frustumCulled = false; splash.renderOrder = 6; splash.visible = false; scene.add(splash);
  }
  // a lightning bolt: one jagged line, shown for a moment with the flash
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18 * 3), 3));
  bolt = new THREE.Line(bg, new THREE.LineBasicMaterial({ color: 0xe8ecff, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
  bolt.frustumCulled = false; bolt.visible = false; bolt.renderOrder = 7; scene.add(bolt);
  W.uniforms = U;
}
function strike() {
  const cam = G.camera.position, d = 260 + Math.random() * 2200, a = Math.random() * Math.PI * 2, x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d;
  const pk = clamp(1.35 - d / 2400, 0.35, 1); flashQ.push([0, pk], [0.1, pk * 0.25], [0.17, pk * 0.85]);
  thunderQ.push([d / 343, d]);
  if (W.fx && bolt && d < 1900) {
    const arr = bolt.geometry.attributes.position.array, gy = Math.max(0, getH(x, z)), top = gy + 380 + Math.random() * 120; let bx = x, bz = z;
    for (let i = 0; i < 18; i++) { const t = i / 17; arr[i * 3] = bx; arr[i * 3 + 1] = lerp(top, gy, t); arr[i * 3 + 2] = bz; bx += (Math.random() - 0.5) * 34; bz += (Math.random() - 0.5) * 34; }
    bolt.geometry.attributes.position.needsUpdate = true; boltT = 0.28;
  }
}

// ---------- pause menu: "Väder: på/av" ----------
function initUI() {
  const pan = document.querySelector('#pause .panel'); if (!pan || document.getElementById('pwx')) return;
  const d = document.createElement('div'); d.id = 'pwx'; d.style.marginTop = '10px'; d.innerHTML = '<button id="pwxb"></button>';
  const b = d.firstChild, lbl = () => { b.textContent = 'Väder: ' + (W.fx ? 'på' : 'av'); b.title = 'Regn, snö och blixtar (av = snabbare på svaga telefoner; ljuset och dimman finns kvar)'; };
  lbl(); b.addEventListener('click', e => { e.stopPropagation(); W.setFx(!W.fx); lbl(); });
  for (const t of ['pointerdown', 'mousedown', 'touchstart']) d.addEventListener(t, e => e.stopPropagation());
  const pw = document.getElementById('pworld'); if (pw) pan.insertBefore(d, pw); else pan.appendChild(d);
}

function init() {
  inited = true;
  try { patchWorld(G.scene); } catch (e) { console.error('weather patch', e); }
  try { initParticles(G.scene); } catch (e) { console.error('weather particles', e); }
  try { initUI(); } catch (e) { console.warn('weather ui', e); }
  // first weather: fine, or what the URL asks for (?wx=rain, for tests)
  const q = new URLSearchParams(location.search).get('wx'), qi = TYPES.indexOf(q);
  if (picked) { /* already set (admin restore, online, a test) */ } else if (qi >= 0) { setType(qi, 0); if (qi === 3 || qi === 4) W.wet = 1; if (qi === 6) W.cover = 1; } else { setType(Math.random() < 0.6 ? 0 : 1, 0); untilNext = 120 + Math.random() * 150; }
}

// every frame, from js/env.js updateEnv (before the light): hor = the sky's horizon colour (linear), light = 0 night .. 1 day
export function updateWeather(dt, hor, light) {
  if (!inited) init();
  if (!W.remote) { untilNext -= dt; if (untilNext <= 0) W.next(); }
  tick(dt);
  // wet ground: rain wets it in ~15 s (heavy rain), it dries in a minute or two; snow settles in ~40 s and melts slowly (rain melts it)
  if (W.rain > 0.05) W.wet = Math.min(1, W.wet + dt * W.rain / 15); else W.wet = Math.max(0, W.wet - dt / (W.cloud > 0.7 ? 160 : 70));
  if (W.snow > 0.05) W.cover = Math.min(1, W.cover + dt * W.snow / 40); else W.cover = Math.max(0, W.cover - dt * (1 + W.rain * 4) / 150);
  W.grip = 1 - 0.16 * W.wet - 0.22 * W.cover;
  W.dir += (Math.sin(G.now * 0.013) * 0.004) * dt * 60;
  WXU.uWet.value = W.wet; WXU.uSnowC.value = W.cover; WXU.uWxHor.value.copy(hor);
  G.camera.updateMatrixWorld(); WXU.uUpV.value.set(0, 1, 0).transformDirection(G.camera.matrixWorldInverse);   // (this frame's camera)
  // lightning
  if (W.storm > 0.3) { strikeT -= dt; if (strikeT <= 0) { strikeT = lerp(16, 5, W.storm) * (0.6 + Math.random() * 0.8); strike(); } } else strikeT = 4 + Math.random() * 4;
  let fl = W.flash * Math.exp(-dt * 14);
  for (let i = flashQ.length - 1; i >= 0; i--) { const f = flashQ[i]; f[0] -= dt; if (f[0] <= 0) { fl = Math.max(fl, f[1]); flashQ.splice(i, 1); } }
  W.flash = fl < 0.003 ? 0 : fl;
  for (let i = thunderQ.length - 1; i >= 0; i--) { const q = thunderQ[i]; q[0] -= dt; if (q[0] <= 0) { thunderQ.splice(i, 1); if (sfx.thunder) sfx.thunder(q[1]); } }
  const inside = !!G.inRoom;
  weatherAudio && weatherAudio(W.rain, Math.max(W.wind - 0.25, 0) * 1.3 + W.storm * 0.3, inside);
  if (!rain) return;
  if (bolt.visible = boltT > 0) { boltT -= dt; bolt.material.opacity = clamp(boltT / 0.28, 0, 1) * (0.6 + 0.4 * Math.random()); }
  // particles
  t0 = (t0 + dt) % 600;
  const U = W.uniforms, cam = G.camera.position, show = W.fx && !inside && cam.y < 600;
  U.uT.value = t0; U.uCam.value.copy(cam); U.uWind.value.set(Math.cos(W.dir), Math.sin(W.dir)).multiplyScalar(W.wind * 7);
  U.uScale.value = G.renderer.domElement.height / (2 * Math.tan(G.camera.fov * Math.PI / 360));
  const lv = clamp(light, 0, 1);
  U.uCol.value.setRGB(0.55, 0.6, 0.68).multiplyScalar(lerp(0.3, 1, lv)).add(tmpC.copy(hor).multiplyScalar(0.5)).addScalar(W.flash * 0.5);
  U.uA.value = lerp(0.35, 0.55, W.rain);
  const nR = rain.geometry.attributes.e.count / 2, nRain = Math.round(nR * clamp(W.rain * 1.1, 0, 1));
  rain.visible = show && nRain > 8; rain.geometry.setDrawRange(0, nRain * 2);
  const nSn = snow.geometry.attributes.position.count, nSnow = Math.round(nSn * clamp(W.snow * 1.15, 0, 1));
  snow.visible = show && nSnow > 8; snow.geometry.setDrawRange(0, nSnow);
  if (snow.visible) snow.material.uniforms.uCol.value.setRGB(1, 1, 1).multiplyScalar(lerp(0.25, 1, lv));
  if (splash) {
    const p = G.player, v = p && p.vehicle, gx = v ? v.pos.x : p ? p.pos.x : cam.x, gz = v ? v.pos.z : p ? p.pos.z : cam.z, gy = Math.max(0, groundY(gx, gz));
    const nSp = splash.geometry.attributes.position.count, k = Math.round(nSp * clamp((W.rain - 0.1) * 1.3, 0, 1));
    splash.visible = show && k > 4 && Math.abs(cam.y - gy) < 30 && !(v && (v.kind === 'heli' || v.kind === 'plane') && !v.onGround); splash.geometry.setDrawRange(0, k);
    splash.material.uniforms.uGround.value.set(gx, gy, gz);
  }
}
const tmpC = new THREE.Color();
