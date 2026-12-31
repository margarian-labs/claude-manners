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
  try {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
  } catch {}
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
  const r = tool(['status', '--no-procs']);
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
  fs.writeFileSync(pidFile, `${process.pid} 30`);
  try {
    const r = tool(['watch', '--minutes', '1', '--poll', '1']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /watchdog already running/);
    assert.equal(fs.readFileSync(pidFile, 'utf8'), `${process.pid} 30`);
    assert.match(tool(['status', '--no-procs']).stdout, /watchdog: running pid/);
  } finally {
    fs.rmSync(pidFile, { force: true });
  }
});

test('a stale watchdog pid file is ignored', () => {
  setAges(0, 0, 0);
  const pidFile = path.join(config, 'claude-manners', 'state', `orch-watch-${SID}.pid`);
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  fs.writeFileSync(pidFile, `${process.pid} 30`);
  touch(pidFile, 10);
  try {
    assert.match(tool(['status', '--no-procs']).stdout, /watchdog: none \(stale pid file\)/);
    const r = tool(['watch', '--minutes', '0.02', '--poll', '1']);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout, /already running/);
    assert.match(r.stdout, /^STALL:/m);
  } finally {
    fs.rmSync(pidFile, { force: true });
  }
});

test('status with only a transcript lists no agents', () => {
  const sid2 = 'sess-ow-2';
  const file = path.join(config, 'projects', 'p', `${sid2}.jsonl`);
  fs.writeFileSync(file, '{}\n');
  try {
    const r = tool(['status', '--no-procs', '--session', sid2]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /agents:\s+\(none\)/);
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('a parent counts as active while its child is active', () => {
  setAges(0, 0, 0);
  const files = [agentFile('so1'), agentFile('c1'), path.join(subs, 'agent-so1.meta.json'), path.join(subs, 'agent-c1.meta.json')];
  fs.writeFileSync(files[0], '{}\n');
  fs.writeFileSync(files[1], '{}\n');
  fs.writeFileSync(files[2], JSON.stringify({ description: 'SO1 x', finished: false }));
  fs.writeFileSync(files[3], JSON.stringify({ parentAgentId: 'so1', description: 'SO1-W1 y', finished: false }));
  touch(files[0], 20);
  touch(files[1], 0);
  try {
    const r = tool(['status', '--no-procs']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /SO1 x/);
    assert.equal(lastLine(r.stdout), 'all active');
  } finally {
    for (const file of files) fs.rmSync(file, { force: true });
  }
});

test('status picks the job folder that belongs to the session', () => {
  setAges(0, 0, 0);
  const orch = path.join(config, 'orchestration');
  const mine = path.join(orch, 'job-mine');
  const other = path.join(orch, 'job-other');
  fs.mkdirSync(mine, { recursive: true });
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(mine, 'main-session'), `${SID}\n`);
  fs.writeFileSync(path.join(mine, 'x.md'), 'x');
  fs.writeFileSync(path.join(other, 'y.md'), 'y');
  touch(mine, 5);
  touch(other, 0);
  try {
    const r = tool(['status', '--no-procs']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /newest files:[\s\S]*x\.md/);
    assert.doesNotMatch(r.stdout, /y\.md/);
  } finally {
    fs.rmSync(orch, { recursive: true, force: true });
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
  assert.match(w.stdout, /DIED|DONE exit 1/);
});

test('status with an unknown session fails', () => {
  const r = tool(['status', '--no-procs', '--session', 'nope']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no session folder/);
});

test('team counts the agents by role, model and effort', () => {
  const sid3 = 'teamsid';
  const sub3 = path.join(config, 'projects', 'p', sid3, 'subagents');
  fs.mkdirSync(sub3, { recursive: true });
  const agents = {
    t1: { agentType: 'haiku-worker', model: 'haiku', effort: 'medium' },
    t2: { agentType: 'haiku-worker', model: 'haiku', effort: 'high' },
    t3: { agentType: 'reviewer', model: 'claude-sonnet', effort: 'high' },
    t4: { agentType: 'reviewer', model: 'claude-opus', effort: 'high' },
    t5: { agentType: 'Explore', model: 'haiku' },
    t6: { agentType: 'plan-critic', model: 'claude-sonnet', effort: 'high' },
    t7: { agentType: 'opus-worker', model: 'claude-opus', effort: 'medium' },
  };
  for (const [id, meta] of Object.entries(agents)) {
    const ts = id === 't5' ? '2020-01-01T00:00:00Z' : '2030-01-01T00:00:00Z';
    fs.writeFileSync(path.join(sub3, `agent-${id}.jsonl`), JSON.stringify({ timestamp: ts }) + '\n');
    fs.writeFileSync(path.join(sub3, `agent-${id}.meta.json`), JSON.stringify(meta));
  }
  const all = tool(['team', '--session', sid3]);
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /^team: 7 agents in this session/);
  assert.match(all.stdout, /  planner: 0\r?\n/);
  assert.match(all.stdout, /  haiku-worker: 2 \(haiku (medium|high) 1, haiku (medium|high) 1\)/);
  assert.match(all.stdout, /  reviewer: 2 \(sonnet high 1, opus high 1\)|  reviewer: 2 \(opus high 1, sonnet high 1\)/);
  assert.match(all.stdout, /  Explore: 1 \(haiku [1]\)/);
  assert.match(all.stdout, /  plan-critic: 1 \(sonnet high 1\)/);
  assert.match(all.stdout, /  opus-worker: 1 \(opus medium 1\)/);
  const later = tool(['team', '--session', sid3, '--since', '2025-01-01T00:00:00Z']);
  assert.match(later.stdout, /^team: 6 agents since /);
  assert.doesNotMatch(later.stdout, /Explore/);
});

test('team counts an agent from its first own message, not from an older queued one', () => {
  const sid5 = 'queuedsid';
  const sub5 = path.join(config, 'projects', 'p', sid5, 'subagents');
  fs.mkdirSync(sub5, { recursive: true });
  const lines = [{ type: 'data-flow-records' }, { type: 'attachment', attachment: { type: 'queued_command', text: 'x' }, timestamp: '2020-01-01T00:00:00Z' }, { type: 'user', message: { content: 'y'.repeat(9000) }, timestamp: '2030-01-01T00:00:00Z' }];
  fs.writeFileSync(path.join(sub5, 'agent-q1.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  fs.writeFileSync(path.join(sub5, 'agent-q1.meta.json'), JSON.stringify({ agentType: 'reviewer', model: 'sonnet', effort: 'high' }));
  const { stdout } = tool(['team', '--session', sid5, '--since', '2025-01-01T00:00:00Z']);
  assert.match(stdout, /^team: 1 agents since /);
  assert.match(stdout, /  opus-worker: 0/);
});

test('team lists workflow agents with the model and effort of their replies', () => {
  const sid4 = 'wfsid';
  const run = path.join(config, 'projects', 'p', sid4, 'subagents', 'workflows', 'wf_1');
  fs.mkdirSync(run, { recursive: true });
  const reply = (model, effort) => ({ type: 'assistant', effort, message: { model, content: [] } });
  const agents = {
    a: ['haiku-worker', reply('claude-haiku', 'medium')],
    b: ['haiku-worker', reply('claude-haiku', 'medium')],
    c: ['reviewer', reply('claude-haiku', 'low'), reply('claude-sonnet', 'low')],
    d: ['reviewer'],
  };
  for (const [id, [agentType, ...replies]] of Object.entries(agents)) {
    const lines = [{ type: 'user', timestamp: '2030-01-01T00:00:00Z' }, { type: 'api-request-shape', model: 'claude-opus', effort: 'max' }, ...replies];
    fs.writeFileSync(path.join(run, `agent-${id}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n'));
    fs.writeFileSync(path.join(run, `agent-${id}.meta.json`), JSON.stringify({ agentType, model: 'opus' }));
  }
  const r = tool(['team', '--session', sid4]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /workflow wf_1: 4 agents\r?\n  haiku-worker: haiku medium 2\r?\n  reviewer: haiku\+sonnet low 1, no reply 1/);
  assert.doesNotMatch(tool(['team', '--session', sid4, '--since', '2031-01-01T00:00:00Z']).stdout, /workflow/);
});

test('newest files skip node_modules, .git and folders deeper than 5 levels', () => {
  const logs = path.join(root, 'biglogs');
  const shallow = path.join(logs, 'a', 'run.log');
  const hidden = [path.join(logs, 'node_modules', 'x.js'), path.join(logs, '.git', 'index'), path.join(logs, 'b', 'c', 'd', 'e', 'f', 'deep.log')];
  for (const file of [shallow, ...hidden]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'x');
  }
  const old = new Date(Date.now() - 5 * 60000);
  fs.utimesSync(shallow, old, old);
  const r = tool(['status', '--no-procs', '--logs', logs]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /run\.log/);
  assert.doesNotMatch(r.stdout, /x\.js|index|deep\.log/);
});

test('an unfinished agent quiet for over an hour is gone, not stalled', () => {
  setAges(0, 0, 90);
  const r = tool(['status', '--no-procs']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /W2 slow .*gone \(never finished, likely stopped\)/);
  assert.equal(lastLine(r.stdout), 'all active');
  const longer = tool(['status', '--no-procs', '--gone', '120']);
  assert.match(lastLine(longer.stdout), /^STALLED: W2 slow, quiet (89|90) min$/);
});
