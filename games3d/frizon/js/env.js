import { THREE, clamp, lerp, smoothstep, canvasTex, fbm } from './util.js';
import { G } from './state.js';

let sky, sun, hemi, water, waterN, sunSprite;
const cTop = new THREE.Color(), cHor = new THREE.Color(), tmp = new THREE.Color();
const DAY_TOP = new THREE.Color(0.16, 0.38, 0.82), DAY_HOR = new THREE.Color(0.66, 0.80, 0.94);
const DUSK_TOP = new THREE.Color(0.20, 0.22, 0.45), DUSK_HOR = new THREE.Color(1.0, 0.52, 0.28);
const NIGHT_TOP = new THREE.Color(0.012, 0.02, 0.06), NIGHT_HOR = new THREE.Color(0.05, 0.075, 0.15);
export const sunDir = new THREE.Vector3(0.4, 0.8, 0.3);
export const nightMats = [];   // materials whose emissiveIntensity follows night: {m, k}

export function buildEnv(scene) {
  sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: cTop }, hor: { value: cHor }, sdir: { value: sunDir }, scol: { value: new THREE.Color(1, 0.95, 0.8) }, night: { value: 0 }, time: { value: 0 }, ccol: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, hor, sdir, scol, ccol; uniform float night, time;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += vn(p) * a; p = p * 2.03 + 11.3; a *= 0.5; } return s; }
      void main(){ vec3 n = normalize(d); float t = pow(clamp(n.y, 0.0, 1.0), 0.55);
        vec3 c = mix(hor, top, t); if (n.y < 0.0) c = hor * (1.0 + n.y * 0.5);
        float s = max(dot(n, normalize(sdir)), 0.0);
        c += scol * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.22);
        if (n.y > 0.01) { vec2 uv = n.xz / (n.y + 0.12) * 1.1 + vec2(time * 0.006, time * 0.002);
          float f = fbm(uv), cl = smoothstep(0.50, 0.74, f), sh = smoothstep(0.55, 0.9, fbm(uv + sdir.xz * 0.12));
          vec3 cc = ccol * mix(1.0, 0.62, sh) + scol * pow(s, 6.0) * 0.25;
          c = mix(c, cc, cl * smoothstep(0.01, 0.16, n.y) * 0.92); }
        vec2 g = floor(n.xz / max(n.y + 0.2, 0.2) * 120.0); float st = step(0.9965, hash(g)) * night * smoothstep(0.02, 0.3, n.y);
        c += vec3(st);
        gl_FragColor = vec4(c, 1.0); }`,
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
}

export function updateEnv(dt, focus) {
  G.time = (G.time + dt / 50) % 24;
  const a = (G.time - 6) / 12 * Math.PI, el = Math.sin(a);
  const night = smoothstep(0.08, -0.18, el), dusk = smoothstep(0.45, 0.0, Math.abs(el)) * (1 - night * 0.7);
  G.night = night;
  sunDir.set(Math.cos(a) * 0.85, Math.max(el, 0.02), 0.42).normalize();
  if (night > 0.6) sunDir.set(-0.35, 0.8, 0.45).normalize();   // moon
  cTop.copy(DAY_TOP).lerp(DUSK_TOP, dusk).lerp(NIGHT_TOP, night);
  cHor.copy(DAY_HOR).lerp(DUSK_HOR, dusk).lerp(NIGHT_HOR, night);
  sky.material.uniforms.night.value = night; sky.material.uniforms.time.value += dt;
  sky.material.uniforms.ccol.value.setRGB(1, 1, 1).lerp(DUSK_HOR, dusk * 0.6).multiplyScalar(lerp(1, 0.07, night));
  sky.material.uniforms.scol.value.setRGB(1, lerp(0.95, 0.6, dusk), lerp(0.8, 0.35, dusk)).multiplyScalar(night > 0.6 ? 0.25 : 1);
  sky.position.copy(G.camera.position);
  G.scene.fog.color.copy(cHor);
  const fk = 1 + Math.max(0, G.camera.position.y - 30) / 250; G.scene.fog.near = G.Q.far * 0.4 * fk; G.scene.fog.far = G.Q.far * fk;
  const day = clamp(el * 3, 0, 1);
  sun.intensity = night > 0.6 ? 0.35 * smoothstep(0.6, 1, night) : 0.2 + day * 2.1;
  sun.color.setRGB(1, lerp(0.95, 0.62, dusk), lerp(0.86, 0.4, dusk)); if (night > 0.6) sun.color.setRGB(0.6, 0.72, 1);
  hemi.intensity = lerp(0.62, 0.3, night);
  hemi.color.copy(tmp.setRGB(0.81, 0.89, 1).lerp(cHor, 0.4));
  sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sunDir, 220);
  waterN.offset.x += dt * 0.012; waterN.offset.y += dt * 0.007;
  for (const n of nightMats) n.m.emissiveIntensity = n.k * (n.min || 0) + n.k * (1 - (n.min || 0)) * night;
  G.renderer.toneMappingExposure = lerp(1.0, 0.85, night);
}
