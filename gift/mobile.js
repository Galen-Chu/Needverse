// Mobile UI (SA 15.6 / 15.8, ui-states.md section 7): HUD buttons, virtual stick, the menu's
// controls block, the in-app-browser hint and active-source control hints.
// All of this DOM is created only on phones (html.mb), so the desktop page and its screenshots
// are untouched; the active-source hint switching registers everywhere (pads work on desktops too).
import { $, toast } from '../core/ui.js';
import { STRINGS } from './strings.zh-Hant.js';
import { INPUT } from '../core/input/defaults.js';
import { controls, fire, recenter, setMode, setGyroEnabled, setVirtualStick, setStick, stickBtn, stickEnd, setActiveListener, isMobile } from '../core/input/index.js';

export function initMobileUI() {
  setActiveListener(onActive);
  const html = document.documentElement; // used by onActive on desktops too (pads work there)
  if (!isMobile) return;
  html.classList.add('mb');

  // portrait marker for the single-column layout; the rotate hint fires once on the first portrait dive
  const portrait = matchMedia('(orientation:portrait)');
  let rotated = false;
  const syncPortrait = () => html.classList.toggle('portrait', portrait.matches);
  portrait.addEventListener?.('change', syncPortrait);
  syncPortrait();
  const onDive = () => { if (portrait.matches && !rotated) { rotated = true; toast(STRINGS.rotateHint); } };

  // ---------------------------------------------------------------- in-app browser hint (still tries to load)
  if (INPUT.mobile.inAppBrowser.test(navigator.userAgent)) {
    $('w').hidden = false; $('w').textContent = STRINGS.inAppBrowser;
    const cb = document.createElement('button');
    cb.textContent = STRINGS.copyLink;
    cb.onclick = () => { navigator.clipboard?.writeText(location.href).then(() => { cb.textContent = '✓'; setTimeout(() => (cb.textContent = STRINGS.copyLink), 1500); }).catch(() => {}); };
    $('w').after(cb);
  }

  // ---------------------------------------------------------------- in-game HUD: plant / recenter / menu (right column)
  const hud = document.createElement('div');
  hud.id = 'hud';
  for (const [label, fn] of [[STRINGS.btnPlant, () => fire('plant')], [STRINGS.recenter, () => recenter()], [STRINGS.btnMenu, () => fire('menu')]]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false }); // no camera drag from the HUD
    b.addEventListener('click', fn);
    hud.appendChild(b);
  }
  document.body.appendChild(hud);

  // ---------------------------------------------------------------- virtual stick (left, only when enabled)
  const vs = document.createElement('div'), knob = document.createElement('i');
  vs.id = 'vs'; vs.appendChild(knob);
  const vu = document.createElement('button'), vd = document.createElement('button');
  vu.id = 'vu'; vd.id = 'vd'; vu.textContent = '▲'; vd.textContent = '▼';
  const hold = (b, v) => {
    b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); stickBtn(v, !v); }, { passive: false });
    for (const n of ['touchend', 'touchcancel']) b.addEventListener(n, () => stickBtn(false, false));
  };
  hold(vu, true); hold(vd, false);
  const stickMove = (e) => {
    e.preventDefault(); e.stopPropagation();
    const t = e.touches[0], r = vs.getBoundingClientRect();
    setStick(Math.max(-1, Math.min(1, (t.clientX - (r.left + r.width / 2)) / (r.width / 2))),
      Math.max(-1, Math.min(1, (t.clientY - (r.top + r.height / 2)) / (r.height / 2))));
  };
  vs.addEventListener('touchstart', stickMove, { passive: false });
  vs.addEventListener('touchmove', stickMove, { passive: false });
  for (const n of ['touchend', 'touchcancel']) vs.addEventListener(n, () => { stickEnd(); });
  const syncStick = () => { vs.className = vu.className = vd.className = controls.virtualStick ? 'on' : ''; };
  document.body.appendChild(vs); document.body.appendChild(vu); document.body.appendChild(vd);

  // ---------------------------------------------------------------- menu: the controls block (ui-states 7.3)
  const cs = document.createElement('div');
  cs.id = 'cs';
  const row = (html2) => { const d = document.createElement('div'); d.innerHTML = html2; return d; };
  const t = document.createElement('p'); t.className = 'cst'; t.textContent = STRINGS.controls;
  const r1 = row(`<button id="cg"></button><button id="cr">${STRINGS.recenter}</button>`);
  const r2 = row(`<button id="cw"></button><button id="ce"></button>`);
  const dsc = document.createElement('p'); dsc.id = 'csd';
  const r3 = row(`<button id="cv"></button>`);
  cs.append(t, r1, r2, dsc, r3);
  $('h').after(cs);
  const refresh = () => {
    $('cg').textContent = STRINGS.gyroOn + (controls.gyro ? '：開' : '：關');
    $('cg').className = controls.gyro ? 'on' : '';
    $('cw').textContent = STRINGS.modeWindow + '（' + STRINGS.modeWindowDesc + '）';
    $('ce').textContent = STRINGS.modeSteer + '（' + STRINGS.modeSteerDesc + '）';
    $('cw').className = controls.mode === 'window' ? 'on' : '';
    $('ce').className = controls.mode === 'steer' ? 'on' : '';
    dsc.textContent = controls.mode === 'window' ? STRINGS.modeWindowDesc : STRINGS.modeSteerDesc;
    $('cv').textContent = STRINGS.virtualStick + (controls.virtualStick ? '：開' : '：關');
    $('cv').className = controls.virtualStick ? 'on' : '';
    syncStick();
  };
  $('cg').onclick = () => { setGyroEnabled(!controls.gyro); refresh(); };
  $('cr').onclick = () => recenter();
  $('cw').onclick = () => { setMode('window'); refresh(); };
  $('ce').onclick = () => { setMode('steer'); refresh(); };
  $('cv').onclick = () => { setVirtualStick(!controls.virtualStick); refresh(); };
  refresh();

  // ---------------------------------------------------------------- active-source control hints (ui-states 2.6)
  function onActive(id) {
    html.classList.toggle('pad', id === 'gamepad');
    const h = $('h'), k = $('k');
    if (id === 'gamepad') { k.style.display = 'none'; h.style.display = 'block'; h.textContent = STRINGS.padHint; }
    else if (id === 'gyro') { h.textContent = controls.mode === 'steer' ? STRINGS.steerHint : STRINGS.gyroHint; }
    else { h.textContent = STRINGS.touchHint; k.style.display = ''; h.style.display = ''; }
  }
  return { onDive };
}
