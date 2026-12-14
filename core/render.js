// Render targets, pass scheduling, dynamic resolution and the frame loop (core, SA 4).
// The theme records its own passes (animated pattern / scene / shafts) inside renderScene(enc, rt); core then
// runs the shaft blur, the bloom chain and the composite, in the legacy order.
import { cos, sin, sqrt, abs, floor, hypot, min, max } from './math.js';
import { canvas, info } from './ui.js';
import { device, Q, mod, buf, tex, ctx, HDR, DEPTH, TU, BU, SS, hasTS } from './gpu.js';
import { LV, SV, keep, KEY, LKEY, AA, SHADOW, mob, isMobile } from './quality.js';
import { W_BLIT, W_RBLUR, W_POST } from './shaders.js';
import { F, CX, CY, CZ, YAW, PIT, FX, FY, FZ, RX, RZ, UX, UY, UZ, TIME, GPU, HUDT, LAST, step as camStep } from './camera.js';
import { frame as inputFrame } from './input/index.js';
import { FMT } from './gpu.js';

export const TANH = 0.6, NEAR = 0.1;
// vertical half-tangent: 0.6 legacy; portrait phones widen to 0.75 (SA 15.8). Landscape / desktop
// is always 0.6, so the projection is the legacy one bit-for-bit there.
export let FOVT = 0.6;
let EXPO = 0.62, RAYS = 0.54;
export let W = 0, H = 0, DW = 0, DH = 0;
export const PIXMAX = 2560 * 1440, PIXMIN = LV === 3 ? 16e4 : mob ? 25e4 : 5e5, DETMIN = 0.4, DETMAX = LV === 3 ? 0.7 : 1, T30 = LV === 3 ? 2 : 1;
export let pix = +SV[1] || (LV === 3 ? 23e4 : LV > 1 ? 41e4 : mob ? 1280 * 720 : PIXMAX), det = +SV[2] || (LV === 3 ? 0.7 : 1);
let dynN = 0, dynT = 0, dynG = 0, dynGN = 0, dynBad = 0, dynOk = 0, dynWait = 3;
export let passScene, passRays, passBlur, bgBlur, passPost, bgPost, bloomPass = [], bloomBG = [], targets = [];
const NB = 6;

// ---------------------------------------------------------------- static resources (created in initStatic, after initGPU)
export let sRep, sClamp, sCmp, tShadow, tDummy, ubo, uboS, uboW, pl0, pMip8, pMip16, pDown0, pDown, pUp, pRB, pPost, mRB, mPost;
export const UB = new Float32Array(60), UBS = new Float32Array(60);
export const WT = new Float32Array(4);
export let bgl0;
let bglBlit;
// theme-provided texture views for slots 5-8 (animated pattern, detail, volume, ground map)
let slotViews = null;
export let bg0 = null, bg0s = null;
export const setSceneTextures = (views) => { slotViews = views; bg0 = mkBG0(ubo, tShadow); bg0s = mkBG0(uboS, tDummy); };
const mkBG0 = (u, sh) => device.createBindGroup({ layout: bgl0, entries: [
  { binding: 0, resource: { buffer: u } }, { binding: 1, resource: sRep }, { binding: 2, resource: sClamp }, { binding: 3, resource: sCmp },
  { binding: 4, resource: sh.createView() }, { binding: 5, resource: slotViews.t5 }, { binding: 6, resource: slotViews.t6 },
  { binding: 7, resource: slotViews.t7 }, { binding: 8, resource: slotViews.t8 }] });

export const blitBG = (view) => device.createBindGroup({ layout: bglBlit, entries: [{ binding: 0, resource: view }, { binding: 1, resource: sClamp }] });
export const colorAtt = (view, clear) => ({ view, loadOp: clear ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] });

