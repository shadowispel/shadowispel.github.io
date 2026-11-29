// Weapon wheel: hold Tab, push the mouse towards a weapon, release to select. Time slows down while it is open.
import { G } from './state.js';
import { WEAPONS, SLOTS, inv, select, slotOf } from './weapons.js';
import { sfx } from './audio.js';

// simple silhouettes in a 64 x 32 box
export const ICONS = {
  fist: 'M18 8 h22 a6 6 0 0 1 6 6 v8 a8 8 0 0 1 -8 8 h-14 a8 8 0 0 1 -8 -8 v-4 h-4 v-6 h6 z M24 8 v8 M30 8 v8 M36 8 v8',
  bat: 'M2 15 L48 11 Q62 10 62 16 Q62 22 48 21 L2 17 Z M4 14 v4',
  pistol: 'M6 9 H46 V12 H48 V17 H26 Q24 17 23.5 19 L21 30 H11 L14 18 H6 Z M27 17 Q27 23 21 23',
  smg: 'M2 11 H10 V9 H44 V11 H60 V14 H46 V17 H37 L36 30 H30 L30 17 H24 L21 27 H14 L16 17 H10 V15 H2 Z',
  shotgun: 'M0 11 H62 V14 H44 V17 H24 V15 H20 L8 23 H0 L3 17 H16 V14 H0 Z M26 15 H42 V19 H26 Z',
  rifle: 'M0 13 L10 11 H22 V8 H30 V11 H46 V9 H49 V11 H63 V14 H48 V16 H40 Q38 22 39 29 H32 Q31 22 32 17 H25 L22 26 H16 L18 17 H10 L0 21 Z',
  sniper: 'M0 14 L11 12 H64 V14.5 H42 V17 H27 L23 27 H17 L19 17 H12 L0 22 Z M22 5 H46 V9.5 H22 Z M26 9.5 V12 M42 9.5 V12 M52 14.5 L50 22 M54 14.5 L56 22',
  rocket: 'M2 9 H50 L60 5 V23 L50 19 H38 L37 29 H31 L31 19 H2 Z M10 5 H18 V9 H10 Z M2 9 L-2 7 V21 L2 19',
  grenade: 'M32 9 a10.5 11 0 1 0 0.1 0 Z M27 4 H37 V9 H27 Z M37 5 H43 Q46 5 46 9 V15 M24 6.5 a3 3 0 1 0 0.1 0',
};
const N = SLOTS.length, R0 = 82, R1 = 186;
let el, segs = [], sel = -1, vx = 0, vy = 0, open = false, nameEl, ammoEl;
const pol = (r, a) => [Math.sin(a) * r, -Math.cos(a) * r];
const NS = 'http://www.w3.org/2000/svg', mk = (t, at) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); return e; };

export function initWheel() {
  el = document.getElementById('wheel');
  const svg = mk('svg', { viewBox: '-210 -210 420 420' }); el.appendChild(svg);
  SLOTS.forEach((k, i) => {
    const a0 = (i - 0.5) * 2 * Math.PI / N + 0.018, a1 = (i + 0.5) * 2 * Math.PI / N - 0.018, am = i * 2 * Math.PI / N;
    const [x0, y0] = pol(R1, a0), [x1, y1] = pol(R1, a1), [x2, y2] = pol(R0, a1), [x3, y3] = pol(R0, a0);
    const g = mk('g', { class: 'seg' });
    g.appendChild(mk('path', { class: 'wedge', d: `M${x0} ${y0} A${R1} ${R1} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${R0} ${R0} 0 0 0 ${x3} ${y3} Z` }));
    const [ix, iy] = pol(134, am);
    const ic = mk('path', { class: 'icon', d: ICONS[k], transform: `translate(${ix - 38} ${iy - 24}) scale(1.2)` }); g.appendChild(ic);
    const tx = mk('text', { class: 'cnt', x: ix, y: iy + 30, 'text-anchor': 'middle' }); g.appendChild(tx);
    svg.appendChild(g); segs.push({ g, ic, tx, k });
  });
  nameEl = mk('text', { class: 'wname', x: 0, y: -4, 'text-anchor': 'middle' }); ammoEl = mk('text', { class: 'wammo', x: 0, y: 22, 'text-anchor': 'middle' });
  svg.appendChild(nameEl); svg.appendChild(ammoEl);
}
const kindAt = i => { const k = SLOTS[i]; return k === 'fist' && inv.cur === 'bat' ? 'bat' : k; };
const ammoTxt = k => { const w = WEAPONS[k]; return w.melee ? '' : w.thrown ? '×' + (inv.ammo[k] || 0) : (inv.mag[k] || 0) + ' / ' + (inv.ammo[k] || 0); };
function render() {
  segs.forEach((s, i) => {
    const k = kindAt(i), has = !!inv.has[k] || k === 'fist';
    s.g.setAttribute('class', 'seg' + (i === sel ? ' sel' : '') + (has ? '' : ' none') + (SLOTS.indexOf(slotOf(inv.cur)) === i ? ' cur' : ''));
    s.ic.setAttribute('d', ICONS[k]); s.tx.textContent = has ? ammoTxt(k) : '';
  });
  const k = sel >= 0 ? kindAt(sel) : inv.cur, has = !!inv.has[k] || k === 'fist';
  nameEl.textContent = WEAPONS[k].name; ammoEl.textContent = has ? ammoTxt(k) : 'har inte';
}
export function openWheel() {
  if (open || !G.player || G.player.dead) return;
  open = true; G.wheelOpen = true; G.timeScale = 0.12; vx = vy = 0; sel = SLOTS.indexOf(slotOf(inv.cur)); render(); el.style.display = 'flex';
}
export function closeWheel(apply = true) {
  if (!open) return; open = false; G.wheelOpen = false; G.timeScale = 1; el.style.display = 'none';
  if (apply && sel >= 0) { const k = SLOTS[sel]; if ((inv.has[k] || k === 'fist') && slotOf(inv.cur) !== k) select(k); }
}
export function wheelMove(dx, dy) {
  vx += dx; vy += dy; const l = Math.hypot(vx, vy); if (l > 120) { vx *= 120 / l; vy *= 120 / l; }
  if (l < 26) return;
  let a = Math.atan2(vx, -vy); if (a < 0) a += Math.PI * 2;
  const i = Math.round(a / (2 * Math.PI / N)) % N; if (i !== sel) { sel = i; sfx.wheel(); render(); }
}
// touch: point straight at a spot (offset from the screen centre in px) instead of accumulating mouse movement
export function wheelAim(x, y) { if (!open) return; vx = x; vy = y; wheelMove(0, 0); }
export const wheelIsOpen = () => open;
