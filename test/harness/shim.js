// test-only: WebGPU canvas swap chains don't work in this headless Chrome, so render into a texture and read it back
(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, o) {
    if (type !== 'webgpu') return orig.call(this, type, o);
    const cv = this; let dev, fmt, tx = null, tw = 0, th = 0;
    const ctx = {
      canvas: cv,
      configure(c) { dev = c.device; fmt = c.format; },
      unconfigure() {},
      getCurrentTexture() {
        if (!tx || tw !== cv.width || th !== cv.height) { tx && tx.destroy(); tw = cv.width; th = cv.height; tx = dev.createTexture({ size: [tw, th], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING }); }
        return tx;
      },
    };
    window.__grab = async () => {
      const bpr = Math.ceil(tw * 4 / 256) * 256, b = dev.createBuffer({ size: bpr * th, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: tx }, { buffer: b, bytesPerRow: bpr }, [tw, th]); dev.queue.submit([e.finish()]);
      await b.mapAsync(GPUMapMode.READ); const src = new Uint8Array(b.getMappedRange()), img = new ImageData(tw, th), bgra = fmt.startsWith('bgra');
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) { const s = y * bpr + x * 4, d = (y * tw + x) * 4; img.data[d] = src[s + (bgra ? 2 : 0)]; img.data[d + 1] = src[s + 1]; img.data[d + 2] = src[s + (bgra ? 0 : 2)]; img.data[d + 3] = 255; }
      b.unmap(); b.destroy();
      let o = document.getElementById('__o'); if (!o) { o = document.createElement('canvas'); o.id = '__o'; o.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;'; document.querySelector('canvas').after(o); }
      o.width = tw; o.height = th; o.getContext('2d').putImageData(img, 0, 0); o.style.display = 'block';
    };
    window.__ungrab = () => { const o = document.getElementById('__o'); if (o) o.style.display = 'none'; };
    return ctx;
  };
})();
// test-only: frames run only when the harness asks (software rendering is far too slow for a live loop)
(() => {
  let q = [];
  window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  // pointer lock engaging asynchronously warps the mouse into whatever frame is current, which would
  // rotate the camera differently on every run: refuse it (the page's fallbacks handle the rejection)
  HTMLCanvasElement.prototype.requestPointerLock = function () { return Promise.reject(new Error('test: no pointer lock')); };
  // the clock starts at a fixed 1000 ms, so every run renders identical frames
  window.__step = async (n = 1, dtMs = 16.7) => {
    for (let i = 0; i < n; i++) { const t = (window.__t = (window.__t ?? 1000) + dtMs); const c = q; q = []; for (const f of c) f(t); }
  };
})();