export function initStatic() {
  sRep = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: LV > 1 ? 1 : 8 });
  sClamp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  sCmp = device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
  tShadow = tex(SHADOW, SHADOW, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  tDummy = tex(1, 1, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
  ubo = device.createBuffer({ size: 240, usage: BU.UNIFORM | BU.COPY_DST }), uboS = device.createBuffer({ size: 240, usage: BU.UNIFORM | BU.COPY_DST });
  uboW = device.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST });
  const VF = SS.VERTEX | SS.FRAGMENT;
  bgl0 = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: VF, buffer: {} },
    { binding: 1, visibility: VF, sampler: {} }, { binding: 2, visibility: VF, sampler: {} }, { binding: 3, visibility: VF, sampler: { type: 'comparison' } },
    { binding: 4, visibility: VF, texture: { sampleType: 'depth' } },
    { binding: 5, visibility: VF, texture: {} }, { binding: 6, visibility: VF, texture: {} },
    { binding: 7, visibility: VF, texture: { viewDimension: '3d' } }, { binding: 8, visibility: VF, texture: {} }] });
  pl0 = device.createPipelineLayout({ bindGroupLayouts: [bgl0] });
  bglBlit = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.FRAGMENT, texture: {} }, { binding: 1, visibility: SS.FRAGMENT, sampler: {} }] });
  const plBlit = device.createPipelineLayout({ bindGroupLayouts: [bglBlit] });
  const mBlit = mod(W_BLIT);
  const blitPipe = (entry, format, add) => device.createRenderPipeline({ layout: plBlit, vertex: { module: mBlit, entryPoint: 'vs' },
    fragment: { module: mBlit, entryPoint: entry, targets: [{ format, blend: add ? { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } : undefined }] } });
  pMip8 = blitPipe('fsMip', 'rgba8unorm'); pMip16 = blitPipe('fsMip', HDR); pDown0 = blitPipe('fsDown0', HDR); pDown = blitPipe('fsDown', HDR); pUp = blitPipe('fsUp', HDR, true);
  mRB = mod(W_RBLUR);
  pRB = device.createRenderPipeline({ layout: 'auto', vertex: { module: mRB, entryPoint: 'vs' }, fragment: { module: mRB, entryPoint: 'fs', targets: [{ format: HDR }] } });
  mPost = mod(W_POST);
  pPost = device.createRenderPipeline({ layout: 'auto', vertex: { module: mPost, entryPoint: 'vs' }, fragment: { module: mPost, entryPoint: 'fs', targets: [{ format: FMT }] } });
  initQueries();
}

// vertex layouts
const A = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
export const vbSolid = { arrayStride: 16, attributes: [A(0, 0, 'float32x3'), A(1, 12, 'snorm8x4')] };
export const ibSolid = { arrayStride: 48, stepMode: 'instance', attributes: [A(2, 0, 'float32x4'), A(3, 16, 'float32x4'), A(4, 32, 'float32x4')] };
export const ibLeaf = { arrayStride: 36, stepMode: 'instance', attributes: [A(0, 0, 'float32x4'), A(1, 16, 'float32x4'), A(2, 32, 'unorm8x4')] };
export const ibAnim = { arrayStride: 32, stepMode: 'instance', attributes: [A(2, 0, 'float32x4'), A(3, 16, 'float32x4')] };
// 36-byte variant of ibAnim (unused unorm8x4 pad): the shared sprite/anim layout; the stride
// was once wrongly blamed for the sprite deaths (real cause: depthWrite:false poisoning, K-6)
export const ibAnimL = { arrayStride: 36, stepMode: 'instance', attributes: [A(2, 0, 'float32x4'), A(3, 16, 'float32x4'), A(4, 32, 'unorm8x4')] };
export const ibBub = { arrayStride: 32, stepMode: 'instance', attributes: [A(0, 0, 'float32x4'), A(1, 16, 'float32x4')] };
export const ibSnow = { arrayStride: 16, stepMode: 'instance', attributes: [A(0, 0, 'float32x4')] };

export const scenePipe = (m, vsE, fsE, buffers, o = {}) => device.createRenderPipeline({ layout: pl0,
  vertex: { module: m, entryPoint: vsE, buffers, constants: o.constants },
  fragment: { module: m, entryPoint: fsE, targets: [{ format: HDR, blend: o.blend }] },
  primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list', cullMode: o.cull || 'none' },
  depthStencil: { format: DEPTH, depthWriteEnabled: o.dw ?? !o.blend, depthCompare: 'greater' }, multisample: { count: AA } });
