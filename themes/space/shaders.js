// Space theme WGSL (SA 9): the ether medium constants come from the preset through scenePrologue (the same
// fog / absorption machinery as the ocean), plus the SGLOW ether self-glow term (docs/DECISIONS.md D-5).
// Everything positional comes from the shared layout buffers; only the look is defined here.
import { scenePrologue, W_FS } from '../../core/shaders.js';
import { LV, AA, register } from '../../core/quality.js';
// level 3 (phones): shaft steps halve again (SA 15.7), registered with the core quality registry
let SRAYS = LV > 1 ? 12 : 30;
register({ name: 'space-rays', apply: (lv) => { SRAYS = lv === 3 ? 6 : lv > 1 ? 12 : 30; } });

export const spaceShaders = (params, goff, o = {}) => {
  const { S_G, S_B } = scenePrologue(params, { low: LV > 1, shadow: 2048 });
  const glow = params.medium.glow ?? 0;
  const dpType = `texture_depth${AA > 1 ? '_multisampled' : ''}_2d`;

  // seedless helpers (patterns only — world identity lives in the layout's seeded field)
  const SP_FNS = /*wgsl*/`
const SGLOW = vec3f(${(glow * 0.34).toFixed(4)}, ${(glow * 0.24).toFixed(4)}, ${(glow * 0.72).toFixed(4)});
// billboard quad corners for a 6-vertex triangle list; written as selects because SwiftShader
// miscompiles dynamic indexing of module-scope const arrays (all corners collapse to 0 -> zero-area triangles)
fn cornerOf(k: u32) -> vec2f {
  var q = vec2f(-1., -1.);
  if (k == 1u || k == 2u || k == 4u) { q.x = 1.; }
  if (k == 2u || k == 4u || k == 5u) { q.y = 1.; }
  return q;
}
fn n31(p0: vec3f) -> f32 { var p = p0; var q = fract(p * .1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn n33(p0: vec3f) -> vec3f { var p = p0; var q = fract(p * vec3f(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
fn vn3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(mix(n31(i), n31(i + vec3f(1., 0., 0.)), u.x), mix(n31(i + vec3f(0., 1., 0.)), n31(i + vec3f(1., 1., 0.)), u.x), u.y),
             mix(mix(n31(i + vec3f(0., 0., 1.)), n31(i + vec3f(1., 0., 1.)), u.x), mix(n31(i + vec3f(0., 1., 1.)), n31(i + vec3f(1., 1., 1.)), u.x), u.y), u.z);
}
fn fbm3(p0: vec3f, n: i32) -> f32 { var p = p0; var s = 0.; var a = .5; for (var i = 0; i < n; i++) { s += a * vn3(p); p = p * 2.03 + vec3f(1.7, 9.2, 3.1); a *= .5; } return s; }
fn starCol(t: f32) -> vec3f {
  if (t < .25) { return vec3f(.62, .74, 1.); }
  if (t < .5) { return vec3f(.94, .96, 1.); }
  if (t < .75) { return vec3f(1., .88, .66); }
  return vec3f(1., .72, .78);
}
fn glowFade(p: vec3f, d: f32) -> f32 { return exp(-SIG.g * d) * ss(250., 160., d) * ss(.4, 1.5, d); }
`;
  // helpers that sample the theme textures (need the S_B bind group declarations)
  const SP_TEX = /*wgsl*/`
fn gasv(p: vec3f) -> vec4f { return textureSampleLevel(tV, sC, (p - vec3f(-192., -56., -192.)) / vec3f(384., 60., 384.), 0.); }
fn gmAt(p: vec3f) -> vec4f { return textureSampleLevel(tM, sC, p.xz / 384. + .5, 0.); }
fn zone(p: vec3f) -> f32 { return mix(g.sun.w, textureSampleLevel(tM, sC, p.xz / 384. + .5, 0.).b, .2); }
fn sfog(c: vec3f, wp: vec3f, z: f32) -> vec3f {
  let v = wp - g.cam.xyz; let d = length(v); let rd = v / d;
  return c * exp(-sg(z) * d) * ss(230., 185., d) + fogIn(g.cam.xyz, rd, d, z, g.sun.xyz) * (.45 + .55 * gasv(g.cam.xyz + rd * min(d, 150.)).g);
}
`;
  const SBT = S_B + SP_FNS + SP_TEX;
  const UT_DECL = /*wgsl*/`
struct UT { bh: vec4f, bhd: vec4f, wh: vec4f, cask: vec4f, jet: vec4f };
@group(1) @binding(0) var<uniform> uT: UT;
`;

  // ---------------------------------------------------------------- backdrop: far stars, milky haze, the main star, ether far colour
  const S_BACK = S_G + SP_FNS + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
struct VO { @builtin(position) cp: vec4f, @location(0) dir: vec3f };
@vertex fn vsB(@builtin(vertex_index) i: u32) -> VO {
  var o: VO;
  let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 2. - 1.;
  o.dir = g.fwd.xyz + g.right.xyz * (p.x * g.right.w) + g.up.xyz * (p.y * g.up.w);
  o.cp = vec4f(p, 1e-7, 1.);
  return o;
}
@fragment fn fsB(i: VO) -> @location(0) vec4f {
  let rd = normalize(i.dir);
  var c = vec3f(0.);
  for (var k = 0; k < 2; k++) {           // two layers of hashed far stars
    let gp = rd * (160. + f32(k) * 230.);
    let cell = floor(gp);
    let h = n31(cell + f32(k) * 17.);
    if (h > .88) {
      let c0 = cell + .5 + (n33(cell + 3.) - .5) * .7;
      let e = length(gp - c0);
      c += starCol(n31(cell + 5.)) * exp(-e * e * 110.) * pow((h - .88) * 8.33, 2.2) * 1.2;
    }
  }
  c += vec3f(.014, .011, .026) * fbm3(rd * 2.6, 4);            // faint milky haze
  // the main star: brilliant disc, halo and screen-aligned diffraction spikes, along the sun direction
  let ang = acos(clamp(dot(rd, g.sun.xyz), -1., 1.));
  let core = exp(-ang * ang * 2.4e4) * 260.;
  let halo = exp(-ang * 26.) * 5. + exp(-ang * 7.) * .32 + exp(-ang * 2.2) * .022;
  let ru = vec2(dot(rd, g.right.xyz), dot(rd, g.up.xyz));
  let sp = (exp(-abs(ru.x) * 700.) + exp(-abs(ru.y) * 700.)) * exp(-ang * 6.) * 1.4;
  c += vec3f(1., .88, .70) * (core + halo) + vec3f(1., .9, .75) * sp;
  // the ether far colour: stars sit behind the whole nebula box (the raymarch already veils them where
  // the gas is dense), so they only cross a thin slab of ether — 30 m, which reddens them slightly
  let z = g.sun.w;
  let f = fogIn(g.cam.xyz, rd, 240., z, g.sun.xyz);
  c = c * exp(-sg(z) * 30.) + f * (.30 + .30 * fbm3(rd * 5. + 7., 3)) + SGLOW;
  return fin(c);
}
`;

  // ---------------------------------------------------------------- the nebula bodies: ray march of the shared density field
  const S_NEB = W_FS + SBT + /*wgsl*/`
override NEBSTEP: i32 = 52;
struct FO { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fsN(@builtin(position) fc: vec4f) -> FO {
  let uv = fc.xy * g.res.zw;
  let nd = vec2f(uv.x * 2. - 1., 1. - uv.y * 2.);
  let rd = normalize(g.fwd.xyz + g.right.xyz * (nd.x * g.right.w) + g.up.xyz * (nd.y * g.up.w));
  let ro = g.cam.xyz;
  let b0 = vec3f(-192., -56., -192.);
  let b1 = vec3f(192., 4., 192.);
  let inv = select(vec3f(1e9), 1. / rd, abs(rd) > vec3f(1e-6));
  let tA = (select(b0, b1, rd > vec3f(0.)) - ro) * inv;
  let tB = (select(b1, b0, rd > vec3f(0.)) - ro) * inv;
  var t0 = max(max(tA.x, tA.y), tA.z);
  var t1 = min(min(tB.x, tB.y), tB.z);
  t0 = max(t0, 0.); t1 = min(t1, 340.);
  var o: FO;
  o.z = 0.;
  if (t1 <= t0) { o.c = vec4f(0., 0., 0., 1.); return o; }
  let dt = (t1 - t0) / f32(NEBSTEP);
  let j = ign(fc.xy);
  var T = vec3f(1.);
  var col = vec3f(0.);
  var op = 0.;
  var tHit = -1.;
  for (var n = 0; n < NEBSTEP; n++) {
    let t = t0 + (f32(n) + j) * dt;
    let p = ro + rd * t;
    let v = gasv(p);
    let d = v.r; let wd = v.b; let lit = v.g;
    let gm = gmAt(p);
    // emission colour: deep indigo base, rose in the magenta regions, violet-blue in the purple zone
    var ec = mix(vec3f(.10, .07, .30), vec3f(.64, .17, .36), gm.r * .85);
    ec = mix(ec, vec3f(.17, .36, .70), gm.b * .55);
    let knot = ss(.86, 1., d) * (0.3 + 0.7 * vn3(p * 1.9));      // star-forming knots deep inside
    ec += vec3f(1., .52, .30) * knot * 1.8;
    let em = (.16 + 1.9 * d * d) * (.18 + .82 * lit);
    let sig = vec3f(KD.r, KD.g, KD.b * .55) * (1. + 3.6 * d * d + .9 * wd);  // blue survives the ether better
    let a = 1. - exp(-sig * dt);
    col += T * ec * em * a;
    col += T * SGLOW * (.2 + wd) * a * .95;
    T *= exp(-sig * dt);
    op += (1. - op) * clamp(1. - (T.r + T.g + T.b) / 3., 0., 1.);
    if (tHit < 0. && op > .55) { tHit = t; }
    if (op > .995) { break; }
  }
  if (tHit > 0.) { o.z = g.fwd.w / tHit; }
  o.c = vec4f(min(col, vec3f(40.)), (T.r + T.g + T.b) / 3.);
  return o;
}
`;

  // ---------------------------------------------------------------- ether shafts: light of the main star through the gas (half res)
  const S_RAYS = W_FS + S_G + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sC: sampler;
@group(0) @binding(2) var tDp: ${dpType};
@group(0) @binding(3) var tV: texture_3d<f32>;
override RAYS: i32 = ${SRAYS};
@fragment fn fsR(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let dp = textureLoad(tDp, vec2i(fc.xy) * 2, 0);
  let uv = fc.xy * 2. * g.res.zw;
  let nd = vec2f(uv.x * 2. - 1., 1. - uv.y * 2.);
  let rv = g.fwd.xyz + g.right.xyz * (nd.x * g.right.w) + g.up.xyz * (nd.y * g.up.w);
  let rl = length(rv); let rd = rv / rl;
  let zl = g.fwd.w / max(dp, 1e-6);
  let tm = min(zl * rl, 130.);
  let ro = g.cam.xyz; let sx = g.sun.xyz; let k = kd(g.sun.w); let sgz = sg(g.sun.w);
  let dt = tm / f32(RAYS);
  let j = ign(fc.xy);
  var acc = vec3f(0.);
  for (var n = 0; n < RAYS; n++) {
    let t = (f32(n) + j) * dt;
    let p = ro + rd * t;
    let w = (p - vec3f(-192., -56., -192.)) / vec3f(384., 60., 384.);
    let v = textureSampleLevel(tV, sC, w, 0.);
    let q1 = textureSampleLevel(tV, sC, (p + sx * 7. - vec3f(-192., -56., -192.)) / vec3f(384., 60., 384.), 0.);
    let q2 = textureSampleLevel(tV, sC, (p + sx * 21. - vec3f(-192., -56., -192.)) / vec3f(384., 60., 384.), 0.);
    let vis = (1. - v.r * .8) * (1. - q1.r * .8) * (1. - q2.r * .8);
    let mist = sat(1. - (v.b - .35) * 2.2);
    acc += exp(-sgz * t + k * (p.y / sx.y)) * (vis * (.010 + mist * .05));
  }
  let mu = max(dot(rd, sx), 0.);
  let ph = .2 + 2.0 * mu * mu * mu;
  let wc = mix(vec3f(.36, .46, .80), vec3f(.52, .64, .96), g.sun.w);   // cool starlight shafts
  return vec4f(min(acc * dt * sgz * wc * SUNC * ph * g.mis.y * .35, vec3f(20.)), zl);
}
`;

  // ---------------------------------------------------------------- solids: asteroids and the star-core casket
  const S_SOLID = SBT + UT_DECL + /*wgsl*/`
struct VI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) b: vec4f, @location(4) c: vec4f };
struct VO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) op: vec3f,
  @location(3) @interpolate(flat) m: vec4f, @location(4) ao: f32 };
@vertex fn vs(i: VI) -> VO {
  var o: VO;
  var w = i.a.xyz + qrot(i.b, i.p * i.a.w);
  w.y += sin(g.cam.w * .3 + i.c.y * 40.) * i.c.w;
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.n = qrot(i.b, i.n.xyz); o.op = i.p * i.a.w + i.c.y * 37.;
  o.m = i.c; o.ao = i.n.w;
  return o;
}
fn sunEs(y: f32, z: f32) -> vec3f { return SUNC * exp(kd(z) * (min(y, 0.) / g.sun.y)) * (.5 + .5 * sat(-y / 30.)); }
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let mat = i32(i.m.x + .5); let sd = i.m.y;
  let n = normalize(i.n) * select(-1., 1., ff);
  let V = normalize(g.cam.xyz - i.wp); let L = g.sun.xyz;
  let z = zone(i.wp);
  let v1 = gasv(i.wp + n * 1.5);
  var c = vec3f(0.);
  if (mat < 11) {
    // asteroid rock: craters and dust from object-space noise
    let h1 = fbm3(i.op * 1.1, 4); let h2 = fbm3(i.op * 3.7 + 5., 3); let h3 = fbm3(i.op * .23 + 9., 3);
    var alb = mix(vec3f(.13, .14, .19), vec3f(.26, .27, .35), h1) * (.55 + .6 * h2);
    alb = mix(alb, vec3f(.23, .25, .36), ss(.62, .8, h3) * .6);
    alb *= .8 + .4 * sat(i.ao);
    alb *= 1. - ss(.55, .75, fbm3(i.op * 5.3 + 13., 2)) * .45;
    let E = sunEs(i.wp.y, z) * (.25 + .75 * v1.g);
    let am = mix(vec3f(.12, .12, .30), vec3f(.34, .30, .60), v1.g) * (0.6 + 0.4 * (n.y * .5 + .5)) + SGLOW * 1.6;
    c = alb * (E * sat(dot(n, L)) * 1.8 + am * 5.0 + vec3f(.30, .42, .88) * (n.y * .5 + .5) * .5);
    let H = normalize(V + L);
    c += E * pow(sat(dot(n, H)), 30.) * .14;
    // nebula rim light: silhouettes get a violet edge so they read as intentional
    c += mix(vec3f(.28, .18, .52), vec3f(.58, .40, .92), v1.g) * pow(1. - sat(dot(n, V)), 2.4) * .5;
  } else {
    // star-core casket: dark crystal while locked, lit from within once the letters are found
    let st = clamp(uT.cask.x, 0., 2.);
    let pulse = .5 + .5 * sin(g.cam.w * (1.1 + uT.cask.y) + sd * 40.);
    let fr = pow(1. - sat(dot(n, V)), 2.2);
    let alb = vec3f(.09, .07, .20);
    let core = vec3f(.75, .85, 1.) * (.05 + st * (.35 + .45 * pulse) + ss(.9, 2., st));
    let rim = vec3f(.62, .48, 1.) * fr * (.25 + st * 1.1);
    let E = sunEs(i.wp.y, z);
    c = alb * (E * sat(dot(n, L)) * .8 + vec3f(.05, .05, .12) * 2.) + (core * (.25 + fr) + rim) * 1.6;
  }
  return fin(sfog(c, i.wp, z));
}
`;

  // ---------------------------------------------------------------- nebula filaments (the kelp columns, redrawn as glowing threads)
  const S_FIL = SBT + /*wgsl*/`
override ROWS: f32 = 5.;
override FAR: f32 = 150.;
struct FI { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct FO { @builtin(position) cp: vec4f, @location(0) wp: vec3f, @location(1) uv: vec2f,
  @location(2) @interpolate(flat) col: vec3f, @location(3) @interpolate(flat) sd: vec2f };
fn fpal(ty: f32, s1: f32, s2: f32) -> vec3f {
  if (ty < 1.5) { return mix(vec3f(.42, .26, 1.), vec3f(.66, .36, 1.), s1); }
  if (ty < 2.5) { return mix(vec3f(.30, .44, 1.), vec3f(.44, .80, 1.), s1); }
  if (ty < 3.5) { return mix(vec3f(.90, .40, .90), vec3f(1., .62, .50), s2); }
  if (ty < 4.5) { return mix(vec3f(1., .72, .38), vec3f(1., .86, .55), s1); }
  if (ty < 5.5) { return mix(vec3f(.98, .50, .80), vec3f(.80, .50, 1.), s1); }
  if (ty < 6.5) { return mix(vec3f(.30, .85, .95), vec3f(.55, .75, 1.), s2); }
  return mix(vec3f(.55, .60, 1.), vec3f(.80, .55, 1.), s1);
}
@vertex fn vs(@builtin(vertex_index) vi: u32, i: FI) -> FO {
  var o: FO;
  let u = f32(vi & 1u) * 2. - 1.; let v = sin(f32(vi >> 1u) / (ROWS - 1.) * 1.5708);
  let ty = i.c.x * 255.; let s1 = i.c.y; let s2 = i.c.z; let bend = i.c.w;
  let t = g.cam.w;
  let len = i.a.w;
  let cy = cos(i.b.x); let sy = sin(i.b.x); let ct = cos(i.b.y); let st = sin(i.b.y);
  let d = vec3f(st * cy, ct, st * sy); let pe = vec3f(ct * cy, -st, ct * sy); let sd = vec3f(-sy, 0., cy);
  // the same gentle curl the kelp uses, drifting slowly in the ether
  let kq = (bend - .3) * 1.7 + sin(t * (.4 + s1 * .5) + s2 * 40. + i.b.w * .25) * .10;
  let ka = select(kq, .06, abs(kq) < .06);
  let sK = sin(ka * v); let cK = cos(ka * v);
  let drift = .05 * vec3f(sin(t * .21 + s1 * 30.), 0., cos(t * .17 + s2 * 25.)) * v;
  let p = i.a.xyz + drift + len * (d * (sK / ka) + pe * ((1. - cK) / ka));
  let fw = clamp(i.b.z * .34, .014, .075) * (1.5 - .9 * v);
  let w = p + sd * (u * fw);
  o.cp = g.vp * vec4f(w, 1.); o.wp = w; o.uv = vec2f(u, v);
  o.col = fpal(ty, s1, s2); o.sd = vec2f(s1, s2);
  return o;
}
@fragment fn fs(i: FO) -> @location(0) vec4f {
  let t = g.cam.w;
  let d = length(i.wp - g.cam.xyz);
  let node = pow(.5 + .5 * sin(i.uv.y * 21. + i.sd.x * 40. + t * 1.3), 4.);  // light nodes travelling along
  let shape = pow(max(sin(3.14159 * i.uv.y), 0.), .6);
  let far = FAR * g.mis.z;
  let v = mix(1., ss(far, far * .8, d), .85);
  let lit = .35 + .9 * gasv(i.wp).g;
  let c = i.col * (.30 + 1.2 * node) * shape * lit * v * 1.35 * glowFade(i.wp, d) * .35;
  return vec4f(min(c, vec3f(3.5)), 0.);
}
`;

  // ---------------------------------------------------------------- star sprites: surface stars (small cover, pebbles) and glints
  // 36-byte leaf-format instances: a = pos + size, b = seed, colour mix, brightness, spare.
  // (the old "entry must be named 'vs' / stride-32 drops pipelines" theories were disproved —
  // the sprite deaths were depthWrite:false poisoning, K-6; 'vs' is just the shared name)
  const S_SPR = SBT + /*wgsl*/`
struct SI { @location(0) a: vec4f, @location(1) b: vec4f };
struct SO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f,
  @location(2) @interpolate(flat) col: vec3f, @location(3) @interpolate(flat) pr: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, i: SI) -> SO {
  var o: SO;
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2. - 1.;
  let t = g.cam.w;
  let tw = .72 + .28 * sin(t * (.8 + fract(i.b.x) * 2.2) + i.b.x * 90.);
  let d = length(i.a.xyz - g.cam.xyz);
  let sz = min(max(i.a.w, d * .0016), d * .013);   // perspective cap: big constellation dots shrink when close
  let w = i.a.xyz + (g.right.xyz * q.x + g.up.xyz * q.y) * sz;
  o.cp = g.vp * vec4f(w, 1.); o.uv = q; o.wp = i.a.xyz;
  o.col = starCol(i.b.y) * tw;
  o.pr = i.b.z;
  return o;
}
@fragment fn fsP(i: SO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  let d = length(i.wp - g.cam.xyz);
  let star = i.pr >= 1.;   // constellation letter dots (br exactly 1): shine through the gas, not lit by it
  let lit = select(.30 + 1.1 * gasv(i.wp).g, 1.35, star);
  let c = i.col * lit * i.pr * exp(-r * 5.5) * select(glowFade(i.wp, d), 1., star) * 5.;
  return vec4f(min(c, vec3f(3.)), 0.);
}
`;

  // clusters: one prop entry becomes a puff plus K hashed member stars
  const S_CLUS = SBT + /*wgsl*/`
override K: i32 = 6;
override MIX: f32 = 0.7;
struct CI { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct CO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f,
  @location(2) @interpolate(flat) col: vec3f, @location(3) @interpolate(flat) pr: f32 };
@vertex fn vsC(@builtin(vertex_index) vi: u32, i: CI) -> CO {
  var o: CO;
  let q = cornerOf(vi % 6u);
  let sub = i32(vi / 6u);
  let t = g.cam.w;
  let sd = i.c.y;
  var p = i.a.xyz; var sz = i.a.w;
  var bright = .5; var temp = fract(sd * 7.31);
  if (sub > 0) {
    let h = n33(vec3f(sd * 91.7, f32(sub), 3.7));
    let glob = n31(vec3f(sd * 13.1, 5., 5.)) > MIX;        // tight and warm, or loose and blue
    let rad = i.a.w * select(.55, 1.6, glob);
    p += (h - .5) * rad * 2.;
    sz = i.a.w * (.10 + .10 * n31(vec3f(sd, f32(sub), 9.)));
    bright = .9; temp = fract(sd * 5.73 + f32(sub) * .618);
  } else {
    sz = i.a.w * select(2.9, 2.0, n31(vec3f(sd, 1., 1.)) > .5);  // the soft puff
    bright = .16;
  }
  let tw = .72 + .28 * sin(t * (1. + fract(sd) * 2.) + sd * 90. + f32(sub));
  let d = length(p - g.cam.xyz);
  let s = max(sz, d * .0014);
  let w = p + (g.right.xyz * q.x + g.up.xyz * q.y) * s;
  o.cp = g.vp * vec4f(w, 1.); o.uv = q; o.wp = p;
  o.col = starCol(temp) * tw;
  o.pr = bright;
  return o;
}
@fragment fn fsC(i: CO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  let d = length(i.wp - g.cam.xyz);
  let lit = .30 + 1.1 * gasv(i.wp).g;
  let c = i.col * lit * i.pr * exp(-r * 5.) * glowFade(i.wp, d) * .2;
  return vec4f(min(c, vec3f(3.)), 0.);
}
`;

  // ---------------------------------------------------------------- comets: fish schools and big comets, tails pointing away from the star
  const S_COMET = SBT + /*wgsl*/`
struct CI { @location(0) a: vec4f, @location(1) b: vec4f };
struct CO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f,
  @location(2) @interpolate(flat) sd: f32, @location(3) @interpolate(flat) pr: f32 };
@vertex fn vsCo(@builtin(vertex_index) vi: u32, i: CI) -> CO {
  let h = vec3f(hs(i.b.x), hs(i.b.x + .37), hs(i.b.x + .71));
  let t = g.cam.w; let R = i.a.w;
  let ta = t * i.b.y + i.b.w * 6.3 + (h.x - .5) * (26. / R);
  let P = i.a.xyz + vec3f(R * cos(ta), 2.2 * sin(3. * ta + i.b.w * 17.), R * .6 * sin(ta));
  let sz = .30 * i.b.z * (.75 + .5 * h.z);
  let tl = sz * 30.;
  let away = -g.sun.xyz;
  let toC = normalize(P - g.cam.xyz);
  let c = cornerOf(vi % 6u);
  var wp: vec3f; var uv: vec2f; var kind = 0.;
  if (vi < 6u) {
    wp = P + (g.right.xyz * c.x + g.up.xyz * c.y) * max(sz, length(P - g.cam.xyz) * .002);
    uv = c; kind = 1.;
  } else {
    let k = c.y * .5 + .5;
    let side = normalize(cross(away, toC) + vec3f(1e-4));
    let wdt = sz * (1.7 - k * 1.2);
    wp = P + away * k * tl + side * (c.x * wdt);
    uv = vec2f(c.x, k);
  }
  var o: CO;
  o.cp = g.vp * vec4f(wp, 1.); o.uv = uv; o.wp = wp;
  o.sd = i.b.x; o.pr = kind;
  return o;
}
@vertex fn vsCoB(@builtin(vertex_index) vi: u32, i: CI) -> CO {
  let t = g.cam.w; let R = i.a.w; let sz = i.b.z;
  let ta = t * i.b.y + i.b.x;
  let P = i.a.xyz + vec3f(R * cos(ta), 2.5 * sin(2. * ta + i.b.w), R * .75 * sin(ta));
  let tl = sz * 9.;
  let away = -g.sun.xyz;
  let toC = normalize(P - g.cam.xyz);
  let c = cornerOf(vi % 6u);
  var wp: vec3f; var uv: vec2f; var kind = 0.;
  if (vi < 6u) {
    wp = P + (g.right.xyz * c.x + g.up.xyz * c.y) * max(sz * .9, length(P - g.cam.xyz) * .003);
    uv = c; kind = 1.;
  } else {
    let k = c.y * .5 + .5;
    let side = normalize(cross(away, toC) + vec3f(1e-4));
    let wdt = sz * (1.4 - k);
    wp = P + away * k * tl + side * (c.x * wdt);
    uv = vec2f(c.x, k);
  }
  var o: CO;
  o.cp = g.vp * vec4f(wp, 1.); o.uv = uv; o.wp = wp;
  o.sd = i.b.w; o.pr = kind;
  return o;
}
@fragment fn fsCo(i: CO) -> @location(0) vec4f {
  let d = length(i.wp - g.cam.xyz);
  let t = g.cam.w;
  var c = vec3f(0.);
  if (i.pr > .5) {
    let r = dot(i.uv, i.uv);
    let core = exp(-r * 9.) * 3.2;
    c = mix(vec3f(.85, .95, 1.), vec3f(1., .82, .60), fract(i.sd * 3.7) * .5) * core;
  } else {
    let streak = .6 + .4 * sin(i.uv.y * 26. + i.sd * 60. - t * 7.);
    c = vec3f(.55, .72, 1.) * pow(1. - i.uv.y, 1.8) * streak * .55;
  }
  return vec4f(min(c * glowFade(i.wp, d) * 2.5, vec3f(4.)), 0.);
}
`;

  // ---------------------------------------------------------------- birthday meteors: procedural streaks, day 0 only
  const S_MET = SBT + /*wgsl*/`
struct MO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f };
@vertex fn vsM(@builtin(vertex_index) vi: u32) -> MO {
  let id = f32(vi / 6u);
  let h = n33(vec3f(id, 7., 3.));
  let T = 3.5 + 5. * n31(vec3f(id, 1., 9.));
  let ph = fract(g.cam.w / T + n31(vec3f(id, 4., 2.)));
  let dir = normalize(vec3f((h.x - .5) * 1.7, -(.5 + .6 * h.y), (h.z - .5) * 1.7));
  let P0 = g.cam.xyz + g.fwd.xyz * 46. + g.right.xyz * ((n31(vec3f(id, 2., 5.)) - .5) * 64.) + g.up.xyz * ((n31(vec3f(id, 3., 6.)) - .5) * 34. + 10.);
  let P = P0 + dir * ph * 62.;
  let L = 7. + 9. * n31(vec3f(id, 8., 8.));
  let q = cornerOf(vi % 6u);
  let side = normalize(cross(dir, normalize(P - g.cam.xyz)) + vec3f(1e-4));
  let w = P + dir * (q.y * .5 + .5) * L + side * q.x * .16;
  var o: MO;
  o.cp = g.vp * vec4f(w, 1.); o.uv = vec2f(q.x, q.y * .5 + .5); o.wp = w;
  return o;
}
@fragment fn fsM(i: MO) -> @location(0) vec4f {
  let fade = sin(3.14159 * i.uv.y) * exp(-abs(i.uv.x) * 5.);
  return vec4f(min(vec3f(.9, .96, 1.) * fade * 1.3, vec3f(3.)), 0.);
}
`;

  // ---------------------------------------------------------------- the black hole: ray-traced accretion disc + horizon on a camera quad
  const S_BH = SBT + UT_DECL + /*wgsl*/`
struct BO { @builtin(position) cp: vec4f, @location(0) wp: vec3f };
@vertex fn vsBH(@builtin(vertex_index) vi: u32) -> BO {
  let q = cornerOf(vi);
  let C = uT.bh.xyz; let s = uT.bh.w * 9.;
  let toC = normalize(C - g.cam.xyz);
  let w = C - toC * s + (g.right.xyz * q.x + g.up.xyz * q.y) * s * 2.2;
  var o: BO; o.cp = g.vp * vec4f(w, 1.); o.wp = w;
  return o;
}
@fragment fn fsBH(i: BO) -> @location(0) vec4f {
  let ro = g.cam.xyz; let rd = normalize(i.wp - ro);
  let C = uT.bh.xyz; let rs = uT.bh.w;
  let oc = C - ro;
  let b = length(cross(rd, oc));                       // the ray's closest approach to the centre
  if (b < rs) { return vec4f(vec3f(0.), 1.); }         // the horizon: perfectly black
  let n = normalize(vec3f(.22, 1., .31));              // disc normal
  let dn = dot(rd, n);
  var col = vec3f(0.); var a = 0.;
  if (abs(dn) > 1e-4) {
    let t = dot(oc, n) / dn;
    if (t > 0.) {
      let hp = ro + rd * t;
      let v = hp - C;
      let r = length(v);
      let q = r / rs;
      if (q > 1.55 && q < 7.) {
        let u1 = normalize(cross(n, vec3f(1., 0., 0.)));
        let u2 = normalize(cross(n, u1));
        let ang = atan2(dot(v, u2), dot(v, u1));
        let band = vn3(vec3f(q * 3.1, 0., 2.7)) * .6 + vn3(vec3f(q * 9.7, 4., 1.)) * .4;
        let spin = .7 + .3 * sin(ang * 7. + g.cam.w * 1.4 - q * 5.);
        let hot = pow(1.55 / q, 2.2);
        let side = dot(normalize(cross(n, v)), rd);
        let dop = mix(.45, 1.9, sat(side * .5 + .5));  // the approaching side beams brighter
        col = uT.bhd.rgb * (0.30 + 1.3 * hot) * (.25 + .75 * band) * spin * dop * 1.1;
        a = ss(7., 6.2, q) * ss(1.55, 1.9, q);
      }
    }
  }
  let ring = exp(-pow((b - rs * 1.5) / (rs * .16), 2.));  // photon ring
  col += vec3f(1., .84, .62) * ring * 1.7;
  a = max(a, clamp(ring * .9, 0., 1.));
  if (a < .01) { discard; }
  return vec4f(col, a);
}
`;

  // ---------------------------------------------------------------- the white hole: bright core, two jets, sparks flowing out
  const S_WH = SBT + UT_DECL + /*wgsl*/`
struct WO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f,
  @location(2) @interpolate(flat) pr: vec3f };
@vertex fn vsWH(@builtin(vertex_index) vi: u32) -> WO {
  let t = g.cam.w;
  let C = uT.wh.xyz; let JL = uT.wh.w;
  let ax = normalize(uT.jet.xyz);
  let q = cornerOf(vi % 6u);
  var p = C; var kind = 0.; var v = 0.; var sz = 0.;
  if (vi < 6u) {                                        // the core glow
    let d = length(C - g.cam.xyz);
    let s = max(2.6, d * .004);
    p = C + (g.right.xyz * q.x + g.up.xyz * q.y) * s;
    kind = 1.;
  } else if (vi < 18u) {                                // the two jets
    let j = f32(vi / 6u - 1u);
    let dir = ax * select(-1., 1., j > .5);
    let toC = normalize(C - g.cam.xyz);
    let side = normalize(cross(dir, toC) + vec3f(1e-4));
    let k = q.y * .5 + .5;
    let wdt = mix(.55, 1.7, k) * (1. - k * .55) * (1. + .25 * sin(t * 2. + k * 9. + j * 3.));
    p = C + dir * k * JL + side * q.x * wdt;
    kind = 2.; v = k;
  } else {                                              // sparks flowing out along the jets
    let id = f32(vi / 6u - 3u);
    let j = n31(vec3f(id, 2., 2.)) > .5;
    let dir = ax * select(-1., 1., j);
    let sp = .5 + n31(vec3f(id, 3., 3.));
    let k = fract(t * sp * .14 + n31(vec3f(id, 4., 4.)));
    let h = n33(vec3f(id, 5., 5.)) - .5;
    let side = normalize(cross(dir, vec3f(.31, .1, .95)) + vec3f(1e-4));
    let up2 = cross(dir, side);
    let rad = mix(.3, 2.6, k) * (0.3 + abs(h.x));
    p = C + dir * k * JL * 1.15 + (side * h.y + up2 * h.z) * rad;
    sz = .16 + .1 * n31(vec3f(id, 6., 6.));
    kind = 3.;
  }
  var o: WO;
  if (kind == 3.) {                                     // sparks: a small camera-facing quad around the centre
    let d = length(p - g.cam.xyz);
    let s = max(sz, d * .0016);
    o.cp = g.vp * vec4f(p + (g.right.xyz * q.x + g.up.xyz * q.y) * s, 1.);
    o.uv = q;
  } else {
    o.cp = g.vp * vec4f(p, 1.);
    o.uv = select(vec2f(q.x, v), q, kind == 1.);
  }
  o.wp = p;
  o.pr = vec3f(kind, sz, sz);
  return o;
}
@fragment fn fsWH(i: WO) -> @location(0) vec4f {
  let t = g.cam.w;
  let d = length(i.wp - g.cam.xyz);
  var c = vec3f(0.);
  let col = vec3f(.75, .95, 1.);
  if (i.pr.x < 1.5) {
    let r = length(i.uv);
    let core = exp(-r * r * 16.) * 5.5;
    let halo = exp(-r * 2.2) * .9;
    let sp = (exp(-abs(i.uv.x) * 60.) + exp(-abs(i.uv.y) * 60.)) * exp(-r * 4.) * 1.2;
    c = col * (core + halo) + vec3f(.9, .97, 1.) * sp;
  } else if (i.pr.x < 2.5) {
    let k = i.uv.y;
    let flow = .5 + .5 * sin(k * 14. - t * 3.5);
    c = col * pow(1. - k, 1.5) * (.30 + .55 * flow) * 1.5;
  } else {
    let r = dot(i.uv, i.uv);
    c = mix(vec3f(.8, .95, 1.), vec3f(1., .8, .9), fract(i.pr.y * 7.)) * exp(-r * 6.) * 2.2;
  }
  return vec4f(min(c * glowFade(i.wp, d) * 2.2, vec3f(7.)), 0.);
}
`;

  // ---------------------------------------------------------------- protostars (the gift plant) and ether orbs (bubbles)
  const S_PLNT = SBT + /*wgsl*/`
struct SI { @location(0) a: vec4f, @location(1) b: vec4f };
struct SO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f,
  @location(2) @interpolate(flat) pr: vec3f };
@vertex fn vsPl(@builtin(vertex_index) vi: u32, i: SI) -> SO {
  var o: SO;
  let q = cornerOf(vi % 6u);
  let t = g.cam.w;
  let grow = clamp(i.b.y, 0., 1.);
  let d = length(i.a.xyz - g.cam.xyz);
  let s = max(i.a.w * 2.6, d * .0035);
  let p = i.a.xyz + (g.right.xyz * q.x + g.up.xyz * q.y) * s;
  o.cp = g.vp * vec4f(p, 1.); o.uv = q; o.wp = i.a.xyz;
  o.pr = vec3f(i.b.x, grow, .8 + .2 * sin(t * 1.7 + i.b.x * 60.));
  return o;
}
@fragment fn fsPl(i: SO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  let d = length(i.wp - g.cam.xyz);
  // a young protostar: dull smouldering red, brightening to white-gold as it grows
  let col = mix(vec3f(.9, .22, .08), vec3f(1., .93, .78), i.pr.y);
  let core = exp(-r * r * 22.) * (1.5 + 8. * i.pr.y * i.pr.y);
  let halo = exp(-r * 3.) * (.22 + .5 * i.pr.y);
  let flick = .9 + .1 * sin(g.cam.w * 9. + i.pr.x * 80.);
  let c = col * (core + halo) * flick;
  return vec4f(min(c * glowFade(i.wp, d) * 2.5, vec3f(6.)), 0.);
}
`;
  const S_ORB = SBT + /*wgsl*/`
struct SI { @location(0) a: vec4f, @location(1) b: vec4f };
struct SO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f };
@vertex fn vsO(@builtin(vertex_index) vi: u32, i: SI) -> SO {
  var o: SO;
  let q = cornerOf(vi % 6u);
  let t = g.cam.w;
  let life = fract(t * i.b.y / max(i.b.z, .1) + i.b.x);
  var p = i.a.xyz + vec3f(sin(t * .4 + i.b.x * 50.) * .3, 0., cos(t * .33 + i.b.x * 33.) * .3);
  p.y += life * i.b.z * .55;
  let sz = i.a.w * (.5 + .5 * life) * ss(0., .06, life);
  let w = p + (g.right.xyz * q.x + g.up.xyz * q.y) * max(sz, length(p - g.cam.xyz) * .0012);
  o.cp = g.vp * vec4f(w, 1.); o.uv = q; o.wp = p;
  return o;
}
@fragment fn fsO(i: SO) -> @location(0) vec4f {
  let r = length(i.uv);
  let d = length(i.wp - g.cam.xyz);
  let rim = ss(.3, .95, r) * (1. - ss(.95, 1., r));
  let c = mix(vec3f(.20, .16, .50), vec3f(.45, .62, 1.), fract(r * 2. + i.wp.y * .1)) * (.12 + rim * .8) * (.4 + 1.2 * gasv(i.wp).g);
  return vec4f(min(c * glowFade(i.wp, d) * 2., vec3f(3.)), 0.);
}
`;

  // ---------------------------------------------------------------- star dust (drifting particles, camera-wrapped)
  const S_DUST = SBT + /*wgsl*/`
struct SI { @location(0) a: vec4f };
struct SO { @builtin(position) cp: vec4f, @location(0) uv: vec2f, @location(1) wp: vec3f, @location(2) @interpolate(flat) pr: vec2f };
@vertex fn vsD(@builtin(vertex_index) vi: u32, i: SI) -> SO {
  var o: SO;
  let q = cornerOf(vi % 6u);
  let t = g.cam.w;
  let B = 52.;
  var p = i.a.xyz * B + vec3f(t * .16, t * .04, t * .10) + .4 * vec3f(sin(t * .23 + i.a.x * 60.), sin(t * .19 + i.a.y * 50.), cos(t * .21 + i.a.z * 70.));
  p = g.cam.xyz + (fract((p - g.cam.xyz) / B + .5) - .5) * B;
  let d = length(p - g.cam.xyz);
  let sz = .010 + .03 * i.a.w * i.a.w;
  let w = p + (g.right.xyz * q.x + g.up.xyz * q.y) * max(sz, d * .0011);
  o.cp = g.vp * vec4f(w, 1.); o.uv = q; o.wp = p;
  o.pr = vec2f(i.a.w, .55 + .45 * sin(t * (1. + i.a.w * 2.5) + i.a.x * 100.));
  return o;
}
@fragment fn fsD(i: SO) -> @location(0) vec4f {
  let r = dot(i.uv, i.uv);
  let d = length(i.wp - g.cam.xyz);
  let c = starCol(fract(i.pr.x * 7.7)) * exp(-r * r * 7.) * i.pr.y * ss(1., 2.5, d);
  return vec4f(min(c * 2.2, vec3f(6.)), 0.);
}
`;

  // ---------------------------------------------------------------- screen-space lensing of the black hole (+ the copy-back)
  const S_LENS = W_FS + S_G + UT_DECL + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sC: sampler;
@group(0) @binding(2) var tS: texture_2d<f32>;
@group(0) @binding(3) var tDp: ${dpType};
@fragment fn fsL(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy * g.res.zw;
  let base = textureSampleLevel(tS, sC, uv, 0.).rgb;
  var c = base;
  let cp = g.vp * vec4f(uT.bh.xyz, 1.);
  if (cp.w > 0. && uT.bhd.w > 0.) {
    let uvC = vec2f(cp.x / cp.w * .5 + .5, .5 - cp.y / cp.w * .5);
    let asp = g.res.x / g.res.y;
    let q = (uv - uvC) * vec2f(asp, 1.);
    let r = length(q);
    let dist = distance(g.cam.xyz, uT.bh.xyz);
    let thE = uT.bhd.w * 1.15 * sqrt(uT.bh.w / max(dist, 1.));
    if (r > 1e-4 && thE > 0.) {
      // occluded by something in front of the hole? then leave the pixel alone
      let dp = textureLoad(tDp, vec2i(fc.xy), 0);
      let zl = g.fwd.w / max(dp, 1e-6);
      let w = (1. - ss(thE * 1.05, thE * 2.8, r)) * ss(dist * .82, dist * .96, zl);
      if (w > 0.) {
        let defl = min(thE * thE / r, r * .92);        // point-mass deflection toward the centre
        let qb = q - normalize(q) * defl;
        let uvB = uvC + qb / vec2f(asp, 1.);
        // slight chromatic pull apart, as the bending is wavelength-independent but the eye expects it
        let uvR = uvC + qb * 1.05 / vec2f(asp, 1.);
        let uvB2 = uvC + qb * .95 / vec2f(asp, 1.);
        let cr = textureSampleLevel(tS, sC, mix(uv, uvR, w), 0.).rgb;
        let cm = textureSampleLevel(tS, sC, mix(uv, uvB, w), 0.).rgb;
        let cb = textureSampleLevel(tS, sC, mix(uv, uvB2, w), 0.).rgb;
        c = vec3f(cr.r, cm.g, cb.b);
      }
    }
  }
  return vec4f(c, 1.);
}
`;
  const S_COPY = W_FS + S_G + /*wgsl*/`
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var sC: sampler;
@group(0) @binding(2) var tS: texture_2d<f32>;
@fragment fn fsK(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  return textureSampleLevel(tS, sC, fc.xy * g.res.zw, 0.);
}
`;

  return { S_G, S_B: SBT, S_BACK, S_NEB, S_RAYS, S_SOLID, S_FIL, S_SPR, S_CLUS, S_COMET, S_MET, S_BH, S_WH, S_PLNT, S_ORB, S_DUST, S_LENS, S_COPY };
};
