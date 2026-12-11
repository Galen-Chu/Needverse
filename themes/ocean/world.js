// Ocean world: turns the shared layout into GPU buffers, bakes the skylight volume and the shadow map,
// and records the per-frame passes. All packing loops are the legacy makeWorld/main.js code verbatim.
import { hypot, sqrt, min, max, round, floor, clamp } from '../../core/math.js';
import { NX, NY, NZ, VS, OX, OY, OZ, CELLS, NCHUNK } from '../../params/grid.js';
import { device, Q, mod, buf, tex, BU, TU } from '../../core/gpu.js';
import { LV, WATER, SHADOW } from '../../core/quality.js';
import {
  scenePipe, shadowPipe, drawCells, sRep, sClamp, sCmp, tShadow, pMip16, pMip8, blitBG, colorAtt, bg0s,
  setSceneTextures, onResize, vbSolid, ibSolid, ibLeaf, ibAnimL, uboW, setFirstPassStamp,
} from '../../core/render.js';
import { F, CX, CY, CZ, YAW, VX, VY, VZ, MX, MY, MZ, setCollider } from '../../core/camera.js';
import { qAxis } from '../../core/geometry.js';
import { oceanShaders } from './shaders.js';
import { meshChunk, meshLathe, meshCoral, meshTubes, meshFluke, meshShip, meshManta, meshFish, meshJelly } from './meshes.js';

