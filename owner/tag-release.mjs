import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { entryFor, changesSummary } from '../sync/lib/changes.mjs';

export function git(repoDir, args, input) {
  return execFileSync('git', args, { cwd: repoDir, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
}

const lines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);

export function versionTags(repoDir) {
  const key = (t) => t.slice(1).split('.').map(Number);
  return lines(git(repoDir, ['tag', '--list', 'v*']))
    .filter((t) => /^v\d+(\.\d+)*$/.test(t))
    .sort((a, b) => {
      const x = key(a), y = key(b);
      for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
      return 0;
    });
}

export function previousTag(repoDir) {
  const tags = versionTags(repoDir);
  return tags.length ? tags[tags.length - 1] : null;
}

export function headTag(repoDir) {
  const t = lines(git(repoDir, ['tag', '--points-at', 'HEAD', '--list', 'v*']));
  return t[0] ?? null;
}

export function nextTag(repoDir, now = new Date()) {
  const d = now.toISOString().slice(0, 10).replace(/-/g, '.');
  const n = versionTags(repoDir).filter((t) => t.startsWith(`v${d}.`)).length;
  return `v${d}.${n + 1}`;
}

export function buildMessage(repoDir, prev, tag) {
  let text = '';
  try { text = git(repoDir, ['show', 'HEAD:CHANGES.md']); } catch {}
  const entry = entryFor(text, tag);
  if (!entry) throw new Error(`CHANGES.md has no entry for ${tag}`);
  return changesSummary([entry]).slice(1).join('\n');
}

export function release(repoDir, { dryRun = false, now = new Date() } = {}) {
  const existing = headTag(repoDir);
  if (existing) return { tag: existing, created: false, message: null };
  const tag = nextTag(repoDir, now);
  const message = buildMessage(repoDir, previousTag(repoDir), tag);
  if (!dryRun) git(repoDir, ['tag', '-a', tag, '-F', '-'], message + '\n');
  return { tag, created: !dryRun, message };
}

function main(argv) {
  let repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') repoDir = path.resolve(argv[++i]);
    else if (argv[i] === '--dry-run') dryRun = true;
    else { console.error('usage: tag-release.mjs [--dry-run] [--repo dir]'); return 2; }
  }
  try {
    const r = release(repoDir, { dryRun });
    if (!r.message) console.log(`HEAD already tagged ${r.tag}`);
    else console.log(`${r.created ? 'Created' : 'Would create'} tag ${r.tag}\n${r.message}`);
    return 0;
  } catch (e) {
    console.error((e.stderr || e.message).toString().trim());
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
