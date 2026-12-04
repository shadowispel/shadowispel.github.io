// The player's look: what the character creator (js/creator.js) edits, what is saved in localStorage['frizon_look'],
// what the player is built from (js/player.js) and what other online players see (js/online.js meta).
// A look is plain data: body model, colours, clothes, worn overlays, height / girth and the body proportions (js/rig.js BODY).
import { clamp } from './util.js';
import { CHARS, BODY, cleanBody, templateOf } from './rig.js';

export const LOOK_KEY = 'frizon_look';
export const HAIRS = ['hair_short', 'hair_buzz', 'hair_curly', 'hair_long', 'hair_bun', 'hair_ponytail'];
export const HATS = ['acc_cap', 'acc_beanie'];
export const EXTRAS = ['acc_glasses', 'acc_backpack', 'acc_bag', 'top_jacket', 'beard'];
const COLS = ['skin', 'hair', 'shirt', 'pants', 'shoes', 'acc', 'jacket', 'skirtCol', 'iris'];
// exactly the look the player always had (js/player.js before the creator), with the eye colour fixed (it was random)
export const DEFAULT_LOOK = Object.freeze({ model: 'char_m_avg', skin: 0xe0ac80, hair: 0x2a1c12, shirt: 0xf2f2f2, pants: 0x27324a, shoes: 0xe8e8e8, acc: 0x22262c, jacket: 0x2a2e36, skirtCol: 0xf2f2f2, iris: 0x3a2616,
  sleeve: 'tee', bottom: 'trousers', on: Object.freeze(['hair_short']), h: 1, w: 1, body: null, helmet: false });
export const defaultLook = () => ({ ...DEFAULT_LOOK, on: DEFAULT_LOOK.on.slice() });

// overlays the body model has (falls back to the names seen in every model when the template cannot be built yet)
export const overlaysOf = model => { try { const t = templateOf(model); if (t) return t.overlays; } catch (e) { /* not loaded */ } return [...HAIRS, ...HATS, ...EXTRAS, 'skirt']; };
const num = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? clamp(v, lo, hi) : d; };
const col = (v, d) => Number.isInteger(+v) && +v >= 0 && +v <= 0xffffff ? +v : d;

// any value (saved JSON, network meta, the creator's working copy) -> a valid, clamped look; garbage gives the default look
export function cleanLook(x) {
  const D = DEFAULT_LOOK;
  if (!x || typeof x !== 'object' || !CHARS.includes(x.model)) return defaultLook();
  const L = { model: x.model }, has = overlaysOf(x.model), want = Array.isArray(x.on) ? x.on.filter(n => typeof n === 'string' && has.includes(n)) : [];
  for (const k of COLS) L[k] = col(x[k], D[k]);
  L.sleeve = ['tee', 'long', 'tank'].includes(x.sleeve) ? x.sleeve : 'tee';
  L.bottom = ['trousers', 'shorts', 'skirt'].includes(x.bottom) ? x.bottom : 'trousers'; if (L.bottom === 'skirt' && !has.includes('skirt')) L.bottom = 'trousers';
  L.helmet = x.helmet === true || x.helmet === 1;
  const hair = want.find(n => HAIRS.includes(n)), hat = L.helmet ? null : want.find(n => HATS.includes(n));   // at most one hair style and one hat
  L.on = [hair, hat, ...EXTRAS.filter(n => want.includes(n)), L.bottom === 'skirt' ? 'skirt' : null].filter(Boolean);
  L.h = Math.round(num(x.h, 0.8, 1.2, 1) * 100) / 100; L.w = Math.round(num(x.w, 0.8, 1.3, 1) * 100) / 100;
  L.body = cleanBody(x.body);
  return L;
}
// options for makePerson()
export function lookOpts(L) {
  return { model: L.model, sex: /_f_/.test(L.model) ? 'f' : 'm', skin: L.skin, hair: L.hair, shirt: L.shirt, pants: L.pants, shoes: L.shoes, acc: L.acc, jacket: L.jacket, skirtCol: L.skirtCol, iris: L.iris,
    sleeve: L.sleeve, bottom: L.bottom, on: L.on.slice(), h: L.h, w: L.w, body: L.body ? { ...L.body } : null, helmet: !!L.helmet, fit: true };   // (fit: seat height follows the build, rig.js seatH)
}
export function loadLook() {
  let raw = null; try { raw = localStorage.getItem(LOOK_KEY); } catch (e) { /* private mode */ }
  if (!raw) return defaultLook();
  try { return cleanLook(JSON.parse(raw)); } catch (e) { return defaultLook(); }
}
export function saveLook(L) { try { localStorage.setItem(LOOK_KEY, JSON.stringify(cleanLook(L))); } catch (e) { /* private mode: lasts this session only */ } }
export const sameLook = (a, b) => JSON.stringify(cleanLook(a)) === JSON.stringify(cleanLook(b));
export { BODY };
