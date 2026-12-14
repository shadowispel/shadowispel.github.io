// Hängvind – huvudloop, XR/skrivbordsinput, HUD, checkpoints/hardcore, ljud.
import * as THREE from 'three';
import { Locomotion, HAND_R } from './locomotion.js';
import { generate, buildLevel, ZONES, TOP, zoneIndex, SECTION_NAMES } from './level.js';
import { Assets } from './assets.js';
import { CheckpointFX } from './cpfx.js';

const SEED = 20261214;
// Spelhallen: ljud av/på (M), rekord i hubben. Debugtangenterna (F, C, 1–7) bara med ?debug så att rekorden blir ärliga.
const SH = window.Spelhallen || null;
if (SH) SH.init('hangvind');
const DEBUG = new URLSearchParams(location.search).has('debug');
// VR: marken ligger alltid så här långt under ögonen (ungefär en hängande armlängd), oberoende av ditt riktiga golv.
const VR_GROUND_BELOW_EYES = 0.6;
// Höj numret vid varje uppdatering – syns i menyn och på handleden i VR, så att man ser att nya versionen har kommit.
// OBS: höj även "version" i version.json till samma nummer, annars får spelarna ingen avisering.
const VERSION = 7, VERSION_NOTE = 'färgstarkare checkpoint-animation';
document.getElementById('ver').textContent = `Version ${VERSION} · ${VERSION_NOTE}`;
// Spelarens höjd i banan: i VR räknas den från huvudet, på datorn från riggen.
const playerY = () => (loco && loco.headBody > 0 ? inp.head.y - loco.headBody : rig.position.y);
const submitBest = () => { if (SH && save.best >= 1) SH.submit('hangvind', Math.floor(save.best)); };
const V3 = THREE.Vector3;
const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;

// ---------- Renderer / scen ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4e8);
scene.fog = new THREE.FogExp2(0xd8cbb4, 0.011);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.04, 700);
camera.rotation.order = 'YXZ';
const rig = new THREE.Group();
rig.add(camera); scene.add(rig);
camera.position.set(0, 1.6, 0);

const hemi = new THREE.HemisphereLight(0xdfefff, 0x6b5a48, 0.6);
const sun = new THREE.DirectionalLight(0xffe2c0, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 90 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(hemi, sun, sun.target);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- Sparat läge ----------
const save = Object.assign({ cp: 0, time: 0, best: 0, bestHC: 0, hardcore: false, vignette: true, finished: null },
  JSON.parse(localStorage.getItem('hangvind.save') || '{}'));
const persist = () => localStorage.setItem('hangvind.save', JSON.stringify(save));
$('optHardcore').checked = save.hardcore;
$('optVignette').checked = save.vignette;
$('optHardcore').onchange = e => { save.hardcore = e.target.checked; persist(); if (level) { level.setActive(save.cp, save.hardcore); respawn(); runTime = save.hardcore ? 0 : save.time; } };
$('optVignette').onchange = e => { save.vignette = e.target.checked; persist(); };
$('btnReset').onclick = () => { Object.assign(save, { cp: 0, time: 0, best: 0, bestHC: 0, finished: null }); persist(); runTime = 0; if (level) { level.setActive(0, save.hardcore); respawn(); } toast('Progress nollställd'); };

// ---------- Ljud ----------
class Sfx {
  constructor(assets) { this.assets = assets; this.ctx = null; this.buf = {}; }
  async start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new AudioContext();
    this.master = ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(ctx.destination);
    // Vind: loopat brus genom bandpass, styrs av farten.
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
    const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true;
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.Q.value = 0.6; this.windF.frequency.value = 300;
    this.windG = ctx.createGain(); this.windG.gain.value = 0;
    src.connect(this.windF).connect(this.windG).connect(this.master); src.start();
    for (const [k, ab] of Object.entries(this.assets.soundData)) {
      try { this.buf[k] = await ctx.decodeAudioData(ab.slice(0)); } catch (e) { console.warn('ljud', k, e); }
    }
  }
  play(name, vol = 1, rate = 1) {
    if (!this.ctx) return;
    const list = Object.keys(this.buf).filter(k => k === name || k.startsWith(name + '_'));
    if (!list.length) return this.synth(name, vol);
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.buf[list[Math.floor(Math.random() * list.length)]];
    s.playbackRate.value = rate * (0.92 + Math.random() * 0.16);
    g.gain.value = vol; s.connect(g).connect(this.master); s.start();
  }
  synth(name, vol) { // reserv om ljudfil saknas
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = name === 'checkpoint' || name === 'zone' ? [660, 880, 1320] : name === 'finish' ? [523, 659, 784, 1046] : [name === 'grip' ? 180 : 120];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = notes.length > 1 ? 'triangle' : 'sine'; o.frequency.value = f;
      const t0 = t + i * 0.11;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.25 * vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t0 + (notes.length > 1 ? 0.5 : 0.08));
      o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + 0.6);
    });
  }
  // Stigande fanfar + "whoosh" när man når en checkpoint
  fanfare(final = false) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = final ? [523, 659, 784, 1046, 1318, 1568] : [392, 523, 659, 784, 1046];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t0 = t + i * 0.07;
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 1.01, t0 + 0.3);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.18, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6);
      o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + 0.7);
    });
    const len = ctx.sampleRate * 0.9, nb = ctx.createBuffer(1, len, ctx.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = nb; bp.type = 'bandpass'; bp.Q.value = 2; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(4000, t + 0.8);
    g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(bp).connect(g).connect(this.master); src.start(t);
  }
  wind(speed) {
    if (!this.ctx) return;
    this.master.gain.value = SH && SH.isMuted() ? 0 : 0.8;
    const t = this.ctx.currentTime, k = clamp((speed - 1.5) / 11, 0, 1);
    this.windG.gain.setTargetAtTime(k * k * 0.55, t, 0.15);
    this.windF.frequency.setTargetAtTime(250 + speed * 110, t, 0.2);
  }
}

