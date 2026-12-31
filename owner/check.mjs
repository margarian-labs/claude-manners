import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { versionTags } from './tag-release.mjs';
import { parseChanges, compareTags } from '../sync/lib/changes.mjs';
import { listFiles, scanFiles, textLines } from './dash-scan.mjs';
import { renderAll, problems } from './build-site.mjs';

async function loadLib(repoDir, file) {
  return import(pathToFileURL(path.join(repoDir, 'sync', 'lib', file)).href);
}

const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

export function readCatalog(repoDir) {
  const dir = path.join(repoDir, 'catalog');
  return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()
    .map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
}

export async function pitchProblems(repoDir, ids) {
  const { loadPitches, validatePitches } = await loadLib(repoDir, 'catalog.mjs');
  const file = path.join(repoDir, 'catalog', 'cards', 'pitches.json');
  if (fs.existsSync(file)) {
    try {
      JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return ['pitches: catalog/cards/pitches.json is not valid JSON'];
    }
  }
  return validatePitches(loadPitches(repoDir), ids);
}

export async function beforeProblems(repoDir, ids) {
  const { loadBefore, validateBefore } = await loadLib(repoDir, 'catalog.mjs');
  const file = path.join(repoDir, 'catalog', 'cards', 'before.json');
  if (!fs.existsSync(file)) return ['before: catalog/cards/before.json is missing'];
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return ['before: catalog/cards/before.json is not valid JSON'];
  }
  return validateBefore(loadBefore(repoDir), ids);
}

export async function changeRowProblems(repoDir) {
  const { loadChanges, validateChanges } = await loadLib(repoDir, 'catalog.mjs');
  const file = path.join(repoDir, 'catalog', 'cards', 'changes.json');
  if (fs.existsSync(file)) {
    try {
      JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return ['changes: catalog/cards/changes.json is not valid JSON'];
    }
  }
  return validateChanges(loadChanges(repoDir));
}

export async function checkSite(repoDir, fix) {
  if (!fs.existsSync(path.join(repoDir, 'owner', 'site', 'page.html'))) return { ok: true, details: ['no guide page sources'] };
  const errs = await problems(repoDir);
  if (errs.length) return { ok: false, details: errs };
  const pages = await renderAll(repoDir);
  const docs = path.join(repoDir, 'docs');
  const same = (file) => fs.existsSync(path.join(docs, file)) && fs.readFileSync(path.join(docs, file), 'utf8').replace(/\r\n/g, '\n') === pages[file];
  const stale = Object.keys(pages).filter((file) => !same(file));
  if (!stale.length) return { ok: true, details: [] };
  if (!fix) return { ok: false, details: ['guide page is out of date (run: node owner/check.mjs --fix-site)'] };
  fs.mkdirSync(docs, { recursive: true });
  for (const file of stale) fs.writeFileSync(path.join(docs, file), pages[file]);
  return { ok: true, details: ['guide page regenerated'] };
}

const GUIDE_URL = 'https://margarian-labs.github.io/claude-manners/';

