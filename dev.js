// Development tools: only in --dev builds (SA 11.3), never in a delivered gift.
//   F    fly the camera along the scripted path (FLY in params/layout.js), one minute through the whole world
//   B    the same flight as a benchmark: the resolution stays fixed, every frame is timed, the result at the end
//   F, B or 1-6 during a flight stop it
import { min, floor } from './core/math.js';
import { info } from './core/ui.js';
import { F, FLT, LAST, GPU, flyAt } from './core/camera.js';
import { setRenderHook, setDynT, isMenuOpen, renderNow, W, H, DW, setHud, resetHudTotals } from './core/render.js';

const LOGN = 1 << 16, logFrame = new Float32Array(LOGN), logGpu = new Float32Array(LOGN);
let flying = false, bench = false, last = 0, nFrame = 0, nGpu = 0;
const stop = () => { flying = bench = false; setDynT(0); };
const report = () => {
  const st = (a, n) => { const s = Array.from(a.subarray(0, n)).sort((x, y) => x - y); let sum = 0; for (const v of s) sum += v; return { n, avg: sum / n, p99: s[min(n - 1, floor(n * 0.99))], max: s[n - 1] }; };
  const fm = (o) => `avg ${o.avg.toFixed(2)}  p99 ${o.p99.toFixed(2)}  max ${o.max.toFixed(2)} ms`;
  const f = st(logFrame, nFrame);
  info.textContent = `Fly-through ${W}x${H}, ${f.n} frames\nframe  ${fm(f)}\nGPU    ${nGpu ? fm(st(logGpu, nGpu)) : 'timestamp-query unavailable'}`;
};
// the frame loop calls the hook instead of render() while flying: step in between and put the camera on the path
setRenderHook(() => {
  if (flying) {
    const dtr = F[LAST] - last; last = F[LAST];
    F[FLT] += min(dtr / 1000, 0.1); flyAt();
    if (bench) { if (nFrame < LOGN) logFrame[nFrame++] = dtr; if (F[GPU] > 0 && nGpu < LOGN) logGpu[nGpu++] = F[GPU]; }
    if (F[FLT] >= 60) { if (bench) report(); stop(); }
  }
  renderNow();
});
addEventListener('keydown', (e) => {
  if (isMenuOpen() || e.repeat) return;
  if (e.code === 'KeyF' || e.code === 'KeyB') {
    if (flying) stop();
    else {
      flying = true; bench = e.code === 'KeyB'; F[FLT] = 0; last = F[LAST]; nFrame = nGpu = 0;
      // a benchmark hides the stats line and holds the resolution: dynT at -Infinity keeps the frame loop from tuning it
      if (bench) { setHud(false); resetHudTotals(); setDynT(-Infinity); }
    }
  } else if (/Digit[1-9]/.test(e.code)) stop();
});
