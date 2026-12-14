// Space world: turns the shared layout into GPU buffers, bakes the ether light volume, and records the
// per-frame passes. Positions all come from the layout (identical to the ocean, F-16 / T-11); this file
// only decides how they look: nebula bodies ray march the same density field the ocean meshes into rock.
import { hypot, sqrt, min, max, round, floor, clamp, PI } from '../../core/math.js';
import { NX, NY, NZ, VS, OX, OY, OZ, CELLS, NCHUNK } from '../../params/grid.js';
import { device, Q, mod, buf, tex, BU, TU, HDR } from '../../core/gpu.js';
import { LV, AA, register } from '../../core/quality.js';
// level 3 (phones): the nebula march halves again (SA 15.7), via the quality registry
let NEB = LV > 1 ? 30 : 52;
register({ name: 'space-nebula', apply: (lv) => { NEB = lv === 3 ? 15 : lv > 1 ? 30 : 52; } });
import {
  colorAtt, drawCells, onResize, setSceneTextures, vbSolid, ibSolid, ibLeaf, ibBub, ibSnow, bgl0, scenePipe,
} from '../../core/render.js';
import { F, CX, CY, CZ, VX, VY, VZ, setCollider } from '../../core/camera.js';
import { qAxis } from '../../core/geometry.js';
import { spaceShaders } from './shaders.js';
import { meshRock, meshCasket } from './meshes.js';

const A = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
const cl48 = { arrayStride: 48, stepMode: 'instance', attributes: [A(0, 0, 'float32x4'), A(1, 16, 'float32x4'), A(2, 32, 'float32x4')] };
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
const OVER = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'zero' } };

