// UI framework: DOM refs, loading bar, toasts, the card plate, body state (core, SA 4).
// All visible text is injected by the gift layer (strings.zh-Hant.js + config); core never hardcodes copy.
// Messages starting with '@@' name a string key resolved through setStrings() at bootstrap.
export const $ = (id) => document.getElementById(id);
export const canvas = $('c'), info = $('i'), body = document.body;
// a phone held upright gets the page turned on its side (see template.html)
export const rot = matchMedia('(orientation:portrait) and (pointer:coarse)');

let STR = {};
export const setStrings = (s) => { STR = s; };
export const text = (m) => (typeof m === 'string' && m.startsWith('@@') ? (STR[m.slice(2)] ?? m) : m);

// loading bar: each stage glides it to `to` (the share done) over ~`ms` on the compositor, so it moves while this
// thread is busy
let loaded = 0, dead = false;
export const isDead = () => dead;
export const markDead = () => { dead = true; };
export const say = (m, to, ms) => {
  if (!dead) $('s').textContent = text(m);
  const a = $('b').animate({ transform: [`scaleX(${loaded})`, `scaleX(${to})`] }, { duration: ms, fill: 'forwards', easing: 'cubic-bezier(.3,.5,.5,1)' });
  loaded = to;
  // go on once the animation runs: one not started before the thread gets busy stays stuck (timer: hidden tabs)
  return new Promise((r) => { a.ready.then(() => setTimeout(r)); setTimeout(r, document.hidden ? 0 : 1e3); });
};
export const fail = (m) => { throw new Error(text(m), { cause: 1 }); }; // cause marks a message that is shown as it is

// toast bubble (one at a time, ~4.2 s fade)
let tTimer = 0;
export const toast = (m, ms) => {
  const t = $('t'); t.textContent = m; t.className = 'on'; clearTimeout(tTimer);
  tTimer = setTimeout(() => (t.className = ''), ms ?? 4200);
};

// the treasure card plate
export const card = (on) => { $('cd').className = on ? 'on' : ''; };
