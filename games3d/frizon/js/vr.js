// VR (WebXR, e.g. the browser in a Meta Quest): always first person. The "SPELA I VR" / "VR" buttons only show where the browser
// can start an immersive-vr session. The headset pose sits on a rig (a Group) that js/main.js moves to the player's eyes each frame
// (on foot: turned by snap-turns on the right stick; in a vehicle: turned with the vehicle), and the game renders with the rig's
// camera. G.camera keeps being the game's camera (world position + where the head looks) for everything else: aiming is where
// you look, walking goes where you look. The page HUD cannot be seen in the headset, so a small panel under the view shows the
// important bits (stars, money, health, weapon, messages) and a dot marks the aim.
// Controllers (xr-standard mapping): left stick walk / steer; right stick snap-turn (heli: sideways and up / down; jets: up / down);
// right trigger shoot (in a vehicle: gas), left trigger aim (in a vehicle: brake / reverse), A jump / handbrake / up / swing,
// B in / out of vehicles, right grip next weapon, left grip reload, left stick click run.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { camDir, fpBody, eyePos } from './player.js';

const $ = id => document.getElementById(id);
let rig, cam, panel, pctx, ptex, dot, session = null, hooks = {}, panelT = 0, panelKey = '', turnPrev = 0, wasVeh = null;
const held = {}, prevBtn = {}, t1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), f1 = new THREE.Vector3();
export const vr = { supported: false };

export function initVR(h) {
  hooks = h || {};
  if (!navigator.xr || !window.isSecureContext) return;
  navigator.xr.isSessionSupported('immersive-vr').then(ok => {
    if (!ok) return; vr.supported = true;
    document.querySelectorAll('.vr-only').forEach(e => e.style.display = '');
  }).catch(() => {});
  document.querySelectorAll('[data-vr]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); enter(b.dataset.vr === 'start'); }));
}

function build() {
  if (rig) return;
  rig = new THREE.Group(); rig.name = 'vr-rig';
  cam = new THREE.PerspectiveCamera(70, 1, 0.15, 14000); rig.add(cam);
  // the controllers ride on the rig too (js/hero.js puts the superhero's hands on them and aims where they point)
  G.vrCtrls = [0, 1].map(i => { const c = G.renderer.xr.getController(i); rig.add(c); c.addEventListener('connected', e => { c.userData.hand = e.data.handedness; c.userData.source = e.data; }); c.addEventListener('disconnected', () => { c.userData.hand = null; }); return c; });
  // the panel: 1.1 m wide, low in front of the body (look down a little to read it)
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400; pctx = c.getContext('2d');
  ptex = new THREE.CanvasTexture(c); ptex.colorSpace = THREE.SRGBColorSpace;
  panel = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.43), new THREE.MeshBasicMaterial({ map: ptex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
  panel.position.set(0, -0.55, -1.15); panel.rotation.x = -0.45; panel.renderOrder = 999; rig.add(panel);
  dot = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.13, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false }));
  dot.renderOrder = 1000; dot.frustumCulled = false;
}

async function enter(fromStart) {
  if (session) return;
  let s;
  try { s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }); }
  catch (e) { if (G.hud) G.hud.msg('VR gick inte att starta'); else alert('VR gick inte att starta: ' + (e && e.message || e)); return; }
  session = s; build();
  const r = G.renderer; r.xr.enabled = true; r.xr.setReferenceSpaceType('local'); r.xr.setFramebufferScaleFactor(0.85);
  try { await r.xr.setSession(s); } catch (e) { console.error('xr', e); session = null; r.xr.enabled = false; return; }
  try { r.xr.setFoveation(1); } catch (e) { /* not supported */ }
  G.vr = true; G.vrCam = cam; G.vrYaw = G.camYaw || 0;
  if (G.scene) { G.scene.add(rig); G.scene.add(dot); }
  s.addEventListener('end', leave);
  if (fromStart && hooks.start) hooks.start();
  if (hooks.setPaused) hooks.setPaused(false);
}
function leave() {
  session = null; G.vr = false; G.vrCam = null;
  if (rig && rig.parent) rig.parent.remove(rig); if (dot && dot.parent) dot.parent.remove(dot);
  for (const k in held) if (held[k]) { G.keys[k] = false; held[k] = false; }
  G.mouse.left = G.mouse.right = false; if (G.axis) G.axis.x = G.axis.y = 0;
  G.renderer.xr.enabled = false; if (hooks.resize) hooks.resize();
}
export const vrScene = () => { if (G.vr && G.scene && rig && !rig.parent) { G.scene.add(rig); G.scene.add(dot); } };