export async function readmeProblems(repoDir) {
  const readme = path.join(repoDir, 'README.md');
  if (!fs.existsSync(readme) || !fs.existsSync(path.join(repoDir, 'owner', 'site', 'page.html'))) return [];
  const text = fs.readFileSync(readme, 'utf8');
  const links = [...text.matchAll(/\]\(([^)\s]+)|\bhref="([^"]*)"/g)].map((m) => m[1] ?? m[2]);
  const sources = [...text.matchAll(/\bsrc(?:set)?="([^"]*)"/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+/)[0]));
  const pages = await renderAll(repoDir);
  const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]));
  const out = [];
  for (const link of links.filter((l) => l.startsWith(GUIDE_URL))) {
    const [page, id] = link.slice(GUIDE_URL.length).split('#');
    const html = pages[page.split('?')[0] || 'index.html'];
    if (html === undefined || (id && !idsOf(html).has(id))) out.push(`README.md: no such place in the guide: ${link}`);
  }
  for (const target of [...links, ...sources]) {
    if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue;
    const file = target.split(/[?#]/)[0];
    if (file && !fs.existsSync(path.join(repoDir, file))) out.push(`README.md: missing file ${file}`);
  }
  return [...new Set(out)];
}

export function missingSrc(entries, repoDir) {
  const out = [];
  for (const e of entries) {
    const srcs = [...(e.files ?? []).map((f) => f.src), ...(e.settings ?? []), ...(e.always_on ? [e.always_on] : [])];
    for (const s of srcs) if (!fs.existsSync(path.join(repoDir, s))) out.push(`${e.id}: missing ${s}`);
  }
  return out;
}

export function doubleShipped(entries, questions = new Map()) {
  const out = [];
  const byId = new Map(entries.map((e) => [e.id, e]));
  const shareOk = (a, b) => {
    const q = byId.get(a)?.question;
    return q !== undefined && q === byId.get(b)?.question && questions.get(q)?.kind === 'one-of';
  };
  const seen = (what, list) => {
    const owners = new Map();
    for (const e of entries) for (const x of new Set(list(e))) owners.set(x, [...(owners.get(x) ?? []), e.id]);
    for (const [x, ids] of owners) for (let i = 1; i < ids.length; i++) if (!shareOk(ids[0], ids[i])) out.push(`${what} ${x} is shipped by both ${ids[0]} and ${ids[i]}`);
  };
  seen('file', (e) => (e.files ?? []).map((f) => f.dest));
  seen('settings fragment', (e) => e.settings ?? []);
  return out.sort();
}

export function changesProblems(repoDir) {
  const p = path.join(repoDir, 'CHANGES.md');
  if (!fs.existsSync(p)) return ['CHANGES.md not found'];
  const list = parseChanges(fs.readFileSync(p, 'utf8'));
  if (!list.length) return ['CHANGES.md has no entries'];
  const out = list.filter((e) => !e.lines.length).map((e) => `${e.tag}: no lines`);
  const tags = versionTags(repoDir);
  const latest = tags[tags.length - 1];
  const newest = list.reduce((a, b) => (compareTags(b.tag, a.tag) > 0 ? b : a));
  if (latest && compareTags(newest.tag, latest) < 0) out.push(`newest entry ${newest.tag} is older than the latest tag ${latest}`);
  return out;
}

const MODEL = '(?:haiku|sonnet|opus|fable)';
const GAP = '(?:\\*\\*|`)?(?:\\s+|[_-]|&nbsp;)?(?:\\*\\*|`)?(?:version\\s+|\\(v?(?=\\d+\\.)|v\\.?\\s?)?';
const MODEL_NUMBER = new RegExp([
  `(?<![a-z])claude[\\s_-]?\\d[\\d.-]*[\\s_-]?${MODEL}(?![a-z])`,
  `(?<![a-z])${MODEL}${GAP}\\d(?![\\d.]*[mk]\\b)`,
  `(?<![$\\d.,-])\\d+\\.\\d+[\\s_-]?${MODEL}(?![a-z])`,
  `(?<![a-z])claude${GAP}\\d(?![>&])`,
].join('|'), 'i');
const MODEL_NUMBER_SKIP = ['docs/vendor/', 'payload/skills/design-md/brands/'];

export function modelNumberProblems(repoDir, files = listFiles(repoDir)) {
  const out = [];
  for (const rel of files) {
    if (MODEL_NUMBER_SKIP.some((dir) => rel.startsWith(dir))) continue;
    textLines(repoDir, rel)?.forEach((line, i) => {
      const m = line.match(MODEL_NUMBER);
      if (m) out.push(`${rel}:${i + 1}: model name with a number (${m[0]}), use the name only`);
    });
  }
  return out;
}

async function steps(repoDir, fixSite) {
  const results = [];
  const run = async (name, fn) => {
    try {
      const details = await fn();
      results.push({ name, ok: !details.length, details });
    } catch (e) {
      results.push({ name, ok: false, details: [String(e.message || e)] });
    }
  };
  let entries = [];
  await run('catalog entries valid', async () => {
    entries = readCatalog(repoDir);
    const { loadCatalog, loadQuestions, validateEntry, validateCatalog } = await loadLib(repoDir, 'catalog.mjs');
    const catalog = loadCatalog(repoDir);
    const ids = [...catalog.keys()];
    const out = [];
    for (const [id, e] of catalog) for (const m of validateEntry(e, ids)) out.push(`${id}: ${m}`);
    return [...out, ...validateCatalog(catalog, loadQuestions(repoDir))];
  });
  await run('pitch lines valid', () => pitchProblems(repoDir, entries.map((e) => e.id)));
  await run('before lines valid', () => beforeProblems(repoDir, entries.map((e) => e.id)));
  await run('change rows valid', () => changeRowProblems(repoDir));
  await run('catalog src paths exist', () => missingSrc(entries, repoDir));
  await run('no file or settings fragment shipped by two parts', async () => {
    const { loadQuestions } = await loadLib(repoDir, 'catalog.mjs');
    return doubleShipped(entries, loadQuestions(repoDir));
  });
  await run('CHANGES.md valid', () => changesProblems(repoDir));
  const site = await checkSite(repoDir, fixSite).catch((e) => ({ ok: false, details: [String(e.message || e)] }));
  results.push({ name: 'guide page up to date', ok: site.ok, details: site.details });
  await run('README links work', () => readmeProblems(repoDir));
  await run('no em or en dash', () => scanFiles(repoDir, listFiles(repoDir)).map((h) => `${h.file}:${h.line}: ${h.char}`));
  await run('no model version numbers', () => modelNumberProblems(repoDir));
  await run('privacy scan', () => {
    const script = path.join(repoDir, 'owner', 'privacy-scan.mjs');
    if (!fs.existsSync(script)) return ['owner/privacy-scan.mjs not found'];
    const r = spawnSync(process.execPath, [script, '--all'], { cwd: repoDir, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status === 0) return [];
    return [`exit ${r.status}`, ...lines(`${r.stdout}\n${r.stderr}`)];
  });
  return results;
}

async function main(argv) {
  let repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let fixSite = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') repoDir = path.resolve(argv[++i]);
    else if (argv[i] === '--fix-site') fixSite = true;
    else { console.error('usage: check.mjs [--fix-site] [--repo dir]'); return 2; }
  }
  const results = await steps(repoDir, fixSite);
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.name}`);
    const shown = r.ok ? r.details : r.details.slice(0, 20);
    for (const d of shown) console.log(`  ${d}`);
    if (!r.ok && r.details.length > 20) console.log(`  ... ${r.details.length - 20} more`);
  }
  return results.every((r) => r.ok) ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main(process.argv.slice(2)));