export const shadowPipe = (m, vsE, buffers, o = {}) => device.createRenderPipeline({ layout: pl0,
  vertex: { module: m, entryPoint: vsE, buffers, constants: o.constants },
  primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list', cullMode: o.cull || 'none' },
  depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.5 } });

// ---------------------------------------------------------------- sun + shadow matrix (direction from layout)
export function initSun(SUN) {
  const L = SUN, lr = [L[1], -L[0], 0], ll = hypot(...lr); lr[0] /= ll; lr[1] /= ll;
  const lu = [L[1] * lr[2] - L[2] * lr[1], L[2] * lr[0] - L[0] * lr[2], L[0] * lr[1] - L[1] * lr[0]];
  const R = 225, d0 = -175, d1 = 125, m = UBS;
  m[0] = lr[0] / R; m[4] = lr[1] / R; m[8] = lr[2] / R; m[12] = 0;
  m[1] = lu[0] / R; m[5] = lu[1] / R; m[9] = lu[2] / R; m[13] = 0;
  m[2] = -L[0] / (d1 - d0); m[6] = -L[1] / (d1 - d0); m[10] = -L[2] / (d1 - d0); m[14] = d1 / (d1 - d0);
  m[3] = 0; m[7] = 0; m[11] = 0; m[15] = 1;
  for (let i = 0; i < 16; i++) { UBS[16 + i] = m[i]; UB[16 + i] = m[i]; }
  for (let i = 0; i < 3; i++) { UB[48 + i] = UBS[48 + i] = SUN[i]; }
  UBS[32] = 0; UBS[33] = -20; UBS[34] = 0; UBS[35] = 0; UBS[58] = 1;
  Q.writeBuffer(uboS, 0, UBS);
}
export const setLookParams = (p) => { EXPO = 0.62 * (p?.light?.exposure ?? 1); RAYS = 0.54 * (p?.light?.shafts ?? 1); };

// ---------------------------------------------------------------- render targets (rebuilt on resize)
let vDp = null, vRes = null;
function resize() {
  FOVT = isMobile && innerHeight > innerWidth ? 0.75 : 0.6; // portrait phones: wider view (SA 15.8)
  DW = max(2, Math.round(canvas.clientWidth * devicePixelRatio)); DH = max(2, Math.round(canvas.clientHeight * devicePixelRatio));
  const s = min(1, sqrt(pix / (DW * DH)));
  const w = max(2, Math.round(DW * s) & ~1), h = max(2, Math.round(DH * s) & ~1);
  if (w === W && h === H) return;
  dynN = dynG = dynGN = 0; dynT = -300; // let the new size settle before measuring again
  W = w; H = h; canvas.width = W; canvas.height = H;
  ctx.configure({ device, format: FMT, alphaMode: 'opaque' });
  for (const t of targets) t.destroy();
  const tMS = tex(AA > 1 ? W : 1, H, HDR, TU.RENDER_ATTACHMENT | TU.COPY_SRC, { samples: AA }), tDp = tex(W, H, DEPTH, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC, { samples: AA });
  const tRes = tex(W, H, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC), tRay = tex(W / 2, H / 2, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC), tRay2 = tex(W / 2, H / 2, HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC);
  targets = [tMS, tDp, tRes, tRay, tRay2];
  const bl = [];
  for (let i = 0; i < NB; i++) { const t = tex(max(1, W >> (i + 1)), max(1, H >> (i + 1)), HDR, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC); bl.push(t); targets.push(t); }
  vDp = tDp.createView(); vRes = tRes.createView();
  const vRay = tRay.createView(), vRay2 = tRay2.createView(), vBl = bl.map((t) => t.createView());
  // without anti-aliasing (Low) the scene goes straight into the resolve target, and tMS is one unused column
  passScene = { colorAttachments: [{ view: AA > 1 ? tMS.createView() : vRes, resolveTarget: AA > 1 ? vRes : undefined, loadOp: 'clear', storeOp: AA > 1 ? 'discard' : 'store', clearValue: [0, 0, 0, 1] }],
    depthStencilAttachment: { view: vDp, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' } };
  passRays = { colorAttachments: [colorAtt(vRay, true)] };
  passBlur = { colorAttachments: [colorAtt(vRay2, true)] };
  bgBlur = device.createBindGroup({ layout: pRB.getBindGroupLayout(0), entries: [{ binding: 0, resource: vRay }] });
  passPost = { colorAttachments: [{ view: null, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] };
  bgPost = device.createBindGroup({ layout: pPost.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubo } }, { binding: 1, resource: sClamp }, { binding: 2, resource: vRes },
    { binding: 3, resource: vRay2 }, { binding: 4, resource: vBl[0] }, { binding: 5, resource: vDp }] });
  bloomPass = []; bloomBG = [];
  // down: res -> b0 -> ... -> b5 ; up: b5 -> b4 (additive) ... -> b0
  // level 3 starts the chain at b1: the bloom is quarter-resolution (SA 15.7)
  const B0 = LV === 3 ? 1 : 0;
  for (let i = B0; i < NB; i++) { bloomPass.push({ colorAttachments: [colorAtt(vBl[i], true)] }); bloomBG.push(blitBG(i ? vBl[i - 1] : vRes)); }
  for (let i = NB - 1; i > 0; i--) { bloomPass.push({ colorAttachments: [colorAtt(vBl[i - 1], false)] }); bloomBG.push(blitBG(vBl[i])); }
  UB[52] = W; UB[53] = H; UB[54] = 1 / W; UB[55] = 1 / H;
  if (afterResize) afterResize(RT);
}
export { resize };