// ---------- Händer, HUD, vinjett ----------
const handMeshes = [0x40f0e0, 0xffa040].map(c => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(HAND_R, 20, 14).scale(1, 0.8, 1.25),
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.15 }));
  m.castShadow = true; scene.add(m); m.visible = false;
  return m;
});

const hudCanvas = document.createElement('canvas'); hudCanvas.width = 256; hudCanvas.height = 128;
const hudCtx = hudCanvas.getContext('2d');
const hudTex = new THREE.CanvasTexture(hudCanvas); hudTex.colorSpace = THREE.SRGBColorSpace;
const wrist = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, toneMapped: false, fog: false }));
wrist.position.set(0, 0.045, 0.11); wrist.rotation.x = -Math.PI / 2 + 0.5;

const vignette = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.ShaderMaterial({
  uniforms: { strength: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide, fog: false,
  vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform float strength; varying vec3 vP; void main(){ float a=acos(clamp(-normalize(vP).z,-1.,1.)); float inner=mix(1.5,0.5,strength); gl_FragColor=vec4(0.,0.,0.,smoothstep(inner,inner+0.35,a)*step(0.02,strength)); }',
}));
vignette.renderOrder = 999; vignette.frustumCulled = false; vignette.matrixAutoUpdate = false;
vignette.onBeforeRender = (r, s, cam) => { vignette.matrixWorld.copy(cam.matrixWorld); };
scene.add(vignette);

// Stjärnor i rymdzonen
const stars = (() => {
  const n = 1500, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new V3().randomDirection().multiplyScalar(550);
    a.set([v.x, Math.abs(v.y) * 0.9 + v.y * 0.1, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  p.frustumCulled = false; scene.add(p); return p;
})();

// Felsökning: visa kollisionsboxar nära spelaren (C)
let showCols = false, colTimer = 0;
const colView = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x00ff88, depthTest: false, transparent: true, opacity: 0.8, fog: false }));
colView.renderOrder = 998; colView.frustumCulled = false; colView.visible = false; scene.add(colView);
const EDGES = [[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]];
function updateColView() {
  const list = level.world.gather(rig.position, 14, []), pts = [], c = new V3();
  for (const col of list) {
    if (col.half.x > 500) continue;
    const corners = [];
    for (let n = 0; n < 8; n++) corners.push(c.set(n & 1 ? 1 : -1, n & 2 ? 1 : -1, n & 4 ? 1 : -1).multiply(col.half).applyQuaternion(col.quat).add(col.center).toArray());
    for (const [a, b] of EDGES) pts.push(...corners[a], ...corners[b]);
  }
  colView.geometry.dispose();
  colView.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}

