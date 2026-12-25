// Grafiken: ljus, himmel, material, tumfigurer, partiklar och glöd.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { LINUX } from './input.js';
export { THREE };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2, ease = (dt, k) => 1 - Math.exp(-dt * k);
export const COL = ['#ff4d55', '#2b9dff'], COLG = ['#ff7a5c', '#5cc8ff'], NAME = ['Röd', 'Blå'];
const col = c => new THREE.Color(c);

let ren, comp, bloom, rpass, W = 1, H = 1, q = 1, qT = 0, qN = 0; export const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1.6, .1, 400);
export const G = { root: new THREE.Group(), shake: 0, base: V(), look: V(), fov: 42, top: null, roll: 0, rollT: 0, seat: 'sam' };
export function initGfx(cv) {
  ren = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' }); ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1; ren.info.autoReset = false;
  comp = new EffectComposer(ren, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: LINUX ? 2 : 4 })); rpass = new RenderPass(scene, cam); comp.addPass(rpass); bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .5, .45, 1.08); comp.addPass(bloom); comp.addPass(new OutputPass());
  scene.add(G.root); makeFx(); size(); addEventListener('resize', size);
}
function size() { W = innerWidth; H = innerHeight; ren.setPixelRatio(Math.min(devicePixelRatio, 1.5) * q); ren.setSize(W, H, false); comp.setPixelRatio(ren.getPixelRatio()); comp.setSize(W, H); bloom.setSize(W * ren.getPixelRatio() / 2, H * ren.getPixelRatio() / 2); cam.aspect = W / H; }
// håll bra flyt: sänk upplösningen lite om det går segt
function quality(ms) { if (ms > 90) return; qT += ms; if (++qN < 100) return; const m = qT / qN; qT = qN = 0; if (m > 20 && q > .6) { q -= .13; size(); } }
// rakt ovanifrån: brädet får alltid plats, även när skärmen vänds mot en spelare
export function topView(X, Z) { G.top = { X, Z }; G.roll = G.rollT = 0; G.fov = 14; G.base.set(0, 50, 0); G.look.set(0, 0, 0); }
function fitTop(dt, s, t) {
  G.roll += clamp(lerp(G.roll, G.rollT, ease(dt, 7)) - G.roll, -9 * dt, 9 * dt); if (Math.abs(G.roll - G.rollT) < .002) G.roll = G.rollT; const r = G.roll, c = Math.abs(Math.cos(r)), n = Math.abs(Math.sin(r)), { X, Z } = G.top, e = parseFloat(getComputedStyle(document.documentElement).fontSize), side = G.seat === 'kort' ? 5.7 * e : .9 * e, up = G.seat === 'lang' ? 5.7 * e : G.seat === 'kort' ? .8 * e : 6 * e, dn = G.seat === 'lang' ? 5.7 * e : .8 * e;
  const k = Math.min((W - side * 2) / 2 / (X * c + Z * n), (H - up - dn) / 2 / (X * n + Z * c)), D = H / 2 / k / Math.tan(Math.PI * 7 / 180), oy = (up - dn) / 2 / k, ux = Math.sin(r), uz = -Math.cos(r), sx = Math.sin(t * 61) * s * .28, sz = Math.sin(t * 73) * s * .28;
  cam.fov = 14; cam.near = 4; cam.updateProjectionMatrix(); cam.up.set(ux, 0, uz); cam.position.set(ux * oy + sx, D, uz * oy + sz); cam.lookAt(ux * oy + sx, 0, uz * oy + sz);
}
export function view(p, l, fov = 42) { G.top = null; G.roll = G.rollT = 0; cam.up.set(0, 1, 0); cam.near = .1; G.base.copy(p); G.look.copy(l); G.fov = fov; cam.position.copy(p); }
const tmp = V(); let stat = [0, 0];
export function render(dt, ms) {
  quality(ms); G.shake = Math.max(0, G.shake - dt * 2.2); const s = G.shake * G.shake, t = performance.now() / 1000;
  if (G.top) fitTop(dt, s, t); else {
  const a = 1.6, f = G.fov * Math.PI / 180; cam.fov = (cam.aspect >= a ? f : 2 * Math.atan(Math.tan(f / 2) * a / cam.aspect)) * 180 / Math.PI; cam.updateProjectionMatrix();
  cam.position.copy(G.base).add(tmp.set(Math.sin(t * 61) * s * .5 + Math.sin(t * .5) * .06, Math.sin(t * 73) * s * .5 + Math.sin(t * .7) * .05, 0)); cam.lookAt(G.look); if (s) cam.rotateZ(Math.sin(t * 57) * s * .025); }
  stepFx(dt); ren.info.reset(); comp.render(dt); stat = [ren.info.render.calls, ren.info.render.triangles];
}
export const info = () => ({ calls: stat[0], tris: stat[1], q, pr: ren.getPixelRatio() });
export function toScreen(v) { tmp.copy(v).project(cam); return [(tmp.x + 1) / 2 * W, (1 - tmp.y) / 2 * H]; }

