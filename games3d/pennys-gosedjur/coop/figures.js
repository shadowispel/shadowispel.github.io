// Detaljerade figurer och leksaker: tyg, stickat, trä och glas med riktig struktur.
// Allt är byggt för att se ut som saker i ett barnrum: lite slitet, mjukt och handgjort.
window.Figs = (() => {
  const V2 = (x, y) => new THREE.Vector2(x, y), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const col = c => new THREE.Color(c);
  const tex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);
  const shade = (hex, k) => { const c = col(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };

  // --- tygstrukturer ---
  // Filt/plysch: korta fibrer åt alla håll, lite fläckigt. Samma bild används som bump så att ytan blir luddig.
  function feltPair(base, n = 5000, size = 256) {
    const draw = (x, w, h, grey) => {
      x.fillStyle = grey ? '#808080' : base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { x.globalAlpha = .06; x.fillStyle = rnd() < .5 ? (grey ? '#000' : shade(base, .82)) : (grey ? '#fff' : shade(base, 1.12)); x.beginPath(); x.arc(rnd() * w, rnd() * h, 10 + rnd() * 30, 0, 7); x.fill(); }
      for (let i = 0; i < n; i++) { const a = rnd() * 7, l = 2 + rnd() * 5, px = rnd() * w, py = rnd() * h; x.globalAlpha = .18 + rnd() * .25; x.strokeStyle = rnd() < .5 ? (grey ? '#3a3a3a' : shade(base, .75)) : (grey ? '#d0d0d0' : shade(base, 1.22)); x.lineWidth = .7; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a + 1) * l * .5, py + Math.sin(a + 1) * l * .5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
      x.globalAlpha = 1;
    };
    return {map: tex(size, size, (x, w, h) => draw(x, w, h, false)), bump: tex(size, size, (x, w, h) => draw(x, w, h, true), false)};
  }
  const felt = (base, o = {}) => { const p = feltPair(base, o.n); const m = new THREE.MeshStandardMaterial({color: 0xffffff, map: p.map, bumpMap: p.bump, bumpScale: o.bump || .0012, roughness: 1, metalness: 0}); if (o.rep) { p.map.repeat.set(o.rep, o.rep); p.bump.repeat.set(o.rep, o.rep); } return m; };
  // Stickat: rader med små V (slätstickning), ränder och resår.
  function knit(cols, o = {}) {
    const W = 256, H = 256, cw = o.cw || 8, rh = o.rh || 7, stripe = o.stripe || 6;
    const draw = (x, grey) => {
      x.fillStyle = grey ? '#555' : shade(cols[0], .7); x.fillRect(0, 0, W, H);
      for (let r = 0; r * rh < H; r++) { const c = cols[Math.floor(r / stripe) % cols.length];
        for (let k = 0; k * cw < W; k++) { const px = k * cw, py = r * rh, j = (rnd() - .5) * .08;
          for (const s of [-1, 1]) { x.fillStyle = grey ? '#cfcfcf' : shade(c, 1 + j); x.beginPath(); x.ellipse(px + cw / 2 + s * cw * .22, py + rh * .55, cw * .26, rh * .62, s * -.5, 0, 7); x.fill();
            if (!grey) { x.fillStyle = shade(c, 1.15 + j); x.beginPath(); x.ellipse(px + cw / 2 + s * cw * .25, py + rh * .4, cw * .1, rh * .3, s * -.5, 0, 7); x.fill(); } } } }
      for (let i = 0; i < 700; i++) { x.globalAlpha = .2; x.strokeStyle = grey ? '#fff' : '#ffffff'; x.lineWidth = .5; const px = rnd() * W, py = rnd() * H; x.beginPath(); x.moveTo(px, py); x.lineTo(px + rnd() * 4 - 2, py + rnd() * 4 - 2); x.stroke(); } x.globalAlpha = 1;
    };
    const map = tex(W, H, x => draw(x, false)), bump = tex(W, H, x => draw(x, true), false);
    if (o.rep) { map.repeat.set(o.rep[0], o.rep[1]); bump.repeat.set(o.rep[0], o.rep[1]); }
    return new THREE.MeshStandardMaterial({color: 0xffffff, map, bumpMap: bump, bumpScale: .0016, roughness: 1});
  }
  // Målat trä med kantstötta fläckar där träet syns igenom.
  function paintedWood(paint, wood = '#c7a57a') {
    const t = tex(256, 256, (x, w, h) => {
      x.fillStyle = wood; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { x.strokeStyle = shade(wood, .7); x.globalAlpha = .3; x.lineWidth = 1 + rnd() * 2; x.beginPath(); const y = rnd() * h; x.moveTo(0, y); for (let k = 0; k <= 8; k++) x.lineTo(k * w / 8, y + Math.sin(k + i) * 3); x.stroke(); }
      x.globalAlpha = 1; x.fillStyle = paint; x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 26; i++) { x.beginPath(); const px = rnd() * w, py = rnd() < .5 ? rnd() * 18 : h - rnd() * 18; x.ellipse(px, py, 3 + rnd() * 10, 2 + rnd() * 5, rnd() * 3, 0, 7); x.fill(); }
      x.globalCompositeOperation = 'destination-over'; x.fillStyle = wood; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 300; i++) { x.globalAlpha = .08; x.fillStyle = rnd() < .5 ? '#000' : '#fff'; x.fillRect(rnd() * w, rnd() * h, 2, 2); } x.globalAlpha = 1;
    });
    return new THREE.MeshStandardMaterial({color: 0xffffff, map: t, roughness: .62});
  }
  const mat = (c, r = .8, o = {}) => new THREE.MeshStandardMaterial(Object.assign({color: col(c), roughness: r, metalness: 0}, o));
  const M = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
  const ell = (r, sx, sy, sz, m, seg = 28) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * .7)), m); o.scale.set(sx, sy, sz); return o; };

  // Sömnad: korta stygn längs en kurva, med mellanrum (förstygn).
  function stitches(curve, n, m, r = .00045, gap = .45) {
    const g = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1 - gap) / n, pa = curve.getPointAt(a), pb = curve.getPointAt(Math.min(1, b));
      const len = pa.distanceTo(pb); if (len < 1e-5) continue;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 5), m); s.position.copy(pa).add(pb).multiplyScalar(.5);
      s.quaternion.setFromUnitVectors(V3(0, 1, 0), pb.clone().sub(pa).normalize()); g.add(s);
    }
    return g;
  }
  // En knapp med två hål och en tråd i kors, används som ögon.
  function buttonEye(r, c = '#151213', thread = '#e8dcc6') {
    const g = new THREE.Group();
    const prof = [V2(0, 0), V2(r * .98, 0), V2(r, r * .25), V2(r * .92, r * .42), V2(r * .7, r * .38), V2(r * .55, r * .3), V2(0, r * .3)];
    const b = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), mat(c, .22, {metalness: .05})); b.rotation.x = Math.PI / 2; g.add(b);
    for (const s of [-1, 1]) { const h = M(new THREE.CylinderGeometry(r * .13, r * .13, r * .1, 10), mat('#050404', .6), s * r * .3, 0, r * .3); h.rotation.x = Math.PI / 2; g.add(h); }
    const th = mat(thread, .9);
    for (const a of [.6, -.6]) { const t = M(new THREE.BoxGeometry(r * .78, r * .09, r * .09), th, 0, 0, r * .34); t.rotation.z = a * .25; g.add(t); }
    g.userData.keepGlow = true;
    return g;
  }

  // ===================== Muslina, den gamla tygmusen i väggen =====================
  function mouse() {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const fur = felt('#9c938c', {bump: .0016}), furD = felt('#857b75'), inner = felt('#d8a7a0', {bump: .0008}), belly = felt('#c4b8ab'), pink = felt('#c98d8a');
    const thread = mat('#efe3cc', .9), threadD = mat('#5d524c', .9);
    // kropp: päronform, lite tillplattad bak
    const prof = [V2(0, 0), V2(.012, .0005), V2(.019, .004), V2(.0225, .011), V2(.022, .019), V2(.019, .027), V2(.0145, .034), V2(.008, .039), V2(0, .041)];
    const torso = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), fur); torso.scale.z = .92; body.add(torso);
    const bel = ell(.0128, .9, 1.05, .42, belly); bel.position.set(0, .0155, .0168); body.add(bel);
    // sömmen runt magen
    { const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2; pts.push(V3(Math.sin(a) * .0112, .0155 + Math.cos(a) * .0132, .0205 - Math.abs(Math.sin(a)) * .0025 - Math.max(0, Math.cos(a)) * .0012)); }
      body.add(stitches(new THREE.CatmullRomCurve3(pts, true), 34, thread)); }
    // sidosöm på kroppen
    for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 12; i++) { const k = i / 12, p = new THREE.Vector2(); const y = .002 + k * .036; let rr = 0; for (let j = 1; j < prof.length; j++) if (prof[j].y >= y) { const a = prof[j - 1], b = prof[j], t = (y - a.y) / (b.y - a.y); rr = a.x + (b.x - a.x) * t; break; } pts.push(V3(s * (rr + .0004), y, -.003)); }
      body.add(stitches(new THREE.CatmullRomCurve3(pts), 14, threadD, .0004)); }
    // fötter med rosa trampdynor
    for (const s of [-1, 1]) { const f = ell(.0075, 1, .55, 1.45, furD); f.position.set(s * .009, .003, .016); body.add(f); const pad = ell(.004, 1, .3, 1.2, pink); pad.position.set(s * .009, .0028, .0262); pad.rotation.x = -1.2; body.add(pad); }
    // armar som håller en stoppnål som käpp
    const armL = new THREE.Group(), armR = new THREE.Group();
    for (const [a, s] of [[armL, -1], [armR, 1]]) { a.position.set(s * .019, .028, .004); const up = ell(.0048, 1, 2.2, 1, fur); up.position.y = -.008; a.add(up); const paw = ell(.0042, 1.1, .9, 1.1, pink); paw.position.y = -.017; a.add(paw); a.rotation.z = s * .35; body.add(a); }
    armR.rotation.x = -.5;
    const needle = new THREE.Group(); needle.add(M(new THREE.CylinderGeometry(.0009, .0004, .052, 10), mat('#b8b4ac', .3, {metalness: .7}), 0, .026 - .02, 0));
    const eye = new THREE.Mesh(new THREE.TorusGeometry(.0014, .0004, 6, 14), mat('#b8b4ac', .3, {metalness: .7})); eye.position.y = .03; needle.add(eye);
    const yarnT = new THREE.Mesh(new THREE.TorusGeometry(.0028, .0008, 6, 16), mat('#b05a4c', .9)); yarnT.position.y = .027; yarnT.rotation.x = 1.2; needle.add(yarnT);
    needle.position.set(0, -.019, .002); needle.rotation.x = .5; armR.add(needle);
    // stickad sjal runt axlarna, med fransar
    const shawlM = knit(['#7d8fa3', '#a89a84', '#8e6e6a'], {stripe: 3, cw: 10, rh: 8, rep: [3, 1]});
    const shawl = new THREE.Mesh(new THREE.TorusGeometry(.0158, .0042, 10, 32), shawlM); shawl.position.y = .0335; shawl.rotation.x = Math.PI / 2 + .25; shawl.scale.set(1, .95, .7); body.add(shawl);
    { const knot = ell(.0036, 1.2, 1, .8, shawlM); knot.position.set(.007, .0318, .0168); body.add(knot); for (const s2 of [-1, 1]) { const e = ell(.0028, .8, 1.9, .5, shawlM); e.position.set(.007 + s2 * .0026, .026, .0178); e.rotation.z = s2 * .3; body.add(e); } }
    // huvud
    const head = new THREE.Group(); head.position.set(0, .0475, .003); head.scale.setScalar(1.17); body.add(head);
    head.add(ell(.0158, 1, .9, 1, fur, 32));
    const snout = ell(.0105, .82, .72, 1.35, fur, 28); snout.position.set(0, -.003, .0125); head.add(snout);
    const chin = ell(.008, .9, .55, 1.1, belly); chin.position.set(0, -.0075, .0125); head.add(chin);
    const nose = ell(.0032, 1.2, 1, 1, mat('#7a4a4a', .55)); nose.position.set(0, -.0012, .0262); head.add(nose);
    { const pts = [V3(0, .0108, .002), V3(0, .0105, .011), V3(0, .005, .02), V3(0, .001, .025)]; head.add(stitches(new THREE.CatmullRomCurve3(pts), 7, threadD, .00038)); }
    // mun: ett broderat streck
    { const pts = [V3(-.0045, -.0072, .0205), V3(-.0015, -.0084, .0222), V3(0, -.0072, .0232), V3(.0015, -.0084, .0222), V3(.0045, -.0072, .0205)]; head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, .0004, 5), mat('#3b2c2a', .9))); }
    // knappögon
    const eyes = [];
    for (const s of [-1, 1]) { const e = buttonEye(.0032); e.position.set(s * .0068, .0035, .0137); e.lookAt(e.position.clone().add(V3(s * .55, .15, 1))); head.add(e); eyes.push(e); }
    // glasögon i ståltråd på nosen
    const wire = mat('#9c8a66', .35, {metalness: .6});
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(.0042, .00045, 6, 22), wire); r.position.set(s * .0058, .0032, .0178); r.lookAt(r.position.clone().add(V3(s * .3, 0, 1))); head.add(r);
      const arm = M(new THREE.CylinderGeometry(.0003, .0003, .013, 4), wire, s * .0102, .0045, .011); arm.rotation.x = Math.PI / 2; arm.rotation.y = s * .25; head.add(arm); }
    { const br = new THREE.Mesh(new THREE.TorusGeometry(.0018, .00045, 5, 10, Math.PI), wire); br.position.set(0, .0042, .0192); head.add(br); }
    // morrhår
    const wh = mat('#e6dcc8', .6);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const w = M(new THREE.CylinderGeometry(.00018, .0001, .019, 3), wh, s * .012, -.002 - i * .0015, .02); w.rotation.z = s * (Math.PI / 2 + (i - 1) * .2); w.rotation.y = s * -.35; head.add(w); }
    // stora runda öron, lite kupade, med kantsöm
    const ears = [];
    for (const s of [-1, 1]) { const ear = new THREE.Group(); ear.position.set(s * .0118, .0118, -.002);
      const out = ell(.0118, 1, 1, .2, fur); ear.add(out); const inn = ell(.0088, 1, 1, .12, inner); inn.position.z = .0016; ear.add(inn);
      const rim = []; for (let i = 0; i <= 30; i++) { const a = i / 30 * Math.PI * 2; rim.push(V3(Math.cos(a) * .0103, Math.sin(a) * .0103, .0021)); } ear.add(stitches(new THREE.CatmullRomCurve3(rim, true), 24, threadD, .00035));
      ear.rotation.set(-.15, s * -.35, s * -.5); head.add(ear); ears.push(ear); }
    // en lapp i örat där tyget har gått sönder och lagats
    { const patch = new THREE.Mesh(new THREE.CircleGeometry(.003, 5), felt('#b9a27a')); patch.position.set(.0035, -.003, .0024); ears[1].add(patch);
      const pts = []; for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI * 2; pts.push(V3(.0035 + Math.cos(a) * .003, -.003 + Math.sin(a) * .003, .0026)); } }
    // svans: en kedja av leder som kan svaja mjukt
    const tail = new THREE.Group(); tail.position.set(0, .006, -.019); body.add(tail);
    const segs = []; let parent = tail; const tailM = felt('#c3a29b', {bump: .0006});
    for (let i = 0; i < 11; i++) { const sg = new THREE.Group(); sg.position.set(0, i ? .0055 : 0, 0); const rr = .0022 - i * .00013;
      const c = M(new THREE.CylinderGeometry(rr * .9, rr, .0058, 8), tailM, 0, .0029, 0); sg.add(c); sg.add(M(new THREE.SphereGeometry(rr * .95, 8, 6), tailM)); parent.add(sg); segs.push(sg); parent = sg; }
    tail.rotation.x = -1.95;
    root.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
    root.userData.keepGlow = true;
    root.userData.lookAt = null;
    let twitch = 0, twT = 1.5;
    root.userData.tick = (now, dt) => {
      dt = dt || .016;
      const br = Math.sin(now * 2.1) * .5 + .5;
      torso.scale.set(1 + br * .018, 1 - br * .01, .92 + br * .018); bel.scale.z = .5 + br * .03;
      body.position.y = br * .0006;
      // titta mot den närmaste spelaren
      let yaw = Math.sin(now * .5) * .3, pitch = Math.sin(now * .37) * .08 - .05;
      if (root.userData.lookAt) { const p = root.worldToLocal(root.userData.lookAt.clone()); yaw = Math.max(-1, Math.min(1, Math.atan2(p.x, p.z))); pitch = Math.max(-.4, Math.min(.3, -Math.atan2(p.y - .05, Math.hypot(p.x, p.z)))) * .6; }
      head.rotation.y += (yaw - head.rotation.y) * Math.min(1, dt * 4); head.rotation.x += (pitch - head.rotation.x) * Math.min(1, dt * 4);
      head.rotation.z = Math.sin(now * .8) * .06;
      twT -= dt; if (twT < 0) { twitch = 1; twT = 1.2 + Math.random() * 3; } twitch = Math.max(0, twitch - dt * 6);
      ears.forEach((e, i) => { const s = i ? 1 : -1; e.rotation.z = s * -.5 + s * Math.sin(twitch * Math.PI) * (i === 1 ? .35 : .1); e.rotation.x = -.15 + Math.sin(now * 1.3 + i) * .04; });
      segs.forEach((sg, i) => { sg.rotation.z = Math.sin(now * 2.2 - i * .45) * .12; sg.rotation.x = .1 + Math.sin(now * 1.1 - i * .3) * .05; });
      armR.rotation.x = -.5 + Math.sin(now * 1.4) * .05; armL.rotation.z = -.35 - br * .06;
    };
    return root;
  }

  // ===================== Leksaker i det hemliga förrådet =====================
  // Glaskula med en vriden färgslinga och små luftbubblor inuti.
  function marble(r = .018, c = '#c9744e') {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.MeshPhysicalMaterial({color: col('#cfe0e4'), roughness: .04, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, transparent: true, opacity: .38, depthWrite: false}));
    glass.renderOrder = 2; glass.position.y = r; g.add(glass);
    const pts = []; for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * Math.PI * 3; pts.push(V3(Math.cos(a) * r * .32 * Math.sin(t * Math.PI), r + (t - .5) * r * 1.5, Math.sin(a) * r * .32 * Math.sin(t * Math.PI))); }
    const ribbonM = mat(c, .35); const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, r * .14, 8), ribbonM); rib.scale.z = .45; g.add(rib);
    const pts2 = pts.map(p => V3(-p.x, p.y, -p.z)); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 90, r * .09, 8), mat('#e8d6a6', .35)));
    for (let i = 0; i < 7; i++) { const b = M(new THREE.SphereGeometry(r * (.03 + rnd() * .04), 8, 6), mat('#ffffff', .1, {transparent: true, opacity: .6}), (rnd() - .5) * r, r + (rnd() - .5) * r, (rnd() - .5) * r); g.add(b); }
    const hl = M(new THREE.SphereGeometry(r * .16, 10, 8), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .55}), -r * .4, r * 1.45, r * .55); hl.scale.set(1, .6, .4); g.add(hl);
    g.userData.keepGlow = true; return g;
  }
  // Byggkloss i plast: knoppar med fasad kant, ihålig undersida med rör, slitna repor.
  function brick(c = '#9a4a42', nx = 4, nz = 2) {
    const g = new THREE.Group(), u = .016, h = .019, w = nx * u, d = nz * u;
    const scr = tex(128, 64, (x, W, H) => { x.fillStyle = c; x.fillRect(0, 0, W, H); for (let i = 0; i < 40; i++) { x.globalAlpha = .12 + rnd() * .15; x.strokeStyle = rnd() < .6 ? '#ffffff' : '#000000'; x.lineWidth = .6; x.beginPath(); const px = rnd() * W, py = rnd() * H; x.moveTo(px, py); x.lineTo(px + (rnd() - .5) * 16, py + (rnd() - .5) * 5); x.stroke(); } x.globalAlpha = 1; });
    const pm = new THREE.MeshStandardMaterial({color: 0xffffff, map: scr, roughness: .38});
    const shell = new THREE.Mesh(Props.rbox(w, h, d, .0012, 2), pm); shell.position.y = h / 2 + .0015; g.add(shell);
    const inner = mat(shade(c, .55), .5); const under = M(new THREE.BoxGeometry(w - .003, .0016, d - .003), inner, 0, .0009, 0); g.add(under);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const sx = -w / 2 + u / 2 + i * u, sz = -d / 2 + u / 2 + j * u;
      const prof = [V2(0, 0), V2(.0048, 0), V2(.0048, .0026), V2(.0045, .0031), V2(.0038, .0033), V2(0, .0033)];
      const st = new THREE.Mesh(new THREE.LatheGeometry(prof, 22), pm); st.position.set(sx, h + .0015, sz); g.add(st);
    }
    for (let i = 1; i < nx; i++) { const t = M(new THREE.CylinderGeometry(.0034, .0034, .0012, 14, 1, true), inner, -w / 2 + i * u, .0012, 0); g.add(t); }
    g.rotation.z = .02; return g;
  }
  // Leksaksbil i trä att dra efter sig: kantstött målarfärg, hjul med gummiring, snöre.
  function toyCar(c = '#b5564a') {
    const g = new THREE.Group(), paint = paintedWood(c), wood = new THREE.MeshStandardMaterial({color: 0xffffff, map: Props.woodTex('#c9a27a', '#8a6848'), roughness: .7});
    const bodyM = new THREE.Mesh(Props.rbox(.07, .018, .032, .006, 3), paint); bodyM.position.y = .019; g.add(bodyM);
    const cab = new THREE.Mesh(Props.rbox(.034, .018, .028, .006, 3), paint); cab.position.set(-.008, .034, 0); g.add(cab);
    const win = mat('#2f3a40', .2, {metalness: .1});
    for (const s of [-1, 1]) { const w = M(Props.rbox(.024, .009, .001, .0025), win, -.008, .036, s * .0142); g.add(w); }
    { const w = M(Props.rbox(.001, .009, .021, .0025), win, .0092, .036, 0); g.add(w); }
    for (const s of [-1, 1]) { const l = M(new THREE.CylinderGeometry(.0032, .0032, .0018, 14), mat('#e8cf8a', .3, {emissive: col('#4a3a10')}), .0352, .021, s * .01); l.rotation.z = Math.PI / 2; g.add(l); }
    const bump = M(Props.rbox(.004, .006, .034, .002), wood, .036, .013, 0); g.add(bump);
    const tireM = mat('#2a2523', .85), hubM = paintedWood('#d6c49a', '#c9a27a');
    for (const [a, b] of [[-.022, -.018], [.022, -.018], [-.022, .018], [.022, .018]]) {
      const wg = new THREE.Group(); wg.position.set(a, .0095, b); wg.rotation.x = Math.PI / 2;
      const prof = [V2(0, -.0035), V2(.0072, -.0035), V2(.0085, -.0025), V2(.0088, 0), V2(.0085, .0025), V2(.0072, .0035), V2(0, .0035)];
      wg.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 26), wood));
      const tire = new THREE.Mesh(new THREE.TorusGeometry(.0084, .0021, 8, 28), tireM); tire.rotation.x = Math.PI / 2; wg.add(tire);
      const hub = M(new THREE.CylinderGeometry(.0028, .0028, .0082, 14), hubM, 0, 0, 0); wg.add(hub);
      g.add(wg); }
    // snöre med en träkula i änden
    const pts = [V3(.038, .013, 0), V3(.05, .005, .004), V3(.07, .0015, .012), V3(.095, .0015, .006), V3(.11, .0015, -.01)];
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .0008, 5), mat('#d8c8a8', 1)));
    g.add(M(new THREE.SphereGeometry(.004, 14, 10), paintedWood('#c74b3c'), .113, .004, -.012));
    return g;
  }
  // Ensam docksko i lack: sula, tåhätta, häl, slejf med en liten knapp.
  function dollShoe(c = '#a24d4a') {
    const g = new THREE.Group(), lack = new THREE.MeshPhysicalMaterial({color: col(c), roughness: .32, clearcoat: .8, clearcoatRoughness: .25}), sole = mat('#e3d8c4', .8);
    const sh = new THREE.Shape(); sh.moveTo(-.018, 0); sh.bezierCurveTo(-.018, .0085, -.006, .0095, .006, .0085); sh.bezierCurveTo(.02, .0075, .022, .0035, .022, 0); sh.bezierCurveTo(.022, -.0035, .02, -.0075, .006, -.0085); sh.bezierCurveTo(-.006, -.0095, -.018, -.0085, -.018, 0);
    const soleG = new THREE.ExtrudeGeometry(sh, {depth: .0022, bevelEnabled: true, bevelThickness: .0006, bevelSize: .0006, bevelSegments: 2, curveSegments: 24}); soleG.rotateX(-Math.PI / 2);
    g.add(new THREE.Mesh(soleG, sole));
    const toe = new THREE.Mesh(new THREE.SphereGeometry(.0098, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), lack); toe.scale.set(1.35, .9, .92); toe.position.set(.01, .0028, 0); g.add(toe);
    const heel = new THREE.Mesh(new THREE.CylinderGeometry(.0088, .0088, .0085, 26, 1, true, Math.PI * .5, Math.PI), lack); heel.scale.set(1.1, 1, 1); heel.position.set(-.009, .0068, 0); heel.material.side = THREE.DoubleSide; g.add(heel);
    const lining = M(new THREE.CircleGeometry(.008, 20), mat('#e8dccb', .9), -.004, .0031, 0); lining.rotation.x = -Math.PI / 2; lining.scale.set(1.5, .95, 1); g.add(lining);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(.0088, .0011, 6, 20, Math.PI), lack); strap.position.set(-.002, .0045, 0); strap.rotation.y = Math.PI / 2; strap.scale.set(1, 1, 1); g.add(strap);
    const btn = M(new THREE.CylinderGeometry(.0016, .0016, .0008, 12), mat('#e8dcc0', .3), -.002, .0048, .0089); btn.rotation.x = Math.PI / 2; g.add(btn);
    g.userData.keepGlow = true; return g;
  }
  // Gammal randig strumpa som ligger tillplattad på golvet: resår, häl och tå.
  function sock() {
    const knitM = knit(['#a8a0b4', '#d9cfc2', '#8a7d92'], {stripe: 4, rep: [1, 3]}), ribM = knit(['#d9cfc2'], {cw: 6, rh: 9, rep: [1, 1]});
    const pts = [V3(0, .006, 0), V3(.03, .006, .002), V3(.055, .006, .0), V3(.068, .006, .012), V3(.072, .006, .03), V3(.072, .006, .055), V3(.07, .006, .07)];
    const curve = new THREE.CatmullRomCurve3(pts);
    const radius = t => (.0105 + (t > .35 && t < .55 ? .002 : 0)) * (t > .93 ? Math.sqrt(Math.max(.05, (1 - t) / .07)) : 1);
    const seg = 90, rad = 14, pos = [], uv = [], idx = [];
    const frames = curve.computeFrenetFrames(seg, false);
    for (let i = 0; i <= seg; i++) { const t = i / seg, p = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i], r = radius(t);
      for (let j = 0; j <= rad; j++) { const a = j / rad * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const v = V3().addScaledVector(N, ca * r).addScaledVector(B, sa * r); v.y *= .42; const wob = Math.sin(t * 40 + j) * .0006;
        pos.push(p.x + v.x + wob, Math.max(.0005, p.y + v.y), p.z + v.z); uv.push(j / rad, t * 3); } }
    for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const g = new THREE.Group(); g.add(new THREE.Mesh(geo, knitM));
    // resårkant vid öppningen
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(.0105, .0026, 8, 26), ribM); cuff.position.set(-.001, .006, 0); cuff.rotation.y = Math.PI / 2; cuff.scale.set(1, .44, 1); g.add(cuff);
    // en mörkare häl- och tålapp
    
    const tp = curve.getPointAt(.95); const toe = ell(.0098, 1, .4, 1.05, knit(['#6c5f73'], {cw: 7, rh: 6})); toe.position.copy(tp); toe.position.y = .0045; g.add(toe);
    // ett litet hål med en tråd som hänger ut
    const hole = M(new THREE.CircleGeometry(.0022, 10), mat('#2a2426', 1), .06, .0105, .005); hole.rotation.x = -Math.PI / 2; g.add(hole);
    const tpts = [V3(.06, .0108, .005), V3(.064, .011, .001), V3(.07, .004, -.006), V3(.078, .0008, -.008)]; g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tpts), 20, .00045, 4), mat('#a8a0b4', 1)));
    return g;
  }
  // Snurra i målat trä med ränder.
  function spinTop() {
    const t = tex(256, 64, (x, w, h) => { const cs = ['#b5564a', '#e0cf9e', '#5f7f9e', '#e0cf9e']; for (let i = 0; i < 8; i++) { x.fillStyle = cs[i % 4]; x.fillRect(0, i * h / 8, w, h / 8 + 1); } for (let i = 0; i < 200; i++) { x.globalAlpha = .1; x.fillStyle = '#000'; x.fillRect(rnd() * w, rnd() * h, 2, 1); } });
    t.wrapS = THREE.RepeatWrapping;
    const prof = [V2(0, 0), V2(.002, .001), V2(.008, .006), V2(.016, .013), V2(.019, .017), V2(.017, .02), V2(.006, .022), V2(.0028, .023), V2(.0028, .034), V2(.0035, .036), V2(0, .037)];
    const m = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), new THREE.MeshStandardMaterial({color: 0xffffff, map: t, roughness: .45}));
    const g = new THREE.Group(); g.add(m); m.rotation.z = 1.15; m.position.set(0, .016, 0); return g;
  }
  // Garnnystan: många trådvarv åt olika håll, och en lös tråd.
  function yarnBall(r = .015, c = '#8e6e6a') {
    const g = new THREE.Group(), m = mat(c, 1), m2 = mat(shade(c, .85), 1);
    g.add(M(new THREE.SphereGeometry(r * .93, 20, 14), m2, 0, r, 0));
    for (let i = 0; i < 26; i++) { const tor = new THREE.Mesh(new THREE.TorusGeometry(r * (.95 + rnd() * .05), r * .055, 5, 40), i % 3 ? m : m2); tor.position.y = r; tor.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); g.add(tor); }
    const pts = [V3(r * .7, r * .4, r * .6), V3(r * 1.3, .001, r * .9), V3(r * 2.4, .001, r * .2), V3(r * 3.3, .001, r * 1.1)]; g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, r * .055, 5), m));
    return g;
  }
  // Fingerborg i metall med små gropar.
  function thimble() {
    const dim = tex(128, 128, (x, w, h) => { x.fillStyle = '#9a9a9a'; x.fillRect(0, 0, w, h); for (let r = 0; r < 12; r++) for (let k = 0; k < 12; k++) { x.fillStyle = '#4a4a4a'; x.beginPath(); x.arc(k * 10.6 + (r % 2) * 5.3, r * 10.6 + 5, 3, 0, 7); x.fill(); } }, false);
    dim.repeat.set(3, 1);
    const prof = [V2(.0145, 0), V2(.0152, .001), V2(.0148, .003), V2(.013, .02), V2(.011, .025), V2(.006, .0275), V2(0, .028)];
    const m = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), new THREE.MeshStandardMaterial({color: col('#b9b2a6'), metalness: .75, roughness: .38, bumpMap: dim, bumpScale: .0008}));
    const g = new THREE.Group(); g.add(m); g.userData.keepGlow = true; return g;
  }
  // Lapptäcke för tändsticksasksängen.
  function quilt(w = .1, d = .055) {
    const t = tex(256, 160, (x, W, H) => { const cs = ['#a89a84', '#8e6e6a', '#7d8fa3', '#c9b48a', '#9fae96', '#b89a9a']; const n = 6, m = 4;
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { x.fillStyle = cs[(i * 3 + j * 5) % cs.length]; x.fillRect(i * W / n, j * H / m, W / n, H / m);
        x.globalAlpha = .35; x.fillStyle = '#fff'; if ((i + j) % 2) for (let k = 0; k < 18; k++) { x.beginPath(); x.arc(i * W / n + rnd() * W / n, j * H / m + rnd() * H / m, 1.6, 0, 7); x.fill(); } else for (let k = 0; k < 5; k++) x.fillRect(i * W / n, j * H / m + k * H / m / 5, W / n, 2); x.globalAlpha = 1; }
      x.strokeStyle = '#efe3cc'; x.setLineDash([4, 3]); x.lineWidth = 1.2; for (let i = 1; i < n; i++) { x.beginPath(); x.moveTo(i * W / n, 0); x.lineTo(i * W / n, H); x.stroke(); } for (let j = 1; j < m; j++) { x.beginPath(); x.moveTo(0, j * H / m); x.lineTo(W, j * H / m); x.stroke(); } });
    const geo = new THREE.PlaneGeometry(w, d, 24, 14); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2), z = p.getZ(i) / (d / 2); let y = .006 * Math.max(0, 1 - x * x) * Math.max(0, 1 - z * z) + .0012 * Math.sin(x * 9) * Math.sin(z * 7); if (Math.abs(z) > .85) y -= (Math.abs(z) - .85) * .03; p.setY(i, y); } geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color: 0xffffff, map: t, roughness: 1, side: THREE.DoubleSide}));
    const g = new THREE.Group(); g.add(m);
    const pil = ell(.012, 1.4, .45, 1, felt('#e3d8c4')); pil.position.set(-w / 2 + .014, .006, 0); g.add(pil);
    return g;
  }
  // En liten tavla: Pennys teckning av gosedjuren, som musen har hängt upp.
  function drawing() {
    const t = tex(128, 96, (x, w, h) => { x.fillStyle = '#efe7d8'; x.fillRect(0, 0, w, h); x.lineWidth = 3; x.lineCap = 'round';
      x.strokeStyle = '#8a5a3c'; x.beginPath(); x.arc(40, 52, 16, 0, 7); x.stroke(); x.beginPath(); x.arc(28, 36, 6, 0, 7); x.stroke(); x.beginPath(); x.arc(52, 36, 6, 0, 7); x.stroke();
      x.strokeStyle = '#4e7a52'; x.beginPath(); x.ellipse(90, 60, 20, 13, 0, Math.PI, 0); x.stroke(); x.beginPath(); x.moveTo(70, 60); x.lineTo(110, 60); x.stroke(); x.beginPath(); x.arc(114, 54, 6, 0, 7); x.stroke();
      x.fillStyle = '#c9744e'; x.beginPath(); x.arc(64, 18, 6, 0, 7); x.fill(); x.strokeStyle = '#e0b24a'; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(64 + Math.cos(i) * 9, 18 + Math.sin(i) * 9); x.lineTo(64 + Math.cos(i) * 13, 18 + Math.sin(i) * 13); x.stroke(); } });
    const g = new THREE.Group(), frame = new THREE.MeshStandardMaterial({color: 0xffffff, map: Props.woodTex('#a07a52', '#6a4a30'), roughness: .8});
    g.add(M(Props.rbox(.05, .038, .003, .001), frame)); const pic = M(new THREE.PlaneGeometry(.042, .03), new THREE.MeshStandardMaterial({color: 0xffffff, map: t, roughness: 1}), 0, 0, .0017); g.add(pic);
    return g;
  }
  return {mouse, marble, brick, toyCar, dollShoe, sock, spinTop, yarnBall, thimble, quilt, drawing, felt, knit, stitches, buttonEye};
})();
