// Runner goggles (VR only): AR glasses you put on in the game – bring a hand up to your forehead and squeeze the grip (the
// same again takes them off; also in the pause menu). A head-locked display in one colour, phosphor green, thin lines and
// mono text like real AR glasses: compass strip, health and armour, wanted level, money, time, the vehicle you are in
// (name, speed, damage), your weapon and ammo, the minimap (tinted green, round), messages, hints and where you are.
// js/vr.js builds it on the headset camera and calls goggleFrame every frame.
import { THREE, clamp } from './util.js';
import { G } from './state.js';
import { WEAPONS, inv } from './weapons.js';

const W = 1280, H = 720, GR = '#62ff8f', GD = 'rgba(98,255,143,0.35)', GF = 'rgba(98,255,143,0.08)';
let mesh = null, ctx = null, tex = null, on = false, fade = 0, drawT = 0, boot = 0, mini = null;
const $ = id => document.getElementById(id);
const txt = id => { const e = $(id); return e ? (e.textContent || '').trim() : ''; };

export function initGoggles(cam) {
  if (mesh) { if (mesh.parent !== cam) cam.add(mesh); return; }
  const c = document.createElement('canvas'); c.width = W; c.height = H; ctx = c.getContext('2d');
  tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  // 1.0 m away, 1.36 m wide: about 68° across – the corners sit in your peripheral view, the middle stays clear
  mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.765), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, fog: false }));
  mesh.position.set(0, -0.02, -1.0); mesh.renderOrder = 1002; mesh.frustumCulled = false; mesh.visible = false; cam.add(mesh);
  mini = document.createElement('canvas'); mini.width = mini.height = 220;
  try { on = localStorage.getItem('frizon_goggles') === 'on'; } catch (e) { on = false; } G.goggles = on;
}
export function setGoggles(v) {
  on = !!v; G.goggles = on; boot = on ? 0 : boot; try { localStorage.setItem('frizon_goggles', on ? 'on' : 'off'); } catch (e) { /* private mode */ }
  if (G.hud && G.vr) G.hud.msg(on ? 'Runner goggles på' : 'Runner goggles av');
  if (G.onView) G.onView();
}
export const gogglesOn = () => on;

export function goggleFrame(dt) {
  if (!mesh) return;
  fade = clamp(fade + (on ? dt * 4 : -dt * 6), 0, 1); boot += dt;
  mesh.visible = fade > 0.01 && !!G.vr; mesh.material.opacity = fade;
  if (!mesh.visible) return;
  drawT -= dt; if (drawT > 0) return; drawT = 0.1;
  draw();
  tex.needsUpdate = true;
}

function glow(fn) { ctx.save(); ctx.shadowColor = GR; ctx.shadowBlur = 8; fn(); ctx.restore(); }
function text(s, x, y, size = 26, align = 'left', col = GR) { ctx.font = `600 ${size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(s, x, y); }
function bar(x, y, w, h, k, segs = 10) {
  ctx.strokeStyle = GD; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  const n = Math.round(clamp(k, 0, 1) * segs), sw = (w - 4) / segs;
  ctx.fillStyle = GR; for (let i = 0; i < n; i++) ctx.fillRect(x + 2 + i * sw + 1, y + 2, sw - 2, h - 4);
}
function bracket(x, y, w, h, l = 18) {   // corner brackets round a box
  ctx.strokeStyle = GD; ctx.lineWidth = 2; ctx.beginPath();
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { ctx.moveTo(cx + sx * l, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * l); }
  ctx.stroke();
}
function wrap(s, x, y, maxW, lh, size, align = 'center', max = 2) {
  if (!s) return; ctx.font = `600 ${size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; const words = s.split(/\s+/); let line = '', n = 0;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { text(line, x, y + n * lh, size, align); line = w; if (++n >= max) return; } else line = t; }
  if (line && n < max) text(line, x, y + n * lh, size, align);
}

