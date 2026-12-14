// ============================================================================
// Shared layout module (SA 8.5): every position in the world is computed here exactly once, from the
// reference (kelp-forest) structure parameters, so the same gift has identical viewpoints, landmarks,
// treasure and collectibles in every theme and preset (F-16, T-11, gate 3). Themes only draw the result.
// The generation loops are the legacy makeWorld() verbatim: the seed streams (schema.js STREAMS) are
// consumed in the exact same order, which is what makes gate 1's pixel comparison pass.
// ============================================================================
import { NX, NY, NZ, VS, OX, OY, OZ, CELLS, CELLW, NCHUNK } from './grid.js';
export { NX, NY, NZ, VS, OX, OY, OZ, CELLS, CELLW, NCHUNK };
import { hypot, cos, sin, sqrt, min, max, abs, floor, pow, round, atan2, PI, TAU, clamp, mix, sstep, fract } from '../core/math.js';
import { rnd, rr, rseed } from '../core/rng.js';
import { fbm, WGSL_NOISE } from '../core/noise.js';
import { surfaceNets, sampler3, qAxis, qMul, qFromY, qRand } from '../core/geometry.js';
import { device, Q, mod, buf, BU } from '../core/gpu.js';
import { THIN, GTHIN, LV } from '../core/quality.js';
import { setGrid } from '../core/render.js';
import { F, FLT, CX, CY, CZ, setFlyPath, flyAt } from '../core/camera.js';

// the sun direction (legacy constant; the light layer's seeded direction is fixed at this value for v1)
export const SUN = (() => { const v = [0.27, 1, -0.24], l = hypot(...v); return v.map((c) => c / l); })();

// terrain density field compute shader (the same field becomes rock for ocean, nebula for space)
const W_DENS = (goff) => WGSL_NOISE(goff) + /*wgsl*/`
struct U { n: vec4u, o: vec4f, c: vec4u };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> D: array<f32>;
@group(0) @binding(2) var<storage, read> P: array<vec4f>;
fn smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
fn smin(a: f32, b: f32, k: f32) -> f32 { return -smax(-a, -b, k); }
fn seg2(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
fn seg3(p: vec3f, a: vec3f, b: vec3f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
fn dens(p: vec3f) -> f32 {
  let w = vec3f(fbm(p * .04 + 11., 3), fbm(p * .04 + 47., 3), fbm(p * .04 + 83., 3)) - .5;
  let q = p + w * vec3f(15., 6., 15.);
  let g0 = -45.5 + 7. * (fbm(vec3f(q.xz * .011, 3.), 4) - .5) + 1.6 * (fbm(vec3f(q.xz * .07, 9.), 3) - .5);
  let tn = 3. * (fbm(vec3f(q.xz * .09, 2.), 3) - .5);
  var dm = -1e3; var de = 1e3;
  var k = 0u;
  for (var i = 0u; i < u.c.x; i++) {
    let a = P[k]; let b = P[k + 1u]; k += 2u;
    let yr = clamp((p.y - g0) / (b.y - g0), 0., 1.3);
    var e = seg2(q.xz, a.xy, a.zw) - b.x;
    e -= b.z * ss(.3, .92, yr) + 3. * (1. - yr) * (1. - yr) - b.w * ss(.0, .5, yr) * (1. - ss(.5, 1., yr));
    dm = smax(dm, smin(-e, b.y + tn - p.y, 3.), 2.5);
    de = min(de, e);
  }
  var clr = 0.;
  let kc = (u.c.x + u.c.y + u.c.z) * 2u;
  for (var i = 0u; i < u.c.w; i++) {
    let a = P[kc + i * 2u]; let b = P[kc + i * 2u + 1u];
    clr = max(clr, 1. - ss(0., b.y, seg2(q.xz, a.xy, a.zw) - b.x));
  }
  let rad = length(p.xz) + w.x * 14.;
  let n = fbm(vec3f(q.xz * .0125, 1.7), 4);
  let ring = ss(156., 172., rad);
  let plat = max(ss(.5, .565, n) * (1. - clr), ring);
  let th = g0 + plat * mix(26. + 17. * fbm(vec3f(q.xz * .03, 5.), 2), 60., ring);
  var d = smax(g0 + 4.5 * ss(10., 0., de) - p.y, dm, 3.);
  d = smax(d, (th - p.y) * .7, 3.);
  k = u.c.x * 2u;
  for (var i = 0u; i < u.c.y; i++) {
    let a = P[k]; let b = P[k + 1u]; k += 2u;
    var r = p + w * 3. - a.xyz;
    let cs = cos(a.w); let sn = sin(a.w);
    r = vec3f(cs * r.x + sn * r.z, r.y / b.z, -sn * r.x + cs * r.z);
    d = smax(d, b.y - length(vec2f(length(r.xy) - b.x, r.z)), 1.5);
  }
  let hg = p.y - g0;
  let rk = mix(.25, 1., ss(.5, 5., hg));
  d += rk * ((.5 - wor(p * .17 + w * 2.)) * 3.4 + (.5 - wor(p * .41 + 7.)) * 1.3 + (fbm(p * .3, 3) - .5) * 2.2);
  d += rk * 2.2 * (abs(fract(p.y * .21 + w.y * 2.2) - .5) - .25);
  for (var i = 0u; i < u.c.z; i++) {
    let a = P[k]; let b = P[k + 1u]; k += 2u;
    d = smin(d, seg3(p + w * 2., a.xyz, b.xyz) - a.w, 2.);
  }
  return min(d, 3. - p.y);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= u.n.xyz)) { return; }
  var d = dens(u.o.xyz + vec3f(id) * u.o.w);
  if (id.x == 0u || id.z == 0u || id.x == u.n.x - 1u || id.z == u.n.z - 1u || id.y == u.n.y - 1u) { d = -1.; }
  D[id.x + u.n.x * (id.y + u.n.y * id.z)] = d;
}
`;

const primBuffer = (lm) => {
  const a = [];
  for (const m of lm.pillars) a.push(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7]);
  for (const m of lm.arches) a.push(m[0], m[1], m[2], m[3], m[4], m[5], m[6], 0);
  for (const m of lm.tunnels) a.push(m[0], m[1], m[2], m[3], m[4], m[5], m[6], 0);
  for (const m of lm.clearings) a.push(m[0], m[1], m[2], m[3], m[4], m[5], 0, 0);
  return new Float32Array(a);
};

