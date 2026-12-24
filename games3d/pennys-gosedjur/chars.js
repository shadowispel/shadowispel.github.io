// Pennys gosedjur: laddar de skannade modellerna och animerar dem i koden.
// Ingen av skanningarna har skelett, så varje hörn får vikter (huvud, ben, svans, öron)
// och flyttas lite varje bild. Kräver THREE (r128) och GLTFLoader.
window.Plush = (() => {
  const sm = (x, a, b) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

  function crop(mesh, ok) {
    const g = mesh.geometry, P = g.attributes.position.array, I = g.index.array;
    const keep = [], set = new Set();
    for (let i = 0; i < I.length; i += 3) if (ok(P, I[i]) && ok(P, I[i + 1]) && ok(P, I[i + 2])) { keep.push(I[i], I[i + 1], I[i + 2]); set.add(I[i]); set.add(I[i + 1]); set.add(I[i + 2]); }
    g.setIndex(keep);
    return {g, P, used: Uint32Array.from(set)};
  }
  function findMesh(gltf) { let m; gltf.scene.traverse(o => { if (o.isMesh) m = o; }); return m; }
  function basic(mesh) { mesh.material = new THREE.MeshBasicMaterial({map: mesh.material.map, side: THREE.DoubleSide}); mesh.frustumCulled = false; }

  // ---------- Charlie, Pennys hund (ligger ner i skanningen, huvudet åt -x) ----------
  function loadDog(url, height, done, progress) {
    new THREE.GLTFLoader().load(url, gltf => {
      const mesh = findMesh(gltf);
      const {g, P, used} = crop(mesh, (P, i) => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return y > 0.195 && x > -0.55 && x < 0.62 && z > -0.5 && z < 0.3 && !(x > 0.35 && y < 0.26); });
      let mn = [9, 9, 9], mx = [-9, -9, -9];
      for (const i of used) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i * 3 + k]); mx[k] = Math.max(mx[k], P[i * 3 + k]); }
      const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2, L = mx[0] - mn[0], H = mx[1] - mn[1], y0 = mn[1];
      const base = Float32Array.from(P), n = used.length;
      const wH = new Float32Array(n), wE = new Float32Array(n), wL = new Float32Array(n), wT = new Float32Array(n), ph = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const i = used[k], x = base[i * 3], y = base[i * 3 + 1] - y0, z = base[i * 3 + 2], f = (cx - x) / L;
        wH[k] = sm(f, 0.08, 0.22) * sm(y / H, 0.3, 0.5);
        wE[k] = wH[k] * sm(y / H, 0.72, 0.92);
        wL[k] = (1 - sm(y / H, 0.1, 0.32)) * (f > 0.02 || f < -0.12 ? 1 : 0.3);
        wT[k] = sm(-f, 0.3, 0.42);
        ph[k] = (z > cz ? 0 : Math.PI) + (f > 0 ? 0 : Math.PI);
      }
      basic(mesh); mesh.position.set(-cx, -y0, -cz);
      const S = height / H, inner = new THREE.Group(); inner.add(mesh); inner.rotation.y = Math.PI / 2; inner.scale.setScalar(S);
      const bob = new THREE.Group(); bob.add(inner);
      const root = new THREE.Group(); root.add(bob);
      let barkT = -9;
      const c = {
        kind: 'dog', name: 'Charlie', root, mesh, R: 0.62 * height * 0.55, HEIGHT: height, length: L * S, width: (mx[2] - mn[2]) * S,
        bark(now) { barkT = now; },
        anim(now, st) {
          const moving = st.moving, air = st.air, walkT = st.walkT, b = Math.max(0, 1 - (now - barkT) * 3);
          const nod = (moving ? Math.sin(walkT * 2) * 0.12 : Math.sin(now * 1.6) * 0.06) + (air ? -0.2 : 0) - b * 0.5;
          const look = moving ? 0 : Math.sin(now * 0.7) * 0.25 + (st.sniff ? Math.sin(now * 9) * 0.25 : 0);
          const wag = Math.sin(now * (moving ? 16 : 7)) * (moving ? 0.6 : 0.35);
          const flop = air ? 0.5 : b ? b * 0.7 : moving ? Math.sin(walkT * 2 + 1) * 0.25 : Math.sin(now * 2.3) * 0.05;
          const legA = moving ? 0.035 * L : 0, lift = moving ? 0.045 * H : 0;
          const hx = cx - 0.12 * L, hy = y0 + 0.5 * H, tx = cx + 0.3 * L;
          for (let k = 0; k < n; k++) {
            const i = used[k] * 3; let x = base[i], y = base[i + 1], z = base[i + 2];
            if (wH[k] > 0) {
              const w = wH[k], a = nod * w, bb = look * w, ca = Math.cos(a), sa = Math.sin(a);
              let dx = x - hx, dy = y - hy; x = hx + dx * ca - dy * sa; y = hy + dx * sa + dy * ca;
              const cb = Math.cos(bb), sb = Math.sin(bb); dx = x - hx; let dz = z - cz; x = hx + dx * cb - dz * sb; z = cz + dx * sb + dz * cb;
              if (wE[k] > 0) { const e = flop * wE[k] * (z > cz ? 1 : -1), ey = y - (y0 + 0.75 * H); z += ey * Math.sin(e); y = y0 + 0.75 * H + ey * Math.cos(e); }
            }
            if (wT[k] > 0) { const a = wag * wT[k], ca = Math.cos(a), sa = Math.sin(a), dx = x - tx, dz = z - cz; x = tx + dx * ca - dz * sa; z = cz + dx * sa + dz * ca; y += Math.abs(Math.sin(a)) * 0.04 * H; }
            if (legA && wL[k] > 0) { const s = Math.sin(walkT + ph[k]); x -= s * legA * wL[k]; y += Math.max(0, Math.cos(walkT + ph[k])) * lift * wL[k]; }
            P[i] = x; P[i + 1] = y; P[i + 2] = z;
          }
          g.attributes.position.needsUpdate = true;
          const hop = moving ? Math.abs(Math.sin(walkT)) : 0;
          bob.position.y = hop * 0.11 * height + (air ? 0.025 * height : 0);
          bob.rotation.z = moving ? Math.sin(walkT) * 0.1 : 0;
          bob.rotation.x = air ? -0.25 : moving ? -0.05 : 0;
          const br = moving ? 1 - (1 - hop) * 0.06 : 1 + Math.sin(now * 2.2) * 0.02 + b * 0.06;
          bob.scale.set(1 / Math.sqrt(br), br, 1 / Math.sqrt(br));
        }
      };
      done(c);
    }, progress);
  }

  // ---------- Titanic, sköldpaddan (står på fyra ben i skanningen) ----------
  function loadTurtle(url, length, done, progress) {
    new THREE.GLTFLoader().load(url, gltf => {
      const mesh = findMesh(gltf);
      const {g, P, used} = crop(mesh, (P, i) => P[i * 3 + 1] > 0.178 && P[i * 3] > -0.3 && P[i * 3] < 0.58 && P[i * 3 + 2] > -0.77 && P[i * 3 + 2] < 0.1);
      let y0 = 9, y1 = -9; for (const i of used) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
      const H = y1 - y0;
      let sx = 0, sz = 0, sn = 0; for (const i of used) if (P[i * 3 + 1] > y0 + 0.75 * H) { sx += P[i * 3]; sz += P[i * 3 + 2]; sn++; }
      sx /= sn; sz /= sn;
      let hd = 0, ux = 1, uz = 0;
      for (const i of used) { const y = P[i * 3 + 1]; if (y < y0 + 0.3 * H || y > y0 + 0.7 * H) continue; const dx = P[i * 3] - sx, dz = P[i * 3 + 2] - sz, d = Math.hypot(dx, dz); if (d > hd) { hd = d; ux = dx / d; uz = dz / d; } }
      let f0 = 9, f1 = -9, s1 = 0;
      for (const i of used) {
        const dx = P[i * 3] - sx, dz = P[i * 3 + 2] - sz, X = dx * uz - dz * ux, Z = dx * ux + dz * uz;
        P[i * 3] = X; P[i * 3 + 1] -= y0; P[i * 3 + 2] = Z;
        f0 = Math.min(f0, Z); f1 = Math.max(f1, Z); s1 = Math.max(s1, Math.abs(X));
      }
      const L = f1 - f0, cz = (f0 + f1) / 2;
      for (const i of used) P[i * 3 + 2] -= cz;
      const base = Float32Array.from(P), n = used.length;
      const wH = new Float32Array(n), wL = new Float32Array(n), wT = new Float32Array(n), ph = new Float32Array(n);
      const fN = f1 - cz - 0.3 * L;
      for (let k = 0; k < n; k++) {
        const i = used[k], X = base[i * 3], y = base[i * 3 + 1], Z = base[i * 3 + 2];
        wH[k] = sm(Z, fN - 0.04 * L, fN + 0.06 * L) * sm(y / H, 0.2, 0.35);
        wL[k] = (1 - sm(y / H, 0.18, 0.4)) * (1 - wH[k]);
        wT[k] = sm(-Z, 0.36 * L, 0.46 * L) * (1 - sm(y / H, 0.55, 0.7));
        ph[k] = (X > 0 ? 0 : Math.PI) + (Z > 0 ? 0 : Math.PI);
      }
      basic(mesh);
      const S = length / L; mesh.scale.setScalar(S);
      const bob = new THREE.Group(); bob.add(mesh);
      const root = new THREE.Group(); root.add(bob);
      let shellK = 0;
      const c = {
        kind: 'turtle', name: 'Titanic', root, mesh, R: Math.min(0.09, s1 * S * 0.9), HEIGHT: H * S, length, width: 2 * s1 * S,
        get shell() { return shellK; },
        anim(now, st, dt = 1 / 60) {
          const moving = st.moving, air = st.air, walkT = st.walkT;
          shellK += ((st.shell ? 1 : 0) - shellK) * Math.min(1, dt * 14);
          const sk = shellK;
          const poke = (air ? -0.06 * L : moving ? 0.03 * L + Math.sin(walkT * 0.5) * 0.015 * L : Math.sin(now * 0.9) * 0.035 * L) * (1 - sk) - sk * 0.2 * L;
          const look = (moving ? Math.sin(walkT * 0.5) * 0.12 : Math.sin(now * 0.6) * 0.45) * (1 - sk);
          const nod = (Math.sin(now * (moving ? 3 : 1.3)) * 0.08 + (air ? 0.25 : 0)) * (1 - sk);
          const wag = Math.sin(now * (moving ? 10 : 3)) * (moving ? 0.5 : 0.25) * (1 - sk);
          const legA = moving && !sk ? 0.05 * L : 0, lift = moving ? 0.06 * H : 0, tuck = Math.max(air ? 0.1 * H : 0, sk * 0.28 * H);
          const hz = fN, hy = 0.4 * H, sp = st.spin || 0;
          for (let k = 0; k < n; k++) {
            const i = used[k] * 3; let X = base[i], y = base[i + 1], Z = base[i + 2];
            if (wH[k] > 0) {
              const w = wH[k]; Z += poke * w;
              let dz = Z - hz, dy = y - hy; const a = nod * w, ca = Math.cos(a), sa = Math.sin(a);
              Z = hz + dz * ca - dy * sa; y = hy + dz * sa + dy * ca;
              const b = look * w, cb = Math.cos(b), sb = Math.sin(b); dz = Z - hz;
              const nX = X * cb + dz * sb; Z = hz - X * sb + dz * cb; X = nX;
              if (sk) { X *= 1 - 0.4 * sk * w; y += sk * 0.08 * H * w; }
            }
            if (wT[k] > 0) { X += Math.sin(wag) * wT[k] * 0.06 * L; Z += sk * 0.1 * L * wT[k]; }
            if (wL[k] > 0) {
              const w = wL[k];
              if (legA) { const s = Math.sin(walkT + ph[k]); Z += s * legA * w; y += Math.max(0, Math.cos(walkT + ph[k])) * lift * w; }
              if (tuck) { y += tuck * w; X *= 1 - (0.15 + 0.35 * sk) * w; Z *= 1 - 0.3 * sk * w; }
            }
            P[i] = X; P[i + 1] = y; P[i + 2] = Z;
          }
          g.attributes.position.needsUpdate = true;
          // i skalet sjunker kroppen ner så att skalet vilar på marken
          bob.position.y = (moving && !sk ? Math.abs(Math.sin(walkT)) * 0.006 : 0) + (air ? 0.1 * H * S : 0) - sk * 0.26 * H * S;
          bob.rotation.z = moving && !sk ? Math.sin(walkT) * 0.06 : 0;
          bob.rotation.x = air && !sk ? 0.15 : 0;
          bob.rotation.y = sp;
          bob.scale.set(1, moving || sk ? 1 : 1 + Math.sin(now * 1.5) * 0.012, 1);
        }
      };
      done(c);
    }, progress);
  }
  return {loadDog, loadTurtle};
})();
