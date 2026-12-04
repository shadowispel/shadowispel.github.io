import { THREE, clamp, lerp, smoothstep, canvasTex, fbm } from './util.js';
import { G } from './state.js';
import { updateWeather } from './weather.js';
import { groundY } from './terrain.js';

// Sky, sun / moon, fog, water and the night glow of the street lamps (sunrise 6, sunset 18; 1 game hour = 50 s). The weather
// (js/weather.js) greys the sky, dims the sun and thickens the fog. Sky colours are picked as they should look on screen (sRGB)
// and stored linear; the sky shader encodes them exactly like three.js encodes the fog colour (no tone mapping on either),
// so the fog always meets the sky at the horizon.
let sky, sun, hemi, water, waterN, glow = null, pools = null, lamps = null, lampT = 0, lampJ = 0;
const S = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const cTop = new THREE.Color(), cHor = new THREE.Color(), horOut = new THREE.Color(0.5, 0.6, 0.7), tmp = new THREE.Color();
const DAY_TOP = S(0.2, 0.44, 0.86), DAY_HOR = S(0.7, 0.82, 0.94);
const DUSK_TOP = S(0.24, 0.29, 0.55), DUSK_HOR = S(0.98, 0.62, 0.38), DUSK_GLOW = S(1.0, 0.42, 0.16);
const BLUE_TOP = S(0.06, 0.1, 0.27), BLUE_HOR = S(0.28, 0.29, 0.47);
const NIGHT_TOP = S(0.01, 0.016, 0.045), NIGHT_HOR = S(0.04, 0.058, 0.11);
const GREY_TOP = S(0.52, 0.55, 0.6), GREY_HOR = S(0.68, 0.7, 0.73), STORM_TOP = S(0.24, 0.26, 0.3), STORM_HOR = S(0.36, 0.38, 0.42), FOG_HOR = S(0.78, 0.79, 0.8), SNOW_HOR = S(0.8, 0.82, 0.86);
const CLOUD_DAY = S(0.97, 0.97, 0.98), CLOUD_DUSK = S(1.0, 0.7, 0.52);
const lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, DAY_L = lum(DAY_HOR);
export const sunDir = new THREE.Vector3(0.4, 0.8, 0.3), moonDir = new THREE.Vector3(0, 1, 0), lightDir = new THREE.Vector3(0, 1, 0);
export const nightMats = [];   // materials whose emissiveIntensity follows night: {m, k}
const UP = new THREE.Vector3(0, 1, 0), lx = new THREE.Vector3(), ly = new THREE.Vector3(), coff = new THREE.Vector2();