// a key the controllers hold down (only written when it changes, so the keyboard still works next to it)
function hold(k, on) { if (!!held[k] === on) return; held[k] = on; G.keys[k] = on; if (on) G.keys.used = true; }
const edge = (id, on) => { const was = prevBtn[id]; prevBtn[id] = on; return on && !was; };
const dz = (v, d = 0.18) => Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d);

// controllers -> G.keys / G.mouse / G.axis; before the player moves
export function vrInput() {
  if (!G.vr || !session) return;
  const p = G.player, v = p && p.vehicle, kind = v ? v.kind : '';
  let L = null, R = null;
  for (const s of session.inputSources) { if (!s.gamepad) continue; if (s.handedness === 'left') L = s.gamepad; else if (s.handedness === 'right') R = s.gamepad; }
  const b = (g, i) => !!(g && g.buttons[i] && g.buttons[i].pressed), a = (g, i) => g && g.axes.length > i ? g.axes[i] : 0;
  const lx = dz(a(L, 2)), ly = -dz(a(L, 3)), rx = dz(a(R, 2)), ry = -dz(a(R, 3));
  if (!G.axis) G.axis = { x: 0, y: 0 };
  G.axis.x = lx; G.axis.y = ly;
  G.vrPads = { L, R };
  if (G.heroHands && !v) {   // a superhero on foot: js/hero.js reads the triggers, grips, A/B and the right stick itself; Y = in / out of vehicles
    for (const k of ['KeyW', 'KeyS', 'KeyQ', 'KeyE', 'Space', 'KeyC', 'ShiftLeft']) hold(k, false); G.mouse.left = G.mouse.right = false;
    if (!G.heroAir) { const t = rx > 0.6 ? 1 : rx < -0.6 ? -1 : 0; if (t && t !== turnPrev) G.vrYaw -= t * Math.PI / 6; turnPrev = t; }
    hold('KeyF', b(L, 5)); return;
  }
  const flying = G.hero === 'jet' && !v;
  hold('ShiftLeft', !v && (b(L, 3) || Math.hypot(lx, ly) > 0.97));
  if (v) {   // driving: triggers are gas and brake
    const arm = !!v.spec.arm; hold('KeyW', !arm && b(R, 0)); hold('KeyS', !arm && b(L, 0)); G.mouse.left = arm && b(R, 0); G.mouse.right = arm && b(L, 0);   // (the armed helicopter: triggers fire the cannon and the rockets)
    hold('Space', b(R, 4) || (kind === 'heli' && ry > 0.5)); hold('KeyC', kind === 'heli' && ry < -0.5);
    hold('KeyE', kind === 'heli' && rx > 0.5); hold('KeyQ', kind === 'heli' && rx < -0.5);
  } else {
    hold('KeyW', false); hold('KeyS', false); hold('KeyQ', false); hold('KeyE', false);
    G.mouse.left = b(R, 0); G.mouse.right = b(L, 0);
    hold('Space', b(R, 4) || (flying && ry > 0.5)); hold('KeyC', flying && ry < -0.5);
    // snap turn on the right stick (30°)
    const t = rx > 0.6 ? 1 : rx < -0.6 ? -1 : 0; if (t && t !== turnPrev) G.vrYaw -= t * Math.PI / 6; turnPrev = t;
  }
  hold('KeyF', b(R, 5));
  if (edge('rg', b(R, 1)) && hooks.cycle) hooks.cycle(1);
  if (edge('lg', b(L, 1)) && hooks.reload) hooks.reload();
}