export async function buildOceanWorld(ctx) {
  const L = ctx.layout, params = ctx.params;
  const S = oceanShaders(params, ctx.goff, { shadow: SHADOW });

  // ---------------------------------------------------------------- preset look factors (gate 3, SA 7.3)
  // kelp-forest resolves every factor to identity, so all filters below are no-ops there (gate-1 equality).
  // Filters are deterministic position hashes: no rng is consumed, day-to-day growth stays consistent.
  const EX = params.extra ?? {}, PC = params.columns ?? {}, VI = params.visitors ?? {}, PA = params.particles ?? {};
  const kelpD = min(PC.density ?? 1, 1);   // above 1 is clamped: the shared layout already grows the reference maximum
  const h32 = (x, z, y) => { let h = (Math.imul(round(x * 8) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(round(z * 8) + 0xc2b2ae35, 0x27d4eb2f) ^ Math.imul(round(y * 8) + 0x8fe9d1b, 0x165667b1)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2545f491); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  if (kelpD < 1) {
    const kc = []; for (let i = 0; i < L.kcols.length; i += 5) if (h32(L.kcols[i], L.kcols[i + 1], 0) < kelpD) for (let j = 0; j < 5; j++) kc.push(L.kcols[i + j]);
    L.kcols = kc;
    const thin = (cells) => cells.map((a) => { const o = []; for (let i = 0; i < a.length; i += 12) if (h32(a[i], a[i + 2], a[i + 1]) < kelpD) for (let j = 0; j < 12; j++) o.push(a[i + j]); return o; });
    L.big = thin(L.big); L.small = thin(L.small);
  }
  // cluster multipliers above 1 (coral-reef, SA 7.3): duplicate records with deterministic hash
  // jitter — no rng stream is consumed, growth stays day-consistent. onRock above 1 is clamped
  // (props already get clusters.density); carpet drives the small ground-cover records.
  const CL = params.clusters ?? {};
  const dup = (cells, f) => {
    if (f <= 1) return cells;
    return cells.map((a) => {
      const o = [...a];
      for (let i = 0; i < a.length; i += 12) {
        const k = floor(f - 1 + h32(a[i] + 7.3, a[i + 2], a[i + 1]));
        for (let c = 1; c <= k; c++) {
          const jx = (h32(a[i] + c * 13.7, a[i + 2], a[i + 1]) - 0.5) * 4, jz = (h32(a[i], a[i + 2] + c * 29.1, a[i + 1]) - 0.5) * 4;
          o.push(a[i] + jx, a[i + 1], a[i + 2] + jz);
          for (let j = 3; j < 12; j++) o.push(a[i + j]);
        }
      }
      return o;
    });
  };
  if ((CL.density ?? 1) > 1) L.props = L.props.map((fam) => dup(fam, CL.density));
  if ((CL.carpet ?? 1) > 1) L.small = dup(L.small, CL.carpet);
  // wreck (mesh 11) / whale-statue (mesh 10) toggles: instance ranges emptied, positions stay in the buffer
  const SR = L.solids.ranges.map((r) => [...r]);
  if (!(EX.wreck ?? true) && SR[11]) SR[11] = [SR[11][0], 0];
  if (!(EX.statue ?? true) && SR[10]) SR[10] = [SR[10][0], 0];

  // ---------------------------------------------------------------- pipelines
  const mSolid = mod(S.W_SOLID), mLeaf = mod(S.W_LEAF), mAnim = mod(S.W_ANIM), mSurf = mod(S.W_SURF), mSpr = mod(S.W_SPR);
  const pTerrain = scenePipe(mSolid, 'vs', 'fs', [vbSolid, ibSolid], { cull: 'back' });
  const pSolid = scenePipe(mSolid, 'vs', 'fs', [vbSolid, ibSolid]);
  const pLeaf = scenePipe(mLeaf, 'vs', 'fs', [ibLeaf], { strip: true, constants: { ROWS: 9 } });
  const pLeaf5 = scenePipe(mLeaf, 'vs', 'fs', [ibLeaf], { strip: true, constants: { ROWS: 5 } });
  const pLeafS = scenePipe(mLeaf, 'vs', 'fs', [ibLeaf], { strip: true, constants: { ROWS: 3, FAR: 70 } });
  const pLeafF = scenePipe(mLeaf, 'vs', 'fs', [ibLeaf], { strip: true, constants: { ROWS: 3 } });
  const pFish = scenePipe(mAnim, 'vsFish', 'fsFish', [vbSolid, ibAnimL]);
  const pManta = scenePipe(mAnim, 'vsManta', 'fsManta', [vbSolid, ibAnimL]);
  const pSurf = scenePipe(mSurf, 'vs', 'fs', [], { strip: true }), pBack = scenePipe(mSurf, 'vsB', 'fsB', [], { strip: true });
  const pBub = scenePipe(mSpr, 'vsBub', 'fsBub', [ibLeaf], { strip: true, dw: true, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } });
  const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const pSnow = scenePipe(mSpr, 'vsSnow', 'fsSnow', [ibLeaf], { strip: true, blend: ADD, dw: true });
  const pGl = scenePipe(mLeaf, 'vsGl', 'fsGl', [ibLeaf], { strip: true, blend: ADD, dw: true, constants: { ROWS: 7 } });
  const pSolidSh = shadowPipe(mSolid, 'vs', [vbSolid, ibSolid]), pTerrSh = shadowPipe(mSolid, 'vs', [vbSolid, ibSolid], { cull: 'front' });
  const pLeafSh = shadowPipe(mLeaf, 'vs', [ibLeaf], { strip: true, constants: { ROWS: 3 } });

  const mWater = mod(S.W_WATER);
  const pWater = device.createRenderPipeline({ layout: 'auto', vertex: { module: mWater, entryPoint: 'vs' }, fragment: { module: mWater, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] } });
  const bgWater = device.createBindGroup({ layout: pWater.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uboW } }] });
  const tWater = tex(WATER, WATER, 'rgba16float', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { mips: 5 });
  const waterViews = [0, 1, 2, 3, 4].map((m) => tWater.createView({ baseMipLevel: m, mipLevelCount: 1 }));
  const waterBG = waterViews.map((v) => device.createBindGroup({ layout: pMip16.getBindGroupLayout(0), entries: [{ binding: 0, resource: v }, { binding: 1, resource: sClamp }] }));
  const waterPass = waterViews.map((v) => ({ colorAttachments: [colorAtt(v, true)] }));
  setFirstPassStamp((ts) => { waterPass[0].timestampWrites = ts; });

  const mRays = mod(S.W_RAYS);
  const pRays = device.createRenderPipeline({ layout: 'auto', vertex: { module: mRays, entryPoint: 'vs' }, fragment: { module: mRays, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] } });
  let bgRays = null;
  const mkRaysBG = (vDp, uboRef) => device.createBindGroup({ layout: pRays.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uboRef } }, { binding: 1, resource: sRep }, { binding: 2, resource: sCmp },
    { binding: 3, resource: tShadow.createView() }, { binding: 4, resource: tWater.createView() }, { binding: 5, resource: vDp }, { binding: 6, resource: tVol.createView() }, { binding: 7, resource: sClamp }] });

  const tDetail = tex(1024, 1024, 'rgba8unorm', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { mips: 11 });
  const tVol = tex(NX / 2, NY / 2, 'rg8unorm', TU.TEXTURE_BINDING | TU.COPY_DST, { d: NZ / 2 });
  const tMap = tex(512, 512, 'rgba8unorm', TU.TEXTURE_BINDING | TU.COPY_DST);
  setSceneTextures({ t5: tWater.createView(), t6: tDetail.createView(), t7: tVol.createView(), t8: tMap.createView() });

  // ---------------------------------------------------------------- terrain mesh from the layout surface
  await ctx.progress('pack', 0.94, 1200);
  const T = (() => {
    const sn = L.sn, nv = sn.nv, wp = L.wp, wn = L.wn;
    const vb = new ArrayBuffer(nv * 16), vf = new Float32Array(vb), v8 = new Int8Array(vb);
    for (let k = 0; k < nv; k++) {
      vf[k * 4] = wp[k * 3]; vf[k * 4 + 1] = wp[k * 3 + 1]; vf[k * 4 + 2] = wp[k * 3 + 2];
      v8[k * 16 + 12] = round(wn[k * 3] * 127); v8[k * 16 + 13] = round(wn[k * 3 + 1] * 127); v8[k * 16 + 14] = round(wn[k * 3 + 2] * 127); v8[k * 16 + 15] = 127;
    }
    // bucket quads into the XZ culling grid
    const nq = sn.ni / 6, key = new Uint8Array(nq), cnt = new Uint32Array(CELLS * CELLS + 1);
    const lo = new Float32Array(CELLS * CELLS).fill(1e9), hi = new Float32Array(CELLS * CELLS).fill(-1e9);
    for (let q = 0; q < nq; q++) {
      const a = sn.idx[q * 6] * 3;
      const c = clamp(floor((wp[a] - OX) / 24), 0, CELLS - 1) + CELLS * clamp(floor((wp[a + 2] - OZ) / 24), 0, CELLS - 1);
      key[q] = c; cnt[c + 1]++;
      for (let j = 0; j < 6; j++) { const y = wp[sn.idx[q * 6 + j] * 3 + 1]; if (y < lo[c]) lo[c] = y; if (y > hi[c]) hi[c] = y; }
    }
    for (let c = 0; c < CELLS * CELLS; c++) cnt[c + 1] += cnt[c];
    const ib = new Uint32Array(sn.ni), fill = cnt.slice();
    for (let q = 0; q < nq; q++) { const o = fill[key[q]]++ * 6; for (let j = 0; j < 6; j++) ib[o + j] = sn.idx[q * 6 + j]; }
    return { vb, ib, nv, start: cnt, lo, hi };
  })();

  // ---------------------------------------------------------------- kelp skylight absorption + half-res volume (r openness, g skylight)
  const hx = NX / 2, hy = NY / 2, hz = NZ / 2, volD = new Uint8Array(hx * hy * hz * 2);
  {
    const D = L.D, gi = (x, y, z) => x + NX * (y + NY * z);
    // light absorption footprints, accumulated once from the kelp columns exactly like the legacy build
    const kelpAbs = new Float32Array(hx * hy * hz);
    {
      const kcols = L.kcols, gs = ctx.growth.GKELP;
      for (let k = 0; k < kcols.length; k += 5) {
        if (kcols[k + 4]) continue; // hidden (not yet grown) columns cast no shadow yet
        const kx = round((kcols[k] - OX) / VS / 2), kz = round((kcols[k + 1] - OZ) / VS / 2);
        const Hc = kcols[k + 3] - kcols[k + 2];
        for (let y = floor((kcols[k + 2] - OY) / VS / 2); y <= floor((kcols[k + 2] + Hc * gs - OY) / VS / 2); y++) {
          if (y >= 0 && y < hy && kx > 0 && kx < hx - 1 && kz > 0 && kz < hz - 1) kelpAbs[kx + hx * (y + hy * kz)] += 0.17;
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
        const l = b * clamp(0.5 - d / 1.5, 0, 1) * (1 - min(kelpAbs[o], 0.5));
        Ln[i] = l;
        volD[o * 2] = clamp(0.5 - d / 12, 0, 1) * 255; volD[o * 2 + 1] = min(1, b) * 255;
      }
      const t = Lp; Lp = Ln; Ln = t;
    }
  }
  Q.writeTexture({ texture: tVol }, volD, { bytesPerRow: NX, rowsPerImage: NY / 2 }, [NX / 2, NY / 2, NZ / 2]);
  Q.writeTexture({ texture: tMap }, L.gm, { bytesPerRow: 2048 }, [512, 512]);

  // ---------------------------------------------------------------- meshes (ids: 0-3 boulders, 4-6 sponges, 7-8 coral, 9 tube sponge, 10 whale fluke, 11 ship, 12 manta,
  // 13 fish, 14-20 rock chunks + pebbles, 21-22 coral LOD, 23-25 far LOD of the large rock chunks)
  const meshes = [meshChunk(1, 3), meshChunk(7, 3), meshChunk(13, 3), meshChunk(22, 3),
    meshLathe([[0, 0, 0.5], [0.34, 0, 0.6], [0.5, 0.2, 0.85], [0.6, 0.6, 1], [0.55, 0.95, 1], [0.47, 1.08, 1], [0.38, 1.1, 0.9], [0.3, 1.0, 0.45], [0.26, 0.6, 0.15], [0, 0.35, 0.05]], 18, 0.3, 9),
    meshLathe([[0, 0, 0.5], [0.2, 0, 0.6], [0.26, 0.5, 0.85], [0.4, 1.25, 1], [0.4, 1.42, 1], [0.33, 1.48, 0.9], [0.26, 1.38, 0.4], [0.18, 0.8, 0.12], [0, 0.5, 0.05]], 16, 0.35, 8),
    meshLathe([[0, 0, 0.5], [0.5, 0, 0.7], [0.72, 0.18, 1], [0.74, 0.38, 1], [0.62, 0.5, 0.9], [0.48, 0.42, 0.45], [0.4, 0.2, 0.15], [0, 0.14, 0.06]], 18, 0.25, 10),
    meshCoral(0), meshCoral(1), meshTubes()].map((m) => m.build());
  meshes.push(meshFluke(), meshShip(L.chest, L.SHIPP, L.SHIPQ).build(), (EX.largeVisitor === 'jellyfish' ? meshJelly() : meshManta()).build(), meshFish().build(),
    meshChunk(3).build(), meshChunk(11).build(), meshChunk(29).build(), meshChunk(5, 3).build(), meshChunk(17, 3).build(), meshChunk(41, 3).build(), meshChunk(9, 1).build(), meshCoral(0, 1).build(), meshCoral(1, 1).build(), meshChunk(5, 2, 1).build(), meshChunk(17, 2, 1).build(), meshChunk(41, 2, 1).build());
  let nV = 0, nI = 0;
  for (const m of meshes) { m.v0 = nV; m.i0 = nI; nV += m.nv; nI += m.ib.length; }
  const allV = new Uint8Array(nV * 16), allI = new Uint32Array(nI);
  for (const m of meshes) { allV.set(new Uint8Array(m.vb), m.v0 * 16); allI.set(m.ib, m.i0); }
  const vbMesh = buf(allV, BU.VERTEX), ibMesh = buf(allI, BU.INDEX);
  const vbTerrain = buf(new Uint8Array(T.vb), BU.VERTEX), ibTerrain = buf(T.ib, BU.INDEX);

  // ---------------------------------------------------------------- instance buffers from the layout's cell-sorted stores
  const nSolid = L.solids.data.length / 12;
  const solidData = new Float32Array((nSolid + 1) * 12); solidData.set(L.solids.data); solidData.set([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0], nSolid * 12);
  const ibSolids = buf(solidData, BU.VERTEX);
  const pack = (Ld, step = 1, wm = 1) => {
    let n = 0; const nCells = CELLS * CELLS, start = new Uint32Array(nCells + 1);
    for (let c = 0; c < nCells; c++) { start[c] = n; n += Math.ceil(Ld[c].length / 12 / step); }
    start[nCells] = n;
    const b = new ArrayBuffer(n * 36), f = new Float32Array(b), u8 = new Uint8Array(b), lo = new Float32Array(nCells).fill(1e9), hi = new Float32Array(nCells).fill(-1e9);
    let k = 0;
    for (let c = 0; c < nCells; c++) { const a = Ld[c]; for (let i = 0; i < a.length; i += 12 * step, k++) {
      for (let j = 0; j < 8; j++) f[k * 9 + j] = a[i + j];
      f[k * 9 + 6] *= wm;
      u8[k * 36 + 32] = a[i + 8]; u8[k * 36 + 33] = a[i + 9] * 255; u8[k * 36 + 34] = a[i + 10] * 255; u8[k * 36 + 35] = a[i + 11] * 255;
      const y = a[i + 1], l = a[i + 3]; if (y - l < lo[c]) lo[c] = y - l; if (y + l > hi[c]) hi[c] = y + l;
    } }
    return { buf: b, n, start, lo, hi };
  };
  const packC = (Ld) => {
    let n = 0; const nCells = CELLS * CELLS, start = new Uint32Array(nCells + 1);
    for (let c = 0; c < nCells; c++) { start[c] = n; n += Ld[c].length / 12; }
    start[nCells] = n;
    const data = new Float32Array(n * 12), lo = new Float32Array(nCells).fill(1e9), hi = new Float32Array(nCells).fill(-1e9);
    let k = 0;
    for (let c = 0; c < nCells; c++) { const a = Ld[c]; for (let i = 0; i < a.length; i += 12) { for (let j = 0; j < 12; j++) data[k++] = a[i + j]; lo[c] = min(lo[c], a[i + 1] - 3); hi[c] = max(hi[c], a[i + 1] + 3); } }
    return { data, n, start, lo, hi };
  };
  const chunks = L.chunks.map(packC), props = L.props.map(packC);
  const big = pack(L.big), bigF = pack(L.big, 2, 1.5), small = pack(L.small);
  const ibBig = buf(new Uint8Array(big.buf), BU.VERTEX), ibBigF = buf(new Uint8Array(bigF.buf), BU.VERTEX), ibSmall = buf(new Uint8Array(small.buf), BU.VERTEX);
  const ibChunk2 = chunks.map((c) => buf(c.data, BU.VERTEX)), ibProp2 = props.map((c) => buf(c.data, BU.VERTEX));
  // sprite/anim instance data widened to 36-byte leaf-format records (shared sprite layout; the
  // 12-09 sprite deaths were depthWrite:false poisoning, not the stride — K-6, fixed with dw:true)
  const widen = (src, per) => {
    const n = src.length / per, ab = new ArrayBuffer(n * 36), f = new Float32Array(ab);
    for (let k = 0; k < n; k++) for (let j = 0; j < per; j++) f[k * 9 + j] = src[k * per + j];
    return { ab, n };
  };
  const wFish = widen(L.fish, 8), wManta = widen(L.mantas, 8), wBub = widen(L.bubbles, 8), wSnow = widen(L.snow, 4), wGl = widen(L.glints, 8);
  // letter dots (glints near a letter centre): constellation stars — bigger, self-lit, no water
  // extinction; without this they are ~2 px specks lost in the murk at 40 m (T-06, cf. K-8)
  {
    const f = new Float32Array(wGl.ab);
    for (let k = 0; k < wGl.n; k++) {
      const x = f[k * 9], y = f[k * 9 + 1], z = f[k * 9 + 2];
      for (const l of L.letters) if (hypot(x - l[0], y - l[1], z - l[2]) < 3.4) { f[k * 9 + 6] = 0.5; f[k * 9 + 7] = 1; break; }
    }
  }
  const ibFish = buf(new Uint8Array(wFish.ab), BU.VERTEX), ibManta = buf(new Uint8Array(wManta.ab), BU.VERTEX);
  const ibBubbles = buf(new Uint8Array(wBub.ab), BU.VERTEX), ibSnowB = buf(new Uint8Array(wSnow.ab), BU.VERTEX);
  const ibGl = buf(new Uint8Array(wGl.ab), BU.VERTEX), nGl = wGl.n;
  // visitor / particle caps (SA 7.3): schools are consecutive records sharing a centre; count groups, keep whole ones
  let nFish = wFish.n;
  { const cap = VI.small ?? EX.fishSchools ?? 12;
    if (cap < 12) { const f = new Float32Array(wFish.ab); let g = 0, kept = 0, cx = NaN, cy = NaN;
      for (let k = 0; k < wFish.n; k++) { const x = f[k * 8], y = f[k * 8 + 1]; if (x !== cx || y !== cy) { cx = x; cy = y; g++; } if (g > cap) break; kept++; }
      nFish = kept; } }
  const nManta = min(wManta.n, VI.large ?? EX.mantas ?? 8);
  const nBub = min(wBub.n, floor(wBub.n * min(PA.bubbles ?? 1, 1)));
  const nSnow = min(wSnow.n, floor(wSnow.n * min(PA.dust ?? 1, 1)));
  // deep-canyon extras (SA 7.3): bioluminescent motes (self-lit star dots), a vent bubble column
  // at the statue site, and the glowing-chest halo. All hash-placed: no rng stream is consumed.
  let wGlow = null, wVent = null;
  if ((EX.glow ?? 0) > 0) {
    const n = round(1600 * EX.glow), g = new Float32Array(n * 8);
    for (let k = 0; k < n; k++) {
      const x = (h32(k * 3.1, 7.7, 0) - 0.5) * 360, z = (h32(k * 3.1 + 1, 13.3, 0) - 0.5) * 360;
      const y = L.gy(x, z) + 0.6 + h32(k, 0, 5.5) * (6 + 22 * h32(k * 0.7, 3.3, 0));
      g.set([x, y, z, 0.3, h32(k * 1.7, 0, 0), 0.1 + 0.25 * h32(k, 1.1, 0), 0.07 + 0.08 * h32(k, 2.2, 0), 1], k * 8);
    }
    g.set([L.chest.x, L.chest.y + 0.7, L.chest.z, 0.3, 0.5, 0.2, 1.1, 1], (n - 1) * 8); // glowing-chest halo
    wGlow = widen(g, 8);
    const st = L.solids.ranges[10] && L.solids.ranges[10][1] ? L.solids.ranges[10][0] : -1; // statue site (hidden in canyon)
    if (st >= 0) {
      const vx = L.solids.data[st * 12], vy = L.solids.data[st * 12 + 1], vz = L.solids.data[st * 12 + 2];
      const vb = [];
      for (let k = 0; k < 130; k++) vb.push(vx + (h32(k, 5, 0) - 0.5) * 1.2, vy, vz + (h32(k, 0, 9) - 0.5) * 1.2, 0.05 + 0.22 * h32(k, 3, 0), h32(k, 7, 0), 0.9 + 1.4 * h32(k, 11, 0), -(vy + 12), 0.12);
      wVent = widen(new Float32Array(vb), 8);
    }
  }
  const ibGlow = wGlow ? buf(new Uint8Array(wGlow.ab), BU.VERTEX) : null;
  const ibVent = wVent ? buf(new Uint8Array(wVent.ab), BU.VERTEX) : null;
  const MANTA = meshes[12], FISH = meshes[13];
  const Wd = { solids: L.solids, chunks, props, big, bigF, small, glints: L.glints, bubbles: L.bubbles, snow: L.snow, chest: L.chest, letters: L.letters };
  if (__DEV__) window.__WDC = () => ({ big: big.n, bigF: bigF.n, small: small.n, chunks: chunks.map((c) => c.n), props: props.map((c) => c.n), glints: Wd.glints.length / 8 });

  // gift: corals and sponges the friend plants (key G), kept in this browser; each grows to full size over two weeks
  const PMAX = ctx.plantMax ?? 80, plantData = new Float32Array(PMAX * 12), ibPlant = device.createBuffer({ size: PMAX * 48, usage: BU.VERTEX | BU.COPY_DST });
  let plants = [], plantMesh = new Uint8Array(PMAX);
  const setPlants = (list, growDays = 14) => {
    plants = list;
    const now = Date.now();
    plants.forEach((p, k) => {
      const [x, y, z, type, yaw, seed, sc, t0] = p, grow = min(1, 0.55 + 0.45 * (now - t0) / (growDays * 864e5)), coral = type > 2;
      const q = qAxis(0, 1, 0, yaw);
      plantData.set([x, y - 0.1 * sc * grow, z, sc * grow, q[0], q[1], q[2], q[3], coral ? 5 : 4, seed, 1, 0], k * 12); plantMesh[k] = 4 + type;
    });
    Q.writeBuffer(ibPlant, 0, plantData);
  };

  // ---------------------------------------------------------------- one-time bakes: detail texture, shadow map
  {
    const m = mod(S.W_DETAIL), p = device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] } });
    const e = device.createCommandEncoder();
    let r = e.beginRenderPass({ colorAttachments: [colorAtt(tDetail.createView({ baseMipLevel: 0, mipLevelCount: 1 }), true)] });
    r.setPipeline(p); r.draw(3); r.end();
    for (let i = 1; i < 11; i++) {
      r = e.beginRenderPass({ colorAttachments: [colorAtt(tDetail.createView({ baseMipLevel: i, mipLevelCount: 1 }), true)] });
      r.setPipeline(pMip8); r.setBindGroup(0, blitBG(tDetail.createView({ baseMipLevel: i - 1, mipLevelCount: 1 }))); r.draw(3); r.end();
    }
    r = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: tShadow.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    r.setBindGroup(0, bg0s);
    r.setPipeline(pTerrSh);
    r.setVertexBuffer(0, vbTerrain); r.setVertexBuffer(1, ibSolids); r.setIndexBuffer(ibTerrain, 'uint32');
    r.drawIndexed(T.ib.length, 1, 0, 0, nSolid);
    r.setPipeline(pSolidSh); r.setVertexBuffer(0, vbMesh); r.setIndexBuffer(ibMesh, 'uint32');
    for (let i = 0; i < 12; i++) { const g = SR[i]; if (g[1]) r.drawIndexed(meshes[i].ib.length, g[1], meshes[i].i0, meshes[i].v0, g[0]); }
    // small rocks, sponges and corals (~35M triangles) only on High: too much for a phone's driver
    if (!LV) for (let i = 0; i < NCHUNK; i++) { r.setVertexBuffer(1, ibChunk2[i]); r.drawIndexed(meshes[14 + i].ib.length, chunks[i].n, meshes[14 + i].i0, meshes[14 + i].v0, 0); }
    if (!LV) for (let i = 0; i < 6; i++) if (props[i].n) { r.setVertexBuffer(1, ibProp2[i]); r.drawIndexed(meshes[4 + i].ib.length, props[i].n, meshes[4 + i].i0, meshes[4 + i].v0, 0); }
    r.setPipeline(pLeafSh); r.setVertexBuffer(0, ibBig); r.draw(6, big.n);
    r.end();
    Q.submit([e.finish()]);
  }
  // ---------------------------------------------------------------- collision bricks (distance to rock in 1/127 m), built while D is still alive
  const CO = 52, CN = 102, CI = new Uint16Array(CN * CN * NY / 4);
  let CG = new Int8Array(64 * 65534);
  CG = buildBricks(L.D, CI, CG, CO, CN);
  const cv = (x, y, z) => { const b = CI[(x >> 2) + CN * ((y >> 2) + NY / 4 * (z >> 2))]; return b > 1 ? CG[b * 64 - 128 + (x & 3) + 4 * (y & 3) + 16 * (z & 3)] : b * 254 - 127; };

  // the GPU has its own copies now: let go of the generator's (about 300 MB)
  L.D = null; L.sn = null; L.wp = L.wn = null; L.big = L.small = null; L.chunks = L.props = null; L.glints = L.bubbles = L.snow = null; L.gm = null;
  const rockAt = (px, py, pz) => {
    const x = (px - OX) / VS - CO, y = (py - OY) / VS, z = (pz - OZ) / VS - CO;
    if (x < 1 || z < 1 || y < 1 || x > CN * 4 - 2 || z > CN * 4 - 2 || y > NY - 2) return -1;
    const ix = x | 0, iy = y | 0, iz = z | 0, u = x - ix, v = y - iy, a = cv(ix, iy, iz), b = cv(ix, iy + 1, iz), c = cv(ix, iy, iz + 1), d = cv(ix, iy + 1, iz + 1);
    const p = a + (cv(ix + 1, iy, iz) - a) * u, q = b + (cv(ix + 1, iy + 1, iz) - b) * u, r = c + (cv(ix + 1, iy, iz + 1) - c) * u, s = d + (cv(ix + 1, iy + 1, iz + 1) - d) * u;
    const e = p + (q - p) * v; return (e + (r + (s - r) * v - e) * (z - iz)) / 127;
  };
  // CS[j] = distance to the rock at the camera + CE offsets: the camera, then +-0.375 m on each axis for the gradient
  const CE = new Float64Array([0, 0, 0, .375, 0, 0, -.375, 0, 0, 0, .375, 0, 0, -.375, 0, 0, 0, .375, 0, 0, -.375]), CS = new Float64Array(7);
  const sd = (j) => {
    const x = (F[CX] + CE[j * 3] - OX) / VS - CO, y = (F[CY] + CE[j * 3 + 1] - OY) / VS, z = (F[CZ] + CE[j * 3 + 2] - OZ) / VS - CO;
    const ix = x | 0, iy = y | 0, iz = z | 0, u = x - ix, v = y - iy, a = cv(ix, iy, iz), b = cv(ix, iy + 1, iz), c = cv(ix, iy, iz + 1), d = cv(ix, iy + 1, iz + 1);
    const p = a + (cv(ix + 1, iy, iz) - a) * u, q = b + (cv(ix + 1, iy + 1, iz) - b) * u, r = c + (cv(ix + 1, iy, iz + 1) - c) * u, s = d + (cv(ix + 1, iy + 1, iz + 1) - d) * u;
    const e = p + (q - p) * v; CS[j] = (e + (r + (s - r) * v - e) * (z - iz)) / 127;
  };
  const CR = 0.5;
  setCollider(() => {
    const n = floor(sqrt(F[MX] * F[MX] + F[MY] * F[MY] + F[MZ] * F[MZ]) / 0.4) + 1;
    for (let i = 0; i < n; i++) {
      F[CX] += F[MX] / n; F[CY] += F[MY] / n; F[CZ] += F[MZ] / n;
      for (let k = 0; k < 2; k++) {
        sd(0); const s = CS[0] + CR; if (s <= 0) break;
        for (let j = 1; j < 7; j++) sd(j);
        let gx = CS[1] - CS[2], gy = CS[3] - CS[4], gz = CS[5] - CS[6]; const l = sqrt(gx * gx + gy * gy + gz * gz);
        if (l < 0.075) break; // flat: deep in rock
        gx /= l; gy /= l; gz /= l; const vn = F[VX] * gx + F[VY] * gy + F[VZ] * gz;
        F[CX] -= gx * s; F[CY] -= gy * s; F[CZ] -= gz * s;
        if (vn > 0) { F[VX] -= gx * vn; F[VY] -= gy * vn; F[VZ] -= gz * vn; }
      }
    }
  });

  // rays bind group follows the resize (it binds the depth view)
  onResize((rt) => { bgRays = mkRaysBG(rt.vDp, rt.ubo); });

  // ---------------------------------------------------------------- per-frame pass recording (legacy order)
  const renderScene = (e, rt) => {
    if (!bgRays) bgRays = mkRaysBG(rt.vDp, rt.ubo);
    // animated water texture + mips
    let r = e.beginRenderPass(waterPass[0]); r.setPipeline(pWater); r.setBindGroup(0, bgWater); r.draw(3); r.end();
    for (let i = 1; i < 5; i++) { r = e.beginRenderPass(waterPass[i]); r.setPipeline(pMip16); r.setBindGroup(0, waterBG[i - 1]); r.draw(3); r.end(); }
    // scene
    r = e.beginRenderPass(rt.passScene);
    r.setBindGroup(0, rt.bg0);
    r.setPipeline(pTerrain); r.setVertexBuffer(0, vbTerrain); r.setVertexBuffer(1, ibSolids); r.setIndexBuffer(ibTerrain, 'uint32');
    drawCells(r, T.start, T.lo, T.hi, 1.5, 1, 0, 0, 240, nSolid);
    r.setPipeline(pSolid); r.setVertexBuffer(0, vbMesh); r.setIndexBuffer(ibMesh, 'uint32');
    for (let i = 0; i < 12; i++) { const g = SR[i]; if (g[1]) r.drawIndexed(meshes[i].ib.length, g[1], meshes[i].i0, meshes[i].v0, g[0]); }
    for (let i = 0; i < NCHUNK; i++) {
      const c = chunks[i], bigm = i > 2 && i < 6; r.setVertexBuffer(1, ibChunk2[i]);
      drawCells(r, c.start, c.lo, c.hi, 3, meshes[14 + i], 0, 0, i > 5 ? 30 : bigm ? 40 : 96, nSolid);
      if (bigm) drawCells(r, c.start, c.lo, c.hi, 3, meshes[20 + i], 0, 40, 150, nSolid);
    }
    for (let i = 0; i < 6; i++) {
      const lod = i === 3 || i === 4; r.setVertexBuffer(1, ibProp2[i]);
      drawCells(r, props[i].start, props[i].lo, props[i].hi, 3, meshes[4 + i], 0, 0, lod ? 6 : 110, nSolid);
      if (lod) drawCells(r, props[i].start, props[i].lo, props[i].hi, 3, meshes[18 + i], 0, 6, 110, nSolid);
    }
    if (plants.length) { r.setVertexBuffer(1, ibPlant); for (let k = 0; k < plants.length; k++) { const m = meshes[plantMesh[k]]; r.drawIndexed(m.ib.length, 1, m.i0, m.v0, k); } }
    r.setPipeline(pManta); r.setVertexBuffer(1, ibManta); r.drawIndexed(MANTA.ib.length, nManta, MANTA.i0, MANTA.v0, 0);
    r.setPipeline(pFish); r.setVertexBuffer(1, ibFish); r.drawIndexed(FISH.ib.length, nFish, FISH.i0, FISH.v0, 0);
    // kelp and plants: 9-row blades up close, 5 rows mid-range, a decimated set far away
    r.setPipeline(pLeaf); r.setVertexBuffer(0, ibBig); drawCells(r, big.start, big.lo, big.hi, 5, false, 18, 0, 24, nSolid);
    r.setPipeline(pLeaf5); drawCells(r, big.start, big.lo, big.hi, 5, false, 10, 24, 58, nSolid);
    r.setPipeline(pLeafF); r.setVertexBuffer(0, ibBigF); drawCells(r, bigF.start, bigF.lo, bigF.hi, 5, false, 6, 58, 150, nSolid);
    r.setPipeline(pLeafS); r.setVertexBuffer(0, ibSmall); drawCells(r, small.start, small.lo, small.hi, 1.5, false, 6, 0, 70, nSolid);
    r.setPipeline(pSurf); r.draw(4);
    r.setPipeline(pBack); r.draw(4);
    r.setPipeline(pBub); r.setVertexBuffer(0, ibBubbles); r.draw(4, nBub);
    r.setPipeline(pGl); r.setVertexBuffer(0, ibGl); r.draw(4, nGl);
    r.setPipeline(pSnow); r.setVertexBuffer(0, ibSnowB); r.draw(4, nSnow);
    if (wGlow) { r.setPipeline(pGl); r.setVertexBuffer(0, ibGlow); r.draw(4, wGlow.n); }
    if (wVent) { r.setPipeline(pBub); r.setVertexBuffer(0, ibVent); r.draw(4, wVent.n); }
    r.end();
    // light shafts
    r = e.beginRenderPass(rt.passRays); r.setPipeline(pRays); r.setBindGroup(0, bgRays); r.draw(3); r.end();
  };

  // planting: snap to the rock surface a few metres ahead (the gift layer stores and toasts)
  const placeAt = (x, y, z) => {
    let py = y, hit = false;
    if (rockAt(x, py, z) > 0) { for (let i = 0; i < 40 && rockAt(x, py, z) > 0; i++) py += 0.25; hit = rockAt(x, py, z) <= 0; }
    else for (let i = 0; i < 160; i++) { py -= 0.25; if (rockAt(x, py, z) > 0) { hit = true; py += 0.12; break; } }
    return hit ? { position: [x, py, z], normal: [0, 1, 0] } : null;
  };

  return { renderScene, setPlants, placeAt, Wd, meshes, tWater, T };
}

