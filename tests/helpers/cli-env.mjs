import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

export { entryV2 };
export const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SYNC = path.join(PROJECT, 'sync', 'sync.mjs');

const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

export function createEnv({ engine = true, questions = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-cli-'));
  const cfg = path.join(root, 'config');
  const origin = path.join(root, 'origin.git');
  const owner = path.join(root, 'owner');
  const user = path.join(root, 'user');
  const fake = path.join(root, 'fake-claude.json');
  fs.mkdirSync(cfg, { recursive: true });
  fs.mkdirSync(owner, { recursive: true });
  fs.writeFileSync(fake, JSON.stringify({ version: '2.1.100 (Claude Code)', fable: false, mcp: {}, calls: [] }));

  const git = (args, cwd = owner) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...GIT_ENV }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (rel, text, base = owner) => {
    const p = path.join(base, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  git(['init', '-q', '--bare', '-b', 'main', origin], root);
  git(['init', '-q', '-b', 'main']);
  git(['config', 'core.autocrlf', 'false']);
  git(['remote', 'add', 'origin', origin]);
  if (engine) {
    fs.cpSync(path.join(PROJECT, 'sync'), path.join(owner, 'sync'), { recursive: true });
    write('catalog/sync-engine.json', fs.readFileSync(path.join(PROJECT, 'catalog', 'sync-engine.json'), 'utf8'));
    write('catalog/compact-window.json', fs.readFileSync(path.join(PROJECT, 'catalog', 'compact-window.json'), 'utf8'));
  }
  if (questions) fs.cpSync(path.join(PROJECT, 'catalog', 'questions'), path.join(owner, 'catalog', 'questions'), { recursive: true });

  const env = {
    root, cfg, origin, owner, user, fake, git, write,
    home: path.join(root, 'home'),
    read: (rel, base = cfg) => fs.readFileSync(path.join(base, rel), 'utf8'),
    exists: (rel, base = cfg) => fs.existsSync(path.join(base, rel)),
    stateOf: (dir = cfg) => JSON.parse(fs.readFileSync(path.join(dir, 'claude-manners', 'state', 'state.json'), 'utf8')),
    fakeGet: () => JSON.parse(fs.readFileSync(fake, 'utf8')),
    fakeSet: (o) => fs.writeFileSync(fake, JSON.stringify({ ...JSON.parse(fs.readFileSync(fake, 'utf8')), ...o })),
    putPart(entry, files = {}) {
      write(`catalog/${entry.id}.json`, JSON.stringify(entry, null, 2));
      for (const [rel, text] of Object.entries(files)) write(rel, text);
    },
    release(msg, tag) {
      git(['add', '-A']);
      git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg]);
      git(['tag', '-a', tag, '-m', msg]);
      git(['push', '-q', 'origin', 'main', '--tags']);
      return git(['rev-parse', 'HEAD']);
    },
    cloneAt(sha) {
      if (!fs.existsSync(user)) git(['clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'main', origin, user], root);
      git(['fetch', '-q', 'origin', '--tags'], user);
      git(['reset', '-q', '--hard', sha], user);
      return user;
    },
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
  return env;
}

export function runCli(env, args, { dir = env.cfg, exe = SYNC, json = true, input } = {}) {
  const r = spawnSync(process.execPath, [exe, ...args, ...(json ? ['--json'] : [])], {
    encoding: 'utf8',
    input,
    env: { ...process.env, CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: env.root, CLAUDE_SETUP_TEST_HOME: env.home, CLAUDE_SETUP_TEST_FAKE: env.fake, CLAUDE_CONFIG_DIR: dir },
  });
  let parsed = null;
  if (json) {
    try {
      parsed = JSON.parse(r.stdout);
    } catch {
      parsed = null;
    }
  }
  return { status: r.status, json: parsed, text: r.stdout, stderr: r.stderr };
}
