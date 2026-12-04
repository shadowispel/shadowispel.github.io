// A car's style (paint, finish, rims, racing stripes, window tint, underglow neon, number plate) on a vehicle in the world.
// The customizer UI is js/carstyle.js; this part has no UI so vehicles.js, economy.js, online.js and admin.js can use it.
// Style: { p: paint, f: finish 0 standard 1 blank 2 matt 3 metallic, r: rim colour (-1 = as made), s: stripe colour (-1 = as made),
// t: window tint 0..3, n: neon colour (-1 = none), l: plate text ('' = the plain plate) }.
// Paint / rims / stripes / finish live in the shared vehicle materials (js/assets.js vehMat, cached per look); the neon is one
// additive quad under the car and a plate is a small canvas texture, both only on styled cars.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { info, vehMat, tintMat, styleInfo } from './assets.js';

export const STYLE_KINDS = ['car', 'bike', 'quad'];
export const canStyle = v => !!v && !v.destroyed && STYLE_KINDS.includes(v.kind) && !v.cop && v.type !== 'police' && v.type !== 'swat';
const int = (x, lo, hi, d) => Number.isInteger(x) && x >= lo && x <= hi ? x : d;
// number plate text: A–Z, 0–9, ÅÄÖ, space and -, at most 7 characters
export const cleanPlate = s => String(s || '').normalize('NFC').toUpperCase().replace(/[^A-Z0-9ÅÄÖ \-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 7).trim();
export function cleanStyle(o, paint = 0xb3202a) {
  if (!o || typeof o !== 'object') return null;
  return { p: int(o.p, 0, 0xffffff, paint), f: int(o.f, 0, 3, 0), r: int(o.r, -1, 0xffffff, -1), s: int(o.s, -1, 0xffffff, -1), t: int(o.t, 0, 3, 0), n: int(o.n, -1, 0xffffff, -1), l: cleanPlate(o.l) };
}
export const plainStyle = p => ({ p, f: 0, r: -1, s: -1, t: 0, n: -1, l: '' });
export const sameStyle = (a, b) => !!a && !!b && a.p === b.p && a.f === b.f && a.r === b.r && a.s === b.s && a.t === b.t && a.n === b.n && a.l === b.l;
const isPlain = st => !st || (!st.f && st.r < 0 && st.s < 0 && !st.t && st.n < 0 && !st.l);

// ---------- shared bits: neon glow texture / materials, plate textures ----------
let neonTex = null, neonGeo = null, plateGeo = null;
const neonMats = new Map(), plateTex = new Map();
export const neonK = { value: 0.3 };   // brightness: dim by day, full at night (set every frame)
function neonTexture() {
  if (neonTex) return neonTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), d = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {   // a soft rounded rectangle: bright under the car, fading out past its edges
    const u = Math.max(0, Math.abs(x - 31.5) / 32 - 0.42) / 0.58, w = Math.max(0, Math.abs(y - 63.5) / 64 - 0.62) / 0.38, r = Math.min(1, Math.hypot(u, w)), a = Math.pow(1 - r, 1.7);
    const i = (y * 64 + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(d, 0, 0); neonTex = new THREE.CanvasTexture(c); return neonTex;
}
export function neonMaterial(color, own = false) {
  let m = own ? null : neonMats.get(color); if (m) return m;
  m = new THREE.MeshBasicMaterial({ map: neonTexture(), color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: true });
  m.onBeforeCompile = sh => { sh.uniforms.neonK = own ? m.userData.k : neonK; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float neonK;').replace('#include <opaque_fragment>', 'diffuseColor.a *= neonK;\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'neon'; m.userData.k = { value: 1 };
  if (!own) { if (neonMats.size >= 32) neonMats.delete(neonMats.keys().next().value); neonMats.set(color, m); }
  return m;
}
export function neonMesh(model, mat) {
  if (!neonGeo) neonGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const inf = info[model], me = new THREE.Mesh(neonGeo, mat), w = inf.size.x, l = inf.size.z;
  me.scale.set(w + (w < 1.2 ? 1.2 : 2.2), 1, l + 1.8); me.position.set((inf.min.x + inf.max.x) / 2, 0.06, (inf.min.z + inf.max.z) / 2);
  me.renderOrder = 2; me.castShadow = false; me.frustumCulled = true; me.userData.deco = true; me.name = 'neon'; return me;
}
// a Swedish-looking plate: blue strip with S on the left, black text on white
export function drawPlate(c, text) {
  const g = c.getContext('2d'), W = c.width, H = c.height;
  g.fillStyle = '#16181c'; g.fillRect(0, 0, W, H); g.fillStyle = '#f1f1ea'; g.fillRect(3, 3, W - 6, H - 6);
  g.fillStyle = '#1f4fbf'; g.fillRect(3, 3, 26, H - 6); g.fillStyle = '#ffd23a'; g.font = '700 9px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('★', 16, 17);
  g.fillStyle = '#fff'; g.font = '800 15px system-ui, sans-serif'; g.fillText('S', 16, H - 12);
  let fs = 46; g.font = `800 ${fs}px system-ui, sans-serif`; while (g.measureText(text).width > W - 46 && fs > 20) { fs -= 2; g.font = `800 ${fs}px system-ui, sans-serif`; }
  g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 29 + (W - 32) / 2, H / 2 + 2);
}
export function plateTexture(text, own = null) {
  let t = own ? null : plateTex.get(text); if (t) return t;
  const c = own ? own.image : document.createElement('canvas'); c.width = 256; c.height = 56; drawPlate(c, text);
  if (own) { own.needsUpdate = true; return own; }
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  if (plateTex.size >= 48) { for (const [k, o] of plateTex) { if (![...styled].some(v => v.style && v.style.l === k)) { plateTex.delete(k); o.userData.mat.dispose(); o.dispose(); break; } } }
  plateTex.set(text, t); return t;
}
export function plateMeshes(model, mat) {
  if (!plateGeo) plateGeo = new THREE.PlaneGeometry(1, 1);
  return (styleInfo[model] ? styleInfo[model].plates : []).map(q => {
    const me = new THREE.Mesh(plateGeo, mat); me.scale.set(q.w * 0.98, q.h * 0.96, 1); me.position.set(q.x, q.y, q.z); if (q.s < 0) me.rotation.y = Math.PI;
    me.userData.deco = true; me.userData.side = q.s; me.name = 'plate_text'; return me;
  });
}

// ---------- on a vehicle ----------
const styled = new Set();
export const styledSet = styled;
// what this vehicle's model lets you change
export function optionsOf(v) {
  const si = styleInfo[v.spec.model] || {}; return { rim: !!si.rim, stripe: !!si.stripe, tint: !!si.glass && v.kind === 'car', neon: true, plate: !!(si.plates && si.plates.length) };
}
export function applyLook(v, st) {
  st = cleanStyle(st, v.color); if (!st || !v.group) return;
  const o = optionsOf(v); if (!o.rim) st.r = -1; if (!o.stripe) st.s = -1; if (!o.tint) st.t = 0; if (!o.plate) st.l = '';
  if (v.color0 === undefined) v.color0 = v.color;   // the colour it came with (Återställ)
  v.style = st; v.color = st.p; v._mpPaint = 0; if (v.destroyed) return;   // (a wreck stays burnt; _mpPaint: js/online.js sends the new paint right away)
  const m = vehMat(st.p, !!v.litOn, st), gm = tintMat(st.t);
  v.group.traverse(x => { if (!x.isMesh) return; if (x.material && x.material.name === 'veh' && x.material.userData.paint !== undefined) x.material = m; else if (x.userData.glass) x.material = gm; });
  // neon: one quad under the car (in the wheel group so it stays with the body on the ground)
  if (v.neonM) { v.group.remove(v.neonM); v.neonM = null; }
  if (st.n >= 0) { v.neonM = neonMesh(v.spec.model, neonMaterial(st.n)); v.group.add(v.neonM); }
  for (const me of v.plateM || []) me.parent && me.parent.remove(me); v.plateM = null;
  if (st.l) { v.plateM = plateMeshes(v.spec.model, plateTexture(st.l).userData.mat); for (const me of v.plateM) v.chassis.add(me); }
  if (isPlain(st)) styled.delete(v); else styled.add(v);
}
// back to how the factory made it (keeps the paint)
export function clearLook(v) { applyLook(v, plainStyle(v.color)); v.style = null; styled.delete(v); }
export function reapply(v) { if (v.style) applyLook(v, v.style); }
export function forget(v) { styled.delete(v); }
export function hideDeco(v) { v.group.traverse(o => { if (o.userData.deco) o.visible = false; }); }

// ---------- per frame: neon brightness, plates gone with a smashed bumper ----------
let pruneT = 0;
export function updateLooks(dt) {
  neonK.value = 0.32 + 0.68 * clamp((G.night || 0) * 2, 0, 1);
  pruneT -= dt; const prune = pruneT <= 0; if (prune) pruneT = 5;
  for (const v of styled) {
    if (!v.inScene) { if (prune && !v.mpRemote && !G.vehicles.includes(v)) styled.delete(v); continue; }
    if (v.destroyed) { if (v.neonM && v.neonM.visible) hideDeco(v); continue; }
    if (v.plateM) { const d = v.dmg; for (const me of v.plateM) me.visible = !d || (me.userData.side > 0 ? !d.off.bumperF && d.front < 0.3 : !d.off.bumperR && d.rear < 0.3); }
    if (v.neonM) v.neonM.visible = v.kind === 'car' ? !v.dmg || v.dmg.lostN < 2 : true;
  }
}

// ---------- the player's last design ----------
const LAST = 'frizon_carstyle';
export function loadLast() { try { return cleanStyle(JSON.parse(localStorage.getItem(LAST) || 'null')); } catch (e) { return null; } }
export function saveLast(st) { try { localStorage.setItem(LAST, JSON.stringify(st)); } catch (e) { /* private mode */ } }

// ---------- network form: paint goes as v.c; y = [finish, rim, stripe, tint, neon], l = plate ----------
export const netStyle = st => st ? { y: [st.f, st.r, st.s, st.t, st.n], l: st.l || null } : null;
export function fromNet(c, y, l) { if (!y || y.length !== 5) return null; y = Array.from(y); return cleanStyle({ p: c, f: y[0], r: y[1], s: y[2], t: y[3], n: y[4], l: l || '' }, c); }
G.carLook = { applyLook, clearLook, reapply, styled, optionsOf };   // (tests / console)