// place the rig at the eyes and hand the head's view to G.camera; instead of updateCamera
export function vrCamera(dt) {
  if (!rig) return;
  const p = G.player, v = p.vehicle && !p.seq ? p.vehicle : null;
  G.fpNow = !p.rag && !p.rise && !p.dead && !(p.seq) && !G.mpRideV && !G.trainRide; fpBody(G.fpNow && !v, G.fpNow && !!v);
  if (wasVeh && !v) G.vrYaw = wasVeh.yaw; wasVeh = v;   // out of a vehicle: keep facing the way it pointed
  eyePos(rig.position);
  rig.rotation.set(0, (v ? v.yaw : G.vrYaw) + Math.PI, 0);
  if (G.heroAirQ && !v) {   // a superhero in the air: the view tumbles with the body, round the belly (as in Spindelstaden)
    rig.quaternion.multiply(G.heroAirQ);
    rig.position.set(p.pos.x, p.pos.y + 1.2, p.pos.z).add(t1.set(0, 0.42, 0).applyQuaternion(rig.quaternion));
  }
  rig.updateMatrixWorld(true);
  // the head (local to the rig, from the last frame) in the world
  q1.setFromRotationMatrix(rig.matrixWorld).multiply(cam.quaternion);
  f1.set(0, 0, -1).applyQuaternion(q1);
  G.camYaw = Math.atan2(f1.x, f1.z); G.camPitch = -Math.asin(clamp(f1.y, -1, 1)); camDir.copy(f1);
  G.camera.position.copy(cam.position).applyMatrix4(rig.matrixWorld); G.camera.quaternion.copy(q1); G.camera.updateMatrixWorld();
  // aim dot 12 m out along the view
  dot.position.copy(G.camera.position).addScaledVector(f1, 12); dot.quaternion.copy(q1); dot.scale.setScalar(12 * 0.12); dot.visible = !v;
  panelT -= dt; if (panelT <= 0) { panelT = 0.25; drawPanel(); }
}

const txt = id => { const e = $(id); return e ? (e.textContent || '').trim() : ''; };
function drawPanel() {
  const p = G.player, stars = '★'.repeat(G.wanted || 0), money = txt('mtxt'), w = txt('wname'), ammo = txt('ammo'), msg = txt('msg'), hint = txt('hint'), area = txt('area'), spd = txt('speed');
  const hp = Math.round(p.hp), key = [stars, money, w, ammo, msg, hint, area, spd, hp].join('|'); if (key === panelKey) return; panelKey = key;
  const c = pctx, W = 1024, Hh = 400; c.clearRect(0, 0, W, Hh);
  c.fillStyle = 'rgba(8,12,18,0.62)'; c.beginPath(); c.roundRect(4, 4, W - 8, Hh - 8, 28); c.fill();
  c.font = '700 44px system-ui, sans-serif'; c.textBaseline = 'top'; c.fillStyle = '#ffd23a'; c.fillText(stars || '', 30, 24);
  c.textAlign = 'right'; c.fillStyle = '#7dff9a'; c.fillText(money, W - 30, 24); c.textAlign = 'left';
  c.fillStyle = '#333'; c.fillRect(30, 90, 360, 22); c.fillStyle = hp > 30 ? '#4cd06a' : '#e5482e'; c.fillRect(30, 90, 360 * clamp(hp / 100, 0, 1), 22);
  c.font = '600 34px system-ui, sans-serif'; c.fillStyle = '#e8eef5'; c.fillText((w + ' ' + ammo).trim(), 420, 84);
  if (spd) { c.textAlign = 'right'; c.fillText(spd, W - 30, 84); c.textAlign = 'left'; }
  c.font = '700 40px system-ui, sans-serif'; c.fillStyle = '#ffffff'; wrap(c, msg || area, 30, 150, W - 60, 46, 2);
  c.font = '500 32px system-ui, sans-serif'; c.fillStyle = '#ffd23a'; wrap(c, hint, 30, 262, W - 60, 38, 3);
  ptex.needsUpdate = true;
}
function wrap(c, s, x, y, mw, lh, max) {
  if (!s) return; const words = s.split(/\s+/); let line = '', n = 0;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > mw && line) { c.fillText(line, x, y + n * lh); line = w; if (++n >= max) return; } else line = t; }
  if (line && n < max) c.fillText(line, x, y + n * lh);
}
// debugging without a headset: the rig and the panel on screen, the head looking straight ahead (G.vrTest(true) in the console)
export function vrTest(on) {
  build(); G.vr = !!on; G.vrCam = on ? cam : null;
  if (on) { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); G.vrYaw = G.camYaw; G.scene.add(rig); G.scene.add(dot); } else leave();
}
G.vrTest = vrTest;
