import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fwd = (p) => p.replace(/\\/g, '/');

const gitBashDir = () => (process.env.PATH || '').split(path.delimiter).find((d) => d && !/system32/i.test(d) && fs.existsSync(path.join(d, 'bash.exe')));
const bashFound = () => (process.platform === 'win32' ? !!gitBashDir() : spawnSync('bash', ['--version'], { stdio: 'ignore' }).status === 0);
const SKIP = bashFound() ? false : 'needs bash';

const DROPPED = new Set(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_VOICE', 'HOOK_BG', 'CLAUDE_TITLE_GEN', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'HOME', 'USERPROFILE']);

function setEnv(env, key, value) {
  for (const k of Object.keys(env)) if (k.toUpperCase() === key.toUpperCase()) delete env[k];
  if (value !== undefined) env[key] = value;
}

function cleanEnv(homeDir, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    const u = k.toUpperCase();
    if (DROPPED.has(u) || u.startsWith('SESSION_NAMER_')) continue;
    env[k] = v;
  }
  env.HOME = fwd(homeDir);
  env.USERPROFILE = homeDir;
  for (const [k, v] of Object.entries(extra)) setEnv(env, k, v);
  return env;
}

const run = (cmd, args, opts) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 60000, ...opts });

let root;
let counter = 0;

function makeHome(name) {
  const home = path.join(root, `${name}-${counter++}`);
  const hooks = path.join(home, '.claude', 'claude-manners', 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of ['update-check.sh', 'update-check.js']) fs.copyFileSync(path.join(REPO, 'payload', 'hooks', f), path.join(hooks, f));
  return home;
}

const newDir = (prefix) => fs.mkdtempSync(path.join(root, prefix));

before(() => {
  if (SKIP) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-update-check-'));
});

after(() => {
  if (!root) return;
  try {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {}
});

const t = (name, fn) => test(name, { skip: SKIP, timeout: 600000 }, fn);

const GIT_ID = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];

t('the update notice tells once a day and stays silent otherwise', () => {
  const git = (cwd, ...args) => {
    const r = run('git', [...GIT_ID, ...args], { cwd });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const work = newDir('uc-work-');
  const origin = newDir('uc-origin-');
  const clone = path.join(newDir('uc-clone-'), 'repo');
  git(origin, 'init', '--bare');
  git(work, 'init');
  git(work, 'remote', 'add', 'origin', fwd(origin));
  fs.writeFileSync(path.join(work, 'a.txt'), 'a');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'A');
  git(work, 'tag', '-a', 'v2026.12.01.1', '-m', 'one');
  const commitA = git(work, 'rev-parse', 'HEAD');
  git(work, 'push', 'origin', 'HEAD', '--tags');
  git(root, 'clone', fwd(origin), fwd(clone));
  fs.writeFileSync(path.join(work, 'b.txt'), 'b');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'B');
  git(work, 'tag', '-a', 'v2026.12.05.1', '-m', 'two');
  const commitB = git(work, 'rev-parse', 'HEAD');
  git(work, 'push', 'origin', 'HEAD', '--tags');

  const home = makeHome('update-check');
  const stateDir = path.join(home, '.claude', 'claude-manners', 'state');
  const note = path.join(stateDir, 'update-check.json');
  fs.mkdirSync(stateDir, { recursive: true });
  const setState = (commit, tag) => fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify({ repo: { path: clone, commit, tag } }));
  const hook = (h, extra = {}) => run('bash', [fwd(path.join(h, '.claude', 'claude-manners', 'hooks', 'update-check.sh'))], { env: cleanEnv(h, { UPDATE_CHECK_SYNC: '1', ...extra }), cwd: h });
  const silent = (r, why) => {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', why);
  };

  setState(commitA, 'v2026.12.01.1');
  silent(hook(home, { CLAUDE_VOICE: '1' }), 'voice session');
  assert.ok(!fs.existsSync(note), 'voice session writes no note');

  const first = hook(home);
  assert.equal(first.status, 0, first.stderr);
  const out = JSON.parse(first.stdout);
  assert.ok(out.systemMessage.includes('v2026.12.05.1') && out.systemMessage.includes('v2026.12.01.1'), out.systemMessage);
  assert.ok(out.hookSpecificOutput.additionalContext.includes('sync my setup'));
  silent(hook(home), 'second run the same day');

  fs.rmSync(note);
  setState(commitB, 'v2026.12.05.1');
  silent(hook(home), 'already on the latest');

  fs.rmSync(note);
  git(clone, 'pull', '--ff-only');
  fs.writeFileSync(path.join(clone, 'c.txt'), 'c');
  git(clone, 'add', '.');
  git(clone, 'commit', '-m', 'C');
  setState(git(clone, 'rev-parse', 'HEAD'), 'v2026.12.05.1');
  silent(hook(home), 'ahead of the latest tag');

  fs.rmSync(note);
  setState(commitA, 'v2026.12.01.1');
  git(clone, 'remote', 'set-url', 'origin', fwd(path.join(root, 'no-such-origin')));
  silent(hook(home), 'offline');

  const bare = makeHome('update-check-bare');
  silent(hook(bare), 'no sync state');
  assert.ok(!fs.existsSync(path.join(bare, '.claude', 'claude-manners', 'state')), 'no state folder is created');
});

t('the update-check hook runs the script in the guest folder', () => {
  const sh = fs.readFileSync(path.join(REPO, 'payload', 'hooks', 'update-check.sh'), 'utf8');
  assert.ok(sh.includes('exec node "$HOME/.claude/claude-manners/hooks/update-check.js"'));
});