// ---------- Kontroller (XR) ----------
const ctrls = [0, 1].map(i => {
  const grip = renderer.xr.getControllerGrip(i); rig.add(grip);
  const st = { grip, source: null };
  grip.addEventListener('connected', e => { st.source = e.data; if (e.data.handedness === 'left') grip.add(wrist); });
  grip.addEventListener('disconnected', () => { st.source = null; });
  return st;
});

// ---------- Skrivbordsläge ----------
const keys = {};
const desk = { on: false, yaw: 0, pitch: 0, held: [false, false], ext: [0, 0], off: [new V3(), new V3()], fly: false,
  hands: [new THREE.Object3D(), new THREE.Object3D()] };
desk.hands.forEach(h => rig.add(h));
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!desk.on || !running) return;
  if (!DEBUG && (e.code === 'KeyF' || e.code === 'KeyC' || /^Digit[1-7]$/.test(e.code))) return;
  if (e.code === 'KeyF') { desk.fly = !desk.fly; toast(desk.fly ? 'Flygläge på' : 'Flygläge av'); }
  if (e.code === 'KeyR') respawn();
  if (e.code === 'KeyC') { showCols = !showCols; colView.visible = showCols; toast(showCols ? 'Kollisionsboxar: på' : 'Kollisionsboxar: av'); }
  if (/^Digit[1-7]$/.test(e.code)) { const z = +e.code.slice(5) - 1, cp = level.checkpoints.find(c => c.zone === z); if (cp) { teleportTo(cp); maxRun = cp.pos.y; } } // debug
});
addEventListener('keyup', e => { keys[e.code] = false; });
const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  if (!desk.on) return;
  if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
  const i = e.button === 0 ? 0 : e.button === 2 ? 1 : -1;
  if (i >= 0) { desk.held[i] = true; desk.off[i].set(0, 0, 0); }
});
addEventListener('mouseup', e => { const i = e.button === 0 ? 0 : e.button === 2 ? 1 : -1; if (i >= 0) desk.held[i] = false; });
addEventListener('mousemove', e => {
  if (!desk.on || !running) return;
  const anyHeld = desk.held[0] || desk.held[1];
  if (anyHeld) {
    for (let i = 0; i < 2; i++) if (desk.held[i]) {
      desk.off[i].x += e.movementX * 0.0018; desk.off[i].y -= e.movementY * 0.0018;
      if (desk.off[i].length() > 0.55) desk.off[i].setLength(0.55);
    }
  } else if (document.pointerLockElement === canvas) {
    desk.yaw -= e.movementX * 0.0025; desk.pitch = clamp(desk.pitch - e.movementY * 0.0025, -1.45, 1.45);
  }
});
canvas.addEventListener('wheel', e => { for (let i = 0; i < 2; i++) if (desk.held[i]) desk.off[i].z = clamp(desk.off[i].z + e.deltaY * 0.0008, -0.3, 0.3); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && desk.on && running) pause(); });

const REST = [new V3(-0.22, -0.32, -0.35), new V3(0.22, -0.32, -0.35)];
const REACH = [new V3(-0.14, -0.08, -0.62), new V3(0.14, -0.08, -0.62)];

// ---------- Input ----------
const inp = { head: new V3(), hands: [{ pos: new V3(), grip: false, active: false }, { pos: new V3(), grip: false, active: false }], move: new V3(), jump: false, fly: false };
let snapReady = true, respawnHeld = 0;
const _v = new V3(), _q = new THREE.Quaternion();