// ---------- scen ----------
const SKY = { vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
  fragmentShader: `varying vec3 d;uniform vec3 a,b,c;uniform float s,t,au,su;uniform vec3 sd,sc;
  float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
  void main(){vec3 n=normalize(d);float y=n.y;vec3 k=mix(b,a,smoothstep(0.,.62,y));k=mix(k,c,smoothstep(0.02,-.45,y));
  if(s>0.){vec3 g=n*110.,i=floor(g);float r=h(i);if(r>.982){float q=length(fract(g)-.5);k+=s*smoothstep(.34,.0,q)*(.55+.45*sin(t*2.+r*900.))*vec3(1.,.95,.9)*1.5;}}
  if(au>0.){float x=n.x*3.+sin(n.x*4.+t*.25)*.6,w=sin(x*3.+t*.4)*.09+.36;float m=smoothstep(w-.03,w+.03,y)*smoothstep(w+.42,w,y);k+=au*m*(.55+.45*sin(x*16.+t))*mix(vec3(.05,.9,.5),vec3(.5,.2,.9),smoothstep(w,w+.35,y));}
  if(su>0.){float m=max(0.,dot(n,normalize(sd)));k+=sc*(pow(m,900.)*4.+pow(m,30.)*.2+pow(m,6.)*.05)*su;}
  gl_FragColor=vec4(k,1.);}` };