export async function buildSpaceWorld(ctx) {
  const L = ctx.layout, params = ctx.params, extra = params.extra ?? {};

  // ---------------------------------------------------------------- preset look factors (gate 3; mirrors bring the ocean densities, SA 9.4)
  // nebula-sea resolves every factor to identity — the filters are no-ops there (gate-2 equality).
  const PC = params.columns ?? {}, VI = params.visitors ?? {};
  const h32 = (x, z, y) => { let h = (Math.imul(round(x * 8) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(round(z * 8) + 0xc2b2ae35, 0x27d4eb2f) ^ Math.imul(round(y * 8) + 0x8fe9d1b, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2545f491); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const filD = min(PC.density ?? 1, 1);   // filament columns above 1 is clamped (reference maximum)
  if (filD < 1) {
    const kc = []; for (let i = 0; i < L.kcols.length; i += 5) if (h32(L.kcols[i], L.kcols[i + 1], 0) < filD) for (let j = 0; j < 5; j++) kc.push(L.kcols[i + j]);
    L.kcols = kc;
    const thin = (cells) => cells.map((a) => { const o = []; for (let i = 0; i < a.length; i += 12) if (h32(a[i], a[i + 2], a[i + 1]) < filD) for (let j = 0; j < 12; j++) o.push(a[i + j]); return o; });
    L.big = thin(L.big); L.small = thin(L.small);
  }
  // pulsar (secondary setpiece, cluster-reef / black-hole-abyss): a large fast-twinkling star hung
  // above the statue site — the mirror of deep-canyon's vent position (SA 9.4). v1: shape-first dot.
  if ((params.setpieces?.secondary ?? []).some((s) => s && s.kind === 'pulsar')) {
    const st = L.solids.ranges[10] && L.solids.ranges[10][1] ? L.solids.ranges[10][0] : -1;
    if (st >= 0) {
      const px = L.solids.data[st * 12], py = L.solids.data[st * 12 + 1], pz = L.solids.data[st * 12 + 2];
      const g = new Float32Array(L.glints.length + 8);
      g.set(L.glints); g.set([px, py + 26, pz, 0.9, 0.13, 0.27, 0.55, 0], L.glints.length);
      L.glints = g;
    }
  }
  const S = spaceShaders(params, ctx.goff);

  // ---------------------------------------------------------------- shared bind group layouts
  const plT = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }] });
  const pl0 = device.createPipelineLayout({ bindGroupLayouts: [bgl0] });
  const pl0T = device.createPipelineLayout({ bindGroupLayouts: [bgl0, plT] });
  const spipe = (m, vsE, fsE, buffers, o = {}) => device.createRenderPipeline({
    layout: o.uT ? pl0T : pl0,
    vertex: { module: m, entryPoint: vsE, buffers, constants: o.constants },
    fragment: { module: m, entryPoint: fsE, targets: [{ format: HDR, blend: o.blend }] },
    primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list', cullMode: o.cull || 'none' },
    depthStencil: { format: 'depth32float', depthWriteEnabled: o.depthWrite ?? !o.blend, depthCompare: 'greater' },
    multisample: { count: AA },
  });

  // ---------------------------------------------------------------- theme uniform (black hole, white hole, casket)
  const UT = new Float32Array(20);
  const utBuf = device.createBuffer({ size: 80, usage: BU.UNIFORM | BU.COPY_DST });
  const bgT = device.createBindGroup({ layout: plT, entries: [{ binding: 0, resource: { buffer: utBuf } }] });
  const setUT = () => Q.writeBuffer(utBuf, 0, UT);

  // ---------------------------------------------------------------- pipelines
  const mBack = mod(S.S_BACK), mNeb = mod(S.S_NEB), mSolid = mod(S.S_SOLID), mFil = mod(S.S_FIL);
  const mSpr = mod(S.S_SPR);
  const mClus = mod(S.S_CLUS), mComet = mod(S.S_COMET), mMet = mod(S.S_MET);
  const mBH = mod(S.S_BH), mWH = mod(S.S_WH), mPlnt = mod(S.S_PLNT), mOrb = mod(S.S_ORB), mDust = mod(S.S_DUST);
  const mRays = mod(S.S_RAYS), mLens = mod(S.S_LENS), mCopy = mod(S.S_COPY);
  const pBack = spipe(mBack, 'vsB', 'fsB', [], { depthWrite: false });
  const pNeb = spipe(mNeb, 'vs', 'fsN', [], {
    blend: { color: { srcFactor: 'one', dstFactor: 'src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } },
    constants: { NEBSTEP: NEB },
  });
  const pSolid = spipe(mSolid, 'vs', 'fs', [vbSolid, ibSolid], { uT: true, cull: 'back' });
  const pFil = spipe(mFil, 'vs', 'fs', [ibLeaf], { strip: true, blend: ADD, constants: { ROWS: 5 } });
  const pFilF = spipe(mFil, 'vs', 'fs', [ibLeaf], { strip: true, blend: ADD, constants: { ROWS: 3 } });
  // K-6 (real Bug A): on this Chrome/SwiftShader, depthWriteEnabled:false pipelines silently
  // rasterize nothing once earlier dw:false draws have run in the pass — additive sprite quads
  // must write depth to render at all (visual effect: glow sprites occlude each other by depth).
  const pSpr = scenePipe(mSpr, 'vs', 'fsP', [ibLeaf], { blend: ADD, strip: true, dw: true });
  const pClus = spipe(mClus, 'vsC', 'fsC', [ibLeaf], { blend: ADD, depthWrite: true, constants: { K: 6, MIX: extra.clusterMix ?? 0.7 } });
  const pComet = spipe(mComet, 'vsCo', 'fsCo', [ibLeaf], { blend: ADD, depthWrite: true });
  const pCometB = spipe(mComet, 'vsCoB', 'fsCo', [ibLeaf], { blend: ADD, depthWrite: true });
  const pMet = spipe(mMet, 'vsM', 'fsM', [], { blend: ADD, depthWrite: true });
  const pBH = spipe(mBH, 'vsBH', 'fsBH', [], { blend: OVER, depthWrite: true, uT: true });
  const pWH = spipe(mWH, 'vsWH', 'fsWH', [], { blend: ADD, depthWrite: true, uT: true });
  const pPlnt = spipe(mPlnt, 'vsPl', 'fsPl', [ibLeaf], { blend: ADD, depthWrite: true });
  const pOrb = spipe(mOrb, 'vsO', 'fsO', [ibLeaf], { blend: ADD, depthWrite: true });
  const pDust = spipe(mDust, 'vsD', 'fsD', [ibLeaf], { blend: ADD, depthWrite: true });

  // ---------------------------------------------------------------- ether volume: gas density + skylight through the filaments
  await ctx.progress('pack', 0.9, 1500);
  const hx = NX / 2, hy = NY / 2, hz = NZ / 2, volD = new Uint8Array(hx * hy * hz * 4);
  {
    const D = L.D, gi = (x, y, z) => x + NX * (y + NY * z);
    // filament light absorption, accumulated once from the kelp-column list (hidden columns cast no shadow yet)
    const filAbs = new Float32Array(hx * hy * hz);
    {
      const kcols = L.kcols, gs = ctx.growth.GKELP;
      for (let k = 0; k < kcols.length; k += 5) {
        if (kcols[k + 4]) continue;
        const kx = round((kcols[k] - OX) / VS / 2), kz = round((kcols[k + 1] - OZ) / VS / 2);
        const Hc = kcols[k + 3] - kcols[k + 2];
        for (let y = floor((kcols[k + 2] - OY) / VS / 2); y <= floor((kcols[k + 2] + Hc * gs - OY) / VS / 2); y++) {
          if (y >= 0 && y < hy && kx > 0 && kx < hx - 1 && kz > 0 && kz < hz - 1) filAbs[kx + hx * (y + hy * kz)] += 0.17;
        }
      }
    }
    let Lp = new Float32Array(hx * hz).fill(1), Ln = new Float32Array(hx * hz), tmp = new Float32Array(hx * hz);
    for (let y = hy - 1; y >= 0; y--) {
      for (let z = 0; z < hz; z++) for (let x = 0; x < hx; x++) { const i = x + hx * z; tmp[i] = (Lp[x > 0 ? i - 1 : i] + 2 * Lp[i] + Lp[x < hx - 1 ? i + 1 : i]) * 0.25; }
      for (let z = 0; z < hz; z++) for (let x = 0; x < hx; x++) {
        const i = x + hx * z, b = (tmp[z > 0 ? i - hx : i] + 2 * tmp[i] + tmp[z < hz - 1 ? i + hx : i]) * 0.25;
        const g0 = gi(x * 2, y * 2, z * 2);
        const d = (D[g0] + D[g0 + 1] + D[g0 + NX] + D[g0 + NX + 1] + D[g0 + NX * NY] + D[g0 + NX * NY + 1] + D[g0 + NX * NY + NX] + D[g0 + NX * NY + NX + 1]) * 0.125;
        const o = x + hx * (y + hy * z);
        const l = b * clamp(0.5 - d / 1.5, 0, 1) * (1 - min(filAbs[o], 0.5));
        Ln[i] = l;
        volD[o * 4] = clamp(0.5 + d / 10, 0, 1) * 255;      // r: dense gas (where the rock was)
        volD[o * 4 + 1] = min(1, b) * 255;                   // g: light reaching the cell
        volD[o * 4 + 2] = clamp(0.5 + d / 40, 0, 1) * 255;   // b: wide soft halo
        volD[o * 4 + 3] = 255;
      }
      const t = Lp; Lp = Ln; Ln = t;
    }
  }
  const tGas = tex(NX / 2, NY / 2, 'rgba8unorm', TU.TEXTURE_BINDING | TU.COPY_DST, { d: NZ / 2 });
  Q.writeTexture({ texture: tGas }, volD, { bytesPerRow: NX * 2, rowsPerImage: NY / 2 }, [NX / 2, NY / 2, NZ / 2]);
  const tGm = tex(512, 512, 'rgba8unorm', TU.TEXTURE_BINDING | TU.COPY_DST);
  Q.writeTexture({ texture: tGm }, L.gm, { bytesPerRow: 2048 }, [512, 512]);
  setSceneTextures({ t5: tGm.createView(), t6: tGm.createView(), t7: tGas.createView(), t8: tGm.createView() });

  // ---------------------------------------------------------------- meshes: asteroid fields + the casket
  const meshes = [meshRock(1, 3), meshRock(7, 3), meshRock(13, 3), meshRock(22, 3),        // 0-3 free boulders
    meshRock(3), meshRock(11), meshRock(29),                                              // 4-6 field chunks
    meshRock(5, 3), meshRock(17, 3), meshRock(41, 3),                                     // 7-9 big field chunks
    meshRock(5, 2), meshRock(17, 2), meshRock(41, 2), meshCasket()];                       // 10-12 far LODs, 13 casket
  let nV = 0, nI = 0;
  for (const m of meshes) { m.v0 = nV; m.i0 = nI; nV += m.nv; nI += m.ib.length; }
  const allV = new Uint8Array(nV * 16), allI = new Uint32Array(nI);
  for (const m of meshes) { allV.set(new Uint8Array(m.vb), m.v0 * 16); allI.set(m.ib, m.i0); }
  const vbMesh = buf(allV, BU.VERTEX), ibMesh = buf(allI, BU.INDEX);
  const CASKET = meshes[13];

  // ---------------------------------------------------------------- instance buffers
  // K-7: the layout clears the letter sightlines of kelp only; in this theme the asteroid fields are
  // the occluders, so rock instances whose sphere blocks a viewpoint→letter-star sightline are dropped
  // at pack time. One narrow cone per letter dot (they live in the glints tail near each letter centre):
  // 1.3 m clear of the dot widening to 3.2 m at its nearest viewpoint, covering both the in-game view
  // and the T-06 camera (6 m out from the pose, on the cone axis).
  const sight = [];
  for (let i = 0; i < L.glints.length; i += 8) {
    const gx = L.glints[i], gy = L.glints[i + 1], gz = L.glints[i + 2];
    let isLetter = false;
    for (const l of L.letters) if (hypot(gx - l[0], gy - l[1], gz - l[2]) < 3.4) { isLetter = true; break; }
    if (!isLetter) continue;
    let bp = L.POSES[0], bd = 1e9;
    for (const q of L.POSES) { const d = hypot(q[0] - gx, q[2] - gz); if (d < bd) { bd = d; bp = q; } }
    sight.push([bp[0], bp[1], bp[2], gx, gy, gz]);
  }
  const blocksLetter = (x, y, z, r) => {
    for (const s of sight) {
      const ax = s[0], ay = s[1], az = s[2], abx = s[3] - ax, aby = s[4] - ay, abz = s[5] - az;
      const t = clamp(((x - ax) * abx + (y - ay) * aby + (z - az) * abz) / (abx * abx + aby * aby + abz * abz), 0.05, 1);
      const dx = ax + abx * t - x, dy = ay + aby * t - y, dz = az + abz * t - z, rr = 3.2 - 1.9 * t + r;
      if (dx * dx + dy * dy + dz * dz < rr * rr) return true;
    }
    return false;
  };
  // boulders (layout solids 0-3) + the casket
  const sol = { data: [], ranges: [] };
  {
    let si = 0;
    for (let m = 0; m < 4; m++) {
      const [st, n] = L.solids.ranges[m];
      let kept = 0;
      for (let i = 0; i < n * 12; i += 12) {
        const x = L.solids.data[st * 12 + i], y = L.solids.data[st * 12 + i + 1], z = L.solids.data[st * 12 + i + 2], sc = L.solids.data[st * 12 + i + 3];
        if (blocksLetter(x, y, z, sc * 1.6)) continue;
        for (let j = 0; j < 12; j++) sol.data.push(L.solids.data[st * 12 + i + j]);
        kept++;
      }
      sol.ranges.push([si, kept]); si += kept;
    }
    const c = L.chest;
    sol.ranges.push([si, 1]); si += 1;
    sol.data.push(c.x, c.y + 0.12, c.z, 1.25, ...qAxis(0, 1, 0, c.yaw + PI), 12, 0.3, 1, 0);
    sol.data.push(0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0); // degenerate tail instance (culling runs)
    const solidData = new Float32Array(sol.data);
    var ibSolids = buf(solidData, BU.VERTEX);
    var nSol = si;
  }
  const packC = (Ld) => {
    let n = 0; const nCells = CELLS * CELLS, start = new Uint32Array(nCells + 1);
    for (let c = 0; c < nCells; c++) { start[c] = n; const a = Ld[c]; for (let i = 0; i < a.length; i += 12) if (!blocksLetter(a[i], a[i + 1], a[i + 2], a[i + 3] * 1.6)) n++; } // K-7
    start[nCells] = n;
    const data = new Float32Array(n * 12), lo = new Float32Array(nCells).fill(1e9), hi = new Float32Array(nCells).fill(-1e9);
    let k = 0;
    for (let c = 0; c < nCells; c++) { const a = Ld[c]; for (let i = 0; i < a.length; i += 12) { if (blocksLetter(a[i], a[i + 1], a[i + 2], a[i + 3] * 1.6)) continue; for (let j = 0; j < 12; j++) data[k++] = a[i + j]; lo[c] = min(lo[c], a[i + 1] - 3); hi[c] = max(hi[c], a[i + 1] + 3); } }
    return { data, n, start, lo, hi };
  };
  const pack = (Ld, step = 1) => {
    let n = 0; const nCells = CELLS * CELLS, start = new Uint32Array(nCells + 1);
    for (let c = 0; c < nCells; c++) { start[c] = n; n += Math.ceil(Ld[c].length / 12 / step); }
    start[nCells] = n;
    const b = new ArrayBuffer(n * 36), f = new Float32Array(b), u8 = new Uint8Array(b), lo = new Float32Array(nCells).fill(1e9), hi = new Float32Array(nCells).fill(-1e9);
    let k = 0;
    for (let c = 0; c < nCells; c++) { const a = Ld[c]; for (let i = 0; i < a.length; i += 12 * step, k++) {
      for (let j = 0; j < 8; j++) f[k * 9 + j] = a[i + j];
      u8[k * 36 + 32] = a[i + 8]; u8[k * 36 + 33] = a[i + 9] * 255; u8[k * 36 + 34] = a[i + 10] * 255; u8[k * 36 + 35] = a[i + 11] * 255;
      const y = a[i + 1], l = a[i + 3]; if (y - l < lo[c]) lo[c] = y - l; if (y + l > hi[c]) hi[c] = y + l;
    } }
    return { buf: b, n, start, lo, hi };
  };
  // ground-cover leaves -> dim surface stars. 36-byte leaf-format records (8 floats + unused
  // unorm8x4 pad): the format predates the K-6 fix (it was once blamed, wrongly, for the sprite
  // deaths — the real cause was depthWrite:false poisoning, solved by dw:true) and is kept as
  // the shared sprite record layout.
  const packStars = (Ld, szFn, brFn) => {
    let n = 0; const nCells = CELLS * CELLS, start = new Uint32Array(nCells + 1);
    for (let c = 0; c < nCells; c++) { start[c] = n; n += Ld[c].length / 12; }
    start[nCells] = n;
    const ab = new ArrayBuffer(n * 36), f = new Float32Array(ab), lo = new Float32Array(nCells).fill(1e9), hi = new Float32Array(nCells).fill(-1e9);
    let k = 0;
    for (let c = 0; c < nCells; c++) { const a = Ld[c]; for (let i = 0; i < a.length; i += 12, k++) {
      const x = a[i], y = a[i + 1], z = a[i + 2], s1 = a[i + 9], s2 = a[i + 10];
      f.set([x, y, z, szFn(a, i), s1, (s1 * 9.7 + s2 * 3.1) % 1, brFn(a, i), 0], k * 9);
      if (y < lo[c]) lo[c] = y; if (y > hi[c]) hi[c] = y;
    } }
    return { ab, n, start, lo, hi };
  };
  await ctx.progress('pack', 0.96, 1500);
  const chunks = L.chunks.slice(0, 6).map(packC);
  const ibChunk = chunks.map((c) => buf(c.data, BU.VERTEX));
  const pebbles = packStars(L.chunks[6], (a, i) => a[i + 3] * 0.5, () => 0.22);
  const ibPeb = buf(new Uint8Array(pebbles.ab), BU.VERTEX);
  const props = L.props.map(packC);
  const ibProp = props.map((c) => buf(c.data, BU.VERTEX));
  const big = pack(L.big), bigF = pack(L.big, 2);
  const small = packStars(L.small, (a, i) => min(0.05 + a[i + 3] * 0.3, 0.22), (a, i) => 0.3 + 0.4 * a[i + 9]);
  const ibBig = buf(new Uint8Array(big.buf), BU.VERTEX), ibBigF = buf(new Uint8Array(bigF.buf), BU.VERTEX);
  const ibSmall = buf(new Uint8Array(small.ab), BU.VERTEX);
  const nGl = L.glints.length / 8, gab = new ArrayBuffer(nGl * 36), glints = new Float32Array(gab);
  const isLetDot = (x, y, z) => { for (const l of L.letters) if (hypot(x - l[0], y - l[1], z - l[2]) < 3.4) return true; return false; };
  for (let i = 0, k = 0; i < L.glints.length; i += 8, k++) {
    // letter dots (glints near a letter centre): constellation stars ~0.7 m, full brightness —
    // against the bright nebula the generic ~0.1 m sparkle treatment is unreadable (T-06).
    const ld = isLetDot(L.glints[i], L.glints[i + 1], L.glints[i + 2]);
    glints.set([L.glints[i], L.glints[i + 1], L.glints[i + 2], ld ? 0.65 + L.glints[i + 6] * 2 : L.glints[i + 6] * 1.5,
      L.glints[i + 4], (L.glints[i + 5] * 2.4) % 1, ld ? 1 : min(1, L.glints[i + 6] * 11), 0], k * 9);
  }
  const ibGl = buf(new Uint8Array(gab), BU.VERTEX);
  // comet / orb / dust instance data repacked to the 36-byte leaf format (see packStars note, K-6)
  const widen = (src, per) => {
    const n = src.length / per, ab = new ArrayBuffer(n * 36), f = new Float32Array(ab);
    for (let k = 0; k < n; k++) for (let j = 0; j < per; j++) f[k * 9 + j] = src[k * per + j];
    return { ab, n };
  };
  const wFish = widen(L.fish, 8), wManta = widen(L.mantas, 8), wBub = widen(L.bubbles, 8), wSnow = widen(L.snow, 4);
  const ibFish = buf(new Uint8Array(wFish.ab), BU.VERTEX), ibManta = buf(new Uint8Array(wManta.ab), BU.VERTEX);
  const ibBubbles = buf(new Uint8Array(wBub.ab), BU.VERTEX), ibSnowB = buf(new Uint8Array(wSnow.ab), BU.VERTEX);
  // visitor caps (SA 7.3; schools are consecutive records sharing a centre — count groups, keep whole ones)
  let nFish = wFish.n;
  { const cap = VI.small ?? 12;
    if (cap < 12) { const f = new Float32Array(wFish.ab); let gr = 0, kept = 0, cx = NaN, cy = NaN;
      for (let k = 0; k < wFish.n; k++) { const x = f[k * 8], y = f[k * 8 + 1]; if (x !== cx || y !== cy) { cx = x; cy = y; gr++; } if (gr > cap) break; kept++; }
      nFish = kept; } }
  const nManta = min(wManta.n, VI.large ?? 8);
  const nBub = floor(wBub.n * (params.particles?.bubbles ?? 0.4)), nSnow = wSnow.n;
  if (__DEV__) window.__WDC = () => ({ fil: big.n + bigF.n, stars: small.n + pebbles.n, chunks: chunks.map((c) => c.n), props: props.map((c) => c.n), glints: nGl, fish: nFish, mantas: nManta });

  // gift: protostars the friend plants (key G), kept in this browser; each grows to full size over two weeks
  const PMAX = ctx.plantMax ?? 80, pab = new ArrayBuffer(PMAX * 36), plantData = new Float32Array(pab), plantU8 = new Uint8Array(pab), ibPlant = device.createBuffer({ size: PMAX * 36, usage: BU.VERTEX | BU.COPY_DST });
  let plants = 0;
  const setPlants = (list, growDays = 14) => {
    plants = list.length;
    const now = Date.now();
    list.forEach((p, k) => {
      const [x, y, z, , yaw, seed, sc, t0] = p;
      const grow = min(1, 0.55 + 0.45 * (now - t0) / (growDays * 864e5));
      plantData.set([x, y, z, sc * grow, seed, grow, 0, 0], k * 9);
    });
    Q.writeBuffer(ibPlant, 0, plantU8);
  };

  // ---------------------------------------------------------------- set piece uniform data
  const flR = L.solids.ranges[10], fl = L.solids.data;
  const wh = [fl[flR[0] * 12], fl[flR[0] * 12 + 1] + 1.2, fl[flR[0] * 12 + 2]];
  const rs = (extra.blackHole?.size ?? 'medium') === 'large' ? 2.4 : 1.35;
  const jetLen = (extra.whiteHole?.jetLength ?? 'long') === 'long' ? 22 : 12;
  UT.set([...L.SHIPP, rs], 0);
  UT.set([...(extra.blackHole?.diskColor ?? [1, 0.62, 0.25]), extra.blackHole?.lensing ?? 0.6], 4);
  UT.set([...wh, jetLen], 8);
  UT.set([0, 0.18, 0, 0], 12);      // casket: locked
  UT.set([0.22, 1, 0.31, 0], 16);   // white-hole jet axis
  setUT();

  // the camera can cross the nebula, but the hole pushes back (SA 10: 碰撞只有黑洞周圍有推力)
  const bx = L.SHIPP[0], by = L.SHIPP[1], bz = L.SHIPP[2], R2 = rs * 6;
  setCollider(() => {
    const dx = F[CX] - bx, dy = F[CY] - by, dz = F[CZ] - bz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < R2 * R2 && d2 > 1e-6) {
      const d = sqrt(d2), k = (R2 - d) / R2 * 0.09;
      F[VX] += dx / d * k; F[VY] += dy / d * k; F[VZ] += dz / d * k;
    }
  });

  // ---------------------------------------------------------------- shafts + lensing resources (follow the resize)
  const FR = GPUShaderStage.FRAGMENT;
  const bglLens = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: FR, buffer: {} }, { binding: 1, visibility: FR, sampler: {} },
    { binding: 2, visibility: FR, texture: {} }, { binding: 3, visibility: FR, texture: { sampleType: 'depth', multisampled: AA > 1 } }] });
  const bglCopy = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: FR, buffer: {} }, { binding: 1, visibility: FR, sampler: {} }, { binding: 2, visibility: FR, texture: {} }] });
  const pRays = device.createRenderPipeline({ layout: 'auto', vertex: { module: mRays, entryPoint: 'vs' }, fragment: { module: mRays, entryPoint: 'fsR', targets: [{ format: HDR }] } });
  const pLens = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [bglLens, plT] }), vertex: { module: mLens, entryPoint: 'vs' }, fragment: { module: mLens, entryPoint: 'fsL', targets: [{ format: HDR }] } });
  const pCopy = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [bglCopy] }), vertex: { module: mCopy, entryPoint: 'vs' }, fragment: { module: mCopy, entryPoint: 'fsK', targets: [{ format: HDR }] } });
  const sC = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  let bgRays = null, bgLens = null, bgCopy = null, tLens = null, passLens = null, passCopy = null;
  const mkPost = (rt) => {
    tLens?.destroy();
    tLens = tex(rt.W, rt.H, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
    passLens = { colorAttachments: [colorAtt(tLens.createView(), true)] };
    passCopy = { colorAttachments: [colorAtt(rt.vRes, true)] };
    bgRays = device.createBindGroup({ layout: pRays.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: rt.ubo } }, { binding: 1, resource: sC }, { binding: 2, resource: rt.vDp }, { binding: 3, resource: tGas.createView() }] });
    bgLens = device.createBindGroup({ layout: bglLens, entries: [
      { binding: 0, resource: { buffer: rt.ubo } }, { binding: 1, resource: sC }, { binding: 2, resource: rt.vRes }, { binding: 3, resource: rt.vDp }] });
    bgCopy = device.createBindGroup({ layout: bglCopy, entries: [
      { binding: 0, resource: { buffer: rt.ubo } }, { binding: 1, resource: sC }, { binding: 2, resource: tLens.createView() }] });
  };
  onResize(mkPost);

  // ---------------------------------------------------------------- per-frame pass recording
  const BD = ctx.day === 0;      // the birthday meteor shower (SA 9.5)
  const NWH = 6 + 12 + 6 * 24;   // core + 2 jets + 24 sparks
  const LENS = (extra.blackHole?.lensing ?? 0) > 0;
  const renderScene = (e, rt) => {
    if (!bgRays) mkPost(rt);
    let r = e.beginRenderPass(rt.passScene);
    r.setBindGroup(0, rt.bg0);
    r.setBindGroup(1, bgT);
    r.setPipeline(pBack); r.draw(3);
    r.setPipeline(pNeb); r.draw(3);
    // asteroid fields, boulders and the casket
    r.setPipeline(pSolid); r.setVertexBuffer(0, vbMesh); r.setVertexBuffer(1, ibSolids); r.setIndexBuffer(ibMesh, 'uint32');
    for (let i = 0; i < 4; i++) { const g = sol.ranges[i]; if (g[1]) r.drawIndexed(meshes[i].ib.length, g[1], meshes[i].i0, meshes[i].v0, g[0]); }
    const ck = sol.ranges[4];
    r.drawIndexed(CASKET.ib.length, 1, CASKET.i0, CASKET.v0, ck[0]);
    for (let i = 0; i < 6; i++) {
      const c = chunks[i], bigm = i > 2 && i < 6; r.setVertexBuffer(1, ibChunk[i]);
      drawCells(r, c.start, c.lo, c.hi, 3, meshes[4 + i], 0, 0, bigm ? 40 : 96, 1);
      if (bigm) drawCells(r, c.start, c.lo, c.hi, 3, meshes[7 + i], 0, 40, 150, 1);
    }
    // the black hole occludes and lenses; drawn before the glows so they add over its disk correctly
    r.setPipeline(pBH); r.draw(6);
    r.setPipeline(pWH); r.draw(NWH);
    // nebula filaments: full strands up close, a decimated set far away
    r.setPipeline(pFil); r.setVertexBuffer(0, ibBig); drawCells(r, big.start, big.lo, big.hi, 5, false, 10, 0, 24, 1);
    r.setPipeline(pFilF); r.setVertexBuffer(0, ibBigF); drawCells(r, bigF.start, bigF.lo, bigF.hi, 5, false, 6, 24, 150, 1);
    // star clusters on the old sponge / coral spots
    r.setPipeline(pClus);
    for (let i = 0; i < 6; i++) { r.setVertexBuffer(0, ibProp[i]); drawCells(r, props[i].start, props[i].lo, props[i].hi, 3, false, 36, 0, 110, 1); }
    // surface stars, pebble debris, the glints (star points + constellation letters)
    r.setPipeline(pSpr);
    r.setVertexBuffer(0, ibSmall); drawCells(r, small.start, small.lo, small.hi, 1.5, false, 4, 0, 70, 1);
    r.setVertexBuffer(0, ibPeb); drawCells(r, pebbles.start, pebbles.lo, pebbles.hi, 1.5, false, 4, 0, 40, 1);
    r.setVertexBuffer(0, ibGl);
    r.draw(4, nGl);
    // protostars, ether orbs, star dust
    if (plants) { r.setPipeline(pPlnt); r.setVertexBuffer(0, ibPlant); r.draw(6, plants); }
    r.setPipeline(pOrb); r.setVertexBuffer(0, ibBubbles); r.draw(6, nBub);
    r.setPipeline(pDust); r.setVertexBuffer(0, ibSnowB); r.draw(6, nSnow);
    // comets and the big wanderers
    r.setPipeline(pComet); r.setVertexBuffer(0, ibFish); r.draw(12, nFish);
    r.setPipeline(pCometB); r.setVertexBuffer(0, ibManta); r.draw(12, nManta);
    if (BD) { r.setPipeline(pMet); r.draw(6 * 40); }
    r.end();
    // ether shafts, then the screen-space lens of the black hole (ping-pong through tLens)
    r = e.beginRenderPass(rt.passRays); r.setPipeline(pRays); r.setBindGroup(0, bgRays); r.draw(3); r.end();
    if (LENS) {
      r = e.beginRenderPass(passLens); r.setPipeline(pLens); r.setBindGroup(0, bgLens); r.setBindGroup(1, bgT); r.draw(3); r.end();
      r = e.beginRenderPass(passCopy); r.setPipeline(pCopy); r.setBindGroup(0, bgCopy); r.draw(3); r.end();
    }
  };

  // planting: snap to the nebula surface a few metres ahead (the gift layer stores and toasts)
  const placeAt = (x, y, z) => {
    let py = y, hit = false;
    if (L.Dw(x, py, z) > 0) { for (let i = 0; i < 40 && L.Dw(x, py, z) > 0; i++) py += 0.25; hit = L.Dw(x, py, z) <= 0; }
    else for (let i = 0; i < 160; i++) { py -= 0.25; if (L.Dw(x, py, z) > 0) { hit = true; py += 0.12; break; } }
    return hit ? { position: [x, py, z], normal: [0, 1, 0] } : null;
  };

  const setTreasureState = (s) => {
    UT[12] = s === 'opened' ? 2 : s === 'unlocked' ? 1 : 0;
    setUT();
  };

  return { renderScene, setPlants, setTreasureState, placeAt };
}