function gatherInput(dt) {
  camera.getWorldPosition(inp.head);
  inp.move.set(0, 0, 0); inp.jump = false; inp.fly = false;
  if (renderer.xr.isPresenting) {
    inp.hands[0].active = inp.hands[1].active = false;
    let respawnBtn = false;
    for (const st of ctrls) {
      const s = st.source;
      if (!s) continue;
      const i = s.handedness === 'left' ? 0 : s.handedness === 'right' ? 1 : -1;
      if (i < 0) continue;
      const h = inp.hands[i];
      h.active = true; st.grip.getWorldPosition(h.pos);
      const gp = s.gamepad;
      h.grip = !!gp && ((gp.buttons[1] && gp.buttons[1].value > 0.5) || (gp.buttons[0] && gp.buttons[0].value > 0.5));
      if (gp && i === 1) {
        const x = gp.axes[2] || 0;
        if (snapReady && Math.abs(x) > 0.7) { loco.turn(-Math.sign(x) * Math.PI / 6, inp.head); snapReady = false; }
        if (Math.abs(x) < 0.3) snapReady = true;
      }
      if (gp && gp.buttons[5] && gp.buttons[5].pressed) respawnBtn = true; // B / Y
    }
    respawnHeld = respawnBtn ? respawnHeld + dt : 0;
    if (respawnHeld > 0.8) { respawnHeld = 0; respawn(); }
  } else {
    camera.position.set(0, 1.6, 0);
    camera.rotation.set(desk.pitch, desk.yaw, 0);
    camera.updateMatrixWorld();
    camera.getWorldPosition(inp.head);
    for (let i = 0; i < 2; i++) {
      desk.ext[i] = clamp(desk.ext[i] + (desk.held[i] ? 1 : -1) * dt * 8, 0, 1);
      const e = desk.ext[i];
      _v.lerpVectors(REST[i], REACH[i], e).addScaledVector(desk.off[i], e).applyQuaternion(camera.quaternion).add(camera.position);
      desk.hands[i].position.copy(_v);
      const h = inp.hands[i];
      h.active = e > 0.05; h.grip = desk.held[i];
      desk.hands[i].getWorldPosition(h.pos);
    }
    const f = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0), r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, desk.yaw + rig.rotation.y);
    inp.fly = desk.fly;
    const sp = desk.fly ? 16 : 3.5;
    inp.move.set(r, 0, f).normalize().applyQuaternion(_q).multiplyScalar(sp);
    if (desk.fly) inp.move.y = ((keys.Space ? 1 : 0) - (keys.ShiftLeft || keys.ControlLeft ? 1 : 0)) * sp;
    inp.jump = !!keys.Space; inp.jumpSpeed = 8.5; // ca 3,9 m högt hopp på datorn
  }
}

// ---------- Spellogik ----------
let assets, level, loco, sfx, running = false, runTime = save.hardcore ? 0 : save.time, finishedShown = false, hudTimer = 0, vigS = 0, lastZone = -1;
const toastEl = $('toast');
let toastT = 0;
function toast(msg) { toastEl.textContent = msg; toastEl.style.opacity = 1; toastT = 2.2; hudMsg = msg; hudMsgT = 2.5; }
let hudMsg = '', hudMsgT = 0;

function teleportTo(cp) {
  const yaw = -(cp.dir || 0) - Math.PI / 2;
  loco.teleport(new V3(cp.pos.x, cp.pos.y + 0.02, cp.pos.z), yaw, renderer.xr.isPresenting ? camera.position : new V3());
  if (!renderer.xr.isPresenting) { desk.yaw = 0; desk.pitch = -0.1; }
}
function respawn() { lastSec = -1; teleportTo(level.checkpoints[save.hardcore ? 0 : save.cp]); if (save.hardcore) { runTime = 0; maxRun = 0; finishedShown = false; } }
const fmt = s => { const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };

