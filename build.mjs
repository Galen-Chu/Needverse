// ============================================================================
// Needverse build (SA 11.2): one command packs core + gift + the gift's theme + preset into a single HTML file.
//   node build.mjs gifts/utage.js            minified -> dist/utage.html
//   node build.mjs gifts/utage.js --readable unminified
//   node build.mjs gifts/utage.js --dev       + development tools + #test hooks
// The theme/preset come from the gift config; other themes' code is not bundled.
// The seed, RUNTIME block, page title, tab icon and data-theme/data-preset are written into the page (SA 11.5).
// ============================================================================
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as esbuild, transformSync } from 'esbuild';
import { seedOf, resolvePreset, validate } from './params/schema.js';
import { PRESETS as OCEAN_PRESETS } from './themes/ocean/presets/index.js';
import { PRESETS as SPACE_PRESETS } from './themes/space/presets/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes('--dev'), readable = dev || process.argv.includes('--readable');
const giftArg = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'gifts/utage.js';
const giftPath = path.resolve(here, giftArg);
const giftName = path.basename(giftPath).replace(/\.js$/, '');
const CONFIG = (await import(pathToFileURL(giftPath).href)).default;
const themeId = CONFIG.theme, presetId = CONFIG.preset;
const THEMES = { ocean: { info: () => import('./themes/ocean/info.js') }, space: { info: () => import('./themes/space/info.js') } };
if (!THEMES[themeId]) throw new Error(`unknown theme "${themeId}"`);
const { INFO } = await THEMES[themeId].info();
const REGISTRY = { ...OCEAN_PRESETS, ...SPACE_PRESETS };
const params = resolvePreset(presetId, REGISTRY);
const warns = validate(params);
for (const w of warns) console.log('  warn:', w);

const seed = seedOf(CONFIG.name, CONFIG.date, CONFIG.seedSalt || '');
const presetLabel = (INFO.presetLabels || {})[presetId] ?? presetId;
const RUNTIME = {
  theme: themeId, themes: [themeId],           // length 1 = in-page switching closed (SA 11.5)
  preset: presetId,
  label: `${INFO.label}・${presetLabel}`,
  palette: INFO.palette, loading: INFO.loading, names: INFO.names, enter: INFO.enter,
  seed,
  ...(dev ? { dev: true } : {}),
};

const entry = dev ? path.join(here, 'dev-entry.js') : path.join(here, 'main.js');
const result = await esbuild({
  entryPoints: [entry], bundle: true, write: false, format: 'iife', target: 'es2022',
  minify: !readable, legalComments: 'none', define: { __DEV__: JSON.stringify(!!dev) },
  alias: { 'gift-config': giftPath, 'active-theme': path.join(here, 'themes', themeId, 'index.js') },
});
let js = result.outputFiles[0].text;

const tpl = readFileSync(path.join(here, 'template.html'), 'utf8');
// everything starts inside main()'s async flow; startup errors are shown on screen
let html;
if (readable) {
  html = tpl.replace('/*SCRIPT*/', () => js);
} else {
  const css = (_, s) => '<style>' + transformSync(s, { loader: 'css', minify: true }).code.trim();
  html = tpl.replace(/<style>([^]*?)(?=<\/style>)/, css).replace(/>\s+</g, '><')
    .replace('/*SCRIPT*/', () => js).replace(/<script>\s+/, '<script>').replace(/\s+<\/script>/, '</script>');
}
html = html
  .replace('/*RUNTIME*/{}', () => JSON.stringify(RUNTIME))
  .replace('<title>海底花園</title>', `<title>${escapeHtml(CONFIG.title)}</title>`)
  .replace('content=#1a1208>', `content=${INFO.palette.themeColor}>`)
  .replace(`data-theme="ocean" data-preset="kelp-forest"`, `data-theme="${themeId}" data-preset="${presetId}"`)
  .replace(`fill='%23f0b43c'`, `fill='%23${(INFO.palette.favicon || 'f0b43c').replace('#', '')}'`);
mkdirSync(path.join(here, 'dist'), { recursive: true });
const outPath = path.join(here, 'dist', `${giftName}.html`);
writeFileSync(outPath, html);
const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
console.log(`dist/${giftName}.html: ${(html.length / 1024).toFixed(1)} kB${readable ? ' (readable)' : ''}, ${(gz / 1024).toFixed(1)} kB gzipped, theme=${themeId} preset=${presetId} seed=${seed}`);
if (html.length > 300 * 1024) console.log('  WARNING: over the 300 kB budget (N-05)');

function escapeHtml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