// ---------------------------------------------------------------- timing (GPU timestamp queries)
let qs, qResolve, qRead = [], tsBegin, tsEnd;
function initQueries() {
  if (!hasTS) return;
  qs = device.createQuerySet({ type: 'timestamp', count: 2 });
  qResolve = device.createBuffer({ size: 16, usage: BU.QUERY_RESOLVE | BU.COPY_SRC });
  for (let i = 0; i < 6; i++) {
    const b = device.createBuffer({ size: 16, usage: BU.MAP_READ | BU.COPY_DST });
    const o = { b, busy: false, done: null };
    o.done = () => {
      const a = new BigInt64Array(b.getMappedRange());
      const ms = Number(a[1] - a[0]) / 1e6; F[GPU] = ms; b.unmap(); o.busy = false;
      if (dynT > 0 && ms > 0 && ms < 1e3) { dynG += ms; dynGN++; }
    };
    qRead.push(o);
  }
  tsBegin = { querySet: qs, beginningOfPassWriteIndex: 0 }; tsEnd = { querySet: qs, endOfPassWriteIndex: 1 };
}

// ---------------------------------------------------------------- per-frame hooks
let theme = null, giftFrame = null, zoneFactor = null, isMenu = () => true, afterResize = null, stampCb = null, renderHook = null;
export const setTheme = (t) => { theme = t; };
export const setGiftFrame = (fn) => { giftFrame = fn; };
export const setZoneFactor = (fn) => { zoneFactor = fn; };
export const setMenuQuery = (fn) => { isMenu = fn; };
export const onResize = (fn) => { afterResize = fn; };
export const setFirstPassStamp = (fn) => { stampCb = fn; };
export const setRenderHook = (fn) => { renderHook = fn; };
export const isMenuOpen = () => isMenu();
export let hud = false;