function gameLogic(dt) {
  const y = playerY(), head = inp.head;
  runTime += dt;
  if (desk.on && desk.fly) { if ((hudTimer -= dt) <= 0) { hudTimer = 0.25; drawHud(); } return; } // debug-flyg ger inga rekord
  if (save.hardcore) {
    // Hardcore: inga checkpoints, ner på marken = ny runda.
    save.bestHC = Math.max(save.bestHC, y);
    if (y < 0.3 && loco.grounded && maxRun > 4) { runTime = 0; maxRun = 0; lastSec = -1; finishedShown = false; toast(`Ner på marken – nytt försök (rekord ${save.bestHC.toFixed(0)} m)`); }
    maxRun = Math.max(maxRun, y);
  } else {
    save.best = Math.max(save.best, y);
    save.time = runTime;
    const cps = level.checkpoints;
    for (let i = save.cp + 1; i < cps.length; i++) {
      const c = cps[i].pos;
      if (Math.hypot(head.x - c.x, head.z - c.z) < 2.6 && head.y > c.y && head.y < c.y + 3.5) {
        save.cp = i; persist(); level.setActive(i, false); sfx.play('checkpoint', 0.9);
        celebrate(cps[i].pos, i, cps.length - 1, ZONES[cps[i].zone].name, false);
      }
    }
    if (y < cps[save.cp].pos.y - 15) { respawn(); toast('Tillbaka till checkpoint'); }
  }
  const g = level.goal.pos;
  if (!finishedShown && Math.hypot(head.x - g.x, head.z - g.z) < 3.5 && head.y > g.y && head.y < g.y + 4) {
    finishedShown = true; sfx.play('finish', 1);
    celebrate(g, 0, 0, `Omloppsskrot · ${fmt(runTime)}`, true);
    if (!save.hardcore) save.finished = save.finished ? Math.min(save.finished, runTime) : runTime;
    toast(`TOPPEN NÅDD! ${fmt(runTime)}`); persist(); submitBest();
  }
  let si = 0; const secs = level.sections;
  while (si + 1 < secs.length && secs[si + 1].y <= y + 0.5) si++;
  if (si > lastSec && lastSec >= 0 && secs[si].type !== 'rest') toast(`${SECTION_NAMES[secs[si].type]}${secs[si].d > 0.7 ? ' · svår' : secs[si].d < 0.3 ? ' · lätt' : ''}`);
  lastSec = Math.max(lastSec, si);
  const zi = zoneIndex(y);
  if (zi !== lastZone) { if (lastZone >= 0 && zi > lastZone && save.hardcore) { toast(ZONES[zi].name); sfx.play('zone', 0.8); } lastZone = zi; }
  if ((hudTimer -= dt) <= 0) { hudTimer = 0.25; drawHud(); persist(); }
}
let maxRun = 0, hemiBase = 0.6, lastSec = -1;

// ---------- Checkpoint-firande ----------
const cpfx = new CheckpointFX(scene);
function celebrate(pos, num, total, zone, final) {
  const fwd = camera.getWorldDirection(new V3());
  cpfx.play(pos, inp.head.clone(), fwd, num, total, zone, final);
  sfx.fanfare(final);
  hudMsg = final ? 'TOPPEN NÅDD!' : `Checkpoint ${num}/${total}`; hudMsgT = 3;
  // vibration i båda handkontrollerna
  for (const st of ctrls) {
    const a = st.source && st.source.gamepad && st.source.gamepad.hapticActuators && st.source.gamepad.hapticActuators[0];
    if (a && a.pulse) { a.pulse(0.9, 90); setTimeout(() => a.pulse(0.5, 160), 180); }
  }
}

function drawHud() {
  const y = Math.max(0, playerY()), zi = zoneIndex(y);
  const c = hudCtx;
  c.clearRect(0, 0, 256, 128);
  c.fillStyle = 'rgba(12,18,32,0.78)'; c.beginPath(); c.roundRect(2, 2, 252, 124, 18); c.fill();
  c.fillStyle = '#40f0e0'; c.fillRect(14, 112, 228 * Math.min(1, y / TOP), 6);
  c.fillStyle = '#fff'; c.font = 'bold 46px ui-monospace, monospace'; c.fillText(`${y.toFixed(0)} m`, 14, 52);
  c.font = '22px ui-monospace, monospace'; c.fillStyle = '#ffd08a'; c.fillText(fmt(runTime), 170, 34);
  c.font = 'bold 16px system-ui'; c.fillStyle = '#40f0e0'; c.fillText(`v${VERSION}`, 214, 62);
  if (newVersion && hudMsgT <= 0) { c.fillStyle = '#ffd23a'; c.font = 'bold 19px system-ui'; c.fillText(`NY VERSION ${newVersion} – starta om!`, 14, 90); }
  else { c.fillStyle = '#cde'; c.font = '20px system-ui'; c.fillText(hudMsgT > 0 ? hudMsg : ZONES[zi].name + (save.hardcore ? ' · HC' : ''), 14, 90); }
  hudTex.needsUpdate = true;
  $('hud').textContent = `Höjd   ${y.toFixed(1)} m / ${TOP}\nRekord ${(save.hardcore ? save.bestHC : save.best).toFixed(0)} m${save.hardcore ? ' (hardcore)' : ''}\nTid    ${fmt(runTime)}\nZon    ${ZONES[zi].name}\nFart   ${loco.speed.toFixed(1)} m/s${desk.fly ? '\nFLYG' : ''}`;
}

