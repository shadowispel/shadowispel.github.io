// Modeller till banans saker, byggda i koden (THREE r128). Storlekar i meter:
// figurerna är ungefär 10 cm höga, så en stjärna är ett par centimeter.
window.Props = (() => {
  const col = c => new THREE.Color(c).convertSRGBToLinear();
  const std = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({color: col(c), roughness: .55, metalness: 0}, o));
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = false; return o; };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; };
  const glowTex = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  glowTex.encoding = THREE.LinearEncoding;
  const glow = (c, s, o = .7) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: col(c), transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending})); sp.scale.setScalar(s); return sp; };
  const noiseTex = (base, spot, n = 900, size = 256) => canvasTex(size, size, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { x.fillStyle = spot[i % spot.length]; x.globalAlpha = Math.random() * .5; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, Math.random() * 3 + .5, 0, 7); x.fill(); } x.globalAlpha = 1; });
  const woodTex = (a, b) => canvasTex(256, 256, (x, w, h) => { x.fillStyle = a; x.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { x.strokeStyle = b; x.globalAlpha = .15 + Math.random() * .25; x.lineWidth = 1 + Math.random() * 2; x.beginPath(); const y = Math.random() * h; x.moveTo(0, y); for (let k = 0; k <= 8; k++) x.lineTo(k * w / 8, y + Math.sin(k + i) * 4); x.stroke(); } x.globalAlpha = 1; });

  // Låda med rundade kanter och hörn (i stället för skarpa fyrkanter)
  function rbox(w, h, d, r, seg = 3) {
    r = Math.min(r != null ? r : Math.min(w, h, d) * .22, w / 2, h / 2, d / 2) * .999;
    const n = (v) => Math.max(2, Math.ceil(v / r) + seg * 2);
    const g = new THREE.BoxGeometry(w, h, d, Math.min(14, n(w)), Math.min(14, n(h)), Math.min(14, n(d)));
    const p = g.attributes.position, nm = g.attributes.normal, ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k); c.set(Math.max(-ix, Math.min(ix, v.x)), Math.max(-iy, Math.min(iy, v.y)), Math.max(-iz, Math.min(iz, v.z)));
      v.sub(c); if (v.lengthSq() < 1e-12) continue; v.normalize(); nm.setXYZ(k, v.x, v.y, v.z); v.multiplyScalar(r).add(c); p.setXYZ(k, v.x, v.y, v.z);
    }
    return g;
  }
  const fluffTex = noiseTex('#bdb3bd', ['#8f858f', '#e2dbe2', '#a59aa6', '#ffffff'], 2400);

  // ---------- Julstjärna ----------
  function star() {
    const s = new THREE.Shape();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.0095 : 0.023, a = k / 10 * Math.PI * 2 + Math.PI / 2; k ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(s, {depth: 0.005, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 3}); g.center();
    const grp = new THREE.Group();
    grp.add(mesh(g, std('#ffd34d', {emissive: col('#b07a00'), emissiveIntensity: .8, metalness: .6, roughness: .25})));
    grp.add(glow('#ffe08a', 0.11, .8));
    const orbit = new THREE.Group(); grp.add(orbit);
    for (let i = 0; i < 4; i++) { const sp = glow('#fff6d0', 0.014, 1); const a = i / 4 * Math.PI * 2; sp.position.set(Math.cos(a) * 0.04, Math.sin(a * 2) * 0.01, Math.sin(a) * 0.04); orbit.add(sp); }
    grp.userData.tick = (now) => { grp.children[0].rotation.y = now * 2.4; orbit.rotation.y = -now * 1.6; };
    return grp;
  }
  // ---------- Pennys minnen: glittriga sybergsknappar ----------
  const btnColors = ['#ff8fb1', '#8fd3ff', '#b7ff8f', '#ffd38f', '#d0a8ff', '#ff9f7a'];
  function button(i = 0) {
    const c = btnColors[i % btnColors.length], grp = new THREE.Group(), m = std(c, {metalness: .35, roughness: .3, emissive: col(c), emissiveIntensity: .15});
    const shape = new THREE.Shape(); shape.absarc(0, 0, 0.015, 0, Math.PI * 2);
    for (const [hx, hy] of [[-0.004, -0.004], [0.004, -0.004], [-0.004, 0.004], [0.004, 0.004]]) { const h = new THREE.Path(); h.absarc(hx, hy, 0.0022, 0, Math.PI * 2, true); shape.holes.push(h); }
    const g = new THREE.ExtrudeGeometry(shape, {depth: 0.003, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 3}); g.center();
    const b = mesh(g, m); grp.add(b);
    const rim = mesh(new THREE.TorusGeometry(0.0115, 0.0012, 6, 30), std(c, {metalness: .5, roughness: .25})); rim.position.z = 0.003; b.add(rim);
    grp.add(glow(c, 0.06, .55));
    grp.userData.tick = (now) => { b.rotation.y = now * 3; };
    return grp;
  }
  // ---------- Adventsljus (checkpoint) ----------
  function candle() {
    const grp = new THREE.Group();
    const holder = mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.008, 24), std('#d9b44a', {metalness: .8, roughness: .3})); holder.position.y = 0.004; grp.add(holder);
    const wax = std('#d8202f', {roughness: .5});
    grp.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.075, 20), wax, 0, 0.045, 0));
    for (let i = 0; i < 4; i++) { const d = mesh(new THREE.SphereGeometry(0.004, 8, 6), wax); const a = i * 1.7; d.position.set(Math.cos(a) * 0.014, 0.07 - i * 0.008, Math.sin(a) * 0.014); d.scale.y = 2.2; grp.add(d); }
    grp.add(mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.008, 6), std('#222'), 0, 0.086, 0));
    const flame = new THREE.Group(); flame.position.y = 0.094; grp.add(flame);
    const core = mesh(new THREE.SphereGeometry(0.004, 10, 8), new THREE.MeshBasicMaterial({color: col('#fff3b0')})); core.scale.y = 2; flame.add(core);
    const fl = glow('#ffb347', 0.05, .9); flame.add(fl);
    const halo = glow('#ff8a3a', 0.16, .35); flame.add(halo);
    const light = new THREE.PointLight(0xffa860, 0, 0.6, 2); flame.add(light);
    flame.visible = false;
    grp.userData.light = (on) => { flame.visible = on; light.intensity = on ? 0.9 : 0; };
    grp.userData.tick = (now) => { if (!flame.visible) return; const f = 1 + Math.sin(now * 17) * 0.08 + Math.sin(now * 31) * 0.05; core.scale.set(1, 2 * f, 1); fl.scale.setScalar(0.05 * f); light.intensity = 0.8 * f; };
    return grp;
  }
  // ---------- Vippbräda: linjal på ett suddgummi ----------
  const rulerTex = (len) => canvasTex(1024, 64, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fbe7a1'); g.addColorStop(1, '#e8c56a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#3a2a1a'; const cm = Math.round(len * 100);
    for (let i = 0; i <= cm * 10; i++) { const px = 8 + i / (cm * 10) * (w - 16), l = i % 10 === 0 ? 26 : i % 5 === 0 ? 18 : 10; x.fillRect(px, 0, 1.4, l); if (i % 10 === 0 && i) { x.font = 'bold 15px sans-serif'; x.fillText(String(i / 10), px - 4, 46); } }
  });
  function seesaw(len = 0.3) {
    const grp = new THREE.Group();
    const eraser = new THREE.Group(); grp.add(eraser);
    const er = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#ff9ec4'; x.fillRect(0, 0, w, h); x.fillStyle = '#4a8be8'; x.fillRect(0, 0, w * .42, h); x.fillStyle = '#fff'; x.font = 'bold 44px sans-serif'; x.fillText('SUDD', 118, 80); });
    const eb = mesh(rbox(0.05, 0.024, 0.03), std('#ffffff', {map: er, roughness: .9})); eb.position.y = 0.012; eraser.add(eb);
    const plank = new THREE.Group(); plank.position.y = 0.03; grp.add(plank);
    const ruler = mesh(rbox(0.035, 0.004, len), [std('#e8c56a'), std('#e8c56a'), std('#ffffff', {map: rulerTex(len), roughness: .35}), std('#e8c56a'), std('#e8c56a'), std('#e8c56a')]);
    ruler.material[2].map.rotation = Math.PI / 2; ruler.material[2].map.center.set(.5, .5);
    plank.add(ruler);
    const a = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.002, 20), std('#5aa0ff', {emissive: col('#1a3a80'), emissiveIntensity: .5})); a.position.set(0, 0.003, -len / 2 + 0.03); plank.add(a);
    const b = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.002, 20), std('#ffd34d', {emissive: col('#806000'), emissiveIntensity: .5})); b.position.set(0, 0.003, len / 2 - 0.03); plank.add(b);
    grp.userData.plank = plank; return grp;
  }
  // ---------- Tung platta: en stor leksaksknapp ----------
  function plate() {
    const grp = new THREE.Group();
    const ring = mesh(new THREE.CylinderGeometry(0.04, 0.044, 0.01, 40), std('#3d2b55', {roughness: .4})); ring.position.y = 0.005; grp.add(ring);
    const lip = mesh(new THREE.TorusGeometry(0.036, 0.003, 8, 40), std('#ffd34d', {metalness: .7, roughness: .3})); lip.rotation.x = Math.PI / 2; lip.position.y = 0.01; grp.add(lip);
    const cap = mesh(new THREE.SphereGeometry(0.032, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2.6), std('#ff4d5e', {roughness: .25, emissive: col('#400010'), emissiveIntensity: 1})); cap.scale.y = 0.45; cap.position.y = 0.008; grp.add(cap);
    const icon = canvasTex(128, 128, (x) => { x.fillStyle = 'rgba(0,0,0,0)'; x.clearRect(0, 0, 128, 128); x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(64, 74, 38, 26, 0, Math.PI, 0); x.fill(); x.fillRect(26, 72, 76, 8); });
    const ic = mesh(new THREE.PlaneGeometry(0.03, 0.03), new THREE.MeshBasicMaterial({map: icon, transparent: true, depthWrite: false})); ic.rotation.x = -Math.PI / 2; ic.position.y = 0.0225; grp.add(ic);
    const g = glow('#ff4d5e', 0.12, 0); g.position.y = 0.02; grp.add(g);
    grp.userData.set = (k) => { cap.position.y = 0.008 - k * 0.006; ic.position.y = 0.0225 - k * 0.006; cap.material.emissiveIntensity = 1 + k * 2.5; g.material.opacity = k * .6; };
    return grp;
  }
  // ---------- Fågelbur ----------
  function cage() {
    const grp = new THREE.Group(), m = std('#e4ddd0', {metalness: .2, roughness: .6});
    const base = mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.008, 32), std('#b9ad98', {metalness: .2, roughness: .6})); base.position.y = 0.004; grp.add(base);
    const bars = new THREE.Group(); grp.add(bars);
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2, pts = [];
      for (let i = 0; i <= 10; i++) { const t = i / 10, r = t < .7 ? 0.04 : 0.04 * Math.cos((t - .7) / .3 * Math.PI / 2); pts.push(new THREE.Vector3(Math.cos(a) * r, 0.008 + t * 0.11, Math.sin(a) * r)); }
      bars.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0016, 5), m));
    }
    for (const y of [0.04, 0.08]) { const t = mesh(new THREE.TorusGeometry(0.04, 0.0018, 6, 36), m); t.rotation.x = Math.PI / 2; t.position.y = y; bars.add(t); }
    const hook = mesh(new THREE.TorusGeometry(0.008, 0.0018, 6, 20, Math.PI * 1.5), m); hook.position.y = 0.125; bars.add(hook);
    grp.userData.bars = bars; return grp;
  }
  // ---------- ABC-klossar ----------
  const blockCols = ['#b8574e', '#5a7fa8', '#c9a54e', '#6c9a6e', '#8f73a8', '#c07b48'];
  function block(letter = 'A', i = 0, s = 0.05) {
    const c = blockCols[i % blockCols.length];
    const face = (L, bg) => canvasTex(128, 128, (x) => { x.fillStyle = '#d9c3a0'; x.fillRect(0, 0, 128, 128); for (let k = 0; k < 30; k++) { x.strokeStyle = 'rgba(120,80,40,.12)'; x.beginPath(); x.moveTo(0, k * 4.3 + Math.random() * 3); x.lineTo(128, k * 4.3 + Math.random() * 3); x.stroke(); } x.fillStyle = bg; x.globalAlpha = .85; x.beginPath(); x.roundRect ? x.roundRect(14, 14, 100, 100, 14) : x.rect(14, 14, 100, 100); x.fill(); x.globalAlpha = 1; x.fillStyle = 'rgba(0,0,0,.25)'; x.font = 'bold 84px "Baloo 2", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(L, 66, 73); x.fillStyle = '#efe3cc'; x.font = 'bold 84px "Baloo 2", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(L, 64, 70); });
    const mats = [0, 1, 2, 3, 4, 5].map(k => std('#ffffff', {map: face(k === 2 ? letter : 'ABCDEFGHJKLMNPRSTUV'[(i * 3 + k) % 19], blockCols[(i + k) % blockCols.length]), roughness: .6}));
    const b = mesh(rbox(s, s, s, s * .12), mats); b.position.y = s / 2;
    const grp = new THREE.Group(); grp.add(b); return grp;
  }
  // ---------- Bokhög: inbundna böcker med rygg, pärmar och sidor ----------
  const pageTex = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#efe6d2'; x.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 2) { x.fillStyle = `rgba(120,100,80,${.05 + Math.random() * .12})`; x.fillRect(0, y, w, 1); } });
  const bookCols = ['#4b6a8a', '#8c3b3b', '#56705a', '#7a5f86', '#a5733f', '#3f4f6b', '#9b8a5a'];
  function book(w, h, d, c, seed = 0) {
    const g = new THREE.Group(), t = Math.min(.0022, h * .14), over = .0018;
    const spineTex = canvasTex(256, 32, (x, W, H) => { x.fillStyle = c; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(255,240,200,.75)'; x.fillRect(18, 4, 3, H - 8); x.fillRect(W - 21, 4, 3, H - 8); x.fillRect(60 + seed * 13 % 50, H / 2 - 3, 70 + seed * 7 % 40, 6); for (let k = 0; k < 400; k++) { x.fillStyle = `rgba(0,0,0,${Math.random() * .08})`; x.fillRect(Math.random() * W, Math.random() * H, 2, 2); } });
    const cover = std(c, {map: noiseTex(c, ['rgba(0,0,0,.25)', 'rgba(255,255,255,.2)'], 500, 128), roughness: .85});
    const pages = std('#ffffff', {map: pageTex, roughness: .95});
    // pärmarna
    for (const sy of [-1, 1]) g.add(mesh(rbox(w + over, t, d + over * 2, t * .45), cover, over / 2, sy * (h / 2 - t / 2), 0));
    // ryggen: en rundad halvcylinder längs ena långsidan
    const sp = mesh(new THREE.CylinderGeometry(h / 2, h / 2, d + over * 2, 16, 1, false, Math.PI, Math.PI), [std('#ffffff', {map: spineTex, roughness: .8}), cover, cover]);
    sp.rotation.x = Math.PI / 2; sp.scale.set(.35, 1, 1); sp.position.x = -w / 2; g.add(sp);
    // sidblocket, lite inskjutet
    g.add(mesh(rbox(w - .002, h - t * 2, d - .002, .0012), pages, .0005, 0, 0));
    return g;
  }
  function books(n = 3, w = 0.12, d = 0.085) {
    const grp = new THREE.Group(); let y = 0;
    for (let i = 0; i < n; i++) {
      const h = 0.014 + ((i * 7) % 3) * 0.004, bw = w - ((i * 5) % 3) * 0.007, bd = d - ((i * 3) % 2) * 0.006;
      const bk = book(bw, h, bd, bookCols[(i * 3) % bookCols.length], i); bk.position.y = y + h / 2; bk.rotation.y = ((i * 37) % 7 - 3) * 0.025 + (i % 2) * Math.PI; grp.add(bk); y += h;
    }
    grp.userData.h = y; return grp;
  }
  // ---------- Dammtorn med ögon ----------
  function dustTower(h = 0.15) {
    const grp = new THREE.Group(), m = std('#bdb3bd', {map: fluffTex, roughness: 1});
    for (let k = 0; k < 38; k++) {
      const t = Math.random(), r = 0.016 + Math.random() * 0.016, a = Math.random() * Math.PI * 2, rr = 0.035 * (1 - t * .55);
      const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const f = 1 + (Math.random() - .5) * .45; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
      g.computeVertexNormals(); grp.add(mesh(g, m, Math.cos(a) * rr, 0.012 + t * h, Math.sin(a) * rr));
    }
    for (let k = 0; k < 10; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: col('#d8d0d8'), transparent: true, opacity: .35, depthWrite: false})); s.position.set((Math.random() - .5) * .07, Math.random() * h, (Math.random() - .5) * .07); s.scale.setScalar(0.05); grp.add(s); }
    const eyes = []; for (const dx of [-0.011, 0.011]) { const w = mesh(new THREE.SphereGeometry(0.007, 12, 10), std('#ffffff', {roughness: .2})); w.position.set(dx, h * .78, 0.034); const p = mesh(new THREE.SphereGeometry(0.0035, 10, 8), std('#1a1020', {roughness: .1})); p.position.z = 0.005; w.add(p); grp.add(w); eyes.push(w); }
    grp.userData.tick = (now) => { const b = (now % 3.3) < 0.12 ? 0.1 : 1; for (const e of eyes) e.scale.y = b; grp.rotation.z = Math.sin(now * 1.3) * 0.02; };
    return grp;
  }
  // ---------- Dammtuss (fiende) ----------
  function dustBunny() {
    const grp = new THREE.Group(), body = new THREE.Group(); grp.add(body);
    const m = std('#b9afba', {map: fluffTex, roughness: 1});
    const g = new THREE.IcosahedronGeometry(0.02, 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = 1 + (Math.random() - .5) * .35; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
    g.computeVertexNormals(); const b = mesh(g, m, 0, 0.022, 0); body.add(b);
    for (let k = 0; k < 7; k++) { const s = mesh(new THREE.ConeGeometry(0.004, 0.014, 5), m); const a = k / 7 * Math.PI * 2; s.position.set(Math.cos(a) * 0.018, 0.03 + Math.sin(k) * 0.008, Math.sin(a) * 0.018); s.lookAt(s.position.clone().multiplyScalar(3)); s.rotateX(Math.PI / 2); body.add(s); }
    const eyes = []; for (const dx of [-0.008, 0.008]) { const w = mesh(new THREE.SphereGeometry(0.006, 12, 10), std('#ffffff', {roughness: .2})); w.position.set(dx, 0.028, 0.016); const pp = mesh(new THREE.SphereGeometry(0.003, 10, 8), std('#1a1020')); pp.position.z = 0.004; w.add(pp); body.add(w); eyes.push(w); }
    const brow = mesh(rbox(0.02, 0.002, 0.002), std('#2b1d33')); brow.position.set(0, 0.036, 0.019); brow.rotation.z = 0.0; body.add(brow);
    for (const dx of [-0.009, 0.009]) { const f = mesh(new THREE.SphereGeometry(0.005, 8, 6), std('#2b1d33')); f.scale.set(1, .5, 1.4); f.position.set(dx, 0.003, 0.004); grp.add(f); }
    grp.userData.body = body; grp.userData.eyes = eyes; grp.userData.brow = brow;
    return grp;
  }
  // ---------- Speldosa med dansare ----------
  function musicBox() {
    const grp = new THREE.Group(), wood = std('#ffffff', {map: woodTex('#8a5230', '#5a3018'), roughness: .5}), gold = std('#e2b84a', {metalness: .8, roughness: .25});
    grp.add(mesh(rbox(0.06, 0.036, 0.045), wood, 0, 0.018, 0));
    for (const y of [0.002, 0.034]) grp.add(mesh(rbox(0.062, 0.003, 0.047), gold, 0, y, 0));
    const lid = new THREE.Group(); lid.position.set(0, 0.036, -0.0225); grp.add(lid);
    lid.add(mesh(rbox(0.062, 0.008, 0.047), wood, 0, 0.004, 0.0225));
    const mirror = mesh(new THREE.PlaneGeometry(0.05, 0.034), std('#d8e8ff', {metalness: 1, roughness: .05})); mirror.rotation.x = Math.PI / 2; mirror.position.set(0, -0.0005, 0.0225); lid.add(mirror);
    const dancer = new THREE.Group(); dancer.position.y = 0.036; grp.add(dancer);
    const pink = std('#ff9ec4', {roughness: .4});
    dancer.add(mesh(new THREE.ConeGeometry(0.01, 0.01, 16, 1, true), pink, 0, 0.012, 0));
    dancer.add(mesh(new THREE.CylinderGeometry(0.0025, 0.004, 0.012, 10), pink, 0, 0.022, 0));
    dancer.add(mesh(new THREE.SphereGeometry(0.004, 10, 8), std('#f4d3bd'), 0, 0.032, 0));
    const arms = mesh(new THREE.TorusGeometry(0.006, 0.0008, 4, 16, Math.PI), std('#f4d3bd')); arms.position.y = 0.035; dancer.add(arms);
    dancer.add(mesh(new THREE.CylinderGeometry(0.0006, 0.0006, 0.01, 4), gold, 0, 0.003, 0));
    dancer.scale.setScalar(0.001);
    const key = mesh(new THREE.TorusGeometry(0.006, 0.0015, 6, 16), gold); key.position.set(0.035, 0.018, 0); key.rotation.y = Math.PI / 2; grp.add(key);
    const zz = []; for (let i = 0; i < 3; i++) { const t = canvasTex(64, 64, (x) => { x.fillStyle = '#ffffff'; x.font = 'bold 48px sans-serif'; x.fillText('z', 18, 48); }); const s = new THREE.Sprite(new THREE.SpriteMaterial({map: t, transparent: true, depthWrite: false})); s.scale.setScalar(0.014 + i * 0.004); grp.add(s); zz.push(s); }
    let awake = 0;
    grp.userData.wake = () => { awake = 1; };
    grp.userData.tick = (now, dt) => {
      const k = awake ? Math.min(1, (grp.userData.k || 0) + dt * 2) : 0; grp.userData.k = k;
      lid.rotation.x = -1.9 * k; dancer.scale.setScalar(Math.max(0.001, k)); dancer.position.y = 0.036 + k * 0.004; dancer.rotation.y = now * 3; key.rotation.x = awake ? now * 4 : 0;
      zz.forEach((s, i) => { const t = (now * .5 + i / 3) % 1; s.visible = !awake; s.position.set(0.01 + t * 0.02, 0.05 + t * 0.05, 0); s.material.opacity = 1 - t; });
    };
    return grp;
  }
  // ---------- Uppdragbar robot ----------
  function robot() {
    const grp = new THREE.Group(), tin = std('#7fb3d5', {metalness: .75, roughness: .3}), red = std('#e74c3c', {metalness: .5, roughness: .3}), dark = std('#2c3e50', {metalness: .5});
    const body = new THREE.Group(); grp.add(body);
    for (const dx of [-0.009, 0.009]) body.add(mesh(rbox(0.012, 0.02, 0.016), dark, dx, 0.01, 0));
    body.add(mesh(rbox(0.04, 0.034, 0.026), tin, 0, 0.037, 0));
    const panel = canvasTex(128, 128, (x) => { x.fillStyle = '#2c3e50'; x.fillRect(0, 0, 128, 128); ['#e74c3c', '#f1c40f', '#2ecc71'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(32 + i * 32, 44, 12, 0, 7); x.fill(); }); x.fillStyle = '#95a5a6'; for (let i = 0; i < 5; i++) x.fillRect(20, 76 + i * 9, 88, 4); });
    body.add(mesh(new THREE.PlaneGeometry(0.026, 0.02), std('#fff', {map: panel, emissive: col('#334'), emissiveIntensity: .4}), 0, 0.038, 0.0135));
    const head = new THREE.Group(); head.position.y = 0.054; body.add(head);
    head.add(mesh(rbox(0.03, 0.022, 0.022), tin, 0, 0.011, 0));
    const eyeM = new THREE.MeshBasicMaterial({color: col('#334455')});
    const eyes = [-0.007, 0.007].map(dx => { const e = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 14), eyeM); e.rotation.x = Math.PI / 2; e.position.set(dx, 0.013, 0.012); head.add(e); return e; });
    head.add(mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.012, 5), dark, 0, 0.028, 0));
    const bulb = mesh(new THREE.SphereGeometry(0.003, 10, 8), red, 0, 0.035, 0); head.add(bulb);
    for (const dx of [-0.024, 0.024]) { const a = mesh(rbox(0.008, 0.024, 0.008), tin); a.position.set(dx, 0.036, 0); body.add(a); }
    const key = mesh(new THREE.TorusGeometry(0.007, 0.0016, 6, 16), std('#e2b84a', {metalness: .8})); key.position.set(0, 0.04, -0.017); body.add(key);
    let awake = 0;
    grp.userData.wake = () => { awake = 1; eyeM.color.copy(col('#7fffd4')); };
    grp.userData.tick = (now) => { if (awake) { key.rotation.z = now * 6; head.rotation.y = Math.sin(now * 5) * .5; body.position.y = Math.abs(Math.sin(now * 10)) * 0.003; bulb.material.emissive = col('#ff2020'); } else { head.rotation.z = Math.sin(now * 1.2) * 0.12; } };
    return grp;
  }
  // ---------- Hiss: tändsticksask i ett snöre ----------
  function lift(topY) {
    const grp = new THREE.Group();
    const lbl = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#f2d24b'; x.fillRect(0, 0, w, h); x.fillStyle = '#c0392b'; x.fillRect(0, 0, w, 26); x.fillRect(0, h - 26, w, 26); x.fillStyle = '#2b1d33'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.fillText('TÄNDSTICKOR', w / 2, 80); });
    const box = mesh(rbox(0.085, 0.022, 0.06), [std('#d9a066'), std('#d9a066'), std('#ffffff', {map: lbl}), std('#ffffff', {map: lbl}), std('#d9a066'), std('#d9a066')]); box.position.y = 0.011; grp.add(box);
    const rope = mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 5), std('#f5f0e6')); grp.add(rope);
    for (const dx of [-0.035, 0.035]) { const s = mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 1, 4), std('#f5f0e6')); s.userData.dx = dx; grp.add(s); }
    grp.userData.setRope = (top) => { for (const r of grp.children.slice(1)) { const len = Math.max(0.01, top); r.scale.y = len; r.position.set(r.userData.dx || 0, 0.022 + len / 2, 0); } };
    return grp;
  }
  // ---------- Vindsnurra ----------
  function pinwheel() {
    const grp = new THREE.Group(), stick = mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.09, 6), std('#ffffff')); stick.position.y = 0.045; grp.add(stick);
    const head = new THREE.Group(); head.position.set(0, 0.09, 0.004); grp.add(head);
    const cs = ['#ff5b5b', '#4a8be8', '#ffd34d', '#5ec77a'];
    for (let k = 0; k < 4; k++) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.03, 0); s.quadraticCurveTo(0.03, 0.03, 0, 0.03); const m = mesh(new THREE.ShapeGeometry(s), std(cs[k], {side: THREE.DoubleSide, roughness: .4})); m.rotation.z = k * Math.PI / 2; m.rotation.y = 0.35; head.add(m); }
    head.add(mesh(new THREE.SphereGeometry(0.004, 10, 8), std('#e2b84a', {metalness: .8}), 0, 0, 0.003));
    let spin = 0.3; grp.userData.spin = (v) => { spin = v; };
    grp.userData.tick = (now, dt) => { head.rotation.z -= spin * dt * 6; };
    return grp;
  }
  // ---------- Julbjällra ----------
  function bell() {
    const grp = new THREE.Group(), gold = std('#e2b84a', {metalness: .9, roughness: .2});
    const b = new THREE.Group(); b.position.y = 0.05; grp.add(b);
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.004 + Math.pow(t, 1.6) * 0.02, -t * 0.03)); }
    b.add(mesh(new THREE.LatheGeometry(pts, 24), gold));
    b.add(mesh(new THREE.SphereGeometry(0.005, 10, 8), gold, 0, -0.03, 0));
    b.add(mesh(new THREE.TorusGeometry(0.005, 0.0012, 6, 14), gold, 0, 0.004, 0));
    const bow = std('#d8202f'); for (const s of [-1, 1]) { const l = mesh(new THREE.TorusGeometry(0.008, 0.0025, 6, 14), bow); l.position.set(s * 0.008, 0.01, 0); l.scale.set(1, .6, .5); b.add(l); }
    grp.add(mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.05, 4), std('#d8202f'), 0, 0.075, 0));
    let ring = 0; grp.userData.ring = () => { ring = 1.2; };
    grp.userData.tick = (now, dt) => { ring = Math.max(0, ring - dt * .6); b.rotation.z = Math.sin(now * 18) * 0.5 * ring + Math.sin(now * 1.1) * 0.05; };
    return grp;
  }
  // ---------- Flätad korg som åker upp ----------
  function bucket() {
    const grp = new THREE.Group();
    const weave = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#8a6a44'; x.fillRect(0, 0, w, h); for (let r = 0; r < 8; r++) for (let c = 0; c < 16; c++) { const ox = c * 16 + (r % 2) * 8, oy = r * 16; const g = x.createLinearGradient(ox, oy, ox, oy + 14); g.addColorStop(0, '#6e5232'); g.addColorStop(.5, '#c9a271'); g.addColorStop(1, '#6e5232'); x.fillStyle = g; x.beginPath(); x.ellipse(ox + 8, oy + 8, 9, 6, 0, 0, 7); x.fill(); } for (let c = 0; c < 16; c++) { x.fillStyle = 'rgba(60,40,20,.5)'; x.fillRect(c * 16 + 7, 0, 2, h); } });
    weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(3, 1);
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.038 + Math.sin(t * Math.PI * .6) * 0.014, t * 0.034)); }
    const wov = std('#ffffff', {map: weave, side: THREE.DoubleSide, roughness: 1});
    grp.add(mesh(new THREE.LatheGeometry(pts, 40), wov));
    grp.add(mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.004, 32), wov, 0, 0.002, 0));
    // flätad kant: två tvinnade rör
    const rimR = pts[12].x, rim = std('#b08a5a', {roughness: 1});
    for (const ph of [0, Math.PI]) { const c = []; for (let k = 0; k <= 96; k++) { const a = k / 96 * Math.PI * 2; c.push(new THREE.Vector3(Math.cos(a) * rimR, 0.034 + Math.sin(a * 12 + ph) * 0.0018, Math.sin(a) * rimR)); } grp.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c, true), 160, 0.0024, 6, true), rim)); }
    // handtag av rep
    const hc = []; for (let k = 0; k <= 20; k++) { const a = k / 20 * Math.PI; hc.push(new THREE.Vector3(Math.cos(a) * rimR * .95, 0.034 + Math.sin(a) * 0.05, 0)); }
    grp.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hc), 40, 0.0018, 6), std('#d8ccb4', {roughness: 1})));
    const rope = mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 5), std('#d8ccb4', {roughness: 1})); grp.add(rope);
    grp.userData.setRope = (len) => { rope.scale.y = Math.max(0.01, len); rope.position.y = 0.084 + len / 2; };
    return grp;
  }
  // ---------- Ritblock (plan yta) ----------
  function sketchbook(w = 0.5, d = 0.36) {
    const page = canvasTex(1024, 740, (x, W, H) => {
      x.fillStyle = '#fbf8f1'; x.fillRect(0, 0, W, H);
      x.strokeStyle = '#d8d0e4'; x.lineWidth = 2; for (let y = 60; y < H; y += 40) { x.beginPath(); x.moveTo(30, y); x.lineTo(W - 30, y); x.stroke(); }
      const doodle = (c, f) => { x.strokeStyle = c; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); f(); x.stroke(); };
      doodle('#ff5b5b', () => { x.arc(220, 260, 90, 0, 7); });
      doodle('#ffd34d', () => { for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, r = k % 2 ? 40 : 95; x.lineTo(760 + Math.cos(a) * r, 230 + Math.sin(a) * r); } x.closePath(); });
      doodle('#4a8be8', () => { x.moveTo(120, 560); for (let k = 0; k < 8; k++) x.quadraticCurveTo(160 + k * 100, 470, 210 + k * 100, 560); });
      doodle('#5ec77a', () => { x.moveTo(520, 640); x.lineTo(520, 420); x.moveTo(470, 470); x.lineTo(520, 420); x.lineTo(570, 470); });
      x.fillStyle = '#2b1d33'; x.font = 'bold 54px "Patrick Hand", cursive'; x.fillText('Penny', 640, 640);
    });
    const grp = new THREE.Group();
    const cover = std('#2b1d33'), paper = std('#ffffff', {map: page, roughness: .9}), edge = std('#efe8da');
    grp.add(mesh(rbox(w, 0.012, d), [edge, edge, paper, cover, edge, edge], 0, 0.006, 0));
    const spiral = std('#c9c9c9', {metalness: .9, roughness: .2});
    for (let i = 0; i < 18; i++) { const t = mesh(new THREE.TorusGeometry(0.006, 0.0012, 5, 12), spiral); t.position.set(-w / 2 + 0.02 + i * (w - 0.04) / 17, 0.012, -d / 2 + 0.003); t.rotation.y = Math.PI / 2; grp.add(t); }
    return grp;
  }
  // ---------- Dammkungen: en bortglömd strumpa med krona av damm ----------
  function king() {
    const grp = new THREE.Group(), body = new THREE.Group(); grp.add(body);
    const stripes = canvasTex(256, 256, (x, w, h) => { for (let i = 0; i < 12; i++) { x.fillStyle = ['#8fb3c9', '#e9eef2', '#c0392b'][i % 3]; x.fillRect(0, i * h / 12, w, h / 12); } x.globalAlpha = .25; for (let i = 0; i < 900; i++) { x.fillStyle = '#6a6070'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.07, 0), new THREE.Vector3(0, 0.13, 0.01), new THREE.Vector3(0, 0.17, 0.04)]);
    const tube = new THREE.TubeGeometry(path, 40, 0.034, 24, false);
    const sock = mesh(tube, std('#ffffff', {map: stripes, roughness: .9})); body.add(sock);
    const cuff = mesh(new THREE.TorusGeometry(0.034, 0.008, 10, 30), std('#e9eef2', {roughness: .9})); cuff.rotation.x = Math.PI / 2; body.add(cuff);
    const tip = mesh(new THREE.SphereGeometry(0.034, 24, 16), std('#ffffff', {map: stripes, roughness: .9})); tip.position.set(0, 0.17, 0.04); body.add(tip);
    const mouth = mesh(new THREE.SphereGeometry(0.026, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std('#7a2030', {side: THREE.DoubleSide})); mouth.rotation.x = -0.4; mouth.position.set(0, 0.162, 0.062); mouth.scale.set(1, .55, .6); body.add(mouth);
    const eyes = [];
    for (const dx of [-0.017, 0.017]) {
      const e = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.005, 20), std('#2b1d33', {roughness: .3})); e.rotation.x = Math.PI / 2 - 0.6; e.position.set(dx, 0.19, 0.06); body.add(e); eyes.push(e);
      for (const [hx, hz] of [[-0.003, -0.003], [0.003, 0.003], [-0.003, 0.003], [0.003, -0.003]]) { const h = mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.006, 6), std('#e9eef2')); h.position.set(hx, 0, hz); e.add(h); }
    }
    const crown = new THREE.Group(); crown.position.set(0, 0.205, 0.035); body.add(crown);
    const dm = std('#bdb3bd', {map: fluffTex, roughness: 1});
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, s = mesh(new THREE.ConeGeometry(0.008, 0.03, 6), dm); s.position.set(Math.cos(a) * 0.024, 0.012, Math.sin(a) * 0.024); crown.add(s); const b = mesh(new THREE.IcosahedronGeometry(0.008, 1), dm); b.position.set(Math.cos(a) * 0.024, 0.0, Math.sin(a) * 0.024); crown.add(b); }
    crown.add(glow('#d0c8d0', 0.1, .3));
    const shield = new THREE.Group(); grp.add(shield);
    for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2, s = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTex, color: col('#b9afba'), transparent: true, opacity: .55, depthWrite: false})); s.position.set(Math.cos(a) * 0.09, 0.03 + (k % 3) * 0.04, Math.sin(a) * 0.09); s.scale.setScalar(0.06); shield.add(s); }
    const stars = new THREE.Group(); stars.position.y = 0.26; grp.add(stars); stars.visible = false;
    for (let i = 0; i < 5; i++) { const s = glow('#ffe08a', 0.025, 1); s.position.set(Math.cos(i / 5 * 7) * 0.04, 0, Math.sin(i / 5 * 7) * 0.04); stars.add(s); }
    grp.userData = {body, shield, crown, stars, mouth, eyes,
      tick(now, st) {
        body.rotation.z = st.stunned ? Math.sin(now * 6) * 0.25 : Math.sin(now * 2) * 0.1;
        body.rotation.x = st.stunned ? 0.4 : Math.sin(now * 1.4) * 0.06;
        mouth.scale.y = 0.55 + Math.max(0, Math.sin(now * (st.angry ? 12 : 3))) * 0.3;
        shield.visible = st.shield; shield.rotation.y = now * 1.5;
        stars.visible = st.stunned; stars.rotation.y = now * 4;
        crown.rotation.y = now * 0.5;
      }};
    return grp;
  }
  // ---------- Önskelistan ----------
  function wishlist() {
    const tex = canvasTex(256, 360, (x, w, h) => { x.fillStyle = '#fffdf6'; x.fillRect(0, 0, w, h); x.strokeStyle = '#cfe0f5'; x.lineWidth = 2; for (let y = 70; y < h; y += 34) { x.beginPath(); x.moveTo(14, y); x.lineTo(w - 14, y); x.stroke(); } x.fillStyle = '#d8202f'; x.font = 'bold 34px "Patrick Hand", cursive'; x.fillText('Önskelista', 30, 50); x.fillStyle = '#2b1d33'; x.font = '26px "Patrick Hand", cursive'; ['♥ en hundkompis', '♥ snö', '♥ pyssel', '♥ att alla mina', '   gosedjur får', '   vara med'].forEach((t, i) => x.fillText(t, 22, 96 + i * 34)); });
    const g = new THREE.PlaneGeometry(0.05, 0.07, 6, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 60) * 0.003);
    const m = mesh(g, new THREE.MeshStandardMaterial({map: tex, side: THREE.DoubleSide, roughness: .9}));
    const grp = new THREE.Group(); grp.add(m); grp.add(glow('#fff6d0', 0.14, .5)); return grp;
  }
  // ---------- Lavagolv (animerad textur) ----------
  function lava(r) {
    const tex = canvasTex(256, 256, (x, w, h) => { const g = x.createRadialGradient(128, 128, 10, 128, 128, 128); g.addColorStop(0, '#ffd27a'); g.addColorStop(.5, '#ff6a2a'); g.addColorStop(1, '#b0200c'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { x.fillStyle = Math.random() < .5 ? 'rgba(120,20,10,.45)' : 'rgba(255,230,140,.4)'; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 4 + Math.random() * 14, 3 + Math.random() * 8, Math.random() * 3, 0, 7); x.fill(); } });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(2, 2);
    const soft = canvasTex(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 20, 64, 64, 64); g.addColorStop(0, '#fff'); g.addColorStop(.7, '#bbb'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }); soft.encoding = THREE.LinearEncoding;
    const m = mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({map: tex, alphaMap: soft, transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2}));
    m.rotation.x = -Math.PI / 2;
    const grp = new THREE.Group(); grp.add(m);
    const g = glow('#ff7a3a', r * 3, .18); g.position.y = 0.02; g.scale.set(r * 3, r * 1.1, 1); grp.add(g);
    const rim = mesh(new THREE.RingGeometry(r * .97, r * 1.03, 64), new THREE.MeshBasicMaterial({color: col('#ffe08a'), transparent: true, opacity: 0, depthWrite: false})); rim.rotation.x = -Math.PI / 2; rim.position.y = 0.0005; rim.visible = false; grp.add(rim);
    grp.userData.tick = (now) => { tex.offset.set(Math.sin(now * .2) * .1, now * .03); m.rotation.z = now * 0.05; g.material.opacity = .15 + Math.sin(now * 2) * .04; };
    return grp;
  }

  // ================= Nya saker till banan =================
  const fabCache = {};
  // Vägghylla av trä med metallkonsoler. Ovansidan ligger på y = 0.
  function shelf(w = .16, d = .12, t = .016) {
    const g = new THREE.Group(), wood = std('#ffffff', {map: woodTex('#a98258', '#6e5034'), roughness: .9}), met = std('#8a8580', {roughness: .6});
    g.add(mesh(rbox(w, t, d, .004), wood, 0, -t / 2, 0));
    for (const sx of [-1, 1]) {
      const b = new THREE.Group(); b.position.set(sx * w * .32, -t, -d / 2 + .003); g.add(b);
      b.add(mesh(rbox(.008, .05, .004, .0015), met, 0, -.025, 0));
      b.add(mesh(rbox(.008, .004, d * .8, .0015), met, 0, 0, d * .4));
      const dg = mesh(rbox(.006, .004, .06, .0015), met, 0, -.022, d * .2); dg.rotation.x = .75; b.add(dg);
    }
    return g;
  }
  // Disksvamp att studsa på. Ovansidan ligger på y = h.
  function sponge(w = .08, d = .06, h = .03) {
    const pores = canvasTex(128, 128, (x, W, H) => { x.fillStyle = '#d9b85a'; x.fillRect(0, 0, W, H); for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(110,80,20,${Math.random() * .5})`; x.beginPath(); x.arc(Math.random() * W, Math.random() * H, Math.random() * 2.5 + .5, 0, 7); x.fill(); } });
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
    body.add(mesh(rbox(w, h * .74, d, h * .22), std('#ffffff', {map: pores, roughness: 1}), 0, h * .37, 0));
    body.add(mesh(rbox(w, h * .26, d, h * .1), std('#ffffff', {map: noiseTex('#5f7a4c', ['#3e5532', '#7e9a68'], 900, 128), roughness: 1}), 0, h * .87, 0));
    let sq = 0; g.userData.squash = () => { sq = 1; };
    g.userData.tick = (now, dt) => { sq = Math.max(0, sq - dt * 3.5); const k = Math.sin(sq * Math.PI) * .4; body.scale.set(1 + k * .25, 1 - k, 1 + k * .25); };
    return g;
  }
  // Mushål i väggen: mörk båge med träram. Vetter mot +z.
  function mouseHole(w = .07, h = .085) {
    const g = new THREE.Group(), s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0);
    g.add(mesh(new THREE.ShapeGeometry(s, 20), new THREE.MeshBasicMaterial({color: col('#0d0806')})));
    const pts = []; for (let i = 0; i <= 30; i++) { const a = Math.PI - i / 30 * Math.PI; pts.push(new THREE.Vector3(Math.cos(a) * w / 2, h - w / 2 + Math.sin(a) * w / 2, .002)); }
    pts.unshift(new THREE.Vector3(-w / 2, 0, .002)); pts.push(new THREE.Vector3(w / 2, 0, .002));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', .1), 60, .0045, 6), std('#7a5a3c', {roughness: .9})));
    const glowIn = glow('#ffb070', w * 1.4, .25); glowIn.position.set(0, h * .4, -.01); g.add(glowIn);
    return g;
  }
  // Kabeltrumma av trä som man står på. Ovansidan ligger på y = h.
  function spool(r = .042, h = .06) {
    const g = new THREE.Group(), wood = std('#ffffff', {map: woodTex('#a07a52', '#6a4c30'), roughness: .9});
    for (const y of [.004, h - .004]) g.add(mesh(new THREE.CylinderGeometry(r, r, .008, 30), wood, 0, y, 0));
    const cable = canvasTex(64, 128, (x, W, H) => { x.fillStyle = '#3a3a3c'; x.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 6) { x.fillStyle = '#55565a'; x.fillRect(0, y, W, 3); } });
    cable.wrapS = cable.wrapT = THREE.RepeatWrapping; cable.repeat.set(6, Math.max(1, h * 30));
    g.add(mesh(new THREE.CylinderGeometry(r * .74, r * .74, h - .014, 30), std('#ffffff', {map: cable, roughness: .7}), 0, h / 2, 0));
    return g;
  }
  // Fläkt i väggen. Vetter mot +z.
  function fan(s = .14) {
    const g = new THREE.Group(), frame = std('#b9b4ac', {roughness: .7});
    g.add(mesh(rbox(s, s, .02, .008), frame, 0, 0, -.012));
    g.add(mesh(new THREE.CircleGeometry(s * .46, 32), std('#2a2522', {roughness: 1}), 0, 0, -.001));
    const hub = new THREE.Group(); hub.position.z = .002; g.add(hub); const bl = std('#8a8580', {roughness: .6});
    for (let k = 0; k < 5; k++) { const p = new THREE.Group(); p.rotation.z = k / 5 * Math.PI * 2; const b = mesh(rbox(.022, s * .4, .003, .0015), bl, 0, s * .2, 0); b.rotation.y = .5; p.add(b); hub.add(p); }
    const c = mesh(new THREE.CylinderGeometry(.014, .014, .012, 16), frame); c.rotation.x = Math.PI / 2; hub.add(c);
    const gr = std('#d4d0c8', {roughness: .6}); for (let i = 1; i <= 3; i++) g.add(mesh(new THREE.TorusGeometry(s * .15 * i, .0014, 5, 40), gr, 0, 0, .008));
    let sp = 0, want = 0; g.userData.set = v => { want = v; };
    g.userData.tick = (now, dt) => { sp += (want - sp) * Math.min(1, dt * 3); hub.rotation.z -= sp * dt * 30; };
    return g;
  }
  // Kuddvägg (port) längs z. Sjunker ihop med set(k).
  function pillowWall(len = .9, h = .42) {
    const g = new THREE.Group(), fab = c => fabCache[c] || (fabCache[c] = std('#ffffff', {map: canvasTex(128, 128, (x, W, H) => { x.fillStyle = c; x.fillRect(0, 0, W, H); for (let i = 0; i < W; i += 16) { x.fillStyle = 'rgba(255,255,255,.16)'; x.fillRect(i, 0, 6, H); } for (let k = 0; k < 500; k++) { x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(Math.random() * W, Math.random() * H, 2, 2); } }), roughness: 1}));
    const cs = ['#c9b8a8', '#9fb0c0', '#c7a3a3', '#b5c2a8'], n = Math.ceil(len / .13), rows = Math.ceil(h / .085), inner = new THREE.Group(); g.add(inner);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      const p = mesh(new THREE.SphereGeometry(.05, 20, 14), fab(cs[(i * 3 + r) % 4])); p.scale.set(.55, .95, 1.4);
      p.position.set((Math.random() - .5) * .012, .045 + r * .082, -len / 2 + (i + .5 + (r % 2) * .5) * len / (n + .5));
      p.rotation.set((Math.random() - .5) * .3, (Math.random() - .5) * .4, (Math.random() - .5) * .3); inner.add(p);
    }
    g.userData.set = k => { inner.scale.y = Math.max(.08, 1 - k * .92); inner.children.forEach((c, i) => { c.rotation.z = k * (i % 2 ? .5 : -.5); }); };
    return g;
  }
  // Gubbe i lådan: vaknar av ett skall.
  function jackBox() {
    const g = new THREE.Group();
    const side = canvasTex(128, 128, (x) => { x.fillStyle = '#8c3b3b'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#d9c59a'; x.lineWidth = 6; x.strokeRect(10, 10, 108, 108); x.fillStyle = '#d9c59a'; x.font = 'bold 70px "Baloo 2", sans-serif'; x.textAlign = 'center'; x.fillText('★', 64, 90); });
    g.add(mesh(rbox(.05, .05, .05, .006), std('#ffffff', {map: side, roughness: .8}), 0, .025, 0));
    const lid = new THREE.Group(); lid.position.set(0, .05, -.026); g.add(lid); lid.add(mesh(rbox(.052, .006, .052, .002), std('#5a6f8c', {roughness: .8}), 0, .003, .026));
    const crank = new THREE.Group(); crank.position.set(.027, .028, 0); g.add(crank);
    const ax = mesh(new THREE.CylinderGeometry(.002, .002, .012, 6), std('#c8b27a', {metalness: .4}), .006, 0, 0); ax.rotation.z = Math.PI / 2; crank.add(ax);
    crank.add(mesh(rbox(.003, .014, .003, .001), std('#c8b27a', {metalness: .4}), .012, .006, 0)); crank.add(mesh(new THREE.SphereGeometry(.004, 8, 6), std('#8c3b3b'), .014, .013, 0));
    const pop = new THREE.Group(); pop.position.y = .03; g.add(pop);
    const coil = []; for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 14; coil.push(new THREE.Vector3(Math.cos(a) * .01, i / 80 * .05, Math.sin(a) * .01)); }
    pop.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 240, .0012, 4), std('#b9b4ac', {metalness: .5, roughness: .4})));
    const head = new THREE.Group(); head.position.y = .062; pop.add(head);
    head.add(mesh(new THREE.SphereGeometry(.016, 20, 14), std('#e9d6c0', {roughness: .9})));
    for (const sx of [-1, 1]) head.add(mesh(new THREE.SphereGeometry(.003, 8, 6), std('#2b1d33'), sx * .006, .003, .014));
    head.add(mesh(new THREE.TorusGeometry(.005, .0012, 5, 12, Math.PI), std('#8c3b3b'), 0, -.004, .0145).rotateZ(Math.PI));
    head.add(mesh(new THREE.ConeGeometry(.012, .024, 16), std('#6c9a6e', {roughness: .9}), 0, .024, 0)); head.add(mesh(new THREE.SphereGeometry(.004, 8, 6), std('#c9a54e'), 0, .037, 0));
    const ruff = mesh(new THREE.TorusGeometry(.013, .004, 6, 16), std('#d9c59a', {roughness: 1}), 0, -.015, 0); ruff.rotation.x = Math.PI / 2; head.add(ruff);
    pop.scale.set(1, .02, 1); pop.visible = false; let k = 0, awake = false;
    g.userData.wake = () => { awake = true; pop.visible = true; };
    g.userData.tick = (now, dt) => { if (!awake) { crank.rotation.x = Math.sin(now * 2) * .2; return; } k = Math.min(1, k + dt * 2.5); lid.rotation.x = -k * 2.1; const b = 1 + Math.sin(k * Math.PI * 3) * (1 - k) * .5; pop.scale.set(1, Math.max(.02, k * b), 1); head.rotation.z = Math.sin(now * 3) * .25; crank.rotation.x += dt * 4; };
    return g;
  }
  // Penna som rullar. Längs x.
  function pencil(len = .1, c = '#c9a54e') {
    const g = new THREE.Group(), roll = new THREE.Group(); g.add(roll); roll.position.y = .008;
    const body = mesh(new THREE.CylinderGeometry(.008, .008, len, 6), std(c, {roughness: .7})); body.rotation.z = Math.PI / 2; roll.add(body);
    const wood = mesh(new THREE.ConeGeometry(.008, .022, 6), std('#d9b98a', {roughness: .9})); wood.rotation.z = -Math.PI / 2; wood.position.x = len / 2 + .011; roll.add(wood);
    const tip = mesh(new THREE.ConeGeometry(.0028, .007, 6), std('#3a3a3c')); tip.rotation.z = -Math.PI / 2; tip.position.x = len / 2 + .0185; roll.add(tip);
    const er = mesh(new THREE.CylinderGeometry(.0076, .0076, .014, 14), std('#c78f8f', {roughness: 1})); er.rotation.z = Math.PI / 2; er.position.x = -len / 2 - .007; roll.add(er);
    const band = mesh(new THREE.CylinderGeometry(.0083, .0083, .006, 14), std('#b9b4ac', {metalness: .5})); band.rotation.z = Math.PI / 2; band.position.x = -len / 2 + .001; roll.add(band);
    g.userData.roll = roll; return g;
  }
  // Laddarkontakt där sladden börjar.
  function plug() {
    const g = new THREE.Group(), w = std('#e6e2da', {roughness: .5});
    g.add(mesh(rbox(.03, .022, .036, .006), w, 0, .011, 0));
    for (const sx of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(.0018, .0018, .014, 8), std('#b9b4ac', {metalness: .7}), sx * .007, .011, -.024).rotateX(Math.PI / 2));
    return g;
  }
  // Glödlampa på julbelysningen.
  function bulb(c = '#e8c27a', big = false) {
    const g = new THREE.Group(), s = big ? 1.9 : 1;
    g.add(mesh(new THREE.CylinderGeometry(.003 * s, .003 * s, .006 * s, 8), std('#3e5532'), 0, -.003 * s, 0));
    const gl = mesh(new THREE.SphereGeometry(.0055 * s, 12, 10), new THREE.MeshStandardMaterial({color: col(c), emissive: col(c), emissiveIntensity: big ? 1.1 : .6, roughness: .2, transparent: true, opacity: .92}));
    gl.scale.y = 1.5; gl.position.y = -.011 * s; g.add(gl);
    const sp = glow(c, .03 * s, big ? .55 : .3); sp.position.y = -.011 * s; g.add(sp);
    g.userData.keepGlow = true; return g;
  }
  // Stickad vante som linbanegondol. Golvet ligger på y = 0.
  function mitten() {
    const g = new THREE.Group();
    const knit = canvasTex(128, 128, (x, W, H) => { x.fillStyle = '#7a3434'; x.fillRect(0, 0, W, H); for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) { x.fillStyle = (r > 9 && r < 12) ? '#d9c59a' : (r + c) % 7 === 0 ? '#8e4545' : '#9c4646'; x.beginPath(); x.ellipse(c * 8 + 4, r * 8 + 4, 3.3, 4.4, (c % 2 ? .5 : -.5), 0, 7); x.fill(); } });
    knit.wrapS = knit.wrapT = THREE.RepeatWrapping; knit.repeat.set(5, 2);
    const m = std('#ffffff', {map: knit, roughness: 1, side: THREE.DoubleSide}), pts = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector2(.004 + .074 * Math.sin(Math.min(1, t * 1.8) * Math.PI / 2) * (1 - .1 * t), -.012 + t * .07)); }
    const body = mesh(new THREE.LatheGeometry(pts, 40), m); body.scale.set(1, 1, .82); g.add(body);
    const th = mesh(new THREE.SphereGeometry(.024, 18, 14), m, .072, .03, 0); th.scale.set(.7, 1.3, .7); th.rotation.z = -.5; g.add(th);
    const cuff = mesh(new THREE.TorusGeometry(.071, .009, 10, 40), std('#ffffff', {map: noiseTex('#e8e0d0', ['#cfc6b4', '#f6f1e6'], 800, 128), roughness: 1})); cuff.rotation.x = Math.PI / 2; cuff.scale.set(1, .82, 1); cuff.position.y = .058; g.add(cuff);
    const pin = new THREE.Group(); pin.position.y = .13; g.add(pin); const wd = std('#ffffff', {map: woodTex('#c9a777', '#8a6a44'), roughness: .9});
    for (const sx of [-1, 1]) { const a = mesh(rbox(.008, .05, .012, .003), wd, sx * .0045, 0, 0); a.rotation.z = sx * .08; pin.add(a); }
    pin.add(mesh(new THREE.TorusGeometry(.005, .0012, 6, 12), std('#b9b4ac', {metalness: .6}), 0, -.005, 0));
    for (const sx of [-1, 1]) { const c = []; for (let k = 0; k <= 6; k++) { const t = k / 6; c.push(new THREE.Vector3(sx * .06 * (1 - t), .058 + t * .05, 0)); } g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 12, .0016, 5), std('#d8ccb4', {roughness: 1}))); }
    return g;
  }
  // Grön skärmatta med rutnät. Ovansidan ligger på y = h.
  function cuttingMat(w = .36, d = .56, h = .006) {
    const tex = canvasTex(512, 512, (x, W, H) => { x.fillStyle = '#4f6b55'; x.fillRect(0, 0, W, H); x.strokeStyle = 'rgba(220,235,220,.35)'; x.lineWidth = 1; for (let i = 0; i <= 32; i++) { x.beginPath(); x.moveTo(i * 16, 0); x.lineTo(i * 16, H); x.stroke(); x.beginPath(); x.moveTo(0, i * 16); x.lineTo(W, i * 16); x.stroke(); } x.strokeStyle = 'rgba(230,200,120,.4)'; x.lineWidth = 2; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, H); x.stroke(); } });
    const g = new THREE.Group(); g.add(mesh(rbox(w, h, d, .002), std('#ffffff', {map: tex, roughness: .8}), 0, h / 2, 0)); return g;
  }
  // Pysselbyrå: trälåda med lådfronter. Lådorna byggs för sig.
  function drawer(w = .076, h = .06, d = .12, c = '#9fb0c0') {
    const g = new THREE.Group(), wd = std('#ffffff', {map: woodTex('#c9a777', '#8a6a44'), roughness: .9});
    g.add(mesh(rbox(w - .006, h - .008, d, .002), wd, 0, h / 2, 0));
    const front = mesh(rbox(w, h, .01, .003), std('#ffffff', {map: noiseTex(c, ['rgba(0,0,0,.15)', 'rgba(255,255,255,.15)'], 400, 64), roughness: .85}), 0, h / 2, d / 2 - .004); g.add(front);
    g.add(mesh(new THREE.SphereGeometry(.006, 12, 10), std('#c9a54e', {metalness: .5, roughness: .4}), 0, h / 2, d / 2 + .004));
    return g;
  }
  return {shelf, sponge, mouseHole, spool, fan, pillowWall, jackBox, pencil, plug, bulb, mitten, cuttingMat, drawer, woodTex, noiseTex, fluffTex, rbox, book, star, button, candle, seesaw, plate, cage, block, books, dustTower, dustBunny, musicBox, robot, lift, pinwheel, bell, bucket, sketchbook, king, wishlist, lava, glow, glowTex, canvasTex, std, col};
})();
