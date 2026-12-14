// Camera state + free-flight movement (core, SA 4). The per-frame float state lives in one preallocated
// array F so the frame loop allocates no heap numbers. Verbatim from the legacy main.js.
import { atan2, sqrt, cos, sin, exp, min, hypot } from './math.js';

// per-frame float state indices
export const CX = 0, CY = 1, CZ = 2, YAW = 3, PIT = 4, FX = 5, FY = 6, FZ = 7, RX = 8, RZ = 9, UX = 10, UY = 11, UZ = 12, VX = 13, VY = 14, VZ = 15, TIME = 16, FLT = 17, LAST = 18, GPU = 19, HUDT = 20, SPL = 21, MX = 22, MY = 23, MZ = 24;
export const F = new Float64Array(32), P6 = new Float64Array(6);

// input state (written by core/input.js, consumed here)
export const IS = { kf: 0, kb: 0, kl: 0, kr: 0, ku: 0, kd: 0, ks: 0, mdx: 0, mdy: 0, lkx: 0, lky: 0, l2x: 0, l2y: 0, tN: 0, tId: -1, tx0: 0, ty0: 0, tx: 0, ty: 0 };
export const release = () => { IS.kf = IS.kb = IS.kl = IS.kr = IS.ku = IS.kd = IS.ks = 0; IS.tId = -1; IS.tN = 0; };

// aim the camera from P6 = position + look-at point
function aim() {
  const dx = P6[3] - P6[0], dy = P6[4] - P6[1], dz = P6[5] - P6[2];
  F[CX] = P6[0]; F[CY] = P6[1]; F[CZ] = P6[2];
  F[YAW] = atan2(dx, -dz); F[PIT] = atan2(dy, sqrt(dx * dx + dz * dz));
}
export const lookAt = (x, y, z, tx, ty, tz) => { P6[0] = x; P6[1] = y; P6[2] = z; P6[3] = tx; P6[4] = ty; P6[5] = tz; aim(); };

// scripted camera path (position + look-at, Catmull-Rom); the data is injected by params/layout.js
let FLY = new Float32Array(0), FLYN = 0, FLYT = 60, LUTN = 1024, flyLUT = new Float32Array(LUTN + 1);
export const FLY_LEN = () => FLY.length;
export const setFlyPath = (fly, flyT) => {
  FLY = fly; FLYN = fly.length / 6; if (flyT) FLYT = flyT;
  { // arc-length table: flyLUT[k] = spline parameter at fraction k/LUTN of the total path length
    const M = 4096, len = new Float32Array(M + 1); let px = 0, py = 0, pz = 0;
    for (let k = 0; k <= M; k++) { F[SPL] = k / M * (FLYN - 1); flyRaw(); if (k) len[k] = len[k - 1] + hypot(F[CX] - px, F[CY] - py, F[CZ] - pz); px = F[CX]; py = F[CY]; pz = F[CZ]; }
    for (let k = 0, j = 0; k <= LUTN; k++) { const d = k / LUTN * len[M]; while (j < M - 1 && len[j + 1] < d) j++; flyLUT[k] = (j + (d - len[j]) / max2(len[j + 1] - len[j], 1e-6)) / M * (FLYN - 1); }
  }
};
const max2 = (a, b) => (a > b ? a : b);
// camera spline (Catmull-Rom over position + look-at) at parameter F[SPL]
function flyRaw() {
  const s = F[SPL]; let i = Math.floor(s) | 0; if (i > FLYN - 2) i = FLYN - 2;
  const u = s - i, i0 = (i > 0 ? i - 1 : 0) * 6, i1 = i * 6, i2 = (i + 1) * 6, i3 = (i + 2 < FLYN ? i + 2 : FLYN - 1) * 6;
  for (let o = 0; o < 6; o++) {
    const a = FLY[i0 + o], b = FLY[i1 + o], c = FLY[i2 + o], d = FLY[i3 + o];
    P6[o] = 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  }
  aim();
}
// camera on the scripted path at time F[FLT]
export function flyAt() {
  let s = F[FLT] / FLYT; s = s < 0 ? 0 : s > 1 ? 1 : s; s = s * s * (3 - 2 * s) * 0.25 + s * 0.75;
  s *= LUTN; let k = Math.floor(s) | 0; if (k > LUTN - 1) k = LUTN - 1;
  F[SPL] = flyLUT[k] + (flyLUT[k + 1] - flyLUT[k]) * (s - k); flyRaw();
}