const fogA = new THREE.Color(), fogB = new THREE.Color();
function visuals(dt) {
  const y = playerY();
  for (let i = 0; i < 2; i++) {
    const h = loco.hands[i], m = handMeshes[i];
    m.visible = h.init;
    m.position.copy(h.pos);
    m.material.emissiveIntensity = h.gripping ? 1.2 : h.contact ? 0.5 : 0.15;
    const src = renderer.xr.isPresenting ? ctrls.find(s => s.source && s.source.handedness === (i ? 'right' : 'left'))?.grip : desk.hands[i];
    if (src) src.getWorldQuaternion(m.quaternion);
  }
  // Vinjett
  const target = save.vignette ? clamp((loco.speed - 3.5) / 8, 0, 0.85) : 0;
  vigS += (target - vigS) * Math.min(1, dt * 6);
  vignette.material.uniforms.strength.value = vigS;
  vignette.visible = vigS > 0.02;
  // Dimma/himmel efter höjd
  const zf = clamp(y / TOP, 0, 1) * (ZONES.length - 1) + 0.001;
  const zi = Math.min(ZONES.length - 1, zoneIndex(y));
  const ni = Math.min(ZONES.length - 1, zi + 1);
  const z0 = ZONES[zi].y0, z1 = ni > zi ? ZONES[ni].y0 : TOP;
  const k = clamp((y - z0) / (z1 - z0), 0, 1);
  fogA.set(ZONES[zi].fog); fogB.set(ZONES[ni].fog);
  scene.fog.color.copy(fogA).lerp(fogB, k * k);
  scene.fog.density = THREE.MathUtils.lerp(0.0085, 0.005, clamp(y / TOP, 0, 1));
  const space = THREE.MathUtils.smoothstep(y, 1280, 1420);
  stars.material.opacity = space; stars.visible = space > 0.01; stars.position.copy(rig.position);
  scene.backgroundIntensity = 0.9 - space * 0.75;
  scene.environmentIntensity = assets.sky ? 0.7 - space * 0.35 : 1;
  if (!assets.sky) scene.background.set(0x9fc4e8).lerp(new THREE.Color(0x070a18), space);
  hemi.intensity = hemiBase * (1 - space * 0.5);
  // Sol + skuggor följer spelaren
  sun.position.set(rig.position.x + 25, y + 45, rig.position.z + 15);
  sun.target.position.copy(rig.position);
  sfx.wind(loco.speed);
  if (showCols && (colTimer -= dt) <= 0) { colTimer = 0.1; updateColView(); }
  if (toastT > 0 && (toastT -= dt) <= 0) toastEl.style.opacity = 0;
  if (hudMsgT > 0) hudMsgT -= dt;
  void zf;
}

function handleEvents() {
  for (const e of loco.events) {
    if (e.type === 'touch') sfx.play('touch_' + (e.col.sound || 'wood'), clamp(e.speed / 3, 0.15, 1));
    else if (e.type === 'grip') sfx.play('grip', 0.8);
    else if (e.type === 'land') sfx.play('touch_' + (e.col.sound || 'wood'), 0.6, 0.8);
    if ((e.type === 'touch' || e.type === 'grip') && renderer.xr.isPresenting) {
      const st = ctrls.find(s => s.source && s.source.handedness === (e.hand ? 'right' : 'left'));
      st?.source?.gamepad?.hapticActuators?.[0]?.pulse?.(e.type === 'grip' ? 0.6 : 0.3, 30);
    }
  }
}

// ---------- Loop ----------
const clock = new THREE.Clock();
let elapsed = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  if (level) {
    if (running) gatherInput(dt);
    else { camera.getWorldPosition(inp.head); }
    // Göm bara det dimman redan döljer helt (~98 % dimma).
    const cull = 2.0 / scene.fog.density;
    level.update(elapsed, playerY(), cull, rig.position.x, rig.position.z);
    if (running) {
      loco.update(dt, inp);
      handleEvents();
      gameLogic(dt);
    }
    visuals(dt);
    cpfx.update(dt, inp.head);
  }
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);

