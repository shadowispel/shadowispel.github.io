// The build number and the "a new version is out" check. Different versions can never meet online (js/online.js NET_V,
// and an old cached copy simply ends up alone), so the published site asks the server instead: version.json next to
// index.html holds the newest build; tools/bump_version.py raises it together with BUILD below before every publish.
// Only on the Spelhallen site (games3d/<id>/) - never in the single-file build or locally; offline / no version.json = silent.
export const BUILD = 27;

const SITE = /\/games3d\/[^/]+\/(index\.html)?$/.test(location.pathname) && location.protocol.startsWith('http') && !window.FRIZON_ASSETS;
const SS = 'frizon:reloadFor', EVERY = 180000;   // (sessionStorage: the build we reloaded to get - still old after the reload = the update is on its way)
const ssGet = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
const ssSet = (k, v) => { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) { /* privat läge */ } };
try { if (performance.setResourceTimingBufferSize) performance.setResourceTimingBufferSize(600); } catch (e) { /* ignorera */ }   // (reload() lists the loaded files from it)
export const ver = { latest: 0, stale: false, onChange: null };   // latest: a newer build on the server (0 = none) · stale: we reloaded for it and still have the old one
let lastCheck = -1e9, bar = null, pv = null;

export function initVersion() {
  const hb = document.getElementById('hubbest'), s = document.createElement('span'); s.className = 'verno'; s.textContent = 'Version ' + BUILD + ' ·';
  if (hb && hb.parentNode) hb.parentNode.insertBefore(s, hb);
  const pan = document.querySelector('#pause .panel');
  if (pan) { pv = document.createElement('div'); pv.id = 'pver'; pv.innerHTML = '<span class="small"></span><button>Ladda om</button>'; pan.appendChild(pv); pv.lastChild.addEventListener('click', e => { e.stopPropagation(); reload(e.target); }); stopAll(pv); }
  const want = +ssGet(SS) || 0;
  if (want) { if (BUILD >= want) ssSet(SS, null); else { ver.latest = want; ver.stale = true; } }
  show();
  if (!SITE) return;
  check(); setInterval(check, EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && performance.now() - lastCheck > 20000) check(); });
}
async function check() {
  lastCheck = performance.now();
  try {
    const r = await fetch(new URL('version.json?t=' + Date.now(), location.href), { cache: 'no-store' }); if (!r.ok) return;
    const j = await r.json(), b = j && Number.isInteger(j.build) ? j.build : 0;
    if (b > BUILD) { const st = (+ssGet(SS) || 0) >= b; if (b !== ver.latest || st !== ver.stale) { ver.latest = b; ver.stale = st; show(); } }
  } catch (e) { /* offline, no version.json, bad JSON: say nothing */ }
}
const stopAll = el => { for (const t of ['click', 'pointerdown', 'mousedown', 'touchstart']) el.addEventListener(t, e => e.stopPropagation()); };   // (clicks never resume the paused game behind)
function show() {
  const txt = ver.stale ? 'Uppdateringen är på väg – försök igen om några minuter' : 'Ny version av FRIZON finns – ladda om för att kunna spela med andra';
  if (pv) { pv.firstChild.textContent = 'Version ' + BUILD + (ver.latest ? (ver.stale ? ' · uppdateringen är på väg' : ' · ny version finns (' + ver.latest + ')') : ''); pv.lastChild.style.display = ver.latest ? '' : 'none'; if (!pv.lastChild.disabled) pv.lastChild.textContent = ver.stale ? 'Försök igen' : 'Ladda om'; pv.classList.toggle('new', !!ver.latest); }
  if (ver.latest) {
    if (!bar) { bar = document.createElement('div'); bar.id = 'newver'; bar.innerHTML = '<span></span><button>Ladda om</button>'; document.body.appendChild(bar); bar.lastChild.addEventListener('click', e => { e.stopPropagation(); reload(e.target); }); stopAll(bar); }
    bar.firstChild.textContent = txt; bar.lastChild.textContent = ver.stale ? 'Försök igen' : 'Ladda om'; bar.classList.toggle('stale', ver.stale);
  }
  if (ver.onChange) ver.onChange();
}
// reload for the new build: first fetch the page's own files again past the browser cache (a plain reload may keep the old
// modules for up to ~10 minutes on GitHub Pages), at most 4 s, then reload; the flag tells the next load what it should have been
async function reload(btn) {
  ssSet(SS, String(ver.latest || BUILD + 1)); if (btn) { btn.disabled = true; btn.textContent = 'Laddar om…'; }
  try {
    const urls = new Set([location.href.split('#')[0]]);
    for (const e of performance.getEntriesByType('resource')) if (e.name.startsWith(location.origin) && /\.(js|css|html|json)(\?|$)/.test(e.name)) urls.add(e.name);
    await Promise.race([Promise.all([...urls].map(u => fetch(u, { cache: 'reload' }).catch(() => {}))), new Promise(r => setTimeout(r, 4000))]);
  } catch (e) { /* reload anyway */ }
  location.reload();
}