export function buildEnv(scene) {
  // tone mapping: ACES (as before); ?tm=agx / neutral to compare
  const tm = new URLSearchParams(location.search).get('tm'); if (tm === 'agx') G.renderer.toneMapping = THREE.AgXToneMapping; else if (tm === 'neutral') G.renderer.toneMapping = THREE.NeutralToneMapping;
  sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, defines: { OCT: G.Q.shadow ? 5 : 4 },
    uniforms: { top: { value: cTop }, hor: { value: cHor }, sdir: { value: sunDir }, mdir: { value: moonDir }, scol: { value: new THREE.Color(1, 0.95, 0.8) }, glowc: { value: new THREE.Color(0, 0, 0) }, ccol: { value: new THREE.Color(1, 1, 1) },
      coff: { value: coff }, cover: { value: 0.1 }, stars: { value: 0 }, moon: { value: 0 }, sunvis: { value: 1 }, flash: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, hor, sdir, mdir, scol, glowc, ccol; uniform vec2 coff; uniform float cover, stars, moon, sunvis, flash, time;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++){ s += vn(p) * a; p = p * 2.03 + 11.3; a *= 0.5; } return s; }
      void main(){ vec3 n = normalize(d); float y = n.y;
        vec3 c = mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.5)); if (y < 0.0) c = hor * (1.0 + y * 0.6);
        float az = max(dot(normalize(n.xz + vec2(1e-4)), normalize(sdir.xz + vec2(1e-4))), 0.0);
        c += glowc * (az * az * az) * pow(1.0 - min(abs(y), 1.0), 5.0);
        float s = max(dot(n, sdir), 0.0), cl = 0.0;
        if (y > 0.0) { vec2 uv = n.xz / (y + 0.12) * 1.1 + coff; float f = fbm(uv);
          cl = smoothstep(0.66 - cover * 0.62, 0.9 - cover * 0.42, f) * smoothstep(0.0, 0.14, y);
          vec3 cc = ccol * (1.06 - smoothstep(0.5, 1.0, f) * (0.25 + 0.3 * cover)) + scol * pow(s, 5.0) * 0.35 * sunvis;
          c = mix(c, cc, cl); }
        float vis = 1.0 - cl;
        float dsc = smoothstep(0.99955, 0.99978, s); c += sunvis * vis * scol * (dsc * 1.25 + pow(s, 64.0) * 0.5 + pow(s, 6.0) * 0.1);
        float m = dot(n, mdir); c += vec3(0.8, 0.84, 0.95) * moon * vis * (smoothstep(0.99935, 0.9996, m) * 1.4 + pow(max(m, 0.0), 220.0) * 0.12);
        vec2 g = floor(n.xz / max(y + 0.2, 0.2) * 120.0); float h = hash(g);
        c += vec3(step(0.9975, h) * stars * vis * (1.0 - cover) * smoothstep(0.02, 0.3, y) * (0.65 + 0.35 * sin(time * 3.0 + h * 900.0)));
        c += vec3(0.5, 0.55, 0.7) * flash * (0.35 + 0.65 * cl);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  hemi = new THREE.HemisphereLight(0xcfe4ff, 0x6b6250, 1.0); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff2dd, 2.6); scene.add(sun); scene.add(sun.target);
  const Q = G.Q;
  if (Q.shadow) {
    sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    const c = sun.shadow.camera, r = 70; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 10; c.far = 500;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  }
  scene.fog = new THREE.Fog(0xaaccee, Q.far * 0.4, Q.far);

  waterN = canvasTex(128, 128, (g, w, h) => {
    const im = g.createImageData(w, h), k = Math.PI * 2 / w;   // periodic sum of sines => tileable
    const F = (x, y) => (Math.sin(k * (3 * x + 2 * y)) + Math.sin(k * (5 * x - 4 * y) + 1) * 0.7 + Math.sin(k * (-7 * x + 9 * y) + 2) * 0.45 + Math.sin(k * (13 * x + 11 * y) + 4) * 0.25) * 0.12;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (F((x + 1) % w, y) - F((x + w - 1) % w, y)) * 6, dy = (F(x, (y + 1) % h) - F(x, (y + h - 1) % h)) * 6, o = (y * w + x) * 4;
      im.data[o] = 128 + clamp(dx, -1, 1) * 127; im.data[o + 1] = 128 + clamp(dy, -1, 1) * 127; im.data[o + 2] = 255; im.data[o + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }, { data: true });
  waterN.repeat.set(500, 500);
  water = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), new THREE.MeshStandardMaterial({ color: 0x1a6d9c, roughness: 0.18, metalness: 0.35, normalMap: waterN, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.86 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0; water.renderOrder = 1; scene.add(water);
  // the water reflects the sky it is under (Fresnel: more at a low angle) and glints in the sun / moon
  const wu = { wTop: { value: cTop }, wHor: { value: cHor }, wSun: { value: lightDir }, wScol: { value: new THREE.Color() } }; water.userData.wu = wu;
  water.material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, wu);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 wTop, wHor, wSun, wScol;')
      .replace('#include <opaque_fragment>', `{ vec3 vd = normalize(vViewPosition); vec3 r = inverseTransformDirection(reflect(-vd, normal), viewMatrix);
        float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(vd, normal), 0.0, 1.0), 5.0); vec3 sk = mix(wHor, wTop, pow(clamp(r.y, 0.0, 1.0), 0.5));
        outgoingLight = mix(outgoingLight, sk, clamp(fr, 0.0, 1.0) * 0.75) + wScol * pow(max(dot(r, wSun), 0.0), 350.0); }
        #include <opaque_fragment>`);
  };
}