// Draws the cells of a cell-sorted buffer that are in view and within [minD, maxD) (scaled by `det`, but not for the
// terrain) as merged runs, nearest rows first.
const rowOrd = new Uint8Array(16);
export function drawCells(r, start, lo, hi, mar, indexed, verts, minD, maxD, nSolid) {
  const cx = F[CX], cy = F[CY], cz = F[CZ], fx = F[FX], fy = F[FY], fz = F[FZ], rx = F[RX], rz = F[RZ], ux = F[UX], uy = F[UY], uz = F[UZ];
  const ds = indexed === 1 ? 1 : det * det;
  const tx = FOVT * W / H, hw = CELLW * 0.5, ex = hw + mar, min2 = minD * minD * ds, max2 = maxD * maxD * ds;
  for (let k = 0; k < CELLS; k++) {
    const rw = rowOrd[k], row = rw * CELLS, pz = OZ + (rw + 0.5) * CELLW - cz, hz = max(abs(pz) - hw, 0);
    let run = -1;
    for (let x = 0; x <= CELLS; x++) {
      const c = row + x; let v = false;
      if (x < CELLS) {
        const l = lo[c], h = hi[c];
        if (l <= h) {
          const px = OX + (x + 0.5) * CELLW - cx, py = (l + h) * 0.5 - cy, ey = (h - l) * 0.5 + mar, hx = max(abs(px) - hw, 0), h2 = hx * hx + hz * hz;
          if (h2 < max2 && h2 >= min2) {
            const lim = px * fx + py * fy + pz * fz + ex * abs(fx) + ey * abs(fy) + ex * abs(fz);
            if (lim >= 0 && abs(px * rx + pz * rz) - ex * (abs(rx) + abs(rz)) <= lim * tx) v = abs(px * ux + py * uy + pz * uz) - ex * (abs(ux) + abs(uz)) - ey * abs(uy) <= lim * FOVT;
          }
        }
      }
      if (v) { if (run < 0) run = c; } else if (run >= 0) {
        const a = start[run], n = start[c] - a;
        if (n > 0) { if (indexed === 1) r.drawIndexed(n * 6, 1, a * 6, 0, nSolid); else if (indexed) r.drawIndexed(indexed.ib.length, n, indexed.i0, indexed.v0, a); else r.draw(verts, n, 0, a); }
        run = -1;
      }
    }
  }
}
// grid extents, injected once by params/layout.js (the world grid is shared by every theme)
let CELLS = 16, CELLW = 24, OX = -192, OZ = -192;
export const setGrid = (cells, cellw, ox, oz) => { CELLS = cells; CELLW = cellw; OX = ox; OZ = oz; };

function render() {
  // camera basis (right vector is horizontal)
  const cx = F[CX], cy = F[CY], cz = F[CZ], pitch = F[PIT], yaw = F[YAW];
  const cp = cos(pitch), fy = sin(pitch), rx = cos(yaw), rz = sin(yaw), fx = cp * rz, fz = -cp * rx;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  F[FX] = fx; F[FY] = fy; F[FZ] = fz; F[RX] = rx; F[RZ] = rz; F[UX] = ux; F[UY] = uy; F[UZ] = uz;
  const asp = W / H, sx = 1 / (FOVT * asp), sy = 1 / FOVT, m = UB;
  m[0] = rx * sx; m[4] = 0; m[8] = rz * sx; m[12] = -(rx * cx + rz * cz) * sx;
  m[1] = ux * sy; m[5] = uy * sy; m[9] = uz * sy; m[13] = -(ux * cx + uy * cy + uz * cz) * sy;
  m[2] = 0; m[6] = 0; m[10] = 0; m[14] = NEAR;
  m[3] = fx; m[7] = fy; m[11] = fz; m[15] = -(fx * cx + fy * cy + fz * cz);
  m[32] = cx; m[33] = cy; m[34] = cz; m[35] = F[TIME];
  m[36] = rx; m[37] = 0; m[38] = rz; m[39] = FOVT * asp;
  m[40] = ux; m[41] = uy; m[42] = uz; m[43] = FOVT;
  m[44] = fx; m[45] = fy; m[46] = fz; m[47] = NEAR;
  m[51] = zoneFactor ? zoneFactor(cx, cz) : 0;
  let ek = (-cy - 8) / 26; ek = ek < 0 ? 0 : ek > 1 ? 1 : ek;
  m[56] = EXPO * (0.6 + 0.4 * ek); m[57] = RAYS; m[58] = det;
  Q.writeBuffer(ubo, 0, UB);
  WT[0] = F[TIME]; Q.writeBuffer(uboW, 0, WT);

  { let cr = floor((cz - OZ) / CELLW) | 0; cr = cr < 0 ? 0 : cr > CELLS - 1 ? CELLS - 1 : cr; let n = 0; rowOrd[n++] = cr; for (let d = 1; d < CELLS; d++) { if (cr - d >= 0) rowOrd[n++] = cr - d; if (cr + d < CELLS) rowOrd[n++] = cr + d; } }
  const e = device.createCommandEncoder();
  let slot = null;
  if (hasTS) { for (let i = 0; i < qRead.length; i++) if (!qRead[i].busy) { slot = qRead[i]; break; } }
  if (stampCb) stampCb(slot ? tsBegin : undefined);
  // the theme records its passes: animated pattern / scene / shafts, in the legacy order
  theme.renderScene(e, RT);
  passPost.timestampWrites = slot ? tsEnd : undefined;
  // depth-aware blur of the half-res shafts
  let r = e.beginRenderPass(passBlur); r.setPipeline(pRB); r.setBindGroup(0, bgBlur); r.draw(3); r.end();
  // bloom
  for (let i = 0; i < bloomPass.length; i++) {
    r = e.beginRenderPass(bloomPass[i]); r.setPipeline(i === 0 ? pDown0 : i < NB ? pDown : pUp); r.setBindGroup(0, bloomBG[i]); r.draw(3); r.end();
  }
  // composite
  passPost.colorAttachments[0].view = ctx.getCurrentTexture().createView();
  r = e.beginRenderPass(passPost); r.setPipeline(pPost); r.setBindGroup(0, bgPost); r.draw(3); r.end();
  if (slot) { e.resolveQuerySet(qs, 0, 2, qResolve, 0); e.copyBufferToBuffer(qResolve, 0, slot.b, 0, 16); }
  Q.submit([e.finish()]);
  if (slot) { slot.busy = true; slot.b.mapAsync(GPUMapMode.READ).then(slot.done); }
}

