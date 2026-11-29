// Small canvas-texture helpers (normal maps from painted height fields, fake-AO gradient)
import { THREE, canvasTex } from './util.js';

// draw(g, W) paints a grayscale height field (white = high). Returns a tangent-space normal map texture.
export function normalMap(size, draw, k = 3, aniso = 4) {
  return canvasTex(size, size, (g, W) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, W, W); g.save(); draw(g, W); g.restore(); g.setTransform(1, 0, 0, 1, 0, 0);
    const src = g.getImageData(0, 0, W, W).data, out = g.createImageData(W, W), H = (x, y) => src[(((y + W) % W) * W + ((x + W) % W)) * 4] / 255;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const nx = -(H(x + 1, y) - H(x - 1, y)) * k, ny = (H(x, y + 1) - H(x, y - 1)) * k, l = Math.hypot(nx, ny, 1), o = (y * W + x) * 4;
      out.data[o] = 128 + nx / l * 127; out.data[o + 1] = 128 + ny / l * 127; out.data[o + 2] = 128 + 127 / l; out.data[o + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  }, { data: true, aniso });
}
// soft random blobs, tileable (drawn 9x wrapped)
export function blobs(g, W, n, rMin, rMax, alpha, rand = Math.random) {
  for (let i = 0; i < n; i++) {
    const x = rand() * W, y = rand() * W, r = rMin + rand() * (rMax - rMin), v = rand() < 0.5 ? 255 : 0;
    for (const dx of [-W, 0, W]) for (const dy of [-W, 0, W]) {
      if (x + dx + r < 0 || x + dx - r > W || y + dy + r < 0 || y + dy - r > W) continue;
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, `rgba(${v},${v},${v},${alpha})`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
    }
  }
}
// black alpha ramp used for baked contact shadows: v=0 dark, v=1 clear
export function aoMaterial() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
}
