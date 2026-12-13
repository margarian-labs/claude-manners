import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TOOL = path.join(REPO, 'payload', 'tools', 'orch-watch.mjs');
const SID = 'sess-ow-1';

const gitBashDir = () => (process.env.PATH || '').split(path.delimiter).find((d) => d && !/system32/i.test(d) && fs.existsSync(path.join(d, 'bash.exe')));
const bashFound = () => (process.platform === 'win32' ? !!gitBashDir() : spawnSync('bash', ['--version'], { stdio: 'ignore' }).status === 0);
const SKIP = bashFound() ? false : 'needs bash';

let root;
let config;
let subs;

const agentFile = (id) => path.join(subs, `agent-${id}.jsonl`);
const transcript = () => path.join(config, 'projects', 'p', `${SID}.jsonl`);

function touch(file, ageMin) {
  const t = new Date(Date.now() - ageMin * 60000);
  fs.utimesSync(file, t, t);
}

function setAges(main, a1, a2) {
  touch(transcript(), main);
  touch(agentFile('a1'), a1);
  touch(agentFile('a2'), a2);
}

function tool(args, extraEnv = {}) {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_SESSION_ID: SID, ...extraEnv };
  return spawnSync(process.execPath, [TOOL, ...args], { env, encoding: 'utf8', timeout: 60000, windowsHide: true });
}

const lastLine = (text) => text.trim().split(/\r?\n/).pop();

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'orchw-'));
  config = path.join(root, 'cfg');
  subs = path.join(config, 'projects', 'p', SID, 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  fs.writeFileSync(transcript(), '{}\n');
  fs.writeFileSync(agentFile('a1'), '{}\n');
  fs.writeFileSync(agentFile('a2'), '{}\n');
  fs.writeFileSync(path.join(subs, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'haiku-worker', description: 'W1 done', finished: true }));
  fs.writeFileSync(path.join(subs, 'agent-a2.meta.json'), JSON.stringify({ agentType: 'haiku-worker', description: 'W2 slow', finished: false }));
});

after(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

test('status lists agents and reports the quiet one', () => {
  setAges(0, 0, 20);
  const r = tool(['status']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /W1 done/);
  assert.match(r.stdout, /W2 slow/);
  assert.match(lastLine(r.stdout), /^STALLED: W2 slow, quiet (19|20) min$/);
});

test('status says all active with fresh times', () => {
  setAges(0, 0, 0);
  const r = tool(['status']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(lastLine(r.stdout), 'all active');
});

test('watch exits with a STALL line when everything is old', () => {
  setAges(30, 30, 30);
  const began = Date.now();
  const r = tool(['watch', '--minutes', '1', '--poll', '1']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(Date.now() - began < 30000);
  assert.match(r.stdout, /^STALL:/m);
  assert.match(r.stdout, /quiet unfinished agents: W2 slow/);
});

test('watch waits for the quiet window on fresh files', () => {
  setAges(0, 0, 0);
  const began = Date.now();
  const r = tool(['watch', '--minutes', '0.05', '--poll', '1']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^STALL:/m);
  assert.ok(Date.now() - began >= 2500, `exited after ${Date.now() - began} ms`);
});

test('watch refuses to start when a watchdog is alive', () => {
  setAges(0, 0, 0);
  const pidFile = path.join(config, 'claude-manners', 'state', `orch-watch-${SID}.pid`);
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  fs.writeFileSync(pidFile, String(process.pid));
  try {
    const r = tool(['watch', '--minutes', '1', '--poll', '1']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /watchdog already running/);
    assert.equal(fs.readFileSync(pidFile, 'utf8'), String(process.pid));
  } finally {
    fs.rmSync(pidFile, { force: true });
  }
});

test('run reports the exit code and the output', { skip: SKIP }, () => {
  const log = path.join(root, 'a.log');
  const r = tool(['run', '--log', log, '--', 'sleep 2; echo hi; exit 3']);
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stdout, /DONE exit 3/);
  assert.match(r.stdout, /hi/);
});

test('run past --max prints RUNNING and wait finishes it', { skip: SKIP }, () => {
  const log = path.join(root, 'b.log');
  const r = tool(['run', '--max', '1', '--log', log, '--', 'sleep 4; echo late']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /RUNNING/);
  const w = tool(['wait', '--log', log]);
  assert.equal(w.status, 0, w.stdout + w.stderr);
  assert.match(w.stdout, /DONE exit 0/);
  assert.match(w.stdout, /late/);
});

test('wait reports DIED when the runner is killed', { skip: SKIP }, () => {
  const log = path.join(root, 'c.log');
  const r = tool(['run', '--max', '1', '--log', log, '--', 'sleep 5']);
  assert.match(r.stdout, /RUNNING/);
  process.kill(Number(fs.readFileSync(`${log}.pid`, 'utf8')));
  const w = tool(['wait', '--log', log]);
  assert.equal(w.status, 1, w.stdout + w.stderr);
  assert.match(w.stdout, /DIED/);
});

test('status with an unknown session fails', () => {
  const r = tool(['status', '--session', 'nope']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no session folder/);
});