let skyM = null, env = null, sun = null, owned = [];
export function stage(o) {
  clear(); const T = { top: '#3d7bd9', mid: '#bfe4ff', bot: '#e8f4ff', stars: 0, aurora: 0, sun: 0, sunDir: [4, 6, -10], sunCol: '#fff0c8', key: '#fff3e0', keyI: 2.6, keyPos: [6, 14, 8], hemi: .55, area: 12, envI: .75, bloom: .5, ...o }; T.keyI *= .82; T.hemi *= .62; T.envI *= .7; T.bloom *= .7;
  skyM = new THREE.ShaderMaterial({ ...SKY, side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { a: { value: col(T.top) }, b: { value: col(T.mid) }, c: { value: col(T.bot) }, s: { value: T.stars }, t: { value: 0 }, au: { value: T.aurora }, su: { value: T.sun }, sd: { value: V(...T.sunDir) }, sc: { value: col(T.sunCol) } } });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), skyM); dome.frustumCulled = false; dome.renderOrder = -10; G.root.add(dome); dome.onBeforeRender = () => { skyM.uniforms.t.value = performance.now() / 1000; };
  // spegelljus i samma färger som himlen
  const es = new THREE.Scene(), ed = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: skyM.uniforms, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 d;uniform vec3 a,b,c;void main(){float y=normalize(d).y;gl_FragColor=vec4(mix(mix(b,a,smoothstep(0.,.7,y)),c,smoothstep(0.,-.5,y))*.9,1.);}' })); es.add(ed);
  const box = (x, y, z, sx, sy, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({ color: col(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
  box(3, 9, 5, 7, 4, T.key, 9); box(-10, 4, 3, 2.5, 7, '#ffffff', 4); box(10, 3, -4, 2, 6, T.rim || '#bcd8ff', 5);
  const pm = new THREE.PMREMGenerator(ren); env = pm.fromScene(es, .03); pm.dispose(); scene.environment = env.texture; scene.environmentIntensity = T.envI; es.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
  sun = new THREE.DirectionalLight(T.key, T.keyI); sun.position.set(...T.keyPos); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -T.area; c.right = c.top = T.area; c.near = 1; c.far = 60; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; sun.shadow.radius = 5; G.root.add(sun, sun.target);
  G.root.add(new THREE.HemisphereLight(T.mid, T.bot, T.hemi)); scene.fog = T.fog ? new THREE.Fog(T.fog[0], T.fog[1], T.fog[2]) : null; bloom.strength = T.bloom; bloom.enabled = T.bloom > 0; G.shake = 0; G.stage = T; return sun;
}
export function clear() {
  const gs = new Set(), ms = new Set(); G.root.traverse(o => { if (o.geometry && !o.geometry.userData.keep) gs.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (!m.userData.keep) ms.add(m); }); if (o.isInstancedMesh) o.dispose(); if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose(); });
  gs.forEach(g => g.dispose()); ms.forEach(m => { for (const k of ['map', 'emissiveMap', 'alphaMap', 'bumpMap']) if (m[k] && !m[k].userData.keep) m[k].dispose(); m.dispose(); }); G.root.clear(); if (env) { env.dispose(); env = null; } wipeFx();
}
// ---------- material och former ----------
export const mat = (c, o = {}) => { const { e, ei = 1, r = .5, m = 0, cc, ...x } = o, p = { color: c, roughness: r, metalness: m, ...x }; if (e) { p.emissive = col(e); p.emissiveIntensity = ei; } return cc ? new THREE.MeshPhysicalMaterial({ ...p, clearcoat: cc, clearcoatRoughness: .12 }) : new THREE.MeshStandardMaterial(p); };
export const glow = (c, i = 2, o = {}) => new THREE.MeshBasicMaterial({ color: col(c).multiplyScalar(i), ...o });
export const mesh = (g, m, p = [0, 0, 0], o = {}) => { const x = new THREE.Mesh(g, m); x.position.set(...p); x.castShadow = o.cast !== false; x.receiveShadow = o.recv !== false; if (o.rot) x.rotation.set(...o.rot); if (o.sc) Array.isArray(o.sc) ? x.scale.set(...o.sc) : x.scale.setScalar(o.sc); (o.to || G.root).add(x); return x; };
export const group = (p = [0, 0, 0], to = G.root) => { const g = new THREE.Group(); g.position.set(...p); to.add(g); return g; };
export const rbox = (w, h, d, r = .1, s = 4) => new RoundedBoxGeometry(w, h, d, s, r), ball = (r, a = 32, b = 20) => new THREE.SphereGeometry(r, a, b), cyl = (a, b, h, n = 40) => new THREE.CylinderGeometry(a, b, h, n), torus = (r, t, n = 48, a = TAU) => new THREE.TorusGeometry(r, t, 14, n, a), lathe = (p, n = 40, sm) => { let v = p.map(a => new THREE.Vector2(...a)); if (sm) { v = new THREE.SplineCurve(v).getPoints(sm); v.forEach(a => a.x = Math.max(0, a.x)); } return new THREE.LatheGeometry(v, n); };
export function inst(g, m, n, o = {}) { const x = new THREE.InstancedMesh(g, m, n); x.castShadow = o.cast !== false; x.receiveShadow = o.recv !== false; x.frustumCulled = false; (o.to || G.root).add(x); return x; }
const O = new THREE.Object3D(); export function put(im, i, x, y, z, s = 1, rx = 0, ry = 0, rz = 0) { O.position.set(x, y, z); Array.isArray(s) ? O.scale.set(...s) : O.scale.setScalar(s); O.rotation.set(rx, ry, rz); O.updateMatrix(); im.setMatrixAt(i, O.matrix); im.instanceMatrix.needsUpdate = true; }
export function tex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; }
let gt = null; export function halo(c, s, i = 1, to = G.root) { if (!gt) { gt = tex(128, 128, (x, w) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.45)'); g.addColorStop(.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); }); gt.userData.keep = true; } const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: col(c).multiplyScalar(i), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); p.scale.setScalar(s); to.add(p); return p; }
export const wood = (a = '#c98b52', b = '#a86a37', rep) => tex(512, 512, (x, w, h) => { x.fillStyle = a; x.fillRect(0, 0, w, h); for (let i = 0; i < 150; i++) { x.strokeStyle = b; x.globalAlpha = rnd(.05, .3); x.lineWidth = rnd(1, 4); const y = rnd(h), k = rnd(3, 13), o = rnd(6); x.beginPath(); for (let j = 0; j <= w; j += 16) x.lineTo(j, y + Math.sin(j / w * TAU + o) * k); x.stroke(); } }, rep);

// ---------- tumfigurerna ----------
export function hero(i, to = G.root, o = {}) {
  const g = group([0, 0, 0], to), b = group([0, 0, 0], g), c = o.color || COL[i], skin = mat(c, { r: .38, cc: .7 }), dark = mat('#22222c', { r: .35, cc: .5 }), white = mat('#ffffff', { r: .18, cc: 1 }), band = mat(i ? '#fff4d6' : '#fff4d6', { r: .7 });
  const prof = [[0, 0], [.34, .02], [.52, .12], [.6, .3], [.61, .5], [.57, .78], [.545, 1], [.56, 1.2], [.56, 1.38], [.5, 1.58], [.38, 1.73], [.2, 1.82], [0, 1.85]], cv = new THREE.SplineCurve(prof.map(p => new THREE.Vector2(...p))).getPoints(40); cv[0].x = 0; cv[40].x = 0; cv.forEach(p => p.x = Math.max(0, p.x));
  mesh(new THREE.LatheGeometry(cv, 40), skin, [0, .1, 0], { to: b });
  mesh(ball(.34), mat(i ? '#bfe3ff' : '#ffd0c9', { r: .15, cc: 1 }), [0, 1.52, -.31], { to: b, sc: [1, 1.15, .72], rot: [.25, 0, 0] }); // nageln
  const h = mesh(torus(.555, .075), band, [0, 1.47, 0], { to: b, rot: [Math.PI / 2 - .04, 0, 0], sc: [1, 1, 1.5] }), tails = [-1, 1].map(s => { const t = group([s * .06, 1.47, -.58], b); mesh(rbox(.14, .5, .04, .02), band, [0, -.24, 0], { to: t }); t.rotation.set(.7, 0, s * .35); return t; }); mesh(ball(.1), band, [0, 1.47, -.6], { to: b });
  const eyes = [-1, 1].map(s => { const e = group([s * .205, 1.17, .46], b); e.rotation.y = s * .36; mesh(ball(.155), white, [0, 0, 0], { to: e, sc: [1, 1.22, .55] }); const p = group([0, 0, .055], e); mesh(ball(.088), dark, [0, 0, 0], { to: p, sc: [1, 1.18, .5] }); mesh(ball(.028), glow('#fff', 1.1), [.03, .045, .042], { to: p, cast: false }); e.p = p; const br = mesh(rbox(.24, .055, .06, .025), dark, [0, .245, .06], { to: e, rot: [0, 0, s * (o.brow ?? .22)] }); e.br = br; return e; });
  [-1, 1].forEach(s => mesh(ball(.085), mat(i ? '#7a8cff' : '#ff9a7a', { r: .8 }), [s * .39, .96, .385], { to: b, sc: [1, .65, .4], rot: [0, s * .75, 0], cast: false }));
  const mouth = mesh(torus(.12, .028, 20, Math.PI), dark, [0, .97, .565], { to: b, rot: [0, 0, Math.PI], cast: false });
  const hands = [-1, 1].map(s => mesh(ball(.17), skin, [s * .78, .72, .1], { to: b })), feet = [-1, 1].map(s => mesh(ball(.21), dark, [s * .27, .11, .1], { to: g, sc: [.95, .6, 1.35] }));
  const u = { t: rnd(9), sq: 0, sqv: 0, run: 0, mood: 0, bl: rnd(2, 4), lx: 0, ly: 0 };
  Object.assign(g, { b, eyes, hands, feet, mouth, skin, u, hop: v => { u.sqv += v; },
    anim(dt, a = {}) { u.t += dt; const run = a.run || 0; u.run += dt * (4 + run * 12) * (run > .05 ? 1 : 0); u.sqv += (-u.sq * 160 - u.sqv * 9) * dt; u.sq += u.sqv * dt; const s = clamp(u.sq, -.4, .4) + Math.sin(u.t * 3) * .014 + (a.dance ? Math.abs(Math.sin(a.dance)) * .12 - .06 : 0); b.scale.set(1 - s * .5, 1 + s, 1 - s * .5);
      const k = Math.sin(u.run), r = Math.min(1, run * 1.4); feet[0].position.set(-.27, .11 + Math.max(0, k) * .22 * r, .1 + Math.cos(u.run) * .26 * r); feet[1].position.set(.27, .11 + Math.max(0, -k) * .22 * r, .1 - Math.cos(u.run) * .26 * r); b.position.y = Math.abs(k) * .07 * r + (a.dance ? Math.abs(Math.sin(a.dance)) * .16 : 0); b.rotation.x = r * .14 + (a.lean || 0); b.rotation.z = (a.tilt || 0) + (a.dance ? Math.sin(a.dance) * .13 : 0);
      const cheer = a.cheer || 0; hands.forEach((h, j) => { const S = j ? 1 : -1; if (a.hands) h.position.lerp(tmp.set(...a.hands[j]), ease(dt, 18)); else h.position.set(S * (.78 - cheer * .06), .72 + Math.sin(u.t * 3 + j) * .03 + cheer * (.95 + Math.sin(u.t * 13 + j * 2) * .14) + (a.dance ? Math.max(0, Math.sin(a.dance + j * Math.PI)) * .8 : 0), .1 + Math.cos(u.run) * .3 * r * -S); });
      u.bl -= dt; if (u.bl < -.12) u.bl = rnd(1.5, 4.5); const sad = a.sad ? 1 : 0; u.lx = lerp(u.lx, a.lx || 0, ease(dt, 10)); u.ly = lerp(u.ly, a.ly || 0, ease(dt, 10)); eyes.forEach((e, j) => { e.scale.y = u.bl < 0 ? .1 : 1; e.p.position.set(u.lx * .055, u.ly * .07, .055); e.br.rotation.z = (j ? 1 : -1) * (sad ? -.3 : .22) * (cheer ? -.6 : 1); }); mouth.rotation.z = sad ? 0 : Math.PI; mouth.position.y = sad ? .87 : .97; mouth.scale.setScalar(1 + cheer * .35); tails.forEach((t, j) => { t.rotation.x = .7 + r * .6 + Math.sin(u.t * 5 + j) * .12; }); } });
  g.anim(0); return g;
}

// ---------- partiklar, ringar, siffror ----------
const N = 700, pt = []; let pim, pi = 0, rings = [], pops = []; const fx = new THREE.Group();
function makeFx() {
  scene.add(fx); pim = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#fff' }), N); pim.frustumCulled = false; pim.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); fx.add(pim); for (let i = 0; i < N; i++) { pt.push({ l: 0, p: V(), v: V() }); put(pim, i, 0, -999, 0, 0); }
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 56), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; m.l = 0; fx.add(m); rings.push(m); }
  for (let i = 0; i < 16; i++) { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false })); s.visible = false; s.l = 0; s.c = c; s.renderOrder = 20; fx.add(s); pops.push(s); }
}
const cc = new THREE.Color(), O2 = new THREE.Object3D();
export function burst(p, c, o = {}) { const { n = 16, spd = 5, size = .1, life = .7, up = 2, g = 9, glow: gl = 1, spread = 0, flat = 0, dir } = o; for (let i = 0; i < n; i++) { const q = pt[pi]; pim.setColorAt(pi, cc.set(Array.isArray(c) ? c[Math.floor(rnd(c.length))] : c).multiplyScalar(gl)); pi = (pi + 1) % N; q.l = q.L = life * rnd(.6, 1.3); q.s = size * rnd(.5, 1.3); q.g = g; q.flat = flat; q.r = rnd(9); q.p.copy(p); if (spread) q.p.add(tmp.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(spread)); q.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(spd * rnd(.35, 1)); q.v.y += up; if (dir) q.v.add(dir); } pim.instanceColor.needsUpdate = true; }
export const confetti = (p, n = 60) => burst(p, ['#ff4d55', '#2b9dff', '#ffd23f', '#5ee37d', '#c77dff', '#ff9f43'], { n, spd: 7, up: 8, size: .13, life: 2.4, g: 7, flat: 1, spread: .6 });
export function ring(p, c, r = 2, o = {}) { const m = rings.find(x => x.l <= 0) || rings[0]; m.l = m.L = o.life || .45; m.r = r; m.material.color.set(c).multiplyScalar(o.i || 1.6); m.position.copy(p); m.visible = true; if (o.face) m.quaternion.copy(cam.quaternion); else m.rotation.set(-Math.PI / 2, 0, 0); m.scale.setScalar(.01); }
export function pop(p, text, c = '#fff', s = 1.6, rot = 0) { const m = pops.find(x => x.l <= 0) || pops[0], x = m.c.getContext('2d'); x.clearRect(0, 0, 256, 128); x.font = '900 84px ui-rounded,"SF Pro Rounded","Nunito","Noto Sans",system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const w = x.measureText(text).width, k = Math.min(1, 225 / w); x.save(); x.translate(128, 66); x.scale(k, k); x.lineJoin = 'round'; x.lineWidth = 18; x.strokeStyle = 'rgba(16,14,34,.92)'; x.strokeText(text, 0, 0); x.fillStyle = c; x.fillText(text, 0, 0); x.restore(); m.material.map.needsUpdate = true; m.l = m.L = .95; m.position.copy(p); m.y0 = p.y; m.sz = s; m.material.rotation = rot; m.visible = true; m.own = null; return m; }
function stepFx(dt) {
  for (let i = 0; i < N; i++) { const q = pt[i]; if (q.l <= 0) continue; q.l -= dt; if (q.l <= 0) { put(pim, i, 0, -999, 0, 0); continue; } q.v.y -= q.g * dt; if (q.flat) { q.v.multiplyScalar(1 - 1.6 * dt); } q.p.addScaledVector(q.v, dt); const s = q.s * Math.min(1, q.l / q.L * 1.8); O2.position.copy(q.p); if (q.flat) { O2.rotation.set(q.r + q.l * 7, q.r * 2 + q.l * 5, 0); O2.scale.set(s, s * .7, s * .12); } else { O2.rotation.set(0, 0, 0); O2.scale.setScalar(s); } O2.updateMatrix(); pim.setMatrixAt(i, O2.matrix); pim.instanceMatrix.needsUpdate = true; }
  for (const m of rings) if (m.l > 0) { m.l -= dt; const k = 1 - m.l / m.L; m.scale.setScalar(m.r * (1 - (1 - k) ** 3)); m.material.opacity = 1 - k; if (m.l <= 0) m.visible = false; }
  for (const m of pops) if (m.l > 0) { m.l -= dt; const k = 1 - m.l / m.L, z = k < .18 ? 1.25 * k / .18 : k < .3 ? 1.25 - (k - .18) * 2 : 1; m.position.y = m.y0 + k * 1.3; m.scale.set(m.sz * 2 * z, m.sz * z, 1); m.material.opacity = Math.min(1, (1 - k) * 3); if (m.l <= 0) m.visible = false; }
}
function wipeFx() { for (let i = 0; i < pt.length; i++) if (pt[i].l > 0) { pt[i].l = 0; put(pim, i, 0, -999, 0, 0); } for (const m of [...rings, ...pops]) { m.l = 0; m.visible = false; } }
// ljusspår som följer en punkt
export class Ribbon {
  constructor(n, w, c, o = {}) { this.n = n; this.w = w; this.pts = []; const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); const ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix); this.c = col(c).multiplyScalar(o.i || 1.5); this.m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); this.m.frustumCulled = false; this.m.renderOrder = 5; G.root.add(this.m); this.flat = o.flat; }
  push(p) { this.pts.unshift(p.clone()); if (this.pts.length > this.n) this.pts.pop(); } drop(k = 1) { while (k-- > 0) this.pts.pop(); } clear() { this.pts = []; }
  draw() { const P = this.pts, a = this.g.attributes.position, c = this.g.attributes.color, d = V(), s = V(), z = this.flat ? V(0, 1, 0) : cam.getWorldDirection(V()); for (let i = 0; i < this.n; i++) { const p = P[Math.min(i, P.length - 1)] || G.look, r = P[Math.min(i + 1, P.length - 1)] || p, l = P[Math.max(0, Math.min(i - 1, P.length - 1))] || p; d.subVectors(l, r); s.crossVectors(d, z); if (s.lengthSq() < 1e-9) s.set(0, 0, 0); else s.normalize(); const k = P.length < 2 ? 0 : Math.max(0, 1 - i / (P.length - 1)), w = this.w * k; a.setXYZ(i * 2, p.x + s.x * w, p.y + s.y * w, p.z + s.z * w); a.setXYZ(i * 2 + 1, p.x - s.x * w, p.y - s.y * w, p.z - s.z * w); for (let j = 0; j < 2; j++) c.setXYZ(i * 2 + j, this.c.r * k, this.c.g * k, this.c.b * k); } a.needsUpdate = c.needsUpdate = true; }
}
