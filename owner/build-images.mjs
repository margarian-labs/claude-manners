import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SITE = path.join(DOCS, '..', 'owner', 'site');
const LOGO = (theme) => pathToFileURL(path.join(DOCS, `logo-on-${theme}.svg`)).href;
const BANNER = (theme, width = 1280, height = 528, button = true) => `<div style="width: ${width}px; height: ${height}px; overflow: hidden"><header class="topbar"><div class="container topbar__row"><span class="wordmark">claude-manners</span><img src="${LOGO(theme)}" alt="" style="height: 28px; width: auto"></div></header>
<section class="hero" style="padding-bottom: var(--space-2xl)"><div class="container"><h1>Better habits for Claude Code.</h1><p class="hero__line">Habits that help Claude work better, cheaper and more carefully. Pick only the parts you want.</p>${button ? '<div class="hero__act"><span class="btn btn--primary">Open the guide page</span></div>' : ''}</div></section></div>`;
const GUIDE_IMAGES = [
  ...['dark', 'light'].map((theme) => ({ file: `banner-${theme}.png`, theme, zoom: 1.25, width: 1280, height: 528, body: BANNER })),
  { file: 'share.png', theme: 'dark', zoom: 1.25, width: 1024, height: 512, body: (theme) => BANNER(theme, 1024, 512, false) },
];
const IMAGES = [];

const siteCss = (theme) => ['tokens.css', 'base.css', 'page.css']
  .map((f) => fs.readFileSync(path.join(SITE, f), 'utf8')).join('\n')
  .replaceAll('(prefers-color-scheme: dark)', theme === 'dark' ? 'all' : 'not all');

const guidePage = ({ theme, body, zoom }) => `<!doctype html><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&display=block" rel="stylesheet">
<style>${siteCss(theme)}
html { zoom: ${zoom}; } .topbar { position: static; }</style>
<body>${body(theme)}`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-manners-images-'));
const chromeArgs = [`--user-data-dir=${path.join(tmp, 'profile')}`, '--headless=new', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files', '--virtual-time-budget=8000'];

for (const image of GUIDE_IMAGES) {
  image.page = path.join(tmp, `${image.file}.html`);
  fs.writeFileSync(image.page, guidePage(image));
  IMAGES.push({ ...image, width: image.width * image.zoom, height: image.height * image.zoom });
}

let failed = false;
for (const image of IMAGES) {
  const html = path.join(tmp, `${image.file}.html`);
  const png = path.join(tmp, image.file);
  spawnSync(CHROME, [...chromeArgs, `--window-size=${image.width},${image.height}`, `--screenshot=${png}`, pathToFileURL(html).href], { timeout: 60000 });
  for (let i = 0; i < 80 && !fs.existsSync(png); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  const bytes = fs.existsSync(png) ? fs.readFileSync(png) : null;
  const ok = bytes && bytes.readUInt32BE(16) === image.width && bytes.readUInt32BE(20) === image.height && bytes.length < 1 << 20;
  if (ok) fs.copyFileSync(png, path.join(DOCS, image.file));
  else failed = true;
  console.log(`${ok ? 'wrote' : 'FAILED'} docs/${image.file}${bytes ? ` (${image.width}x${image.height}, ${bytes.length} bytes)` : ''}`);
}
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
process.exitCode = failed ? 1 : 0;
