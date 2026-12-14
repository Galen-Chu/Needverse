// ============================================================================
// GIFT: everything personal lives here. Change these, then `npm run build`.
// ============================================================================
const GIFT = {
  name: 'Utage',                       // friend's name: shown in the menu and mixed into the world seed
  birthday: '2026-11-22',             // the gift's day 0 (YYYY-MM-DD): the garden grows from this day for a year
  title: 'Utage 的海底花園',              // big title on the start screen
  // the card in the treasure chest beside the shipwreck (viewpoint 2); \n starts a new line
  message: '恭喜 Utage！\n你成功蛻變了，\n這是專屬於「宴然」的修煉領域！\n\n祝你生日快樂！',
  from: '— Galen',
  // names of the six viewpoints (keys 1-6): shown when you jump there; leave '' to keep a viewpoint unnamed
  places: ['龍洞灣', '蘭嶼', '綠島', '小琉球', '恆春半島', '南方四島'],
  // golden letters scattered one by one through the open water, each facing its nearest viewpoint;
  // swimming close to one collects it, and the menu counts how many were found
  sky: 'UTAGE',
};

// ---------------------------------------------------------------- seed + day count (derived, no need to edit)
// the world seed: name + birthday hashed (FNV-1a), so every friend gets their own seabed
const GSEED = (() => { let h = 0x811c9dc5; for (const c of GIFT.name + '|' + GIFT.birthday) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; })();
// noise offset for the GPU and CPU noise: moves every noise field to another, equally natural, part of noise space
const GOFF = [((GSEED & 1023) / 1023) * 400 + 37, (((GSEED >>> 10) & 1023) / 1023) * 400 + 59, (((GSEED >>> 20) & 1023) / 1023) * 400 + 83];
const GDAY = (() => {
  const [y, m, d] = GIFT.birthday.split('-').map(Number), now = new Date();
  // ?day=N or #day-N previews another day (for checking the gift before giving it)
  const q = new URLSearchParams(location.search).get('day') ?? (location.hash.match(/^#day-(\d+)/) || [])[1];
  if (q != null && q !== '' && !isNaN(+q)) return +q;
  return Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(y, m - 1, d)) / 864e5);
})();
// growth 0..1 over the first year; day 0 is already a young, lovely garden
const GROW = Math.min(1, Math.max(0, GDAY) / 365);
const GKELP = 0.62 + 0.38 * Math.sqrt(GROW);           // kelp height scale
const GLUSH = 0.55 + 0.45 * Math.sqrt(GROW);           // share of plants, sponges and corals present
const GBDAY = (() => { const [, m, d] = GIFT.birthday.split('-').map(Number), n = new Date(); return n.getMonth() + 1 === m && n.getDate() === d; })() || new URLSearchParams(location.search).has('bday') || location.hash === '#bday';
// visitors that arrive over time: [day, label]; fish schools and mantas are unlocked in this order
const GVISIT = [[3, '兩群新的魚'], [7, '第三隻魔鬼魟'], [14, '遠方的魚群'], [30, '第四隻魔鬼魟'], [60, '深海魚群'], [100, '第五隻魔鬼魟'], [180, '最後兩群魚'], [270, '第六隻魔鬼魟'], [365, '長滿的花園']];
const GSCH = [0, 0, 0, 0, 0, 3, 3, 14, 60, 60, 180, 180]; // day each fish school arrives (world.js SCH order)
const GMAN = [0, 0, 7, 30, 100, 270];                   // day each manta arrives
// a stable per-position hash in [0,1): decides which plants exist at a growth level, so a later day only adds
const gHash = (x, y, z) => {
  let h = (Math.imul(Math.floor(x * 7.31) | 0, 73856093) ^ Math.imul(Math.floor(y * 5.17) | 0, 19349663) ^ Math.imul(Math.floor(z * 7.77) | 0, 83492791) ^ GSEED) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const grown = (x, y, z, share = GLUSH) => gHash(x, y, z) < share;