// ---------- street lamps at night: a soft glow on every lamp head (one draw call of points, also far away)
// and a pool of light on the ground under the nearest ones (one instanced draw call) - no real lights ----------
const LU = { uK: { value: 0 }, uScale: { value: 600 }, uSize: { value: 2.4 }, uFar: { value: 2000 } };
const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), PQ = new THREE.Quaternion(), PS = new THREE.Vector3();
function collectLamps(scene) {
  lamps = [];
  scene.traverse(o => {
    if (!o.isInstancedMesh || !o.material || o.material.name !== 'lamp') return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox;
    o.userData.lampC = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y - 0.12, (b.min.z + b.max.z) / 2);
    for (let i = 0; i < o.count; i++) lamps.push([o, i, 0]);
  });
  if (!lamps.length) return;
  const pos = new Float32Array(lamps.length * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  glow = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: LU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `uniform float uK, uScale, uSize, uFar; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
        vA = uK * (1.0 - smoothstep(uFar * 0.55, uFar, d)); gl_PointSize = vA < 0.01 ? 0.0 : clamp(uScale * uSize / max(d, 1.0), 2.0, 140.0); }`,
    fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float a = 1.0 - d; a = a * a * 0.6 + pow(a, 8.0) * 0.8; gl_FragColor = vec4(vec3(1.0, 0.8, 0.55), a * vA); }' }));
  glow.frustumCulled = false; glow.renderOrder = 4; scene.add(glow);
  for (let j = 0; j < lamps.length; j++) refreshLamp(j, true);
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 40);
  pools.frustumCulled = false; pools.count = 0; pools.renderOrder = 2; scene.add(pools);
}
// where lamp j glows (a knocked-down lamp has a zero matrix: hidden); its ground height is found once
function refreshLamp(j, first) {
  const L = lamps[j], o = L[0], e = M4.elements, arr = glow.geometry.attributes.position.array; o.getMatrixAt(L[1], M4);
  if (Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) < 1e-6) { if (arr[j * 3 + 1] === -1e5) return false; arr[j * 3 + 1] = -1e5; return true; }
  V3.copy(o.userData.lampC).applyMatrix4(M4); if (!first && arr[j * 3] === Math.fround(V3.x) && arr[j * 3 + 1] === Math.fround(V3.y) && arr[j * 3 + 2] === Math.fround(V3.z)) return false;
  arr[j * 3] = V3.x; arr[j * 3 + 1] = V3.y; arr[j * 3 + 2] = V3.z;
  if (first) L[2] = groundY(V3.x, V3.z) + 0.06; return true;
}
const near = [];
function updateLamps(dt, k) {
  if (!lamps) collectLamps(G.scene); if (!glow) return;
  const cam = G.camera.position, W = G.weather;
  LU.uK.value = k; LU.uScale.value = G.renderer.domElement.height / (2 * Math.tan(G.camera.fov * Math.PI / 360)); LU.uFar.value = Math.max(300, G.scene.fog.far);
  LU.uSize.value = 4.2 * (1 + (W ? W.fog * 1.4 + W.rain * 0.4 : 0)); glow.visible = k > 0.01;
  if (!glow.visible) { pools.visible = false; return; }
  let ch = false; for (let n = 0; n < 48; n++) { lampJ = (lampJ + 1) % lamps.length; if (refreshLamp(lampJ)) ch = true; }   // a few each frame: fallen lamps go dark
  if (ch) glow.geometry.attributes.position.needsUpdate = true;
  lampT -= dt; if (lampT > 0) return; lampT = 0.25;
  near.length = 0; const arr = glow.geometry.attributes.position.array;
  for (let j = 0; j < lamps.length; j++) { const dx = arr[j * 3] - cam.x, dz = arr[j * 3 + 2] - cam.z, d2 = dx * dx + dz * dz; if (d2 < 110 * 110 && arr[j * 3 + 1] > -1e4 && Math.abs(lamps[j][2] - cam.y) < 80) near.push([d2, j]); }
  near.sort((p, q) => p[0] - q[0]); let n = 0;
  for (const [, j] of near) { if (n >= 40) break; V3.set(arr[j * 3], lamps[j][2], arr[j * 3 + 2]); PS.set(13, 1, 13); pools.setMatrixAt(n++, M4.compose(V3, PQ, PS)); }
  pools.count = n; pools.instanceMatrix.needsUpdate = true; pools.material.opacity = 0.45 * k; pools.visible = n > 0;
}

