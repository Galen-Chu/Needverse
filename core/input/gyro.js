// Device-orientation source (SA 15.4/15.5, T-12). Window mode (default): the phone is a window —
// absolute yaw/pitch from the orientation QUATERNION relative to the reference captured at dive /
// recenter, so re-centering is exact and Euler angles are never added across frames. Steer mode:
// tilt past a dead zone turns at up to turnRate; back to the reference tilt = stop.
// All failure paths (no permission / not HTTPS / no sensors) fall back to touch drag (SA 15.6).
import { INPUT } from './defaults.js';
import { EX } from '../camera.js';

const D2R = Math.PI / 180;
const wrap180 = (d) => { d = ((d + 180) % 360 + 360) % 360 - 180; return d; };

// W3C DeviceOrientation: rotation matrix columns = device X/Y/Z in the earth frame (X east, Y north, Z up)
function quatOf(a, b, g) {
  const cA = Math.cos(a * D2R), sA = Math.sin(a * D2R), cB = Math.cos(b * D2R), sB = Math.sin(b * D2R), cG = Math.cos(g * D2R), sG = Math.sin(g * D2R);
  const m = [ // column-major: m[0..2]=X, m[3..5]=Y, m[6..8]=Z
    cA * cG - sA * sB * sG, sA * cG + cA * sB * sG, -cB * sG,
    -sA * cB, cA * cB, sB,
    cA * sG + sA * sB * cG, sA * sG - cA * sB * cG, cB * cG,
  ];
  // matrix -> quaternion (Shepperd), most-stable-branch order
  const tr = m[0] + m[4] + m[8];
  let w, x, y, z;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m[5] - m[7]) / s; y = (m[6] - m[2]) / s; z = (m[1] - m[3]) / s; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[5] - m[7]) / s; x = s / 4; y = (m[3] + m[1]) / s; z = (m[6] + m[2]) / s; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[6] - m[2]) / s; x = (m[3] + m[1]) / s; y = s / 4; z = (m[7] + m[5]) / s; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[1] - m[3]) / s; x = (m[6] + m[2]) / s; y = (m[7] + m[5]) / s; z = s / 4; }
  return [w, x, y, z];
}
const conj = (q) => [q[0], -q[1], -q[2], -q[3]];
const mul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
// rotate v by q: v' = v + w*t + cross(q.xyz, t), t = 2*cross(q.xyz, v)
const rot = (q, v) => {
  const [w, x, y, z] = q, [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};
const nlerp = (a, b, k) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -k : k, o = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) o[i] = a[i] * (1 - k) + b[i] * s;
  const l = Math.hypot(...o) || 1;
  for (let i = 0; i < 4; i++) o[i] /= l;
  return o;
};

export function createGyro(opts) {
  const { controls, say, setActive, persist, isMobile } = opts;
  const G = INPUT.gyro;
  let listening = false, seen = false, hinted = false;
  let qCur = null, qSm = null, qRef = null, b0 = 0, g0 = 0, lastB = 0, lastG = 0;

  const onOrient = (e) => {
    if (e.alpha == null) return;
    qCur = quatOf(e.alpha, e.beta, e.gamma);
    lastB = e.beta; lastG = e.gamma;
    if (!seen) { seen = true; qSm = qCur; qRef = qCur; b0 = e.beta; g0 = e.gamma; say(controls.mode === 'steer' ? 'steerHint' : 'gyroHint'); }
  };
  const listen = (on) => { on ? addEventListener('deviceorientation', onOrient) : removeEventListener('deviceorientation', onOrient); };
  document.addEventListener('visibilitychange', () => {
    // paused while hidden; the recenter reference survives (SA 15.6)
    if (listening) listen(!document.hidden);
  });

  // called inside the dive-button click: iOS needs the permission request in the same user gesture
  async function start() {
    if (!isMobile() || !controls.gyro) return;
    if (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname)) { say('gyroNeedsHttps'); return; }
    const DOE = window.DeviceOrientationEvent;
    if (!DOE) { say('gyroUnavailable'); return; }
    if (typeof DOE.requestPermission === 'function') {
      try { if ((await DOE.requestPermission()) !== 'granted') { say('gyroDenied'); return; } }
      catch { say('gyroDenied'); return; }
    }
    listening = true; seen = false; hinted = false;
    listen(true);
    setTimeout(() => { if (listening && !seen) { listening = false; listen(false); say('gyroUnavailable'); } }, 2000);
  }

  function recenter() {
    qRef = qSm || qCur; b0 = lastB; g0 = lastG;
  }
  function setMode(m) { controls.mode = m; persist(); recenter(); }
  function setEnabled(on) { controls.gyro = on; persist(); if (!on) { listening = false; listen(false); } }

  const tilt = (d) => { // dead zone .. max tilt -> 0 .. 1
    const dz = G.deadZoneDeg, mx = G.maxTiltDeg, a = Math.abs(d);
    return a <= dz ? 0 : Math.min(1, (a - dz) / (mx - dz)) * (d < 0 ? -1 : 1);
  };

  function frame(dt) {
    if (!listening || !qCur) return;
    qSm = nlerp(qSm, qCur, 1 - Math.exp(-dt * 1000 / G.smoothingMs));
    if (controls.mode === 'steer') {
      // tilt relative to the recenter reference; screen-angle remap keeps "left/right" screen-relative
      const ang = (screen.orientation?.angle ?? (matchMedia('(orientation:portrait)').matches ? 0 : 90)) || 0;
      const db = wrap180(lastB - b0), dg = wrap180(lastG - g0);
      let ty, tp;
      if (ang === 90) { ty = db; tp = -dg; } else if (ang === 180) { ty = -dg; tp = -db; } else if (ang === 270) { ty = -db; tp = dg; } else { ty = dg; tp = db; }
      const rate = G.turnRateDeg * D2R;
      if (tilt(ty) || tilt(tp)) setActive('gyro');
      EX.on |= 2;
      EX.yawD += tilt(ty) * rate * dt;
      EX.pitD += -tilt(tp) * rate * dt;
    } else {
      // window mode: view = -Z of the device (through the back of the phone). qRef⁻¹·qCur puts the
      // view in the REFERENCE device frame (x right, y top, z out of the screen), where the captured
      // dive/recenter direction is exactly -Z: yaw 0 / pitch 0 there, and rotations read off directly.
      const v = rot(mul(conj(qRef), qSm), [0, 0, -1]);
      setActive('gyro');
      EX.on |= 4;
      EX.abs = [Math.atan2(v[0], -v[2]), Math.asin(Math.max(-1, Math.min(1, v[1] / (Math.hypot(...v) || 1))))];
    }
  }
  return { start, frame, recenter, setMode, setEnabled, running: () => listening && seen };
}