// the scripted camera path (clearance volumes for world generation + the dev fly-through)
export const FLY = new Float32Array([
  10, -42.2, 7, -9, -31, -10,
  7.5, -41.8, 5.5, -10, -31, -12,
  9, -40.5, 18, 17, -37, 42,
  22, -39.2, 40, 48, -36, 45,
  38, -39.2, 46, 57, -27, 18,
  50, -40.4, 35, 58, -24, 8,
  55, -39, 20, 60, -18, -10,
  58, -34, -12, 40, -26, -60,
  50, -30, -44, 10, -26, -80,
  30, -30, -70, 4, -28, -90,
  12, -38.5, -62, 6, -27, -90,
  -4, -36.5, -70, 0, -14, -100,
  -16, -37, -84, 0, -22, -108,
  -29, -38, -90, -44, -34, -60,
  -41, -38, -70, -56, -34, -40,
  -53, -38, -50, -60, -34, -20,
  -58, -38, -28, -60, -32, 0,
  -57, -38, -10, -60, -30, 16,
  -60, -38, 10, -50, -36, 40,
  -52, -37, 36, -20, -35, 44,
  -22, -38, 43, 4, -38, 52,
  -6, -39.2, 44.5, 4, -37, 70,
  3, -40.6, 53, 3, -35, 84,
  3, -41.5, 62, 1, -30, 100,
  4, -39, 76, 3, -22, 100,
]);

