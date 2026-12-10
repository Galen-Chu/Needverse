// GPU setup + resource helpers (core, SA 4). Verbatim behaviour from the legacy main.js.
import { fail } from './ui.js';
import { keep, LV } from './quality.js';

export let device, ctx, FMT, Q, hasTS, adapter;
let lostCb = null;
export const onLost = (cb) => { lostCb = cb; };

export async function initGPU(canvas) {
  if (!navigator.gpu) fail('@@noWebGPU');
  adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) fail('@@noAdapter');
  hasTS = adapter.features.has('timestamp-query');
  device = await adapter.requestDevice({ requiredFeatures: hasTS ? ['timestamp-query'] : [] });
  device.addEventListener('uncapturederror', (e) => console.error('GPU: ' + e.error.message));
  // out of memory or a GPU timeout: reload a level lower, or on Low say what happened
  device.lost.then((l) => {
    if (l.reason === 'destroyed') return; // the page is closing
    if (LV < 2 && lostCb) { lostCb('downgrade'); return; }
    if (lostCb) lostCb('dead');
  });
  ctx = canvas.getContext('webgpu'), FMT = navigator.gpu.getPreferredCanvasFormat();
  Q = device.queue;
  if (__DEV__) window.__dev = device; // test hook: error scopes + limits inspection (SA 11.3)
}

export const HDR = 'rgba16float', DEPTH = 'depth32float';
export const TU = GPUTextureUsage, BU = GPUBufferUsage, SS = GPUShaderStage;
export const mod = (code) => { const m = device.createShaderModule({ code }); m.getCompilationInfo?.().then((i) => { for (const msg of i.messages) if (msg.type === 'error') console.error(`WGSL ${msg.lineNum}:${msg.linePos} ${msg.message}`); }); return m; };
export const buf = (data, usage) => { const b = device.createBuffer({ size: (data.byteLength + 3) & ~3, usage: usage | BU.COPY_DST }); Q.writeBuffer(b, 0, data.buffer || data, data.byteOffset || 0, data.byteLength); return b; };
export const tex = (w, h, format, usage, o = {}) => device.createTexture({ size: [w, h, o.d || 1], format, usage, mipLevelCount: o.mips || 1, sampleCount: o.samples || 1, dimension: o.d ? '3d' : '2d' });
