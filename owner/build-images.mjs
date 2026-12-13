import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SITE = path.join(DOCS, '..', 'owner', 'site');
const LOGO = (theme) => pathToFileURL(path.join(DOCS, `logo-on-${theme}.svg`)).href;
const BANNER = (theme) => `<div style="width: 1280px; height: 448px; overflow: hidden"><header class="topbar"><div class="container topbar__row"><span class="wordmark">claude-manners</span><img src="${LOGO(theme)}" alt="" style="height: 28px; width: auto"></div></header>
<section class="hero" style="padding-bottom: var(--space-2xl)"><div class="container"><h1>Better habits for Claude Code.</h1><p class="hero__line">Habits that help Claude work better, cheaper and more carefully. Pick only the parts you want.</p></div></section></div>`;
const BUTTON = (kind, label, width) => () => `<a class="btn btn--${kind}" style="width: ${width}px; white-space: nowrap">${label}</a>`;
const GUIDE_IMAGES = ['dark', 'light'].flatMap((theme) => [
  { file: `banner-${theme}.png`, theme, zoom: 1.25, width: 1280, height: 448, body: BANNER },
  { file: `button-install-${theme}.png`, theme, zoom: 6, width: 102, height: 48, body: BUTTON('primary', 'Install', 102), clear: true },
  { file: `button-inside-${theme}.png`, theme, zoom: 6, width: 189, height: 48, body: BUTTON('secondary', 'See what&rsquo;s inside', 189), clear: true },
]);
const IMAGES = [
  { file: 'share.png', theme: 'dark', width: 1280, height: 640, share: true },
];
const CSS = `* { box-sizing: border-box; margin: 0; }
body { font-family: "IBM Plex Mono", monospace; font-weight: 500; letter-spacing: -0.045em; background: var(--bg); color: var(--ink); }
.dark { --bg: #14171B; --ink: #EEF0F2; --ink-2: #C9CED4; --stone: #20242A; --key: #E8667E; --key-ink: #14171B; }
.light { --bg: #FFFFFF; --ink: #15181C; --ink-2: #3B424A; --stone: #E9ECEF; --key: #B0304A; --key-ink: #FFFFFF; }
.card { display: grid; grid-template-rows: auto 1fr auto; width: 1660px; height: 600px; padding: 56px 64px; }
.top { display: flex; justify-content: space-between; align-items: center; }
.name { font-size: 38px; letter-spacing: -0.03em; }
.logo { height: 46px; }
h1 { align-self: center; font-size: 112px; font-weight: 500; line-height: 1.04; word-spacing: -0.22em; }
small { display: block; margin-top: 28px; font: 400 28px/1.4 "IBM Plex Sans", sans-serif; letter-spacing: 0; word-spacing: 0; color: var(--ink-2); }
.course { display: grid; grid-template-columns: 1fr auto; gap: 6px; font-size: 34px; letter-spacing: -0.03em; word-spacing: -0.15em; }
.course div { padding: 28px 40px; background: var(--stone); }
.course .key { background: var(--key); color: var(--key-ink); transform: translateY(-18px); }
.share { width: 1280px; height: 640px; padding: 60px 68px 64px; }
.share .name { font-size: 34px; } .share .logo { height: 42px; } .share h1 { font-size: 88px; }
.share .course { font-size: 28px; } .share .course div { padding: 28px 32px; }`;

const siteCss = (theme) => ['tokens.css', 'base.css', 'page.css']
  .map((f) => fs.readFileSync(path.join(SITE, f), 'utf8')).join('\n')
  .replaceAll('(prefers-color-scheme: dark)', theme === 'dark' ? 'all' : 'not all');

const guidePage = ({ theme, body, clear, zoom }) => `<!doctype html><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&display=block" rel="stylesheet">
<style>${siteCss(theme)}
html { zoom: ${zoom}; } .topbar { position: static; }${clear ? ' body { background: none; }' : ''}</style>
<body>${body(theme)}`;

const page = ({ theme, share }) => `<!doctype html><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans:wght@400&display=block" rel="stylesheet">
<style>${CSS}</style>
<body class="${theme}"><div class="card${share ? ' share' : ''}">
<div class="top"><span class="name">claude-manners</span><img class="logo" src="${pathToFileURL(path.join(DOCS, `logo-on-${theme}.svg`)).href}" alt=""></div>
<h1>Better habits<br>for Claude Code.${share ? '<small>Orchestration and much more. On Windows.</small>' : ''}</h1>
<div class="course"><div>Orchestration and much more.</div><div class="key">Pick only the parts you want.</div></div>
</div>`;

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
  if (!image.page) fs.writeFileSync(html, page(image));
  spawnSync(CHROME, [...chromeArgs, ...(image.clear ? ['--default-background-color=00000000'] : []), `--window-size=${image.width},${image.height}`, `--screenshot=${png}`, pathToFileURL(html).href], { timeout: 60000 });
  for (let i = 0; i < 80 && !fs.existsSync(png); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
  const bytes = fs.existsSync(png) ? fs.readFileSync(png) : null;
  const ok = bytes && bytes.readUInt32BE(16) === image.width && bytes.readUInt32BE(20) === image.height && bytes.length < 1 << 20;
  if (ok) fs.copyFileSync(png, path.join(DOCS, image.file));
  else failed = true;
  console.log(`${ok ? 'wrote' : 'FAILED'} docs/${image.file}${bytes ? ` (${image.width}x${image.height}, ${bytes.length} bytes)` : ''}`);
}
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {}
process.exitCode = failed ? 1 : 0;