export async function computeLayout(ctx) {
  // ctx: { params (kelp-forest base layout params), goff, day, GKELP, GLUSH, grown (gHash gate fn),
  //        collectItems (string), GSCH, GMAN, progress (async say), registry info }
  const P = ctx.params, lm = P.landmarks;
  setGrid(CELLS, CELLW, OX, OZ);

  // ---------------------------------------------------------------- density grid on the GPU
  // (reusable as a function: preset transforms rerun it on a transformed landmark list, gate 3 / SA 7.3)
  const densify = async (lmL, pc) => {
    await ctx.progress('field', pc, 1200);
    const prims = primBuffer(lmL);
    const m = mod(W_DENS(ctx.goff)), p = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
    const size = NX * NY * NZ * 4;
    const u = new ArrayBuffer(48), uu = new Uint32Array(u), uf = new Float32Array(u);
    uu[0] = NX; uu[1] = NY; uu[2] = NZ; uf[4] = OX; uf[5] = OY; uf[6] = OZ; uf[7] = VS;
    uu[8] = lmL.pillars.length; uu[9] = lmL.arches.length; uu[10] = lmL.tunnels.length; uu[11] = lmL.clearings.length;
    const bu = buf(new Uint8Array(u), BU.UNIFORM), bp = buf(prims, BU.STORAGE);
    const bd = device.createBuffer({ size, usage: BU.STORAGE | BU.COPY_SRC }), br = device.createBuffer({ size, usage: BU.MAP_READ | BU.COPY_DST });
    const bg = device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: bu } }, { binding: 1, resource: { buffer: bd } }, { binding: 2, resource: { buffer: bp } }] });
    const e = device.createCommandEncoder(), c = e.beginComputePass();
    c.setPipeline(p); c.setBindGroup(0, bg); c.dispatchWorkgroups(NX / 4, NY / 4, NZ / 4); c.end();
    e.copyBufferToBuffer(bd, 0, br, 0, size);
    Q.submit([e.finish()]);
    await br.mapAsync(GPUMapMode.READ);
    const Dd = new Float32Array(br.getMappedRange().slice(0));
    br.unmap(); br.destroy(); bd.destroy();
    // rock connected to the seabed: each column's unbroken run up from the bottom is, and the rock above a gap
    // (overhangs, specks) is when it touches rock that is. What never connects is a speck of noise floating in
    // the water (surface nets would make it a small box), so it becomes water
    const S = NX * NY, R = new Uint8Array(Dd.length), O = [1, -1, NX, -NX, S, -S], b = new Uint8Array(NX), L = [];
    for (let i = 0; i < Dd.length;) { b.fill(1); for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++, i++) if (Dd[i] <= 0) b[x] = 0; else if (b[x]) R[i] = 1; else L.push(i); }
    for (let k = 1; k; L.reverse()) { k = 0; for (const i of L) if (!R[i] && O.some((o) => R[i + o])) R[i] = k = 1; }
    for (const i of L) if (!R[i]) Dd[i] = -Dd[i];
    return Dd;
  };
  let D = await densify(lm, 0.25);

  await ctx.progress('mesh', 0.32, 400);
  // ---------------------------------------------------------------- surface of the base field (scatter positions)
  const surf = (Dd) => {
    const snL = surfaceNets(Dd, NX, NY, NZ), nvL = snL.nv, gpL = snL.pos;
    const smpL = sampler3(Dd, NX, NY, NZ);
    const wpL = new Float32Array(nvL * 3), wnL = new Float32Array(nvL * 3);
    for (let k = 0; k < nvL; k++) {
      const x = gpL[k * 3], y = gpL[k * 3 + 1], z = gpL[k * 3 + 2], e = 0.8;
      let nx = smpL(x - e, y, z) - smpL(x + e, y, z), ny = smpL(x, y - e, z) - smpL(x, y + e, z), nz = smpL(x, y, z - e) - smpL(x, y, z + e);
      const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      wpL[k * 3] = OX + x * VS; wpL[k * 3 + 1] = OY + y * VS; wpL[k * 3 + 2] = OZ + z * VS;
      wnL[k * 3] = nx; wnL[k * 3 + 1] = ny; wnL[k * 3 + 2] = nz;
    }
    return { snL, smpL, wpL, wnL };
  };
  let sn, smp, wp, wn, nv;
  { const S1 = surf(D); sn = S1.snL; smp = S1.smpL; wp = S1.wpL; wn = S1.wnL; nv = S1.snL.nv; }

  // viewpoints (y relative to the floor under it, resolved after generation like the legacy build)
  const POSES = P.viewpoints.map((p) => [...p]);

  // ---------------------------------------------------------------- camera path clearance points
  setFlyPath(FLY, 60);
  const flyPts = [];
  for (let t = 0; t <= 60; t += 0.1) { F[FLT] = t; flyAt(); flyPts.push([F[CX], F[CY], F[CZ]]); }
  for (const p of POSES) flyPts.push([p[0], -40, p[2]]);

  await ctx.progress('scatter', 0.73, 2500);
  // ---------------------------------------------------------------- world generation (legacy makeWorld, verbatim streams)
  const gi = (x, y, z) => x + NX * (y + NY * z);
  const Dw = (x, y, z) => smp((x - OX) / VS, (y - OY) / VS, (z - OZ) / VS);
  const nCells = CELLS * CELLS;
  const cellOf = (x, z) => clamp(floor((x - OX) / CELLW), 0, CELLS - 1) + CELLS * clamp(floor((z - OZ) / CELLW), 0, CELLS - 1);
  const big = Array.from({ length: nCells }, () => []), small = Array.from({ length: nCells }, () => []);
  // Medium and Low keep every 2nd / 4th leaf (but every kelp stem), made wider; the random stream is the same
  let nth = 0, hide = false; // hide: growth gate (gift). Random streams are consumed the same either way, so a later day only adds
  const leaf = (L, x, y, z, len, yaw, tilt, wid, hA, type, s1, s2, bend) => { if ((type === 1 || !(nth++ % THIN)) && !hide) L[cellOf(x, z)].push(x, y, z, len, yaw, tilt, type === 1 ? wid : wid * (1 + LV / 2), hA, type, s1, s2, bend); };
  // ambient sparkle glints thin with GTHIN (level 3 keeps every 4th ≈ the space theme's 25 % star
  // budget); the golden letters and chest glow are pushed directly below, never thinned
  const glint = (...a) => { nth++ % GTHIN || hide || glints.push(...a); };
  const solids = []; // per mesh id: arrays of 12 floats
  const props = Array.from({ length: 6 }, () => Array.from({ length: nCells }, () => []));
  const solid = (mesh, x, y, z, sc, q, mat, seed, ts = 1, bob = 0) => { if (hide) return; (mesh > 3 && mesh < 10 ? props[mesh - 4][cellOf(x, z)] : (solids[mesh] ||= [])).push(x, y, z, sc, q[0], q[1], q[2], q[3], mat, seed, ts, bob); };
  const chunks = Array.from({ length: NCHUNK }, () => Array.from({ length: nCells }, () => []));
  const glints = [];
  const rel = (i, f, r) => { const p = POSES[i]; let fx = p[3] - p[0], fz = p[5] - p[2]; const l = hypot(fx, fz); fx /= l; fz /= l; return [p[0] + fx * f - fz * r, p[2] + fz * f + fx * r]; };
  const bubbles = [], kcols = []; // kcols: x, z, bottom, full-grown top, hidden flag of every kelp column

  // --- surface queries
  const fl = [];
  const floorsAt = (x, z) => {
    const ix = clamp(round((x - OX) / VS), 1, NX - 2), iz = clamp(round((z - OZ) / VS), 1, NZ - 2);
    fl.length = 0; let ceil = 3;
    for (let gy = NY - 2; gy >= 0; gy--) {
      const d = D[gi(ix, gy, iz)], da = D[gi(ix, gy + 1, iz)];
      if (da <= 0 && d > 0) { const y = OY + (gy + d / (d - da)) * VS; fl.push(y, min(ceil, 0) - y); } else if (da > 0 && d <= 0) ceil = OY + (gy + 0.5) * VS;
    }
    return fl;
  };
  const grad = (x, y, z) => {
    const e = 0.6; let nx = Dw(x - e, y, z) - Dw(x + e, y, z), ny = Dw(x, y - e, z) - Dw(x, y + e, z), nz = Dw(x, y, z - e) - Dw(x, y, z + e);
    const l = hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l];
  };
  // march from outside along -n to the surface
  const snap = (x, y, z, n) => {
    let px = x + n[0] * 2.5, py = y + n[1] * 2.5, pz = z + n[2] * 2.5, prev = Dw(px, py, pz);
    if (prev > 0) return null;
    for (let i = 0; i < 24; i++) {
      const qx = px - n[0] * 0.25, qy = py - n[1] * 0.25, qz = pz - n[2] * 0.25, d = Dw(qx, qy, qz);
      if (d > 0) { const t = prev / (prev - d); const p = [mix(px, qx, t), mix(py, qy, t), mix(pz, qz, t)]; return p.concat(grad(p[0], p[1], p[2])); }
      px = qx; py = qy; pz = qz; prev = d;
    }
    return null;
  };
  const pickV = () => ((rnd() * nv) | 0) * 3;
  const tangent = (n) => { let t = abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [1, 0, 0]; const l = hypot(...t); t = t.map((v) => v / l); return [t, [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]]; };
  const nearFly = (x, y, z, r) => { for (const p of flyPts) if (hypot(x - p[0], z - p[2]) < r && y < p[1] + 3 && y > p[1] - 13) return true; return false; };
  const nearPose = (x, z, r = 3) => { for (const p of POSES) if (hypot(x - p[0], z - p[2]) < r) return true; return false; };
  // --- kelp columns
  const column = (x, y, z, H, kind, dens = 1, gs = ctx.GKELP) => {
    const strands = 2 + (rnd() < 0.6) + (rnd() < 0.3), ph = rnd() * TAU, tw = rr(0.1, 0.28), sr = rr(0.2, 0.55), sc = rr(0.75, 1.25);
    const la = rnd() * TAU, lm = rr(0, 0.11), full = rr(0.55, 1.3) * dens;
    kcols.push(x, z, y, y + H, hide ? 1 : 0); // hidden (not yet grown) columns too: letters must stay visible all year
    const stem = (s, h) => { const a = ph + s * TAU / strands + h * tw, r = sr * (1 - 0.6 * h / H), ln = lm * h * h / H; return [x + cos(a) * r + cos(la) * ln, z + sin(a) * r + sin(la) * ln, a]; };
    for (let s = 0; s < strands; s++) for (let h = 0; h < H - 1; h += 1.7) { const p = stem(s, h); leaf(big, p[0], y + h * gs, p[1], 2.1, p[2] + PI / 2, 0.1, 0.17, h * gs, 1, rnd(), rnd(), 0.3); }
    const n = floor(H * 30 * full);
    for (let i = 0; i < n; i++) {
      const t = pow(rnd(), 0.9), h = t * H, p = stem((rnd() * strands) | 0, h);
      const L = ((0.55 + 0.75 * rnd() * rnd()) * (1 - 0.5 * t * t) * sc + 0.25) * (kind === 1 ? 1.25 : 1.15);
      const tilt = mix(rr(0.4, 1.0), rr(0.15, 0.45), t);
      const type = kind === 1 ? (rnd() < 0.8 ? 3 : 4) : kind === 2 ? (rnd() < 0.5 ? 4 : 0) : 0;
      leaf(big, p[0], y + h * gs, p[1], L, rnd() * TAU, tilt, L * (kind === 1 ? rr(0.09, 0.13) : rr(0.15, 0.21)) + 0.03, h * gs, type, rnd(), rnd(), rr(0.38, 0.95));
    }
    for (let i = floor(H * (kind === 1 ? 16 : 13)); i > 0; i--) { const h = rnd() * H, a = rnd() * TAU, r = rr(0.15, 0.8) * (1 - 0.5 * h / H), ln = lm * h * h / H; glint(x + cos(a) * r + cos(la) * ln, y + h * gs, z + sin(a) * r + sin(la) * ln, h * gs, rnd(), kind === 1 ? rnd() : rnd() * 0.6, rr(0.018, 0.05), 0); }
  };
  const kelpZones = P.columns.zones, kelpExcl = P.columns.exclusions;
  const kelpDens = (x, z) => {
    for (const p of kelpExcl) if (hypot(x - p[0], z - p[1]) < p[2]) return 0;
    let d = sstep(0.52, 0.64, fbm(x * 0.022, 4, z * 0.022, 3)) * 0.5;
    for (const p of kelpZones) d = max(d, p[3] * sstep(p[2], p[2] * 0.75, hypot(x - p[0], z - p[1])));
    return d;
  };
  const occ = new Set();
  rseed(1);
  const tryColumn = (x, z, kind, force, dens = 1) => {
    const key = floor(x / 2.3) * 4096 + floor(z / 2.3);
    if (occ.has(key)) return;
    const f = floorsAt(x, z); const c = [];
    for (let i = 0; i < f.length; i += 2) if (f[i + 1] > 9) c.push(i);
    if (!c.length) return;
    const i = c[(rnd() * c.length) | 0], y = f[i];
    if (grad(x, y, z)[1] < 0.55) return;
    if (!force && flyPts.some((p) => hypot(x - p[0], z - p[2]) < 5)) return;
    occ.add(key);
    column(x, y - 0.3, z, min(f[i + 1] - rr(0.8, 5), force ? rr(30, 42) : rr(15, 40)), kind, dens);
  };
  // hand-placed columns framing the viewpoints: x, z, kind, density
  for (const p of [[...rel(0, 11, -8.5), 0], [...rel(0, 16, -10.5), 0], [...rel(0, 21, -9), 0], [...rel(0, 9, 7), 0], [...rel(0, 14, 9.5), 0], [...rel(0, 19, 8), 0], [...rel(0, 26, 6), 0],
    [...rel(5, 6.5, 5.2), 1], [...rel(5, 12, 7), 1], [...rel(5, 15, -8), 0], [...rel(5, 22, -5), 1], [...rel(3, 12, -5.5), 0], [...rel(3, 16, 5.5), 0], [...rel(3, 20, -4.5), 0], [...rel(3, 25, 6), 0], [...rel(3, 13, 8), 0], [...rel(3, 30, -7), 0], [24, 62, 1], [-6, 96, 1], [20, 96, 2], [-10, 70, 0], [16, 52, 1],
    [...rel(4, 15, -9), 0, 1.2], [...rel(4, 19, -13), 0, 1.2], [...rel(4, 23, -8.5), 0, 1.2], [...rel(4, 25, -15), 0, 1.2],
    [...rel(4, 25, 0.5), 2, 1.2], [...rel(4, 27, -3), 2, 1.2], [...rel(4, 28, 3.5), 2, 1.2], [...rel(4, 31, 0), 0, 1.3], [...rel(4, 33, -5), 0, 1.3], [...rel(4, 33, 5), 0, 1.3], [...rel(4, 21, 9), 0, 1.2], [...rel(4, 27, 11), 0, 1.2],
    [...rel(2, 6.5, -5.5), 0, 1.5], [...rel(2, 9.5, -8), 0, 1.3], [...rel(2, 8, 6), 0, 1.4], [...rel(2, 12, 3.6), 0, 1.3], [...rel(2, 17, -2.5), 0, 1.2], [...rel(2, 21, 4), 0, 1.2], [...rel(2, 12, -4.5), 2, 1.2], [...rel(2, 27, -9), 0, 1.2], [...rel(2, 30, 8.5), 0, 1.2], [...rel(2, 37, -3), 0, 1.1],
    [...rel(2, 13.5, 6.5), 0, 1.3], [...rel(2, 14.5, -7), 0, 1.3], [...rel(2, 6.5, 6.5), 0, 1.3], [...rel(2, 9, -8), 2, 1.3]]) tryColumn(p[0], p[1], p[2], true, p[3]);
  // random columns across the world
  rseed(2);
  for (let i = 0; i < 15000; i++) {
    const a = rnd() * TAU, r = sqrt(rnd()) * 170, x = cos(a) * r, z = sin(a) * r;
    hide = !ctx.grown(x, 0, z, 0.6 + 0.4 * ctx.GLUSH);
    if (rnd() < kelpDens(x, z)) tryColumn(x, z, zoneP(x, z) > 0.5 && rnd() < 0.5 ? 1 : rnd() < 0.03 ? 2 : 0);
  }
  hide = false;

  // --- clusters of ribbon leaves on the ground
  const cluster = (x, y, z, n, type, lmin, lmax, wmin, wmax, tmax, sway) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, r = rnd() * 0.5, L = rr(lmin, lmax);
      leaf(big, x + cos(a) * r, y - 0.15, z + sin(a) * r, L, a, rr(0.05, tmax), rr(wmin, wmax), sway, type, rnd(), rnd(), rr(0.3, 0.8));
    }
  };
  const HOT = P.clusters.hotspots;
  const hot = (x, z) => { let h = 0.4; for (const p of HOT) h = max(h, sstep(p[2], p[2] * 0.4, hypot(x - p[0], z - p[1]))); return h; };
  rseed(3);
  for (let i = 0; i < 40000; i++) {
    const k = pickV(), x = wp[k], y = wp[k + 1], z = wp[k + 2], ny = wn[k + 1];
    if (hypot(x, z) > 172 || y > -6) continue;
    const h = hot(x, z), zp = zoneP(x, z), u = rnd();
    if (nearFly(x, y, z, 4) || hypot(x + 1, z - 2) < 9 || nearPose(x, z, 8)) continue;
    hide = !ctx.grown(x, y, z);
    if (ny > 0.75 && u < 0.10 * h) cluster(x, y, z, 8 + rnd() * 14 | 0, 2, 1.0, 3.0, 0.13, 0.26, 0.6, 2.5);
    else if (ny > 0.6 && u < 0.10 * h + 0.07 * max(zp, h * 0.4)) cluster(x, y, z, 10 + rnd() * 18 | 0, rnd() < 0.8 ? 3 : 4, 0.9, 2.6, 0.14, 0.28, 0.9, 1.5);
    else if (ny < -0.35 && u < 0.5 * max(zp, 0.2)) { // hanging fronds
      const n = 12 + rnd() * 20 | 0;
      for (let j = 0; j < n; j++) leaf(big, x + rr(-0.6, 0.6), y + 0.2, z + rr(-0.6, 0.6), rr(0.8, 3.2), rnd() * TAU, PI - rr(0, 0.4), rr(0.08, 0.18), 0, zp > 0.3 || rnd() < 0.5 ? 6 : 0, rnd(), rnd(), rr(0.3, 0.6));
    } else if (ny > -0.2 && ny < 0.8 && u < 0.07) { // wall tufts
      const yaw = atan2(wn[k + 2], wn[k]), n = 5 + rnd() * 7 | 0;
      for (let j = 0; j < n; j++) leaf(big, x, y, z, rr(0.5, 1.4), yaw + rr(-0.9, 0.9), rr(0.3, 1.1), rr(0.06, 0.12), 0.5, zp > 0.4 && rnd() < 0.6 ? 3 : 0, rnd(), rnd(), rr(0.2, 0.6));
    }
  }
  hide = false;
  // --- ground cover: dense carpets of small tufts in the magenta patches
  const magenta = P.clusters.carpets;
  const magAt = (x, z) => {
    let m = sstep(0.54, 0.66, fbm(x * 0.03, 7, z * 0.03, 3)) * 0.9;
    for (const p of magenta) m = max(m, sstep(p[2], p[2] * 0.45, hypot(x - p[0], z - p[1])));
    return m * sstep(0.3, 0.55, fbm(x * 0.17, 1, z * 0.17, 2) + m * 0.25);
  };
  rseed(4);
  for (const p of magenta) for (let i = p[2] * p[2] * PI * 45; i > 0; i--) {
    const a = rnd() * TAU, r = sqrt(rnd()) * p[2], x = p[0] + cos(a) * r, z = p[1] + sin(a) * r;
    if (rnd() > magAt(x, z) + 0.12 || nearPose(x, z)) continue;
    hide = !ctx.grown(x, 1, z, 0.7 + 0.3 * ctx.GLUSH);
    const f = floorsAt(x, z); if (!f.length) continue;
    const y = f[f.length - 2]; if (grad(x, y, z)[1] < 0.7) continue;
    const nl = 2 + (rnd() * 3 | 0), yw = rnd() * TAU;
    for (let j = 0; j < nl; j++) leaf(small, x, y - 0.03, z, rr(0.08, 0.26), yw + j * TAU / nl + rr(-0.4, 0.4), rr(0.15, 0.85), rr(0.035, 0.07), 0, 5, rnd(), rnd(), rr(0.3, 0.7));
    if (rnd() < 0.3) for (let j = 0; j < 2; j++) leaf(small, x + rr(-0.2, 0.2), y - 0.04, z + rr(-0.2, 0.2), rr(0.2, 0.55), rnd() * TAU, rr(0.05, 0.6), rr(0.03, 0.06), 0, 7, rnd(), rnd(), rr(0.3, 0.8));
    if (rnd() < 0.3) glint(x, y + rr(0.08, 0.22), z, 0, rnd(), 0.82 + rnd() * 0.18, rr(0.01, 0.02), 0);
  }
  rseed(5);
  for (let i = 0; i < 620000; i++) {
    const k = pickV(), ny = wn[k + 1];
    if (ny < 0.72) continue;
    const x = wp[k] + rr(-0.45, 0.45), z = wp[k + 2] + rr(-0.45, 0.45), y = wp[k + 1];
    if (hypot(x, z) > 170 || nearPose(x, z)) continue;
    hide = !ctx.grown(x, 2, z, 0.7 + 0.3 * ctx.GLUSH);
    const m = magAt(x, z), zp = zoneP(x, z), u = rnd();
    if (m > 0.3 && u < m * 0.9) for (let j = 0; j < 4; j++) leaf(small, x + rr(-0.1, 0.1), y - 0.05, z + rr(-0.1, 0.1), rr(0.12, 0.34), rnd() * TAU, rr(0.05, 0.75), rr(0.04, 0.08), 0, 5, rnd(), rnd(), rr(0.3, 0.7));
    else if (u < m * 0.9 + 0.5 * max(zp, hot(x, z)) * sstep(0.42, 0.6, fbm(x * 0.09, 9, z * 0.09, 2))) for (let j = 0; j < 3; j++) leaf(small, x + rr(-0.1, 0.1), y - 0.05, z + rr(-0.1, 0.1), rr(0.25, 0.7), rnd() * TAU, rr(0.1, 0.8), rr(0.05, 0.1), 0, 7, rnd(), rnd(), rr(0.3, 0.8));
  }

  hide = false;
  // --- sponges and coral (clustered on rock)
  const spots = [];
  const ZS = P.clusters.spongeZones;
  const zw = (x, z) => { let h = 0.45; for (const p of ZS) h = max(h, p[3] * sstep(p[2], p[2] * 0.4, hypot(x - p[0], z - p[1]))); return h; };
  rseed(6);
  for (let i = 0; i < 13000; i++) {
    const k = pickV(), x = wp[k], y = wp[k + 1], z = wp[k + 2];
    if (hypot(x, z) > 170 || y > -8 || wn[k + 1] < -0.15 || rnd() > zw(x, z) || nearFly(x, y, z, 3)) continue;
    hide = !ctx.grown(x, y, z);
    const n0 = [wn[k], wn[k + 1], wn[k + 2]], [t1, t2] = tangent(n0), coral = wn[k + 1] > 0.85 || rnd() < 0.35, cnt = coral ? 2 + rnd() * 5 | 0 : 3 + rnd() * 9 | 0, sd = rnd();
    for (let j = 0; j < cnt; j++) {
      const a = rr(-1, 1) * (0.5 + cnt * 0.13), b = rr(-1, 1) * (0.5 + cnt * 0.13);
      const s = snap(x + t1[0] * a + t2[0] * b, y + t1[1] * a + t2[1] * b, z + t1[2] * a + t2[2] * b, n0);
      if (!s) continue;
      let ux = s[3], uy = s[4] + (coral ? 0.9 : 1.1), uz = s[5]; const l = hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
      const q = qMul(qFromY(ux, uy, uz), qAxis(0, 1, 0, rnd() * TAU)), sc = coral ? rr(0.5, 1.5) : rr(0.35, 0.9) * (rnd() < 0.1 ? 1.6 : 1);
      solid(coral ? 7 + (rnd() * 3 | 0) : 4 + (rnd() * 3 | 0), s[0] - ux * 0.12 * sc, s[1] - uy * 0.12 * sc, s[2] - uz * 0.12 * sc, sc, q, coral ? 5 : 4, fract(sd + rr(-0.03, 0.03)), 1, 0);
    }
    if (!coral && rnd() < 0.3) spots.push([x + n0[0], y + n0[1] + 0.5, z + n0[2]]);
  }

  // dense sponge / coral gardens: x, z, radius, count
  rseed(7);
  for (const g of P.clusters.gardens) {
    let made = 0;
    for (let i = 0; i < 400000 && made < g[3]; i++) {
      const k = pickV(), x = wp[k], y = wp[k + 1], z = wp[k + 2];
      if (hypot(x - g[0], z - g[1]) > g[2] || y > -14 || wn[k + 1] < -0.1 || nearFly(x, y, z, 2.2)) continue;
      made++; hide = !ctx.grown(x, y, z);
      const coral = wn[k + 1] > 0.85 || rnd() < 0.3, nx = wn[k], ny = wn[k + 1] + (coral ? 0.9 : 1.1), nz = wn[k + 2], l = hypot(nx, ny, nz);
      const sc = coral ? rr(0.5, 1.4) : rr(0.35, 0.9) * (rnd() < 0.15 ? 1.7 : 1);
      solid(coral ? 7 + (rnd() * 3 | 0) : 4 + (rnd() * 3 | 0), x - nx / l * 0.1 * sc, y - ny / l * 0.1 * sc, z - nz / l * 0.1 * sc, sc, qMul(qFromY(nx / l, ny / l, nz / l), qAxis(0, 1, 0, rnd() * TAU)), coral ? 5 : 4, rnd(), 1, 0);
    }
  }
  hide = false;
  // --- rocks: floating boulder clusters + scattered ground rocks
  const BOULD = [[-11, -11, -105, 14, 5], [-56, -19, -18, 18, 6], [10, -13, -88, 22, 7], [24, -15, -24, 22, 7], [-18, -12, 4, 14, 6], [30, -14, 30, 16, 6], [36, -12, -70, 22, 8], [-30, -13, -84, 16, 7], [-58, -14, 0, 14, 6], [19, -13, 98, 18, 6], [62, -9, 34, 14, 6]];
  rseed(8);
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r = rr(60, 150); BOULD.push([cos(a) * r, rr(-20, -9), sin(a) * r, 10 + rnd() * 12 | 0, rr(5, 9)]); }
  for (const b of BOULD) for (let i = 0; i < b[3]; i++) {
    const sc = rnd() < 0.12 ? rr(1.8, 3.2) : rr(0.35, 1.5);
    const x = b[0] + rr(-1, 1) * b[4], y = b[1] + rr(-1, 1) * b[4] * 0.6, z = b[2] + rr(-1, 1) * b[4];
    if (Dw(x, y, z) > -sc) continue;
    const bob = rr(0.12, 0.4), sd = rnd();
    solid(rnd() * 4 | 0, x, min(y, -2 - sc), z, sc, qRand(), 1, sd, 1, bob);
    if (sc > 1.1) for (let j = 0; j < 7; j++) solid(rnd() * 4 | 0, x + rr(-1.6, 1.6) * sc, min(y, -2 - sc) + rr(-1.4, 1) * sc, z + rr(-1.6, 1.6) * sc, rr(0.1, 0.35), qRand(), 1, sd, 1, bob);
  }
  rseed(9);
  for (let i = 0; i < 2600; i++) {
    const k = pickV(); if (wn[k + 1] < 0.7 || hypot(wp[k], wp[k + 2]) > 170 || nearFly(wp[k], wp[k + 1], wp[k + 2], 6)) continue;
    const sc = rr(0.25, 1.3) * (rnd() < 0.1 ? 2 : 1);
    solid(rnd() * 4 | 0, wp[k], wp[k + 1] + sc * 0.2, wp[k + 2], sc, qRand(), 1, rnd(), 1, 0);
  }

  rseed(10);
  for (let i = 0; i < 60000; i++) {
    const k = pickV(), x = wp[k], y = wp[k + 1], z = wp[k + 2], ny = wn[k + 1];
    if (hypot(x, z) > 172 || y > -3 || (ny > 0.8 && rnd() < 0.6) || nearFly(x, y, z, 3.5)) continue;
    const sc = (0.35 + 2.1 * pow(rnd(), 2.6)) * (ny > 0.8 ? 0.5 : 1), q = qRand();
    chunks[(sc > 1.15 ? 3 : 0) + (rnd() * 3 | 0)][cellOf(x, z)].push(x - wn[k] * sc * 0.3, y - ny * sc * 0.3, z - wn[k + 2] * sc * 0.3, sc, q[0], q[1], q[2], q[3], 1, rnd(), sc > 1.15 ? 0 : 96, 0);
  }
  rseed(11);
  for (let i = 0; i < 170000; i++) { // pebbles and rubble on the sea floor
    const k = pickV(), x = wp[k] + rr(-0.4, 0.4), z = wp[k + 2] + rr(-0.4, 0.4), y = wp[k + 1];
    if (wn[k + 1] < 0.8 || hypot(x, z) > 170 || nearFly(x, y, z, 1.3)) continue;
    const sc = 0.05 + 0.3 * pow(rnd(), 2), q = qRand();
    nth++ % THIN || chunks[6][cellOf(x, z)].push(x, y - sc * 0.25, z, sc, q[0], q[1], q[2], q[3], 1, rnd(), 44, 0);
  }
  // --- set pieces
  const gy = (x, z) => { const f = floorsAt(x, z); return f.length ? f[f.length - 2] : -45; };
  solid(10, -5, gy(-5, -4) - 0.6, -4, 1, qMul(qAxis(0, 1, 0, 1.2), qMul(qAxis(0, 0, 1, 0.16), qAxis(1, 0, 0, -0.3))), 2, 0.3, 1, 0);          // whale fluke
  const sp = P.setpieces, SHIPP = sp.primary.position, SHIPQ = (() => { const r = sp.primary.rotation; return Array.isArray(r) ? r : qMul(qAxis(0, 1, 0, -PI / 2), qMul(qAxis(0, 0, 1, -0.1), qAxis(1, 0, 0, 0.32))); })();
  solid(11, ...SHIPP, sp.primary.scale ?? 1, SHIPQ, 3, 0.5, 1, 0); // ship hull
  // barrel sponges in front of viewpoint 4, small sponges around the fluke base
  rseed(12);
  for (const b of [[7, 3.2, 1.3, 4], [8.4, 4.6, 1.0, 6], [9.6, 2.6, 1.5, 4], [11, 5, 1.1, 5], [8, -3.6, 1.2, 4], [12.5, 2, 1.2, 6], [9, 3.9, 0.8, 4]]) { const p = rel(3, b[0], b[1]), c = POSES[3]; let ux = (c[0] - p[0]) * 0.07, uz = (c[2] - p[1]) * 0.07; const l = hypot(ux, 1, uz); solid(b[3], p[0], gy(p[0], p[1]) - 0.1, p[1], b[2], qFromY(ux / l, 1 / l, uz / l), 4, rnd(), 1, 0); }
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU; const x = -5 + cos(a) * rr(1.2, 2.6), z = -4 + sin(a) * rr(1.5, 4); solid(6, x, gy(x, z) + 0.05, z, rr(0.4, 0.9), qAxis(0, 1, 0, rnd() * 6), 4, rnd(), 1, 0); }


  // --- gift: treasure chest on the seabed in front of viewpoint 2 (drawn into the ship mesh by the theme)
  rseed(15);
  const chest = (() => {
    const [x, z] = rel(1, 6.5, -2.2), y = gy(x, z), c = POSES[1];
    return { x, y, z, yaw: atan2(c[0] - x, c[2] - z) };
  })();
  // gold spilling out of the chest and drifting around it
  for (let i = 0; i < 260; i++) {
    const a = rnd() * TAU, r = pow(rnd(), 1.5) * 1.6, up = rnd() < 0.6 ? rr(0.45, 0.75) : rr(0.6, 2.6);
    glints.push(chest.x + cos(a) * r * (up > 0.8 ? 1 : 0.35), chest.y + up, chest.z + sin(a) * r * (up > 0.8 ? 1 : 0.35), 0.3, rnd(), rr(0, 0.25), rr(0.03, 0.07), 0);
  }
  // --- gift: golden letters scattered through the open water, each facing its nearest viewpoint
  const letters = [];
  {
    rseed(16);
    const cv = document.createElement('canvas'), W = 96, H = 96, cx = cv.getContext('2d', { willReadFrequently: true });
    cv.width = W; cv.height = H; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#fff';
    cx.font = '900 80px "Microsoft JhengHei","PingFang TC","Noto Sans CJK TC","Arial Black",sans-serif';
    for (const ch of [...ctx.collectItems]) {
      // a spot in open water, 5-11 m above the floor, away from the other letters
      let x = 0, y = 0, z = 0;
      for (let t = 0; t < 400; t++) {
        const a = rnd() * TAU, r = rr(25, 135); x = cos(a) * r; z = sin(a) * r;
        const f = gy(x, z); y = min(f + rr(5, 11), -7);
        let ok = Dw(x, y, z) < -2 && Dw(x, y + 5, z) < -1 && Dw(x, y - 4, z) < -1 && Dw(x + 4, y, z) < -1 && Dw(x - 4, y, z) < -1 && Dw(x, y, z + 4) < -1 && Dw(x, y, z - 4) < -1;
        for (const l of letters) if (hypot(x - l[0], z - l[2]) < 45) ok = false;
        if (ok) break;
      }
      // nudge it (at most ~15 m) out of kelp, so it can be seen from afar on the way from its viewpoint
      const facing = (x, z) => { let b = POSES[0], bd = 1e9; for (const p of POSES) { const d = hypot(p[0] - x, p[2] - z); if (d < bd) { bd = d; b = p; } } return b; };
      const near = []; for (let k = 0; k < kcols.length; k += 5) if (hypot(kcols[k] - x, kcols[k + 1] - z) < 75) near.push(kcols[k], kcols[k + 1], kcols[k + 2], kcols[k + 3]);
      const kelpAt = (px, py, pz, r) => { let s = 0; for (let k = 0; k < near.length; k += 4) { if (py < near[k + 2] - 1 || py > near[k + 3] + 1) continue; const d = hypot(near[k] - px, near[k + 1] - pz); if (d < r) s += (r - d) / r; } return s; };
      const score = (px, py, pz) => {
        const b = facing(px, pz); let dx = b[0] - px, dz = b[2] - pz; const dl = hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        let s = kelpAt(px, py, pz, 6) * 3; // around the letter itself
        for (let t = 4; t < min(dl, 40); t += 3) s += kelpAt(px + dx * t, py, pz + dz * t, 2.2); // the sightline toward its viewpoint
        return s;
      };
      const open = (px, py, pz) => py < -7 && Dw(px, py, pz) < -2 && Dw(px, py + 5, pz) < -1 && Dw(px, py - 4, pz) < -1 && Dw(px + 4, py, pz) < -1 && Dw(px - 4, py, pz) < -1 && Dw(px, py, pz + 4) < -1 && Dw(px, py, pz - 4) < -1;
      { let bs = score(x, y, z), bx = x, by = y, bz = z;
        if (bs > 0) for (let ox = -15; ox <= 15; ox += 2.5) for (let oz = -15; oz <= 15; oz += 2.5) for (const oy of [0, 3, 6]) {
          const px = x + ox, pz = z + oz, py = y + oy, d = hypot(ox, oz);
          if (d > 15 || !open(px, py, pz)) continue;
          const sc = score(px, py, pz) + d * 0.04 + oy * 0.03;
          if (sc < bs) { bs = sc; bx = px; by = py; bz = pz; }
        }
        x = bx; y = by; z = bz;
      }
      const best = facing(x, z);
      let fx = x - best[0], fz = z - best[2]; const fl = hypot(fx, fz) || 1; fx /= fl; fz /= fl; // the letter's front faces the viewpoint
      cx.clearRect(0, 0, W, H); cx.fillText(ch, W / 2, H / 2 + 4);
      const px = cx.getImageData(0, 0, W, H).data, sc = 4.6 / H; // ~4.6 m tall
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        if (px[(i + W * j) * 4 + 3] < 140 || rnd() < 0.3) continue;
        const u = (i - W / 2 + rr(-0.4, 0.4)) * sc, v = (H / 2 - j + rr(-0.4, 0.4)) * sc;
        glints.push(x - fz * u, y + v, z + fx * u, 0.6, rnd(), rr(0, 0.28), rr(0.06, 0.09), 0);
      }
      letters.push([x, y, z, ch]);
    }
  }

  // --- bubbles
  const VENTS = [[4, -44, -3], [4.5, -44, -3.5], [-1, -44, 2], [2, -44, -1], [5.5, -44, -7], [3, -44, -9], [6, -44, -90], [8, -44, -84], [4, -44, -93], [-9, -44, 3], [5, -35, -86], [9, -37, -92], [40, -44, 20], [-56, -44, 12], [10, -44, 80], [-2, -44, 30], [0, -44, -30], [12, -44, 2], [6, -44, -2], [46, -44, 30], [-20, -44, -103], [-52, -44, -12], [4, -44, 70], [9, -44, -74], [4, -44, -78], [14, -44, 26], [26, -44, 40], [-45, -44, -64], [-55, -44, -40], [-58, -44, 22], [-40, -44, 40], [-14, -44, 45], [-1, -44, -9], [-7, -44, -6]];
  rseed(13);
  for (const s of spots) if (rnd() < 0.28) VENTS.push(s);
  for (const v of VENTS) {
    const n = 90 + rnd() * 70 | 0, y0 = v[1] === -44 ? gy(v[0], v[2]) : v[1];
    for (let i = 0; i < n; i++) {
      const sz = rnd() < 0.24 ? rr(0.1, 0.3) : rr(0.025, 0.08);
      bubbles.push(v[0] + rr(-0.3, 0.3), y0, v[2] + rr(-0.3, 0.3), sz, rnd(), rr(1.1, 2.4) * (0.6 + sz * 3), -y0 - 0.2, rr(0.05, 0.16));
    }
  }

  // --- fish schools + mantas (visitor paths, gated by arrival day)
  const fish = [];
  rseed(14);
  const SCH = [[-2, -36, -10, 15, 520, 0.3, 1, 0.945], [8, -30, -70, 22, 420, 0.32, -1], [48, -30, 14, 18, 360, 0.3, 1], [-58, -30, -8, 11, 420, 0.28, -1, 0.3], [8, -36, 84, 16, 320, 0.28, 1],
    [-90, -28, -70, 25, 300, 0.3, 1], [95, -30, 70, 25, 300, 0.3, -1], [0, -22, 20, 30, 380, 0.34, -1], [-30, -30, -100, 18, 300, 0.3, 1], [16, -36, 30, 12, 300, 0.3, 1], [-48, -34, -58, 12, 300, 0.3, -1], [-45, -35, 38, 14, 320, 0.3, 1]];
  const GSCH = ctx.GSCH, GMAN = ctx.GMAN, day = ctx.day;
  SCH.forEach((s, j) => { if (max(day, 0) < GSCH[j]) s[4] = 0; });
  for (const s of SCH) { const ss = s[7] === undefined ? rnd() : s[7]; for (let i = 0; i < s[4]; i++) fish.push(s[0], s[1], s[2], s[3], rnd(), s[6] * 1.9 / s[3], s[5], ss); }
  const mantas = [];
  for (const m of [[1, -28, 3.5, 14, 3.012, 0.085, 3.6, 0.1], [49, -31, 24.5, 5, 0.029, -0.08, 3.7, 0.4], [0, -14, -80, 34, 0.3, 0.06, 5.2, 0.7], [-50, -18, 20, 26, 5, -0.075, 3.8, 0.55], [10, -16, 86, 26, 2.2, 0.07, 4.4, 0.85], [20, -11, -20, 46, 4.2, -0.045, 5.6, 0.25]].filter((m, j) => max(day, 0) >= GMAN[j])) mantas.push(...m);

  // --- drifting particles
  const snow = new Float32Array(9000 * 4);
  for (let i = 0; i < snow.length; i++) snow[i] = rnd();

  // resolve viewpoint heights now that generation is done (legacy order: after makeWorld)
  for (const p of POSES) p[1] += gy(p[0], p[2]);

  // --- ground map: r magenta cover, b purple zone, a sand (theme texture data)
  const gm = new Uint8Array(512 * 512 * 4);
  for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
    const x = (i + 0.5) / 512 * 384 - 192, z = (j + 0.5) / 512 * 384 - 192, o = (i + 512 * j) * 4;
    gm[o] = magAt(x, z) * 255; gm[o + 2] = zoneP(x, z) * 255; gm[o + 3] = sstep(0.42, 0.6, fbm(x * 0.04, 3, z * 0.04, 3)) * 255;
  }

  // ---------------------------------------------------------------- preset terrain transform (gate 3, SA 7.3)
  // Everything above ran on the reference (kelp-forest) field, so viewpoints, chest, letters and all
  // scatter placements are the shared F-16 layout. A preset with `transform` now regenerates the field
  // from a transformed landmark list for its own look and re-seats whatever sat ON the rock, band by
  // band; the shared anchors keep their reference coordinates.
  if (ctx.transform && (ctx.transform.landmarkTop || ctx.transform.overhang)) {
    const tr = ctx.transform;
    const FL = -44; // seabed the pillar prims stand on (VENTS / FLY reference floor); height scales about it
    // Pillars intersecting a letter sightline corridor (nearest pose → letter, same intent as the
    // kelp kelpAt clearing) keep their reference shape: a preset's look must never bury a
    // constellation letter (T-06). Letters float 5-11 m above the floor, so a generous 2-D corridor.
    const cones = [];
    for (const lt of letters) {
      let bp = POSES[0], bd = 1e9;
      for (const q of POSES) { const d0 = hypot(q[0] - lt[0], q[2] - lt[2]); if (d0 < bd) { bd = d0; bp = q; } }
      cones.push([bp[0], bp[2], lt[0], lt[2]]);
    }
    const nearSight = (x, z, r) => cones.some((c) => {
      const abx = c[2] - c[0], abz = c[3] - c[1];
      const t = clamp(((x - c[0]) * abx + (z - c[1]) * abz) / (abx * abx + abz * abz || 1), 0, 1);
      const dx = c[0] + abx * t - x, dz = c[1] + abz * t - z;
      const rr = 14 + r;
      return dx * dx + dz * dz < rr * rr;
    });
    const lm2 = { ...lm, pillars: lm.pillars.map((p) => {
      if (nearSight((p[0] + p[2]) / 2, (p[1] + p[3]) / 2, p[4])) return p;
      return [p[0], p[1], p[2], p[3], p[4], FL + (p[5] - FL) * (1 + (tr.landmarkTop ?? 0)), p[6] * (tr.overhang ?? 1), p[7]];
    }) };
    const D2 = await densify(lm2, 0.97);
    const S2 = surf(D2);
    const colCache = new Map();
    const floorsOf = (Dx, x, z) => {
      const key = clamp(round((x - OX) / VS), 1, NX - 2) + NX * clamp(round((z - OZ) / VS), 1, NZ - 2);
      const ck = Dx === D ? key : -1 - key;
      let flr = colCache.get(ck);
      if (!flr) {
        const ix = key % NX, iz = (key / NX) | 0;
        flr = []; let ceil = 3;
        for (let gy = NY - 2; gy >= 0; gy--) {
          const d = Dx[gi(ix, gy, iz)], da = Dx[gi(ix, gy + 1, iz)];
          if (da <= 0 && d > 0) { const y = OY + (gy + d / (d - da)) * VS; flr.push(y, min(ceil, 0) - y); } else if (da > 0 && d <= 0) ceil = OY + (gy + 0.5) * VS;
        }
        colCache.set(ck, flr);
      }
      return flr;
    };
    const dy = (x, y, z) => {
      const f1 = floorsOf(D, x, z), f2 = floorsOf(D2, x, z);
      let bi = 0, bd = 1e9;
      for (let i = 0; i < f1.length; i += 2) { const d0 = abs(f1[i] - y); if (d0 < bd) { bd = d0; bi = i; } }
      return bi < f2.length ? f2[bi] - f1[bi] : 0;
    };
    const reseat12 = (a) => { for (let i = 0; i < a.length; i += 12) a[i + 1] += dy(a[i], a[i + 1], a[i + 2]); };
    for (const a of solids) if (a) reseat12(a);
    for (const fam of props) for (const c of fam) reseat12(c);
    for (const fam of chunks) for (const c of fam) reseat12(c);
    for (let i = 0; i < big.length; i++) reseat12(big[i]);
    for (let i = 0; i < small.length; i++) reseat12(small[i]);
    for (let i = 0; i < kcols.length; i += 5) { const d = dy(kcols[i], kcols[i + 2], kcols[i + 1]); kcols[i + 2] += d; kcols[i + 3] += d; }
    for (let i = 0; i < bubbles.length; i += 8) { const d = dy(bubbles[i], bubbles[i + 1], bubbles[i + 2]); bubbles[i + 1] += d; bubbles[i + 6] -= d; }
    D = D2; sn = S2.snL; smp = S2.smpL; wp = S2.wpL; wn = S2.wnL;
  }

  const sol = { data: [], ranges: [] }; let si = 0;
  for (let m = 0; m < 12; m++) { const a = solids[m] || []; sol.ranges.push([si, a.length / 12]); si += a.length / 12; for (let i = 0; i < a.length; i++) sol.data.push(a[i]); }

  const zoneAt = (x, z) => zoneP(x, z);
  return {
    D, sn, wp, wn, POSES, FLY, SUN, SHIPP, SHIPQ, setpieces: sp,
    big, small, chunks, props, solids: { data: new Float32Array(sol.data), ranges: sol.ranges },
    glints: new Float32Array(glints), kcols, bubbles: new Float32Array(bubbles),
    fish: new Float32Array(fish), mantas: new Float32Array(mantas), snow,
    chest, letters, spots, gm, magAt, zoneAt, gy, Dw, floorsAt,
    cellOf, nCells,
  };
}
// the purple zone (layout data shared by gm + zone factor in the frame uniform)
const PURPLE = [6, 84];
const zoneP = (x, z) => sstep(44, 26, hypot(x - PURPLE[0], z - PURPLE[1]));
