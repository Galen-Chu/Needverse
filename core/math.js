// Shared scalar helpers. The destructured Math members match the legacy concatenated build exactly;
// every numeric operation must keep its original operand order (gate 1 pixel fidelity).
export const { sin, cos, sqrt, min, max, abs, floor, PI, pow, atan2, hypot, exp, round } = Math;
export const TAU = PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const fract = (x) => x - floor(x);