// Distance-to-rock bricks, kept only near the surface within the camera's reach (~2 MB).
function buildBricks(D, CI, CG, CO, CN) {
  let n = 0;
  for (let bz = 0; bz < CN; bz++) for (let by = 1; by < NY / 4 - 1; by++) for (let bx = 0; bx < CN; bx++) {
    if (hypot(bx - CN / 2 + 0.5, bz - CN / 2 + 0.5) > 52) continue; // more than 156 m out: never reached
    let lo = 127, hi = -127;
    for (let z = 0; z < 4; z++) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const i = CO + bx * 4 + x + NX * (by * 4 + y + NY * (CO + bz * 4 + z)), gz = D[i + NX * NY] - D[i - NX * NY];
      const gx = D[i + 1] - D[i - 1], g = D[i + NX] - D[i - NX], l = sqrt(gx * gx + g * g + gz * gz) / 1.5;
      const q = round(clamp(D[i] / max(l, 0.05), -1, 1) * 127);
      CG[n * 64 + x + 4 * y + 16 * z] = q; if (q < lo) lo = q; if (q > hi) hi = q;
    }
    CI[bx + CN * (by + NY / 4 * bz)] = lo === hi && lo * lo === 16129 ? +(lo > 0) : (n++, n + 1);
  }
  return CG.slice(0, n * 64);
}