function draw() {
  const p = G.player; if (!p) return;
  const c = ctx; c.clearRect(0, 0, W, H);
  // boot: a scan line sweeps down the first half second after you put them on
  if (boot < 0.6) { const y = boot / 0.6 * H; c.fillStyle = GF; c.fillRect(0, 0, W, y); c.fillStyle = GR; c.fillRect(0, y - 2, W, 3); }
  glow(() => {
    // frame corners
    bracket(18, 18, W - 36, H - 36, 40);
    // compass strip (top centre)
    const cx = W / 2, hdg = ((Math.atan2(Math.sin(G.camYaw), -Math.cos(G.camYaw)) * 180 / Math.PI) + 360) % 360;   // the map's north is -z, east +x
    c.strokeStyle = GD; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - 260, 62); c.lineTo(cx + 260, 62); c.stroke();
    const L = ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'];
    for (let d = -90; d <= 90; d += 15) {
      const a = (Math.round((hdg + d) / 15) * 15 + 360) % 360, x = cx + (a - hdg + (a - hdg > 180 ? -360 : a - hdg < -180 ? 360 : 0)) * 2.8;
      if (x < cx - 260 || x > cx + 260) continue;
      c.fillStyle = GR; c.fillRect(x - 1, 52, 2, a % 45 ? 8 : 14);
      if (a % 45 === 0) text(L[a / 45], x, 36, 22, 'center');
    }
    text(String(Math.round(hdg)).padStart(3, '0') + '°', cx, 86, 22, 'center');
    c.beginPath(); c.moveTo(cx - 8, 70); c.lineTo(cx, 62); c.lineTo(cx + 8, 70); c.stroke();
    // health / armour (top left)
    text('HÄLSA', 60, 70, 20); bar(150, 58, 260, 24, p.hp / 100);
    text('SKYDD', 60, 106, 20); bar(150, 94, 260, 24, (p.armor || 0) / 100);
    // wanted + money + time (top right)
    const wanted = G.wanted || 0; for (let i = 0; i < 5; i++) { const x = W - 60 - i * 36, y = 70; c.beginPath(); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * 4 * Math.PI / 5, r = 13; k ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); if (4 - i < wanted) { c.fillStyle = GR; c.fill(); } else { c.strokeStyle = GD; c.stroke(); } }
    text((G.money || 0).toLocaleString('sv-SE') + ' KR', W - 60, 110, 30, 'right');
    const clock = txt('clock'); if (clock) text(clock.toUpperCase(), W - 60, 144, 20, 'right', GD);
    // the minimap (bottom left): the page's map, tinted green, in a circle
    const src = $('mini');
    if (src && src.width) {
      const mx = 60, my = H - 290, ms = 230;
      // AR look: only the roads (darker than the ground) and the coloured markers light up, in green; the rest is see-through
      const m = mini.getContext('2d', { willReadFrequently: true }); m.clearRect(0, 0, 220, 220); m.drawImage(src, 0, 0, 220, 220);
      const id = m.getImageData(0, 0, 220, 220), d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mxc = Math.max(r, g, b), mnc = Math.min(r, g, b), l = 0.3 * r + 0.59 * g + 0.11 * b, sat = mxc > 0 ? (mxc - mnc) / mxc : 0;
        const a = d[i + 3] / 255 * Math.max(clamp((0.5 - l) * 3.2, 0, 0.85), sat > 0.45 && mxc > 0.4 ? 1 : 0, l > 0.92 ? 1 : 0);
        d[i] = 98; d[i + 1] = 255; d[i + 2] = 143; d[i + 3] = a * 255;
      }
      m.putImageData(id, 0, 0);
      c.save(); c.beginPath(); c.arc(mx + ms / 2, my + ms / 2, ms / 2, 0, Math.PI * 2); c.clip(); c.globalAlpha = 0.85; c.drawImage(mini, mx, my, ms, ms); c.restore();
      c.strokeStyle = GR; c.lineWidth = 2; c.beginPath(); c.arc(mx + ms / 2, my + ms / 2, ms / 2, 0, Math.PI * 2); c.stroke();
      const area = txt('area'); if (area) text(area.toUpperCase(), mx + ms / 2, my + ms + 26, 20, 'center');
    }
    // weapon + ammo, or the vehicle (bottom right)
    const v = p.vehicle, bx = W - 60;
    if (v) {
      text(String(v.spec.name || '').toUpperCase(), bx, H - 170, 26, 'right');
      text(String(Math.round(v.speed * 3.6)).padStart(3, ' '), bx - 70, H - 110, 64, 'right'); text('KM/H', bx, H - 100, 22, 'right');
      if (v.kind === 'heli' || v.kind === 'plane') text('HÖJD ' + Math.max(0, Math.round(v.pos.y)) + ' M', bx, H - 60, 22, 'right', GD);
      bar(bx - 260, H - 48, 260, 18, v.hp / (v.maxHp || 1), 12);
    } else {
      const w = WEAPONS[inv.cur]; if (w) {
        text(String(w.name || '').toUpperCase(), bx, H - 150, 26, 'right');
        if (!w.melee) { const mag = w.thrown ? inv.ammo[inv.cur] || 0 : inv.mag[inv.cur] || 0, res = w.thrown ? '' : ' / ' + (inv.ammo[inv.cur] || 0); text(mag + res, bx, H - 96, 48, 'right'); }
      }
      if (G.hero && G.hero !== 'none') text(G.hero === 'web' ? 'NÄTSVINGAREN' : 'STÅLFALKEN', bx, H - 50, 20, 'right', GD);
    }
    // messages and hints (centre, low)
    const msg = txt('msg'), hint = txt('hint') || G.mugHint || G.econHint || '';
    if (msg) wrap(msg.toUpperCase(), W / 2, H - 200, 640, 34, 28, 'center', 2);
    if (hint) wrap(hint, W / 2, H - 120, 640, 28, 21, 'center', 2);
    // centre: a tiny crosshair tick
    c.strokeStyle = GD; c.lineWidth = 2; c.beginPath(); c.moveTo(W / 2 - 14, H / 2); c.lineTo(W / 2 - 6, H / 2); c.moveTo(W / 2 + 6, H / 2); c.lineTo(W / 2 + 14, H / 2); c.stroke();
  });
}
