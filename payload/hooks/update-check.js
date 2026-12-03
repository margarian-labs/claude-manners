const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const DIR = path.join(os.homedir(), '.claude', 'state', 'claude-manners');
const STATE = path.join(DIR, 'state.json');
const NOTE = path.join(DIR, 'update-check.json');
const DAY_MS = 24 * 3600 * 1000;
const TAG = /^([0-9a-f]{40,64})\s+refs\/tags\/(v\d+(?:\.\d+)*)(\^\{\})?$/;
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };

function read(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function write(obj) {
  try {
    if (fs.existsSync(DIR)) fs.writeFileSync(NOTE, JSON.stringify(obj) + '\n');
  } catch {}
}

function git(args, cwd, timeout) {
  return spawnSync('git', args, { cwd, timeout, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: GIT_ENV });
}

function later(a, b) {
  const x = a.slice(1).split('.').map(Number);
  const y = b.slice(1).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

function check(repo) {
  const r = git(['ls-remote', '--tags', 'origin'], repo.path, 30000);
  if (r.status !== 0 || typeof r.stdout !== 'string') return;
  const tags = new Map();
  for (const line of r.stdout.split('\n')) {
    const m = TAG.exec(line.trim());
    if (m && (m[3] || !tags.has(m[2]))) tags.set(m[2], m[1]);
  }
  let latest = null;
  for (const tag of tags.keys()) if (!latest || later(tag, latest)) latest = tag;
  if (!latest) return;
  const sha = tags.get(latest);
  const have = sha === repo.commit || git(['merge-base', '--is-ancestor', sha, repo.commit], repo.path, 10000).status === 0;
  write({ ...read(NOTE), latest, for_commit: repo.commit, newer: !have });
}

function main() {
  const arg = process.argv[2];
  if (arg === '--check') {
    const r = git(['--version'], undefined, 10000);
    process.stdout.write(r.status === 0 ? `ok ${r.stdout.trim()}\n` : 'fail git\n');
    process.exitCode = r.status === 0 ? 0 : 1;
    return;
  }
  const repo = (read(STATE) || {}).repo || {};
  if (!repo.path || !repo.commit) return;
  if (arg === '--worker') return check(repo);
  const note = read(NOTE) || {};
  if (!(Date.now() - (note.checked_at || 0) < DAY_MS)) {
    write({ ...note, checked_at: Date.now() });
    if (process.env.UPDATE_CHECK_SYNC === '1') check(repo);
    else spawn(process.execPath, [__filename, '--worker'], { detached: true, windowsHide: true, stdio: 'ignore', env: GIT_ENV }).unref();
  }
  const now = read(NOTE) || {};
  const today = new Date().toISOString().slice(0, 10);
  if (!now.newer || now.for_commit !== repo.commit || now.told === today) return;
  write({ ...now, told: today });
  const have = repo.tag || String(repo.commit).slice(0, 8);
  process.stdout.write(JSON.stringify({
    systemMessage: `claude-manners ${now.latest} is out (you have ${have}). Say "sync my setup" to see what changed.`,
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: `claude-manners ${now.latest} is out; this PC has ${have}. At the end of your first reply, offer in one line to run "sync my setup": it pulls the update and shows each change for a yes or no. Do not sync without a yes.`,
    },
  }));
}

try { main(); } catch {}