// test hook (--dev builds only): park the camera at a position for behavior tests
if (__DEV__) window.__cam = (x, y, z) => { F[CX] = x; F[CY] = y; F[CZ] = z; F[VX] = F[VY] = F[VZ] = 0; };

// theme-registered rock collider (ocean: pushes the camera out of terrain; space: black-hole push)
let collideFn = null;
export const setCollider = (fn) => { collideFn = fn; };
export const collide = () => { if (collideFn) collideFn(); };

// gate 5: merged extras, written by core/input/index.js every frame (gamepad / virtual stick / gyro).
// on = 0 — no such source attached — and step() computes the exact legacy numbers bit-for-bit.
export const EX = { on: 0, mf: 0, mr: 0, mu: 0, fast: 0, yawD: 0, pitD: 0, abs: null, ay: 0, ap: 0 };

// one frame of free movement: touch joystick, cascaded mouse smoothing, acceleration, world bounds (legacy order)
export function step(dt) {
  // touch: holding the finger away from where it went down keeps turning, like a joystick
  if (IS.tId >= 0) {
    const tr = 4 / (innerWidth < innerHeight ? innerWidth : innerHeight); let jx = (IS.tx - IS.tx0) * tr, jy = (IS.ty - IS.ty0) * tr;
    jx = jx > 1 ? 1 : jx < -1 ? -1 : jx; jy = jy > 1 ? 1 : jy < -1 ? -1 : jy;
    IS.lkx += jx * 1.5 * dt; IS.lky += jy * dt;
  }
  // mouse look through two cascaded low-pass stages
  const kq = 1 - exp(-dt * 30); IS.lkx += IS.mdx * 0.0022; IS.lky += IS.mdy * 0.0022; IS.mdx = 0; IS.mdy = 0;
  const ax = IS.lkx * kq, ay = IS.lky * kq; IS.lkx -= ax; IS.lky -= ay; IS.l2x += ax; IS.l2y += ay;
  const dyw = IS.l2x * kq, dpt = IS.l2y * kq; IS.l2x -= dyw; IS.l2y -= dpt;
  let yaw, pitch;
  if (EX.on & 4) {
    // window-mode gyro: the absolute orientation leads; drag / right-stick deltas ride on top (SA 15.3)
    EX.ay += dyw + EX.yawD; EX.ap += dpt + EX.pitD;
    yaw = EX.abs[0] + EX.ay; pitch = EX.abs[1] - EX.ap;
  } else {
    yaw = (EX.on & 2) ? F[YAW] + dyw + EX.yawD : F[YAW] + dyw;
    pitch = (EX.on & 2) ? F[PIT] - dpt - EX.pitD : F[PIT] - dpt;
  }
  pitch = pitch < -1.55 ? -1.55 : pitch > 1.55 ? 1.55 : pitch;
  const c1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
  let mf = IS.tId >= 0 ? 0.7 : IS.kf - IS.kb, mr = IS.kr - IS.kl, mu = IS.ku - IS.kd;
  if (EX.on & 1) { mf = c1(mf + EX.mf); mr = c1(mr + EX.mr); mu = c1(mu + EX.mu); }
  const sp = (EX.on & 1) && EX.fast ? 26 : IS.ks || IS.tN > 1 ? 26 : 7, k = 1 - exp(-dt * 4.5), cp = cos(pitch), sy = sin(yaw), cw = cos(yaw);
  const vx = F[VX] + ((sy * cp * mf + cw * mr) * sp - F[VX]) * k, vy = F[VY] + ((sin(pitch) * mf + mu) * sp - F[VY]) * k, vz = F[VZ] + ((-cw * cp * mf + sy * mr) * sp - F[VZ]) * k;
  let x = F[CX] + vx * dt, y = F[CY] + vy * dt, z = F[CZ] + vz * dt;
  const rad = sqrt(x * x + z * z); if (rad > 150) { x *= 150 / rad; z *= 150 / rad; }
  y = y < -52 ? -52 : y > -1.2 ? -1.2 : y;
  F[YAW] = yaw; F[PIT] = pitch; F[VX] = vx; F[VY] = vy; F[VZ] = vz; F[MX] = x - F[CX]; F[MY] = y - F[CY]; F[MZ] = z - F[CZ];
  collide();
}