// rt: everything a theme needs to record its passes
const RT = {
  get passScene() { return passScene; }, get passRays() { return passRays; }, get W() { return W; }, get H() { return H; },
  get bg0() { return bg0; }, get bg0s() { return bg0s; }, get ubo() { return ubo; }, get uboW() { return uboW; },
  get vDp() { return vDp; }, get vRes() { return vRes; }, get det() { return det; },
};

// ---------------------------------------------------------------- frame
let hN = 0, hMax = 0, hMin = 1e9, hPer = 1e9, hLate = 0, hTot = 0;
export const resetHudTotals = () => { hTot = 0; hPer = 1e9; info.textContent = ''; };
export const statsInfo = () => { hud = !hud; };
export const setHud = (v) => { hud = v; };
export const setDynT = (v) => { dynT = v; };
export const keepQualityLevelUp = () => keep(KEY, LV + 1);
export const keepLoadingDone = () => keep(LKEY, '');
export const renderNow = () => { if (!W) resize(); render(); };
// test-only (dev builds): &freeze / #freeze pins pix/det so headless runs are comparable past the
// first dynamic-resolution step (the GPU-time reads race under software rendering, even build-vs-itself)
const FROZEN = typeof location !== 'undefined' && __DEV__ && /[?&#]freeze/.test(location.search + location.hash);

function frame(now) {
  requestAnimationFrame(frame);
  if (giftFrame) giftFrame();
  const dtr = now - F[LAST]; F[LAST] = now;
  let dt = dtr / 1000; if (dt > 0.1) dt = 0.1;
  // Dynamic resolution for 60 fps (level 3 targets 30 fps: thresholds x2): every second (0.4 s
  // behind the menu) scale the load by k
  if (!FROZEN && dtr < 1e3 && (dynT += dtr) > 0 && (dynN++, dynT > (isMenu() ? 400 : 1000))) {
    const a = dynT / dynN, g = dynGN ? dynG / dynGN : 0; let k = 1;
    // with GPU timing: keep it between 9.8 and 13.6 ms
    if (g) { if (g > 13.6 * T30 || g < 9.8 * T30) k = 11.7 * T30 / g; }
    // without: slow for two periods in a row means fewer pixels, and twice as long before trying to go back up
    else if (a > 17.6 * T30) { dynOk = 0; if (++dynBad > 1) { k = 15 * T30 / a; dynBad = 0; dynWait = min(dynWait * 2, 60); } }
    // at the display's rate there is no telling if there is room, so try a little more now and then
    else { dynBad = 0; if (a < 12.5 * T30) k = 15 * T30 / a; else if (++dynOk > dynWait) { k = 1.17; dynOk = 0; } }
    k = k < 0.5 ? 0.5 : k > 1.7 ? 1.7 : k; const top = min(PIXMAX, DW * DH), mid = max(top / 2, PIXMIN), was = pix + det;
    // too slow: pixels down to `mid` first, then draw distance, then the remaining pixels; faster goes back the same way
    if (k < 1 ? pix > mid || det <= DETMIN : pix < mid || det >= DETMAX) {
      const end = k < 1 ? (det > DETMIN ? mid : PIXMIN) : det < DETMAX ? mid : top;
      pix *= k; if (k < 1 ? pix < end : pix > end) pix = end;
    } else { det *= sqrt(k); det = det < DETMIN ? DETMIN : det > DETMAX ? DETMAX : det; }
    if (was !== pix + det) keep(KEY, [LV, pix < top ? pix | 0 : '', det]); // nothing kept at full resolution
    dynN = dynT = dynG = dynGN = 0; resize();
  }
  F[TIME] += dt;
  inputFrame(dt); // gate 5: merged gamepad / virtual-stick / gyro extras (no-op unless attached)
  camStep(dt);
  if (theme?.update) theme.update(dt, F[TIME]);
  if (renderHook) renderHook(); else render();
  if (hud) {
    hN++; if (dtr > hMax) hMax = dtr; if (dtr < hMin) hMin = dtr; if (dtr > hPer * 1.5) { hLate++; hTot++; }
    F[HUDT] += dtr / 1000;
    if (F[HUDT] > 0.5) {
      info.textContent = `${(hN / F[HUDT]).toFixed(0)} fps  ·  worst frame ${hMax.toFixed(1)} ms  ·  late frames ${hLate} (total ${hTot})  ·  GPU ${F[GPU].toFixed(2)} ms  ·  ${W}x${H} (${W * 100 / DW | 0}%)`;
      F[HUDT] = 0; hPer = hMin; hN = 0; hMax = 0; hMin = 1e9; hLate = 0;
    }
  }
}

export function start() {
  resize();
  addEventListener('resize', resize);
  requestAnimationFrame((t) => { F[LAST] = t; requestAnimationFrame(frame); });
}

// test-only (dev builds): hash an intermediate render target (targets: 0 tMS, 1 tDp, 2 tRes, 3 tRay, 4 tRay2, 5+ bloom)
if (typeof window !== 'undefined' && window.RUNTIME?.dev) {
  window.__dumpRT = async (idx) => {
    const t = targets[idx], w = t.width, h = t.height;
    const bpp = t.format.includes('depth') ? 4 : 8;
    const rowBytes = Math.ceil(w * bpp / 256) * 256;
    const b = device.createBuffer({ size: rowBytes * h, usage: BU.MAP_READ | BU.COPY_DST });
    const e = device.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: rowBytes }, [w, h]);
    Q.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const u = new Uint8Array(b.getMappedRange());
    let hash = 0, s = 0;
    for (let i = 0; i < u.length; i++) { hash = (Math.imul(hash ^ u[i], 16777617) >>> 0); s += u[i]; }
    b.unmap(); b.destroy();
    return { idx, w, h, hash: hash.toString(16), sum: s };
  };
  // per-tile average RGB (half-float decoded), n x n tiles
  window.__tileRT = async (idx, n = 8) => {
    const t = targets[idx], w = t.width, h = t.height;
    const rowBytes = Math.ceil(w * 8 / 256) * 256;
    const b = device.createBuffer({ size: rowBytes * h, usage: BU.MAP_READ | BU.COPY_DST });
    const e = device.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: rowBytes }, [w, h]);
    Q.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const dv = new DataView(b.getMappedRange());
    const f16 = (o) => { const x = dv.getUint16(o, true); const s = x & 0x8000 ? -1 : 1, ex = (x >> 10) & 0x1f, fr = x & 0x3ff; return ex === 0 ? s * fr * 2 ** -24 : ex === 31 ? NaN : s * (1 + fr / 1024) * 2 ** (ex - 15); };
    const out = [];
    for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
      let r = 0, g = 0, bl = 0, c = 0;
      for (let y = (ty * h / n) | 0; y < ((ty + 1) * h / n); y++) for (let x = (tx * w / n) | 0; x < ((tx + 1) * w / n); x++) {
        const o = y * rowBytes + x * 8; r += f16(o); g += f16(o + 2); bl += f16(o + 4); c++;
      }
      out.push(((r + g + bl) / c / 3).toFixed(2));
    }
    b.unmap(); b.destroy();
    return out;
  };
}