// ---------- Start ----------
function pause() { running = false; $('menu').classList.remove('hidden'); persist(); submitBest(); }
function startDesktop() {
  desk.on = true; running = true; $('menu').classList.add('hidden');
  sfx.start(); canvas.requestPointerLock?.()?.catch?.(() => {}); clock.getDelta();
}
async function startVR() {
  const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
  await renderer.xr.setSession(session);
  desk.on = false; running = true; $('menu').classList.add('hidden');
  loco.headBody = VR_GROUND_BELOW_EYES;
  setTimeout(() => { toast(`Version ${VERSION} är laddad`); hudMsgT = 7; }, 600);
  sfx.start(); respawn();
  session.addEventListener('end', () => { pause(); loco.headBody = 0; camera.position.set(0, 1.6, 0); respawn(); });
}

async function init() {
  assets = new Assets(renderer);
  sfx = new Sfx(assets);
  await assets.load(msg => { $('status').textContent = 'Laddar ' + msg; });
  if (assets.sky) { scene.background = assets.sky; scene.environment = assets.env; scene.environmentIntensity = 0.7; scene.backgroundIntensity = 0.9; hemiBase = 0.15; }
  const data = generate(SEED, assets.kinds);
  level = buildLevel(scene, data, assets);
  // Sparat från versionen med bara en checkpoint per zon: flytta till samma checkpoint i nya listan.
  if ((save.cpv || 1) < 2) {
    const zoneCps = level.checkpoints.map((c, i) => [c, i]).filter(([c]) => !c.mid);
    save.cp = (zoneCps[save.cp] || zoneCps[zoneCps.length - 1])[1]; save.cpv = 2; persist();
  }
  loco = new Locomotion(rig, level.world);
  level.setActive(save.cp, save.hardcore);
  respawn();
  $('status').textContent = `${data.plats.length} plattformar · ${data.cps.length} checkpoints · topp ${data.goal.pos.y.toFixed(0)} m`;
  $('btnDesk').disabled = false;
  $('btnDesk').onclick = startDesktop;
  const xrOk = navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
  $('btnVR').disabled = !xrOk;
  $('btnVR').textContent = xrOk ? 'Starta i VR' : 'VR stöds inte här';
  $('btnVR').onclick = () => startVR().catch(e => { $('status').textContent = 'VR-fel: ' + e.message; });
  window.game = { scene, rig, camera, loco, level, desk, inp, save, keys, respawn, teleportTo, startDesktop, renderer, celebrate, cpfx };
}
init().catch(e => { console.error(e); $('status').textContent = 'Fel: ' + e.message; });

// ---------- Avisering när en ny version har kommit ----------
// Kollar version.json var 30:e sekund. Finns en nyare version hämtas de nya filerna direkt (så att en omstart
// verkligen ger nya versionen) och man får besked på handleden i VR och i menyn.
let newVersion = 0, lastNag = 0;
const GAME_FILES = ['index.html', 'main.js', 'level.js', 'locomotion.js', 'assets.js', 'cpfx.js'];
async function refreshFiles() { await Promise.all(GAME_FILES.map(f => fetch(f, { cache: 'reload' }).catch(() => {}))); }
async function checkVersion() {
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const v = (await r.json()).version | 0;
    if (v > VERSION) {
      const first = !newVersion;
      newVersion = v;
      if (first) await refreshFiles();
      $('upd').style.display = 'flex'; $('updText').textContent = `Ny version ${v} finns! Starta om spelet för att få den.`;
      if (first || performance.now() - lastNag > 60000) {
        lastNag = performance.now();
        toast(`Ny version ${v} – starta om!`); hudMsgT = 8;
        if (sfx) sfx.play('zone', 0.9);
      }
      if (hudCtx && level && loco) drawHud();
    }
  } catch (e) { /* offline eller tillfälligt fel – försök igen senare */ }
}
$('updBtn').onclick = async () => { $('updBtn').textContent = 'Laddar om…'; await refreshFiles(); location.reload(); };
setTimeout(checkVersion, 3000);
setInterval(checkVersion, 30000);
