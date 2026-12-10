// Procedural meshes for the space theme (SA 9.2): asteroids reuse the pumice-stone approach (icosphere +
// fBm displacement + facet cuts) with a rock-planet look; the star-core casket is a faceted crystal.
// Every mesh reseeds rng with a 300+ stream number, never 1-99 (SA 8.3 rule).
import { hypot, cos, sin, min, max, pow, round, PI, TAU, clamp } from '../../core/math.js';
import { rr, rseed } from '../../core/rng.js';
import { fbm } from '../../core/noise.js';
import { Mesh, icosphere, qRand } from '../../core/geometry.js';
import { LV } from '../../core/quality.js';

// asteroid chunk: sd picks the stream, sub the tessellation (Low keeps one level less)
export function meshRock(sd, sub = 2, det = sub > 2) {
  if (LV > 1 && sub > 1) sub--;
  rseed(300 + sd);
  const pl = []; for (let i = 0; i < 4; i++) { const q = qRand(); pl.push([q[0], q[1], q[2], rr(0.82, 0.99)]); const l = hypot(q[0], q[1], q[2]) || 1; pl[i][0] /= l; pl[i][1] /= l; pl[i][2] /= l; }
  return icosphere(sub, (x, y, z) => {
    // heavier low-frequency lumps than the ocean pumice, plus a few crater dents
    let r = 1 + (fbm(x * 1.3 + sd * 0.7, y * 1.3, z * 1.3, 2) - 0.5) * 1.1 + (det ? (fbm(x * 3.6 + sd, y * 3.6, z * 3.6, 2) - 0.5) * 0.3 : 0);
    r -= 0.16 * pow(max(0, fbm(x * 2.2 + 31, y * 2.2, z * 2.2, 2) - 0.62) / 0.38, 1.5);
    let px = x * r, py = y * r * 0.86, pz = z * r;
    for (const p of pl) { const d = px * p[0] + py * p[1] + pz * p[2] - p[3]; if (d > 0) { px -= p[0] * d; py -= p[1] * d; pz -= p[2] * d; } }
    return [px, py, pz];
  }).build();
}

// the star-core casket: an elongated crystal (octahedron bands) sitting on a small base
export function meshCasket() {
  rseed(320);
  const m = new Mesh(), seg = 5;
  const prof = [[0.02, 0], [0.30, 0.045], [0.42, 0.14], [0.30, 0.30], [0.14, 0.46], [0.26, 0.60], [0.30, 0.66], [0.02, 0.80]];
  const rings = [];
  for (let k = 0; k < prof.length; k++) {
    const ring = [];
    for (let s = 0; s < seg; s++) {
      const a = s / seg * TAU, w = 1 + 0.16 * cos(seg * a + prof[k][1] * 9.1);
      ring.push(m.v(cos(a) * prof[k][0] * w, prof[k][1], sin(a) * prof[k][0] * w, clamp(prof[k][1] * 1.4, 0, 1)));
    }
    rings.push(ring);
  }
  for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) { const s2 = (s + 1) % seg; m.quad(rings[k][s], rings[k + 1][s], rings[k + 1][s2], rings[k][s2]); }
  // base plate
  const b = []; for (let s = 0; s < seg; s++) { const a = s / seg * TAU; b.push(m.v(cos(a) * 0.46, 0.012, sin(a) * 0.46, 0.1)); }
  for (let s = 0; s < seg; s++) m.quad(b[s], b[(s + 1) % seg], rings[1][(s + 1) % seg], rings[1][s]);
  return m.build();
}

// a protostar is drawn as a sprite, not a mesh; kept here for the day the theme wants a shell around it
export { meshRock as meshChunk };