export function updateEnv(dt, focus) {
  G.time = (G.time + dt / 50) % 24;
  const W = G.weather, Q = G.Q, a = (G.time - 6) / 12 * Math.PI, el = Math.sin(a);
  // the clear sky through the day: day -> golden hour / sunset -> blue hour -> night
  const kDusk = smoothstep(0.32, 0.0, el), kBlue = smoothstep(0.0, -0.1, el), kNight = smoothstep(-0.1, -0.28, el);
  cTop.copy(DAY_TOP).lerp(DUSK_TOP, kDusk).lerp(BLUE_TOP, kBlue).lerp(NIGHT_TOP, kNight);
  cHor.copy(DAY_HOR).lerp(DUSK_HOR, kDusk).lerp(BLUE_HOR, kBlue).lerp(NIGHT_HOR, kNight);
  const L = clamp(lum(cHor) / DAY_L, 0.02, 1.2), day = smoothstep(-0.12, 0.3, el);
  updateWeather(dt, horOut, day);   // (js/weather.js: last frame's horizon colour, for the rain and the wet roads)
  // weather: an overcast / stormy / foggy / snowy sky at the brightness the clear one would have
  const ov = clamp((W.cloud - 0.5) / 0.42, 0, 1), dark = Math.max(W.storm, W.rain * 0.6), fg = W.fog;
  cTop.lerp(tmp.copy(GREY_TOP).lerp(STORM_TOP, dark).multiplyScalar(L), ov); cHor.lerp(tmp.copy(GREY_HOR).lerp(STORM_HOR, dark).multiplyScalar(L), ov * 0.88);
  cHor.lerp(tmp.copy(SNOW_HOR).multiplyScalar(L), W.snow * 0.5);
  cHor.lerp(tmp.copy(FOG_HOR).multiplyScalar(L), fg); cTop.lerp(tmp, fg * 0.85);
  horOut.copy(cHor);
  // sun by day, moon by night: one directional light that swaps over while it is dark (no jump)
  sunDir.set(Math.cos(a) * 0.85, el, 0.42).normalize();
  moonDir.set(-Math.cos(a) * 0.75, -el * 0.9 + 0.05, -0.38).normalize();
  const gold = smoothstep(0.4, 0.0, el), cloudK = Math.max(0.1, 1 - 0.8 * ov - 0.45 * fg - 0.1 * W.snow);
  if (el > -0.07) { lightDir.copy(sunDir); sun.intensity = smoothstep(-0.07, 0.1, el) * lerp(2.3, 2.6, smoothstep(0.0, 0.5, el)) * cloudK; sun.color.setRGB(1, lerp(0.96, 0.6, gold), lerp(0.88, 0.36, gold)); }
  else { lightDir.copy(moonDir); sun.intensity = smoothstep(-0.07, -0.22, el) * 0.42 * cloudK; sun.color.setRGB(0.55, 0.66, 1); }
  if (lightDir.y < 0.1) { lightDir.y = 0.1; lightDir.normalize(); }   // (no endless grazing shadows)
  const base = smoothstep(0.08, -0.18, el);
  G.night = Math.min(1, base + (0.3 * Math.max(W.rain, W.storm) + 0.15 * fg) * (1 - base));   // lamps / headlights also come on in a heavy shower
  G.dayLight = day; G.envK = lerp(1, 0.55, ov);
  // sky
  const U = sky.material.uniforms;
  U.scol.value.setRGB(1, lerp(0.95, 0.42, gold), lerp(0.82, 0.15, gold)); U.sunvis.value = smoothstep(-0.05, 0.02, el) * (1 - ov * 0.92) * (1 - fg * 0.85);
  U.glowc.value.copy(DUSK_GLOW).multiplyScalar(0.55 * smoothstep(0.3, 0.02, el) * smoothstep(-0.16, 0.0, el) * (1 - ov * 0.8) * (1 - fg));
  U.ccol.value.copy(CLOUD_DAY).lerp(CLOUD_DUSK, kDusk * (1 - kBlue)).multiplyScalar(clamp(L * 1.05, 0.035, 1) * lerp(1, 0.75, ov) * lerp(1, 0.62, dark));
  U.cover.value = W.cloud; U.stars.value = smoothstep(-0.1, -0.3, el); U.moon.value = smoothstep(-0.02, -0.15, el); U.flash.value = W.flash; U.time.value += dt;
  coff.x += Math.cos(W.dir) * (0.004 + W.wind * 0.02) * dt; coff.y += Math.sin(W.dir) * (0.004 + W.wind * 0.02) * dt;
  sky.position.copy(G.camera.position);
  // fog: the horizon colour; thicker in rain, snow and mist
  G.scene.fog.color.copy(cHor).add(tmp.setRGB(0.25, 0.27, 0.35).multiplyScalar(W.flash));
  const fk = 1 + Math.max(0, G.camera.position.y - 30) / 250, wk = lerp(1, 0.45, W.rain) * lerp(1, 0.55, W.snow) * lerp(1, 0.85, ov);   // (mist: about 180 m at every quality level)
  G.scene.fog.near = lerp(Q.far * 0.4 * fk * wk, 4, fg); G.scene.fog.far = lerp(Q.far * fk * wk, 180 * fk, fg);
  // ambient: sky above, warm ground below; brighter (and flatter) under a cloud cover, a flash of lightning
  hemi.intensity = lerp(0.34, 0.62, smoothstep(-0.12, 0.45, el)) * (1 + 0.45 * ov * day) * (1 - 0.3 * dark) + W.flash * 2.2;
  hemi.color.setRGB(0.81, 0.89, 1).lerp(tmp.setRGB(0.5, 0.6, 0.95), kNight).lerp(cHor, 0.3);
  // shadows follow the player, snapped to whole shadow-map texels so their edges do not crawl
  sun.target.position.copy(focus);
  if (Q.shadow) {
    const ts = 140 / Q.shadow; lx.crossVectors(UP, lightDir).normalize(); ly.crossVectors(lightDir, lx);
    const fx = focus.dot(lx), fy = focus.dot(ly); sun.target.position.addScaledVector(lx, Math.round(fx / ts) * ts - fx).addScaledVector(ly, Math.round(fy / ts) * ts - fy);
  }
  sun.position.copy(sun.target.position).addScaledVector(lightDir, 220);
  water.userData.wu.wScol.value.copy(sun.color).multiplyScalar(sun.intensity * (el > -0.07 ? 2.2 : 3));
  waterN.offset.x += dt * (0.012 + W.wind * 0.02); waterN.offset.y += dt * (0.007 + W.wind * 0.012);
  for (const n of nightMats) n.m.emissiveIntensity = n.k * (n.min || 0) + n.k * (1 - (n.min || 0)) * G.night;
  updateLamps(dt, clamp((G.night - 0.12) * 1.6, 0, 1));
  // exposure: a touch up at dusk and under clouds, a touch down at night
  G.renderer.toneMappingExposure = lerp(1.0, 0.9, kNight) + 0.06 * kDusk * (1 - kNight) + 0.1 * ov * day * (1 - dark) + W.flash * 0.6;
}
