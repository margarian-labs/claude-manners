import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as merge from '../../sync/lib/settings-merge.mjs';
import { planPart } from '../../sync/lib/install.mjs';
import { walk, journal, hashFile, readJournal } from '../../sync/lib/fsx.mjs';
import { load, newRun, runDirOf, save } from '../../sync/lib/state.mjs';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SAVED = { ...process.env };
const ENV_KEYS = ['CLAUDE_SETUP_TEST', 'CLAUDE_SETUP_TEST_ROOT', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'];

let root;
let cfg;
let origin;
let owner;
let user;
let fake;
let engineCli;
let c1;
let c2;

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const write = (rel, text, base) => {
  const p = path.join(base, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};
const read = (rel, base = cfg) => fs.readFileSync(path.join(base, rel), 'utf8');
const exists = (rel, base = cfg) => fs.existsSync(path.join(base, rel));
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const entry = (id, extra) => ({
  id, title: id, group: 'tools', level: 'optional', summary: `The ${id} part.`, details: `The ${id} part does one small thing for the tests, and changes only the files it lists.`, use: 'auto', trigger: '', needs: [], files: [], settings: [], rules: [], mcp: [], plugins: [], values: [],
  user_steps: [], machine_steps: [], verify: [], tokens_always_on: { value: null, how: 'not measured yet' }, quality: 'tried', risk: 'Test part, no code runs.', ask_alone: false, license: null, ...extra,
});
const putEntry = (e) => write(`catalog/${e.id}.json`, JSON.stringify(e, null, 2), owner);
const proposal = (id, meta, what = 'Something changes.') => write(`proposals/${id}.md`, [
  '---',
  `id: ${id}`,
  `title: ${meta.title}`,
  `kind: ${meta.kind}`,
  'level: recommended',
  `part: ${meta.part}`,
  'touches:',
  ...meta.touches.map((t) => `  - ${t}`),
  'tokens_always_on: "+10"',
  'quality: tried',
  `risk: ${meta.risk || 'Test change, no code runs.'}`,
  'undo: Roll back to the previous version.',
  '---',
  '',
  '## What changes',
  '',
  what,
  '',
  '## Why',
  '',
  'Because the test needs it.',
  '',
].join('\n'), owner);
const release = (msg, tag) => {
  git(['add', '-A'], owner);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg], owner);
  git(['tag', '-a', tag, '-m', msg], owner);
  git(['push', '-q', 'origin', 'main', '--tags'], owner);
  return git(['rev-parse', 'HEAD'], owner);
};

function cli(args, { dir = cfg, exe = engineCli, input } = {}) {
  const r = spawnSync(process.execPath, [exe, ...args, '--json'], {
    encoding: 'utf8',
    input,
    env: { ...process.env, CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: root, CLAUDE_SETUP_TEST_HOME: path.join(root, 'home'), CLAUDE_SETUP_TEST_FAKE: fake, CLAUDE_CONFIG_DIR: dir },
  });
  let json;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    throw new Error(`not JSON (exit ${r.status}): ${r.stdout}\n${r.stderr}`);
  }
  return { code: r.status, json, stderr: r.stderr };
}
const ok = (r) => {
  assert.equal(r.code, 0, JSON.stringify(r.json, null, 1));
  return r.json;
};
const needsAnswer = (r) => {
  assert.equal(r.code, 2, JSON.stringify(r.json, null, 1));
  assert.equal(r.json.status, 'needs-answer');
  return r.json.questions;
};
const fakeSet = (o) => fs.writeFileSync(fake, JSON.stringify({ ...JSON.parse(fs.readFileSync(fake, 'utf8')), ...o }));
const fakeGet = () => JSON.parse(fs.readFileSync(fake, 'utf8'));
const calls = (...prefix) => (fakeGet().calls || []).filter((c) => prefix.every((p, i) => c[i + 1] === p));
const stateOf = (dir = cfg) => JSON.parse(fs.readFileSync(path.join(dir, 'state', 'claude-manners', 'state.json'), 'utf8'));
const snap = (dir = cfg) => {
  const out = {};
  for (const rel of walk(dir)) if (!rel.startsWith('state/claude-manners/')) out[rel] = sha(fs.readFileSync(path.join(dir, rel)));
  return out;
};

const alpha = (v) => entry('alpha', {
  group: 'hooks', level: 'recommended',
  files: [
    { src: 'payload/hooks/alpha.js', dest: 'hooks/alpha.js', mode: 'rendered' },
    { src: 'payload/hooks/plain.sh', dest: 'hooks/plain.sh', mode: 'managed' },
  ],
  rules: ['payload/rules/claude-manners--alpha.md'],
  settings: ['payload/settings/alpha.json'],
  values: [
    { key: 'LABELS', file: 'hooks/alpha.js', ask: 'Labels as JSON', default: '{}' },
    { key: 'who', file: 'rules/claude-manners--alpha.md', ask: 'Your name', default: 'World' },
  ],
  verify: ['node -e "process.exit(0)"'],
  risk: v >= 2 ? 'Runs a hook at session start.' : 'Test part.',
});
const beta = entry('beta', {
  group: 'agents', level: 'recommended',
  files: [{ src: 'payload/agents/b.md', dest: 'agents/b.md', mode: 'rendered' }],
  rules: ['payload/rules/claude-manners--beta.md'],
  values: [
    { key: 'planner_agent_model', file: 'agents/b.md', frontmatter: 'model', ask: 'Model for the planner', default: 'fable' },
    { key: 'planner_model', file: 'rules/claude-manners--beta.md', ask: 'Planner name', default: 'Fable 5.2' },
  ],
});
const gamma = entry('gamma', {
  group: 'integrations',
  files: [{ src: 'payload/tools/gamma.txt', dest: 'tools/gamma.txt', mode: 'rendered' }],
  mcp: [{ name: 'gamma-mcp', config: { command: 'node', args: ['g.js'] } }],
  values: [{ key: 'gname', file: 'tools/gamma.txt', ask: 'Gamma name', default: 'gee' }],
  user_steps: ['Make a gamma account.'],
  machine_steps: ['Set up {{gname}} on this PC.'],
  verify: ['test -f tools/gamma.txt'],
});
const engine = entry('sync-engine', {
  group: 'tools', level: 'recommended', needs: ['cmd:node', 'cmd:git'],
  files: [
    { src: 'sync', dest: 'tools/claude-manners/sync', mode: 'managed' },
    { src: 'sync/skill', dest: 'skills/claude-manners-sync', mode: 'managed' },
  ],
});

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-cli-'));
  Object.assign(process.env, { CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: root, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' });
  cfg = path.join(root, 'config');
  origin = path.join(root, 'origin.git');
  owner = path.join(root, 'owner');
  user = path.join(root, 'user');
  fake = path.join(root, 'fake-claude.json');
  fs.writeFileSync(fake, JSON.stringify({ version: '2.1.100 (Claude Code)', fable: false, mcp: {}, calls: [] }));
  fs.mkdirSync(owner, { recursive: true });
  git(['init', '-q', '--bare', '-b', 'main', origin], root);
  git(['init', '-q', '-b', 'main'], owner);
  git(['config', 'core.autocrlf', 'false'], owner);
  git(['remote', 'add', 'origin', origin], owner);

  fs.cpSync(path.join(PROJECT, 'sync'), path.join(owner, 'sync'), { recursive: true });
  write('payload/hooks/alpha.js', 'const LABELS = {};\nmodule.exports = { LABELS };\n', owner);
  write('payload/hooks/plain.sh', 'echo plain v1\n', owner);
  write('payload/rules/claude-manners--alpha.md', 'Hello {{who}} v1\n', owner);
  write('payload/rules/claude-manners--core.md', 'Core rule\n', owner);
  write('payload/settings/alpha.json', JSON.stringify({ env: { ALPHA_KEY: '1' } }), owner);
  write('payload/agents/b.md', '---\nname: b\nmodel: fable\n---\nagent body v1\n', owner);
  write('payload/rules/claude-manners--beta.md', 'Planner is {{planner_model}}.\n', owner);
  write('payload/settings/bypass.json', JSON.stringify({ permissions: { defaultMode: 'bypassPermissions' } }), owner);
  write('payload/settings/skill-overrides.json', JSON.stringify({ skillOverrides: { 'fewer-permission-prompts': 'off', 'plugin-authoring': 'off', init: 'user-invocable-only', 'security-review': 'user-invocable-only', simplify: 'user-invocable-only', schedule: 'user-invocable-only', 'keybindings-help': 'user-invocable-only', architecture: 'off', 'not-installed-skill': 'off' } }), owner);
  write('payload/skills/architecture/SKILL.md', 'architecture skill\n', owner);
  putEntry(engine);
  putEntry(alpha(1));
  putEntry(beta);
  putEntry(entry('bypass', { group: 'settings', level: 'recommended', settings: ['payload/settings/bypass.json'], ask_alone: true, risk: 'Runs every command without asking.' }));
  putEntry(entry('delta', { group: 'tools', needs: ['cmd:no-such-command-xyz'] }));
  putEntry(entry('epsilon', { group: 'tools', needs: ['part:alpha'] }));
  for (let i = 1; i <= 12; i++) write(`payload/zeta/doc${String(i).padStart(2, '0')}.md`, `doc ${i}\n${'a long documentation line that fills the card with text\n'.repeat(50)}`, owner);
  write('payload/zeta/run.js', "console.log('zeta');\n", owner);
  putEntry(entry('zeta', { group: 'skills', files: [{ src: 'payload/zeta', dest: 'skills/zeta', mode: 'managed' }] }));
  putEntry(entry('core-rules', { group: 'rules', level: 'recommended', rules: ['payload/rules/claude-manners--core.md'] }));
  putEntry(entry('skill-overrides', { group: 'settings', level: 'recommended', settings: ['payload/settings/skill-overrides.json'] }));
  putEntry(entry('skill-architecture', { group: 'skills', files: [{ src: 'payload/skills/architecture', dest: 'skills/architecture', mode: 'managed' }] }));
  proposal('p-v1-note', { title: 'An old note', kind: 'change', part: 'alpha', touches: ['hooks/plain.sh'] });
  c1 = release('Version one', 'v1');

  write('payload/hooks/plain.sh', 'echo plain v2\n', owner);
  write('payload/settings/alpha.json', JSON.stringify({ env: { ALPHA_KEY: '1', NEW_KEY: '2' } }), owner);
  write('payload/agents/b.md', '---\nname: b\nmodel: fable\n---\nagent body v2\n', owner);
  write('payload/tools/gamma.txt', 'gamma is {{gname}}\n', owner);
  putEntry(alpha(2));
  putEntry(gamma);
  proposal('p-alpha-hook', { title: 'Better hook', kind: 'change', part: 'alpha', touches: ['hooks/plain.sh', '/env/NEW_KEY'], risk: 'Runs a hook at session start.' });
  proposal('p-beta-agent', { title: 'Sharper agent', kind: 'change', part: 'beta', touches: ['agents/b.md'] });
  proposal('p-gamma-add', { title: 'Add gamma', kind: 'add', part: 'new:gamma', touches: ['tools/gamma.txt', '/mcpServers/gamma-mcp'], risk: 'Adds an MCP server.' });
  proposal('p-delta-change', { title: 'Change delta', kind: 'change', part: 'delta', touches: ['tools/delta.txt'] });
  c2 = release('Version two', 'v2');

  git(['clone', '-q', '-c', 'core.autocrlf=false', '--branch', 'main', origin, user], root);
  git(['reset', '-q', '--hard', c1], user);
  git(['config', 'core.autocrlf', 'false'], user);
  write('notes/user.txt', 'user notes\r\n', cfg);
  write('hooks/plain.sh', 'user original\r\n', cfg);
  write('skills/mine/SKILL.md', 'my skill\n', cfg);
  write('settings.json', JSON.stringify({ theme: 'dark', env: { USER_KEY: '1' } }, null, 2) + '\n', cfg);
  engineCli = path.join(cfg, 'tools', 'claude-manners', 'sync', 'sync.mjs');
});

after(() => {
  for (const k of ENV_KEYS) {
    if (SAVED[k] === undefined) delete process.env[k];
    else process.env[k] = SAVED[k];
  }
  fs.rmSync(root, { recursive: true, force: true });
});

let snapStart;
let snapInstalled;
let snapPre;
let snapV2;

test('test mode refuses a config dir outside the test root', () => {
  const outside = path.join(os.tmpdir(), `cs-outside-${process.pid}`);
  const r = cli(['status'], { dir: outside, exe: path.join(PROJECT, 'sync', 'sync.mjs') });
  assert.equal(r.code, 1);
  assert.match(r.json.error, /outside CLAUDE_SETUP_TEST_ROOT/);
  assert.equal(fs.existsSync(outside), false);
});

test('bootstrap: installs only the engine and the skill, records the clone', () => {
  snapStart = snap();
  const first = cli(['bootstrap', '--repo', user], { exe: path.join(user, 'sync', 'sync.mjs') });
  const j = ok(first);
  assert.equal(j.command, 'bootstrap');
  assert.ok(exists('tools/claude-manners/sync/sync.mjs'));
  assert.ok(exists('tools/claude-manners/sync/lib/state.mjs'));
  assert.ok(exists('skills/claude-manners-sync/SKILL.md'));
  assert.equal(read('hooks/plain.sh'), 'user original\r\n');
  const s = stateOf();
  assert.equal(path.resolve(s.repo.path), path.resolve(user));
  assert.equal(s.repo.commit, null);
  assert.deepEqual(Object.keys(s.parts), ['sync-engine']);
  assert.ok(s.engine.sha256);
  assert.equal(s.runs.at(-1).status, 'done');
  const now = snap();
  const added = Object.keys(now).filter((k) => !(k in snapStart));
  assert.ok(added.every((k) => k.startsWith('tools/claude-manners/sync/') || k.startsWith('skills/claude-manners-sync/')), added.join(', '));
  for (const k of Object.keys(snapStart)) assert.equal(now[k], snapStart[k]);
  const again = ok(cli(['bootstrap', '--repo', user]));
  assert.equal(again.result.written.length, 0);
});

test('catalog --json: groups, ticked recommended, hidden parts, ask_alone, first run', () => {
  const j = ok(cli(['catalog']));
  assert.equal(j.first_run, true);
  const parts = Object.fromEntries(j.groups.flatMap((g) => g.parts.map((p) => [p.id, { ...p, group: g.group }])));
  assert.ok(!('sync-engine' in parts));
  assert.equal(parts.alpha.ticked, true);
  assert.equal(parts.alpha.group, 'hooks');
  assert.ok(!('values' in parts.alpha) && !('changes' in parts.bypass));
  assert.equal(parts.bypass.ask_alone, true);
  assert.equal(parts['skill-architecture'].ticked, false);
  assert.ok(!('delta' in parts));
  assert.deepEqual(j.hidden.map((h) => [h.id, h.unmet]), [['delta', ['cmd:no-such-command-xyz']]]);
  assert.ok(!('gamma' in parts));
  assert.deepEqual(parts.epsilon.requires_parts, ['alpha']);
  assert.equal(parts.epsilon.ticked, false);

  const d = ok(cli(['catalog', '--parts', 'alpha,bypass']));
  const dp = Object.fromEntries(d.groups.flatMap((g) => g.parts.map((p) => [p.id, p])));
  assert.deepEqual(dp.alpha.values.map((v) => v.key), ['LABELS', 'who']);
  assert.equal(dp.bypass.changes, 'Runs every command without asking.');
  assert.equal(dp.alpha.quality, 'tried');
  assert.ok(!('changes' in dp.epsilon));
});

test('first run: install of 2 parts needs the risky confirm, then records every proposal as baseline', () => {
  snapInstalled = null;
  const before = snap();
  const q = needsAnswer(cli(['install', '--parts', 'alpha,beta']));
  const risky = q.find((x) => x.kind === 'risky');
  assert.equal(risky.id, 'alpha');
  assert.deepEqual(risky.pointers, ['/env/ALPHA_KEY']);
  assert.deepEqual(snap(), before);

  const r = cli(['install', '--parts', 'alpha,beta', '--confirm-risky', 'alpha', '--values', 'LABELS={"a":"A"}', '--values', 'who=Ann']);
  const j = ok(r);
  assert.deepEqual(j.baseline, ['p-v1-note']);
  assert.equal(read('hooks/plain.sh'), 'echo plain v1\n');
  assert.equal(read('hooks/alpha.js'), 'const LABELS = {"a":"A"};\nmodule.exports = { LABELS };\n');
  assert.equal(read('rules/claude-manners--alpha.md'), 'Hello Ann v1\n');
  assert.match(read('agents/b.md'), /^model: fable$/m);
  assert.equal(read('rules/claude-manners--beta.md'), 'Planner is Fable 5.2.\n');
  const s = stateOf();
  assert.equal(s.answers['p-v1-note'].answer, 'baseline');
  assert.equal(s.repo.commit, c1);
  assert.equal(s.repo.tag, 'v1');
  assert.deepEqual(Object.keys(s.parts).sort(), ['alpha', 'beta', 'sync-engine']);
  assert.equal(s.values.planner_model, undefined);
  assert.equal(s.files['hooks/plain.sh'].existed_before, true);
  assert.equal(fs.readFileSync(path.join(cfg, ...s.files['hooks/plain.sh'].backup.split('/')), 'utf8'), 'user original\r\n');
  const settings = JSON.parse(read('settings.json'));
  assert.deepEqual(settings, { theme: 'dark', env: { USER_KEY: '1', ALPHA_KEY: '1' } });
  assert.equal(read('notes/user.txt'), 'user notes\r\n');
  assert.equal(read('skills/mine/SKILL.md'), 'my skill\n');
  assert.equal(calls('-p').length, 0);
  assert.equal(fakeGet().calls.every((c) => c[0] === 'claude'), true);
  snapInstalled = snap();
});

test('status --json: clone, version, pending, no crash', () => {
  const j = ok(cli(['status']));
  assert.equal(j.repo.tag, 'v1');
  assert.equal(j.parts, 3);
  assert.equal(j.pending, 0);
  assert.equal(j.crashed, null);
  assert.deepEqual(j.held, []);
  assert.equal(j.engine_update, false);
});

test('values: list, set, unknown key', () => {
  const j = ok(cli(['values']));
  assert.deepEqual(j.values.map((v) => v.key).sort(), ['LABELS', 'planner_agent_model', 'planner_model', 'who']);
  const set = ok(cli(['values', 'set', 'who=Bob']));
  assert.deepEqual(set.apply_with, ['alpha']);
  assert.equal(stateOf().values.who, 'Bob');
  ok(cli(['values', 'set', 'who=Ann']));
  assert.equal(cli(['values', 'set', 'nope=1']).code, 1);
});

test('apply (plan only) fetches v2 and lists a card for every proposal; writes nothing', () => {
  const before = snap();
  const j = ok(cli(['apply', '--cards']));
  assert.equal(j.mode, 'plan');
  assert.equal(j.repo.head, c2);
  assert.equal(j.repo.tag, 'v2');
  assert.deepEqual(j.pending.map((p) => p.id), ['p-alpha-hook', 'p-beta-agent', 'p-gamma-add']);
  const byId = Object.fromEntries(j.pending.map((p) => [p.id, p]));
  assert.deepEqual(byId['p-alpha-hook'].risky, ['/env/NEW_KEY']);
  assert.match(byId['p-alpha-hook'].card, /Better hook/);
  assert.match(byId['p-alpha-hook'].card, /\+echo plain v2/);
  assert.match(byId['p-alpha-hook'].card, /\+ \/env\/NEW_KEY = "2"/);
  assert.deepEqual(byId['p-beta-agent'].risky, []);
  assert.match(byId['p-beta-agent'].card, /\+agent body v2/);
  assert.deepEqual(byId['p-gamma-add'].risky, ['/mcpServers/gamma-mcp']);
  assert.match(byId['p-gamma-add'].card, /\+ mcp gamma-mcp/);
  assert.deepEqual(byId['p-gamma-add'].steps.map((s) => [s.kind, s.text]), [['user', 'Make a gamma account.'], ['machine', 'Set up gee on this PC.']]);
  assert.equal(byId['p-alpha-hook'].noop, false);
  assert.ok(!('part_card' in byId['p-alpha-hook']), 'an installed part needs no part card');
  assert.ok(byId['p-gamma-add'].part_card.startsWith('gamma (optional)\nWhat it is: The gamma part.\n'));
  assert.ok(byId['p-gamma-add'].part_card.includes('Adds the MCP server gamma-mcp.'));
  assert.deepEqual(snap(), before);
  assert.deepEqual(calls('mcp'), []);
  assert.equal(git(['rev-parse', 'HEAD'], user), c2);
  assert.equal(j.hidden.not_installed, 1);
  assert.equal(j.cards_omitted, false);
  assert.ok(j.pending.every((p) => p.card && p.files.length > 0));
  assert.deepEqual(ok(cli(['plan', '--proposals', 'p-beta-agent'])).pending.map((p) => p.id), ['p-beta-agent']);
  const bad = cli(['apply', '--proposals', 'nope']);
  assert.equal(bad.code, 1);
  assert.match(bad.json.error, /nope is not pending/);
  assert.deepEqual(snap(), before);
});

test('apply: a risky proposal without --confirm-risky and a local edit both stop with exit 2', () => {
  write('hooks/plain.sh', 'my own edit\n', cfg);
  snapPre = snap();
  const q = needsAnswer(cli(['apply', '--proposals', 'p-alpha-hook', '--answers', 'p-beta-agent=skip,p-gamma-add=later']));
  assert.deepEqual(q.map((x) => x.kind).sort(), ['local-edit', 'risky']);
  assert.equal(q.find((x) => x.kind === 'local-edit').dest, 'hooks/plain.sh');
  assert.deepEqual(snap(), snapPre);
  assert.equal(stateOf().answers['p-alpha-hook'], undefined);
});

test('apply with answers: accept installs only the accepted one, --keep holds the edited file, skip and later are recorded', () => {
  const j = ok(cli(['apply', '--proposals', 'p-alpha-hook', '--answers', 'p-beta-agent=skip,p-gamma-add=later', '--keep', 'hooks/plain.sh', '--confirm-risky', 'p-alpha-hook']));
  assert.deepEqual(j.accepted, ['p-alpha-hook']);
  assert.deepEqual(j.skipped, ['p-beta-agent']);
  assert.deepEqual(j.later, ['p-gamma-add']);
  assert.equal(read('hooks/plain.sh'), 'my own edit\n');
  assert.deepEqual(j.result.held, ['hooks/plain.sh']);
  assert.equal(JSON.parse(read('settings.json')).env.NEW_KEY, '2');
  assert.match(read('agents/b.md'), /agent body v1/);
  assert.equal(exists('tools/gamma.txt'), false);
  assert.deepEqual(calls('mcp'), []);
  const s = stateOf();
  assert.equal(s.files['hooks/plain.sh'].held, true);
  assert.equal(s.answers['p-alpha-hook'].answer, 'accept');
  assert.equal(s.answers['p-beta-agent'].answer, 'skip');
  assert.equal(s.answers['p-gamma-add'].answer, 'later');
  assert.equal(s.repo.tag, 'v2');
  assert.equal(s.parts.gamma, undefined);
  const next = ok(cli(['apply']));
  assert.deepEqual(next.pending.map((p) => p.id), ['p-gamma-add']);
  assert.deepEqual(next.pending[0].held ?? [], []);
});

test('rollback --last: plan lists the settings, the apply restores the exact earlier tree and keeps the person data', () => {
  const plan = ok(cli(['rollback', '--last', '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.deepEqual(plan.plan.files.map((f) => f.dest), ['settings.json']);
  const r = ok(cli(['rollback', '--last']));
  assert.equal(r.mode, 'applied');
  assert.deepEqual(snap(), snapPre);
  assert.deepEqual(JSON.parse(read('settings.json')), { theme: 'dark', env: { USER_KEY: '1', ALPHA_KEY: '1' } });
  assert.equal(read('hooks/plain.sh'), 'my own edit\n');
  const s = stateOf();
  assert.equal(s.answers['p-alpha-hook'], undefined);
  assert.equal(s.files['hooks/plain.sh'].held, false);
  assert.equal(s.repo.tag, 'v1');
  const again = ok(cli(['apply']));
  assert.deepEqual(again.pending.map((p) => p.id), ['p-alpha-hook', 'p-beta-agent', 'p-gamma-add']);
});

test('apply accept all: --overwrite replaces the edit (backed up); new part registers its MCP server through the fake runner', () => {
  const j = ok(cli(['apply', '--proposals', 'p-alpha-hook,p-beta-agent,p-gamma-add', '--overwrite', 'hooks/plain.sh', '--confirm-risky', 'p-alpha-hook,p-gamma-add']));
  assert.equal(read('hooks/plain.sh'), 'echo plain v2\n');
  assert.match(read('agents/b.md'), /agent body v2/);
  assert.equal(read('tools/gamma.txt'), 'gamma is gee\n');
  const run = stateOf().runs.at(-1);
  assert.equal(fs.readFileSync(path.join(runDirOf(run, cfg), 'files', 'hooks', 'plain.sh'), 'utf8'), 'my own edit\n');
  assert.deepEqual(calls('mcp', 'get'), [['claude', 'mcp', 'get', 'gamma-mcp']]);
  assert.deepEqual(calls('mcp', 'add-json'), [['claude', 'mcp', 'add-json', 'gamma-mcp', '{"command":"node","args":["g.js"]}', '-s', 'user']]);
  assert.deepEqual(fakeGet().mcp['gamma-mcp'], { command: 'node', args: ['g.js'] });
  const s = stateOf();
  assert.deepEqual(s.mcp['gamma-mcp'], { part: 'gamma', prev: { $absent: true } });
  assert.equal(s.parts.gamma.installed, true);
  assert.deepEqual(j.result.steps.map((x) => x.text), ['Make a gamma account.', 'Set up gee on this PC.']);
  assert.ok(!calls('plugin').length);
  snapV2 = snap();
});

test('verify runs the installed parts checks and looks for missing files', () => {
  const j = ok(cli(['verify']));
  assert.ok(j.results.every((r) => r.pass));
  assert.deepEqual(j.results.filter((r) => r.cmd !== 'installed files exist').map((r) => r.part), ['alpha', 'gamma']);
  assert.ok(j.results.some((r) => r.part === 'alpha' && r.cmd === 'installed files exist'));
  assert.deepEqual(j.notes, []);

  const file = path.join(cfg, 'hooks', 'plain.sh');
  const text = fs.readFileSync(file);
  fs.rmSync(file);
  const bad = cli(['verify']);
  fs.writeFileSync(file, text);
  assert.equal(bad.code, 1);
  assert.deepEqual(bad.json.results.filter((r) => !r.pass).map((r) => [r.part, r.output]), [['alpha', 'missing: hooks/plain.sh']]);
});


test('rollback --to v1: plan, then apply restores the exact v1 tree, removes the MCP server, re-offers the proposals', () => {
  const plan = ok(cli(['rollback', '--to', 'v1', '--plan']));
  assert.equal(plan.plan.target_tag, 'v1');
  assert.ok(plan.plan.files.some((f) => f.dest === 'tools/gamma.txt' && f.action === 'delete'));
  assert.deepEqual(plan.plan.mcp.map((m) => [m.name, m.action]), [['gamma-mcp', 'remove']]);
  const r = ok(cli(['rollback', '--to', 'v1']));
  assert.deepEqual(r.result.mcp, [{ name: 'gamma-mcp', action: 'removed' }]);
  assert.deepEqual(calls('mcp', 'remove'), [['claude', 'mcp', 'remove', 'gamma-mcp', '-s', 'user']]);
  assert.deepEqual(fakeGet().mcp, {});
  assert.deepEqual(stateOf().mcp, {});
  assert.deepEqual(snap(), snapInstalled);
  const s = stateOf();
  assert.equal(s.repo.tag, 'v1');
  assert.equal(s.answers['p-alpha-hook'].answer, 'rolled-back');
  assert.equal(s.parts.gamma, undefined);
  assert.equal(JSON.parse(read('settings.json')).env.NEW_KEY, undefined);
  assert.equal(read('notes/user.txt'), 'user notes\r\n');
  assert.equal(read('skills/mine/SKILL.md'), 'my skill\n');
  const next = ok(cli(['apply']));
  assert.deepEqual(next.pending.map((p) => p.id), ['p-alpha-hook', 'p-beta-agent', 'p-gamma-add']);
});

test('undo of the rollback (--redo) returns to the v2 tree and puts the MCP server back', () => {
  const r = ok(cli(['rollback', '--redo']));
  assert.deepEqual(r.result.mcp, [{ name: 'gamma-mcp', action: 'added' }]);
  assert.deepEqual(snap(), snapV2);
  assert.deepEqual(fakeGet().mcp['gamma-mcp'], { command: 'node', args: ['g.js'] });
  const s = stateOf();
  assert.equal(s.repo.tag, 'v2');
  assert.equal(s.mcp['gamma-mcp'].part, 'gamma');
  assert.equal(s.answers['p-alpha-hook'].answer, 'accept');
});

test('MCP: a server that already exists is never overwritten; a failed add leaves no record', () => {
  const cfgB = path.join(root, 'config-mcp');
  write('settings.json', '{}\n', cfgB);
  const opts = { dir: cfgB };
  ok(cli(['bootstrap', '--repo', user], opts));
  fakeSet({ mcp: { 'gamma-mcp': { command: 'mine' } } });
  const before = calls('mcp', 'add-json').length;
  const p1 = cli(['plan', '--parts', 'gamma', '--repo', user], opts);
  assert.equal(p1.code, 0);
  assert.deepEqual(p1.json.parts[0].risky, ['/mcpServers/gamma-mcp']);
  const q = needsAnswer(cli(['install', '--parts', 'gamma', '--repo', user], opts));
  assert.equal(q[0].kind, 'risky');
  const j = ok(cli(['install', '--parts', 'gamma', '--confirm-risky', 'gamma', '--repo', user], opts));
  assert.equal(calls('mcp', 'add-json').length, before);
  assert.deepEqual(fakeGet().mcp['gamma-mcp'], { command: 'mine' });
  assert.deepEqual(stateOf(cfgB).mcp, {});
  assert.match(j.result.warnings.join('\n'), /already exists/);

  fakeSet({ mcp: {}, mcpFail: true });
  ok(cli(['install', '--parts', 'gamma', '--confirm-risky', 'gamma', '--repo', user], opts));
  assert.deepEqual(stateOf(cfgB).mcp, {});
  fakeSet({ mcpFail: false });
});

test('versions: tags with messages and the runs', () => {
  const j = ok(cli(['versions']));
  assert.deepEqual(j.tags.map((t) => [t.tag, t.message, t.current]), [['v2', 'Version two', true], ['v1', 'Version one', false]]);
  assert.ok(j.runs.length >= 6);
  assert.ok(j.runs.every((r) => ['apply', 'rollback'].includes(r.kind) && r.status));
  assert.ok(j.runs.some((r) => r.kind === 'rollback'));
  assert.equal(ok(cli(['rollback', '--runs', '2', '--plan'])).plan.undone_runs.length, 2);
});

test('a crashed run is reported by status, blocks apply, can be finished or undone', () => {
  const cfgC = path.join(root, 'config-crash');
  write('notes/mine.txt', 'mine\n', cfgC);
  const opts = { dir: cfgC };
  ok(cli(['bootstrap', '--repo', user], opts));
  const before = snap(cfgC);
  const crash = () => {
    const st = load(cfgC);
    const run = newRun(st, 'apply', null, c1, cfgC);
    save(st, cfgC);
    write('hooks/half.txt', 'half\n', cfgC);
    journal(runDirOf(run, cfgC), { ev: 'file', action: 'write', dest: 'hooks/half.txt', existed: false, backup: null, hashBefore: null, hashAfter: hashFile(path.join(cfgC, 'hooks/half.txt')) });
    st.files['hooks/half.txt'] = { hash: hashFile(path.join(cfgC, 'hooks/half.txt')), commit: c1, part: 'sync-engine', mode: 'managed', existed_before: false, backup: null, held: false };
    save(st, cfgC);
    return run;
  };
  const run = crash();
  const s = ok(cli(['status'], opts));
  assert.equal(s.crashed.run, run.id);
  const q = needsAnswer(cli(['apply', '--no-fetch'], opts));
  assert.equal(q[0].kind, 'crash');
  assert.deepEqual(q[0].options, ['finish', 'undo']);
  const plan = ok(cli(['rollback', '--crashed', '--plan'], opts));
  assert.deepEqual(plan.plan.files.map((f) => [f.dest, f.action]), [['hooks/half.txt', 'delete']]);
  ok(cli(['rollback', '--crashed'], opts));
  assert.deepEqual(snap(cfgC), before);
  assert.equal(ok(cli(['status'], opts)).crashed, null);

  const run2 = crash();
  const fin = ok(cli(['apply', '--no-fetch', '--crash', 'finish'], opts));
  assert.equal(fin.mode, 'plan');
  assert.equal(stateOf(cfgC).runs.find((r) => r.id === run2.id).status, 'done');
  assert.equal(ok(cli(['status'], opts)).crashed, null);
});

const zetaRun = "console.log('zeta');\n";
const zetaNew = Array.from({ length: 11 }, (_, i) => `skills/zeta/doc${String(i + 2).padStart(2, '0')}.md`);
function packInstall(dir) {
  write('hooks/plain.sh', 'echo plain v1\n', dir);
  write('agents/b.md', '---\nname: b\nmodel: fable\n---\nagent body v1\n', dir);
  write('hooks/alpha.js', 'const LABELS = {"mine":1};\nmodule.exports = { LABELS };\n', dir);
  write('skills/zeta/run.js', zetaRun, dir);
  write('skills/zeta/doc01.md', 'my own doc\n', dir);
  write('rules/setup-pack/core.md', 'pack core rules\n', dir);
  write('rules/setup-pack/other.md', 'my edited other\n', dir);
  write('notes/mine.txt', 'mine\n', dir);
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', dir);
}

test('adopt: takes over a pack install, brings every file of the taken-over parts to HEAD, keeps edits and own files', () => {
  const plain = 'echo plain v1\n';
  const agent = '---\nname: b\nmodel: fable\n---\nagent body v1\n';
  const mig = [
    { pack: '05-skills/zeta/run.js', repo: 'payload/zeta/run.js', installed_at: 'skills/zeta/run.js', sha256: sha(zetaRun), sha256_lf: sha(zetaRun) },
    { pack: '01-rules/core.md', repo: null, installed_at: 'rules/setup-pack/core.md', sha256: sha('pack core rules\n') },
    { pack: '01-rules/other.md', repo: null, installed_at: 'rules/setup-pack/other.md', sha256: sha('original other\n') },
    { pack: '03-hooks/plain.sh', repo: 'payload/hooks/plain.sh', installed_at: 'hooks/plain.sh', sha256: sha(plain), sha256_lf: sha(plain) },
    { pack: '04-agents/b.md', repo: 'payload/agents/b.md', installed_at: 'agents/b.md', sha256: sha(agent), sha256_lf: sha(agent) },
    { pack: '03-hooks/alpha.js', repo: 'payload/hooks/alpha.js', installed_at: 'hooks/alpha.js', sha256: sha('const LABELS = {};\nmodule.exports = { LABELS };\n'), sha256_lf: sha('const LABELS = {};\nmodule.exports = { LABELS };\n') },
    { pack: '03-hooks/gone.sh', repo: 'payload/hooks/plain.sh', installed_at: 'hooks/gone.sh', sha256: 'x', sha256_lf: 'x' },
    { pack: '02-settings/frag.json', repo: 'payload/settings/alpha.json', installed_at: null, sha256: 'y', sha256_lf: 'y' },
  ];
  const cfgA = path.join(root, 'config-adopt');
  packInstall(cfgA);
  const pre = snap(cfgA);
  const opts = { dir: cfgA };
  write('migrations/pack-2026-11-21.json', JSON.stringify(mig, null, 2), owner);
  git(['add', '-A'], owner);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the migration map'], owner);
  git(['push', '-q', 'origin', 'main'], owner);
  git(['fetch', '-q', '--tags'], user);
  git(['merge', '-q', '--ff-only'], user);

  const exe = path.join(user, 'sync', 'sync.mjs');
  const written = ['agents/b.md', 'hooks/plain.sh', ...zetaNew].sort();
  const dry = ok(cli(['adopt', '--plan', '--repo', user], { ...opts, exe }));
  assert.equal(dry.mode, 'plan');
  assert.deepEqual(dry.files_written, written);
  assert.deepEqual(dry.own_files_kept, ['skills/zeta/doc01.md']);
  assert.deepEqual(dry.part_list.map((x) => x.id).sort(), [...dry.parts].sort());
  assert.deepEqual(dry.part_list.find((x) => x.id === 'beta'), { id: 'beta', title: 'beta', summary: 'The beta part.', files_written: 2 });
  assert.equal(dry.part_list.reduce((n, x) => n + x.files_written, 0), dry.files_written.length + dry.rules_written.length);
  assert.deepEqual(snap(cfgA), pre);

  const j = ok(cli(['adopt', '--repo', user], { ...opts, exe }));
  assert.equal(j.from, 'pack-2026-11-21');
  assert.deepEqual(j.report.managed.sort(), ['agents/b.md', 'hooks/plain.sh', 'skills/zeta/run.js']);
  assert.deepEqual(j.report.held, ['hooks/alpha.js']);
  assert.deepEqual(j.files_written, written);
  assert.deepEqual(j.own_files_kept, ['skills/zeta/doc01.md']);
  assert.deepEqual(j.settings_not_applied, [{ part: 'alpha', pointers: ['/env/ALPHA_KEY', '/env/NEW_KEY'] }]);
  assert.deepEqual(j.edited_rules, ['rules/setup-pack/other.md']);
  assert.deepEqual(j.kept_rules, ['rules/other.md']);
  assert.equal(read('rules/other.md', cfgA), 'my edited other\n');
  assert.equal(read('hooks/plain.sh', cfgA), 'echo plain v2\n');
  assert.match(read('agents/b.md', cfgA), /agent body v2/);
  for (const f of zetaNew) assert.ok(exists(f, cfgA), f);
  const s = stateOf(cfgA);
  assert.equal(s.files['hooks/plain.sh'].held, false);
  assert.equal(s.files['hooks/plain.sh'].existed_before, false);
  assert.equal(s.files['hooks/plain.sh'].part, 'alpha');
  assert.equal(s.files['hooks/plain.sh'].hash, sha('echo plain v2\n'));
  assert.equal(s.files['agents/b.md'].part, 'beta');
  assert.equal(s.files['hooks/alpha.js'].held, true);
  assert.equal(s.files['hooks/alpha.js'].hash, sha('const LABELS = {};\nmodule.exports = { LABELS };\n'));
  assert.equal(s.files['skills/zeta/doc01.md'].held, true);
  assert.equal(s.files['skills/zeta/doc01.md'].existed_before, true);
  assert.equal(s.runs.at(-1).kind, 'adopt');
  assert.equal(s.runs.at(-1).status, 'done');
  assert.equal(exists('rules/setup-pack', cfgA), false);
  assert.equal(read('rules/claude-manners--core.md', cfgA), 'Core rule\n');
  assert.deepEqual(Object.keys(s.parts).sort(), ['alpha', 'beta', 'core-rules', 'zeta']);
  const runFiles = path.join(runDirOf(s.runs.at(-1), cfgA), 'files');
  assert.equal(fs.readFileSync(path.join(runFiles, 'rules', 'setup-pack', 'other.md'), 'utf8'), 'my edited other\n');
  assert.equal(fs.readFileSync(path.join(runFiles, 'hooks', 'plain.sh'), 'utf8'), plain);
  for (const k of ['hooks/alpha.js', 'notes/mine.txt', 'settings.json', 'skills/zeta/doc01.md', 'skills/zeta/run.js']) assert.equal(snap(cfgA)[k], pre[k]);
  assert.equal(ok(cli(['status'], opts)).files_check, 'done');
  const undo = ok(cli(['rollback', '--last'], opts));
  assert.equal(undo.mode, 'applied');
  assert.deepEqual(snap(cfgA), pre);
});

test('skill-overrides: all 7 built-in names are kept, an uninstalled non-built-in skill is dropped, an installed one is kept', () => {
  const cfgS = path.join(root, 'config-skills');
  write('settings.json', '{}\n', cfgS);
  ok(cli(['install', '--parts', 'skill-overrides', '--repo', user], { dir: cfgS }));
  const o = JSON.parse(read('settings.json', cfgS)).skillOverrides;
  assert.deepEqual(Object.keys(o).sort(), ['fewer-permission-prompts', 'init', 'keybindings-help', 'plugin-authoring', 'schedule', 'security-review', 'simplify']);

  const cfgT = path.join(root, 'config-skills2');
  write('settings.json', '{}\n', cfgT);
  ok(cli(['install', '--parts', 'skill-overrides,skill-architecture', '--repo', user], { dir: cfgT }));
  const o2 = JSON.parse(read('settings.json', cfgT)).skillOverrides;
  assert.equal(o2.architecture, 'off');
  assert.ok(!('not-installed-skill' in o2));
  assert.equal(Object.keys(o2).length, 8);
  assert.ok(exists('skills/architecture/SKILL.md', cfgT));
});

test('planPart keeps the 7 built-in skill names for any caller (library level)', () => {
  const cfgL = path.join(root, 'config-lib');
  write('settings.json', '{}\n', cfgL);
  const e = entry('skill-overrides', { settings: ['payload/settings/skill-overrides.json'] });
  const plan = planPart(e, { repo: user, commit: c1, state: load(cfgL), configDir: cfgL, home: path.join(root, 'home'), merge, installedSkills: new Set(['architecture']) });
  const keys = Object.keys(plan.settings[0].fragment.skillOverrides).sort();
  assert.deepEqual(keys, ['architecture', 'fewer-permission-prompts', 'init', 'keybindings-help', 'plugin-authoring', 'schedule', 'security-review', 'simplify']);
});

test('engine update: reported alone, blocks apply, installs alone, then sync continues', () => {
  write('sync/INTERFACES.md', `${fs.readFileSync(path.join(owner, 'sync', 'INTERFACES.md'), 'utf8')}\nEngine v3 note.\n`, owner);
  release('Version three', 'v3');
  assert.equal(ok(cli(['status'])).engine_update, false);
  const j = ok(cli(['apply']));
  assert.equal(j.engine.update, true);
  assert.deepEqual(j.engine.files, ['tools/claude-manners/sync/INTERFACES.md']);
  assert.deepEqual(j.pending, []);
  const q = needsAnswer(cli(['apply', '--proposals', 'p-alpha-hook']));
  assert.equal(q[0].kind, 'engine-update');
  assert.equal(ok(cli(['status'])).engine_update, true);
  const up = ok(cli(['apply', '--update-engine']));
  assert.equal(up.updated, true);
  assert.match(read('tools/claude-manners/sync/INTERFACES.md'), /Engine v3 note\./);
  const after = ok(cli(['apply']));
  assert.equal(after.engine.update, false);
  assert.equal(after.repo.tag, 'v3');
  assert.equal(stateOf().parts['sync-engine'].at_commit, git(['rev-parse', 'HEAD'], user));
});

test('settings conflicts are planned and skipped unless accepted; ask-alone, missing parts and unmet needs stop install', () => {
  const cfgX = path.join(root, 'config-conflict');
  write('settings.json', JSON.stringify({ env: { NEW_KEY: '9' } }, null, 2) + '\n', cfgX);
  const opts = { dir: cfgX };
  ok(cli(['bootstrap', '--repo', user], opts));
  const qb = needsAnswer(cli(['install', '--parts', 'bypass'], opts));
  assert.deepEqual([qb[0].kind, qb[0].ask_alone, qb[0].pointers, qb[0].risk], ['risky', true, ['/permissions/defaultMode'], 'Runs every command without asking.']);
  const qm = needsAnswer(cli(['install', '--parts', 'epsilon'], opts));
  assert.deepEqual([qm[0].kind, qm[0].missing], ['missing-parts', [{ part: 'epsilon', requires: 'alpha' }]]);
  const bad = cli(['install', '--parts', 'delta'], opts);
  assert.equal(bad.code, 1);
  assert.match(bad.json.error, /delta: needs cmd:no-such-command-xyz/);
  const plan = ok(cli(['plan', '--parts', 'alpha'], opts));
  assert.deepEqual(plan.parts[0].settings_conflicts, [{ pointer: '/env/NEW_KEY', current: '9', wanted: '2', accepted: false }]);

  const first = snap(cfgX);
  const j = ok(cli(['install', '--parts', 'alpha,epsilon', '--confirm-risky', 'alpha'], opts));
  assert.deepEqual(j.result.settings_skipped, ['/env/NEW_KEY']);
  assert.deepEqual(JSON.parse(read('settings.json', cfgX)).env, { NEW_KEY: '9', ALPHA_KEY: '1' });
  assert.deepEqual(Object.keys(stateOf(cfgX).parts).sort(), ['alpha', 'epsilon', 'sync-engine']);
  assert.notDeepEqual(snap(cfgX), first);

  ok(cli(['install', '--parts', 'alpha', '--confirm-risky', 'alpha', '--accept-settings', '/env/NEW_KEY'], opts));
  assert.deepEqual(JSON.parse(read('settings.json', cfgX)).env, { NEW_KEY: '2', ALPHA_KEY: '1' });
  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(JSON.parse(read('settings.json', cfgX)).env, { NEW_KEY: '9', ALPHA_KEY: '1' });
});

test('a remove proposal uninstalls its part: local edits ask, kept files stay, rollback brings it back', () => {
  proposal('p-remove-beta', { title: 'Remove beta', kind: 'remove', part: 'beta', touches: ['agents/b.md', 'rules/claude-manners--beta.md'] });
  release('Version four', 'v4');
  const plan = ok(cli(['apply', '--cards']));
  assert.deepEqual(plan.pending.map((p) => p.id), ['p-remove-beta']);
  assert.match(plan.pending[0].card, /agents\/b\.md \(removed\)/);
  assert.match(plan.pending[0].card, /rules\/claude-manners--beta\.md \(removed\)/);

  write('rules/claude-manners--beta.md', 'my own beta rule\n', cfg);
  const pre = snap();
  const q = needsAnswer(cli(['apply', '--proposals', 'p-remove-beta']));
  assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit-remove', 'rules/claude-manners--beta.md']]);
  assert.deepEqual(snap(), pre);

  const j = ok(cli(['apply', '--proposals', 'p-remove-beta', '--answers', 'rules/claude-manners--beta.md=keep']));
  assert.deepEqual(j.result.removed, ['agents/b.md']);
  assert.deepEqual(j.result.kept, ['rules/claude-manners--beta.md']);
  assert.equal(exists('agents/b.md'), false);
  assert.equal(read('rules/claude-manners--beta.md'), 'my own beta rule\n');
  const s = stateOf();
  assert.equal(s.parts.beta, undefined);
  assert.equal(s.files['agents/b.md'], undefined);
  assert.equal(s.files['rules/claude-manners--beta.md'], undefined);
  assert.equal(s.answers['p-remove-beta'].answer, 'accept');

  ok(cli(['rollback', '--last']));
  assert.deepEqual(snap(), pre);
  assert.equal(stateOf().parts.beta.installed, true);
  assert.equal(stateOf().answers['p-remove-beta'], undefined);
});

test('text output without --json is readable', () => {
  const text = (args) => {
    const r = spawnSync(process.execPath, [engineCli, ...args], { encoding: 'utf8', env: { ...process.env, CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: root, CLAUDE_SETUP_TEST_HOME: path.join(root, 'home'), CLAUDE_SETUP_TEST_FAKE: fake, CLAUDE_CONFIG_DIR: cfg } });
    return { code: r.status, out: r.stdout };
  };
  const s = text(['status']);
  assert.equal(s.code, 0);
  assert.match(s.out, /Parts installed: \d+/);
  const a = text(['apply']);
  assert.equal(a.code, 0);
  assert.match(a.out, /Remove beta/);
  assert.match(text(['catalog']).out, /\[installed\] alpha/);
  const bad = text(['rollback']);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /^Error: rollback needs/);
});

test('plan --parts is compact unless --cards is given; many new text files are collapsed but code is always shown', () => {
  const cfgZ = path.join(root, 'config-zeta');
  write('settings.json', '{}\n', cfgZ);
  const lean = ok(cli(['plan', '--parts', 'zeta', '--repo', user], { dir: cfgZ }));
  assert.ok(!('card' in lean.parts[0]));
  assert.equal(lean.cards_omitted, true);
  assert.equal(lean.parts[0].files.length, 13);
  const full = ok(cli(['plan', '--parts', 'zeta', '--cards', '--repo', user], { dir: cfgZ }));
  const card = full.parts[0].card;
  assert.match(card, /skills\/zeta\/run\.js \(new file\)/);
  assert.equal((card.match(/\.md \(new file\)/g) || []).length, 8);
  assert.match(card, /4 more new text files are not shown here/);
  assert.equal(fs.existsSync(path.join(cfgZ, 'skills')), false);
});

test('rollback --last goes one real run back each time, settings included; --redo undoes only a rollback', () => {
  const cfgR = path.join(root, 'config-redo');
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', cfgR);
  const opts = { dir: cfgR };
  ok(cli(['bootstrap', '--repo', user], opts));
  const start = snap(cfgR);
  ok(cli(['install', '--parts', 'alpha', '--confirm-risky', 'alpha'], opts));
  const afterA = snap(cfgR);
  ok(cli(['install', '--parts', 'skill-overrides'], opts));
  const noRedo = cli(['rollback', '--redo'], opts);
  assert.equal(noRedo.code, 1);
  assert.match(noRedo.json.error, /nothing to redo/);
  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(snap(cfgR), afterA);
  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(snap(cfgR), start);
  ok(cli(['rollback', '--redo'], opts));
  assert.deepEqual(snap(cfgR), afterA);
});

test('repair: finds what the old adopt left out, writes only that, leaves edits, held and own files, can be undone', () => {
  const cfgP = path.join(root, 'config-repair');
  packInstall(cfgP);
  const opts = { dir: cfgP };
  ok(cli(['adopt', '--repo', user], { ...opts, exe: path.join(user, 'sync', 'sync.mjs') }));
  ok(cli(['install', '--parts', 'skill-architecture'], opts));
  const st = load(cfgP);
  for (const f of zetaNew) {
    fs.rmSync(path.join(cfgP, f));
    delete st.files[f];
  }
  write('hooks/plain.sh', 'echo plain v1\n', cfgP);
  st.files['hooks/plain.sh'].hash = sha('echo plain v1\n');
  write('agents/b.md', 'my edit\n', cfgP);
  st.parts['skill-architecture'].at_commit = c1;
  fs.rmSync(path.join(cfgP, 'skills', 'architecture', 'SKILL.md'));
  delete st.files['skills/architecture/SKILL.md'];
  delete st.files_checked;
  save(st, cfgP);
  const broken = snap(cfgP);
  const fixes = ['hooks/plain.sh', ...zetaNew].sort();

  assert.equal(ok(cli(['status'], opts)).files_check, 'pending');
  const plan = ok(cli(['repair', '--plan'], opts));
  assert.deepEqual(plan.files.map((f) => f.dest).sort(), fixes);
  assert.deepEqual(snap(cfgP), broken);
  assert.equal(ok(cli(['status'], opts)).files_check, 'pending');

  const r = ok(cli(['repair'], opts));
  assert.deepEqual(r.result.written.sort(), fixes);
  assert.equal(read('hooks/plain.sh', cfgP), 'echo plain v2\n');
  for (const f of zetaNew) assert.ok(exists(f, cfgP), f);
  assert.equal(read('agents/b.md', cfgP), 'my edit\n');
  assert.equal(read('hooks/alpha.js', cfgP), 'const LABELS = {"mine":1};\nmodule.exports = { LABELS };\n');
  assert.equal(read('skills/zeta/doc01.md', cfgP), 'my own doc\n');
  assert.equal(exists('skills/architecture/SKILL.md', cfgP), false);
  assert.equal(ok(cli(['status'], opts)).files_check, 'done');
  assert.deepEqual(ok(cli(['repair', '--plan'], opts)).files, []);

  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(snap(cfgP), broken);
});

test('catalog --parts gives the benefit and, for parts with sensitive settings, a changes line; no question says risk', () => {
  const withBenefit = (e, text) => Object.fromEntries(Object.entries(e).flatMap(([k, v]) => (k === 'summary' ? [[k, v], ['benefit', text]] : [[k, v]])));
  putEntry(withBenefit(beta, 'Plans come out sharper.'));
  release('Version five', 'v5');
  git(['fetch', '-q', '--tags'], user);
  git(['merge', '-q', '--ff-only'], user);
  const cfgB = path.join(root, 'config-benefit');
  write('settings.json', '{}\n', cfgB);
  const j = ok(cli(['catalog', '--parts', 'alpha,beta,bypass', '--repo', user], { dir: cfgB }));
  const parts = Object.fromEntries(j.groups.flatMap((g) => g.parts).map((p) => [p.id, p]));
  assert.equal(parts.beta.benefit, 'Plans come out sharper.');
  assert.equal(parts.alpha.benefit, null);
  assert.equal(parts.alpha.changes, 'Runs a hook at session start.');
  assert.equal(parts.bypass.changes, 'Runs every command without asking.');
  assert.equal(parts.beta.changes, null);
  const q = needsAnswer(cli(['install', '--parts', 'bypass', '--repo', user], { dir: cfgB }));
  assert.equal(q[0].kind, 'risky');
  assert.doesNotMatch(q[0].text, /risk/i);
});

test('catalog --parts gives a ready card per part with real counts, needs by title and uncounted cost', () => {
  const cfgC = path.join(root, 'config-card');
  write('settings.json', '{}\n', cfgC);
  const j = ok(cli(['catalog', '--parts', 'alpha,beta,gamma,epsilon,zeta', '--repo', user], { dir: cfgC }));
  const parts = Object.fromEntries(j.groups.flatMap((g) => g.parts).map((x) => [x.id, x]));
  const line = (id, label) => parts[id].card.split('\n').find((l) => l.startsWith(label + ': '));
  assert.equal(parts.alpha.card.split('\n')[0], 'alpha (recommended)');
  assert.equal(line('alpha', 'Affects'), 'Affects: Runs a hook at session start. Writes 2 files, 1 rule file and settings (env).');
  assert.equal(line('beta', 'Improves'), 'Improves: Plans come out sharper.');
  assert.equal(line('gamma', 'Affects'), 'Affects: Test part, no code runs. Writes 1 file. Adds the MCP server gamma-mcp. Has 1 step outside the Claude folder. Leaves 1 step for you to do.');
  assert.equal(line('gamma', 'Cost'), 'Cost: session cost not measured yet. Text added by its MCP server is not counted.');
  assert.equal(line('epsilon', 'Needs'), 'Needs: alpha.');
  assert.equal(line('zeta', 'Affects'), 'Affects: Test part, no code runs. Writes 13 files.');
  assert.deepEqual(parts.alpha.use_cases, []);
  assert.equal(parts.alpha.solves, null);
  assert.equal(parts.alpha.tokens_on_use, null);
  assert.ok(!('card' in ok(cli(['catalog', '--repo', user], { dir: cfgC })).groups[0].parts[0]));
  for (const id of ['alpha', 'beta', 'gamma', 'epsilon', 'zeta']) assert.doesNotMatch(parts[id].card, /risk/i);
});

test('verify notes a hook that is not in settings.json, without failing', () => {
  write('payload/hooks/eta.sh', 'echo eta\n', owner);
  write('payload/settings/eta.json', JSON.stringify({ hooks: { Stop: [{ matcher: '', hooks: [{ type: 'command', command: '~/.claude/hooks/eta.sh' }] }] } }), owner);
  putEntry(entry('eta', { group: 'hooks', files: [{ src: 'payload/hooks/eta.sh', dest: 'hooks/eta.sh', mode: 'managed' }], settings: ['payload/settings/eta.json'], verify: ['test -f hooks/eta.sh'] }));
  release('Version six', 'v6');
  git(['fetch', '-q', '--tags'], user);
  git(['merge', '-q', '--ff-only'], user);
  const cfgE = path.join(root, 'config-eta');
  write('settings.json', '{}\n', cfgE);
  const opts = { dir: cfgE };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'eta', '--confirm-risky', 'eta'], opts));
  assert.deepEqual(ok(cli(['verify'], opts)).notes, []);

  const s = JSON.parse(read('settings.json', cfgE));
  delete s.hooks;
  write('settings.json', JSON.stringify(s), cfgE);
  const j = ok(cli(['verify'], opts));
  assert.equal(j.notes.length, 1);
  assert.match(j.notes[0], /^\[eta\] the Stop hook is not in settings\.json: ~\/\.claude\/hooks\/eta\.sh\. /);
});

const syncUser = () => {
  git(['fetch', '-q', '--tags'], user);
  git(['merge', '-q', '--ff-only'], user);
};

test('two change proposals for one installed part are applied together without a false conflict', () => {
  write('payload/theta/a.txt', 'theta a v1\n', owner);
  putEntry(entry('theta', { group: 'tools', files: [{ src: 'payload/theta/a.txt', dest: 'tools/theta-a.txt', mode: 'managed' }] }));
  release('Version seven', 'v7');
  syncUser();
  const cfgT = path.join(root, 'config-twochange');
  write('settings.json', '{}\n', cfgT);
  const opts = { dir: cfgT };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'theta', '--repo', user], opts));
  assert.equal(read('tools/theta-a.txt', cfgT), 'theta a v1\n');
  write('payload/theta/a.txt', 'theta a v2\n', owner);
  proposal('p-theta-one', { title: 'Theta one', kind: 'change', part: 'theta', touches: ['tools/theta-a.txt'] });
  proposal('p-theta-two', { title: 'Theta two', kind: 'change', part: 'theta', touches: ['tools/theta-a.txt'] });
  release('Version eight', 'v8');
  const j = ok(cli(['apply', '--proposals', 'p-theta-one,p-theta-two'], opts));
  assert.deepEqual(j.accepted.sort(), ['p-theta-one', 'p-theta-two']);
  assert.equal(read('tools/theta-a.txt', cfgT), 'theta a v2\n');
  const s = stateOf(cfgT);
  assert.equal(s.answers['p-theta-one'].answer, 'accept');
  assert.equal(s.answers['p-theta-two'].answer, 'accept');
});

test('a catalog part with only unknown keys is loaded with a warning; one with another error is still skipped', () => {
  putEntry({ ...entry('iota', { group: 'tools' }), future_key: 1 });
  const { summary, ...noSummary } = entry('kappa', { group: 'tools' });
  putEntry({ ...noSummary, future_key: 1 });
  release('Version nine', 'v9');
  syncUser();
  const cfgK = path.join(root, 'config-unknownkeys');
  write('settings.json', '{}\n', cfgK);
  const j = ok(cli(['catalog', '--repo', user], { dir: cfgK }));
  const ids = j.groups.flatMap((g) => g.parts.map((p) => p.id));
  assert.ok(ids.includes('iota'));
  assert.ok(!ids.includes('kappa'));
  assert.ok(j.warnings.some((w) => /^catalog part iota: unknown keys: future_key \(loaded anyway\)$/.test(w)), j.warnings.join('\n'));
  assert.ok(j.warnings.some((w) => /^catalog part kappa skipped: /.test(w)), j.warnings.join('\n'));
});

test('MCP: user steps are dropped only when every MCP server of the part already existed', () => {
  const run = (name, mcp) => {
    const dir = path.join(root, `config-${name}`);
    write('settings.json', '{}\n', dir);
    const opts = { dir };
    ok(cli(['bootstrap', '--repo', user], opts));
    fakeSet({ mcp, mcpFail: false });
    return ok(cli(['install', '--parts', 'gamma', '--confirm-risky', 'gamma', '--repo', user], opts));
  };
  const had = run('mcp-user-had', { 'gamma-mcp': { command: 'mine' } });
  assert.match(had.result.warnings.join('\n'), /already exists/);
  assert.deepEqual(had.result.steps.filter((s) => s.kind === 'user'), []);
  assert.equal(had.result.steps.filter((s) => s.kind === 'machine').length, 1);
  const fresh = run('mcp-user-new', {});
  assert.deepEqual(fresh.result.steps.filter((s) => s.kind === 'user').map((s) => s.text), ['Make a gamma account.']);
});

const sameFiles = { 'tools/lambda/one.txt': 'lambda one\n', 'tools/lambda/two.txt': 'lambda two\n' };

test('remove: files that were already identical to the part are deleted, not "restored", and rollback brings them back', () => {
  for (const [dest, text] of Object.entries(sameFiles)) write(dest.replace('tools/', 'payload/'), text, owner);
  putEntry(entry('lambda', { group: 'tools', files: Object.keys(sameFiles).map((dest) => ({ src: dest.replace('tools/', 'payload/'), dest, mode: 'managed' })) }));
  release('Version ten', 'v10');
  syncUser();
  const lambdaDir = (name, files) => {
    const dir = path.join(root, `config-${name}`);
    write('settings.json', '{}\n', dir);
    for (const [dest, text] of Object.entries(files)) write(dest, text, dir);
    ok(cli(['bootstrap', '--repo', user], { dir }));
    ok(cli(['install', '--parts', 'lambda', '--repo', user], { dir }));
    return dir;
  };
  const cfgL = lambdaDir('removesame', sameFiles);
  lambdaDir('removediff', { 'tools/lambda/one.txt': 'my older one\n' });
  const cfgE = lambdaDir('removeedit', sameFiles);
  write('tools/lambda/one.txt', 'edited by me\n', cfgE);
  const opts = { dir: cfgL };
  for (const dest of Object.keys(sameFiles)) assert.equal(stateOf(cfgL).files[dest].existed_before, true);
  const before = snap(cfgL);
  proposal('p-remove-lambda', { title: 'Remove lambda', kind: 'remove', part: 'lambda', touches: Object.keys(sameFiles) });
  release('Version eleven', 'v11');
  const j = ok(cli(['apply', '--proposals', 'p-remove-lambda'], opts));
  assert.deepEqual(j.result.removed.sort(), Object.keys(sameFiles));
  assert.deepEqual(j.result.restored, []);
  for (const dest of Object.keys(sameFiles)) {
    assert.equal(exists(dest, cfgL), false);
    assert.equal(stateOf(cfgL).files[dest], undefined);
  }
  assert.equal(stateOf(cfgL).parts.lambda, undefined);
  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(snap(cfgL), before);
  assert.equal(stateOf(cfgL).parts.lambda.installed, true);
});

test('remove: a pre-existing file that differed from the part is still restored', () => {
  const cfgD = path.join(root, 'config-removediff');
  const opts = { dir: cfgD };
  assert.equal(read('tools/lambda/one.txt', cfgD), 'lambda one\n');
  const j = ok(cli(['apply', '--proposals', 'p-remove-lambda'], opts));
  assert.deepEqual(j.result.restored, ['tools/lambda/one.txt']);
  assert.deepEqual(j.result.removed, ['tools/lambda/two.txt']);
  assert.equal(read('tools/lambda/one.txt', cfgD), 'my older one\n');
  assert.equal(exists('tools/lambda/two.txt', cfgD), false);
});

test('remove: an edited file that was identical to the part still raises the local-edit question', () => {
  const cfgE = path.join(root, 'config-removeedit');
  const opts = { dir: cfgE };
  const q = needsAnswer(cli(['apply', '--proposals', 'p-remove-lambda'], opts));
  assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit-remove', 'tools/lambda/one.txt']]);
  const j = ok(cli(['apply', '--proposals', 'p-remove-lambda', '--answers', 'tools/lambda/one.txt=keep'], opts));
  assert.deepEqual(j.result.kept, ['tools/lambda/one.txt']);
  assert.equal(read('tools/lambda/one.txt', cfgE), 'edited by me\n');
  assert.equal(exists('tools/lambda/two.txt', cfgE), false);
});

const ENGINE_DEST = /^(tools\/claude-manners\/|skills\/claude-manners-sync\/)/;
const snapAll = (dir) => Object.fromEntries(walk(dir).map((rel) => [rel, sha(fs.readFileSync(path.join(dir, rel)))]));
const hookCmd = (command) => ({ type: 'command', command });
let cfgU;
let uOriginal;
let uBefore;
let uStateBefore;
let uPlan;

test('uninstall: set up a full install with the person own files, hooks and a seed file', () => {
  write('payload/seed/seedy.json', '{"token":""}\n', owner);
  putEntry(entry('seedy', { group: 'tools', files: [{ src: 'payload/seed/seedy.json', dest: 'tools/seedy.json', mode: 'seed' }] }));
  release('Version seed', 'v-seed');
  syncUser();
  cfgU = path.join(root, 'config-uninstall');
  write('settings.json', JSON.stringify({ theme: 'dark', env: { USER_KEY: '1' }, hooks: { Stop: [{ matcher: '', hooks: [hookCmd('echo mine')] }] } }, null, 2) + '\n', cfgU);
  write('hooks/plain.sh', 'user original\r\n', cfgU);
  write('tools/gamma.txt', 'my gamma notes\n', cfgU);
  write('tools/lambda/one.txt', 'lambda one\n', cfgU);
  write('CLAUDE.md', '# Mine\nRules come from rules/claude-manners--alpha.md\nNothing else\n', cfgU);
  fakeSet({ mcp: {}, mcpFail: false });
  uOriginal = snap(cfgU);
  const opts = { dir: cfgU };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'alpha,beta,eta,gamma,lambda,seedy', '--confirm-risky', 'alpha,eta,gamma'], opts));
  assert.deepEqual(fakeGet().mcp['gamma-mcp'], { command: 'node', args: ['g.js'] });
  assert.equal(read('hooks/plain.sh', cfgU), 'echo plain v2\n');

  const s = JSON.parse(read('settings.json', cfgU));
  s.hooks.Stop[0].hooks.push(hookCmd('~/.claude/hooks/mine.sh'), hookCmd('bash ~/.claude/tools/lambda/two.txt.bak'), hookCmd('node /opt/other/tools/lambda/two.txt'), hookCmd('bash $HOME/.claude/tools/lambda/two.txt'));
  s.hooks.PreToolUse = [{ matcher: 'Bash', hooks: [hookCmd('"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/tools/lambda/two.txt" --check')] }];
  s.statusLine = { type: 'command', command: `bash "${cfgU.replace(/\\/g, '/')}/tools/lambda/one.txt"` };
  write('settings.json', JSON.stringify(s, null, 2) + '\n', cfgU);
  write('agents/b.md', 'my edit of b\n', cfgU);
  write('hooks/plain.sh', 'user original\r\n', cfgU);
  uBefore = snap(cfgU);
  uStateBefore = stateOf(cfgU);
});

test('uninstall --plan writes nothing and lists what goes, what comes back, the orphan settings and what stays', () => {
  const before = snapAll(cfgU);
  const j = ok(cli(['uninstall', '--plan'], { dir: cfgU }));
  assert.deepEqual(snapAll(cfgU), before);
  assert.equal(j.mode, 'plan');
  assert.deepEqual(j.parts.map((p) => p.id).sort(), ['alpha', 'beta', 'eta', 'gamma', 'lambda', 'seedy', 'sync-engine']);
  const files = Object.fromEntries(j.plan.files.map((f) => [f.dest, f]));
  assert.deepEqual([files['agents/b.md'].action, files['agents/b.md'].ask], ['delete', true]);
  assert.deepEqual([files['hooks/plain.sh'].action, files['hooks/plain.sh'].why, files['hooks/plain.sh'].ask], ['untrack', 'already-restored', false]);
  assert.deepEqual([files['tools/gamma.txt'].action, files['tools/gamma.txt'].why], ['put', 'restore-original']);
  assert.deepEqual([files['tools/lambda/one.txt'].action, files['tools/lambda/one.txt'].why], ['delete', 'same-as-part']);
  assert.equal(files['tools/lambda/two.txt'].action, 'delete');
  assert.equal('tools/seedy.json' in files, false);
  assert.deepEqual(j.plan.asks.map((q) => q.dest), ['agents/b.md']);
  const order = j.plan.files.map((f) => ENGINE_DEST.test(f.dest));
  assert.ok(order.includes(true));
  assert.deepEqual(order, [...order].sort((x, y) => x - y), 'engine files are not all at the end');
  assert.deepEqual(j.orphan_settings.map((o) => [o.kind, o.file]).sort(), [['hook', 'tools/lambda/two.txt'], ['hook', 'tools/lambda/two.txt'], ['statusLine', 'tools/lambda/one.txt']]);
  assert.ok(j.plan.settings.pointers.includes('/env/ALPHA_KEY'));
  assert.deepEqual(j.plan.mcp.map((m) => [m.name, m.action]), [['gamma-mcp', 'remove']]);
  assert.deepEqual(j.mcp_unrecorded, []);
  assert.deepEqual(j.outside.map((s) => [s.part, s.kind, s.text]), [['gamma', 'machine', 'Set up gee on this PC.'], ['gamma', 'user', 'Make a gamma account.']]);
  assert.deepEqual(j.left.seed_files, ['tools/seedy.json']);
  assert.equal(path.resolve(j.left.clone), path.resolve(user));
  assert.equal(j.left.state_folder, path.join(cfgU, 'state', 'claude-manners'));
  assert.deepEqual(j.mentions, [{ file: 'CLAUDE.md', line: 2, text: 'Rules come from rules/claude-manners--alpha.md' }]);
  assert.deepEqual(j.warnings, []);
  uPlan = j;
});

test('uninstall: an edited file asks, a file put back by hand does not, nothing changes until every question is answered', () => {
  const before = snapAll(cfgU);
  const removes = calls('mcp', 'remove').length;
  const q = needsAnswer(cli(['uninstall'], { dir: cfgU }));
  assert.deepEqual(q.map((x) => [x.kind, x.dest, x.options]), [['uninstall-ask', 'agents/b.md', ['keep', 'revert']]]);
  assert.deepEqual(snapAll(cfgU), before);
  assert.equal(calls('mcp', 'remove').length, removes);
});

test('uninstall: removes the parts, puts the original back, drops orphan settings, keeps the person own hooks, removes the tool last, runs from the tool itself', () => {
  const own = path.join(cfgU, 'tools', 'claude-manners', 'sync', 'sync.mjs');
  assert.ok(fs.existsSync(own));
  const removes = calls('mcp', 'remove').length;
  const j = ok(cli(['uninstall', '--answers', 'agents/b.md=keep'], { dir: cfgU, exe: own }));
  assert.equal(j.mode, 'applied');
  assert.equal(fs.existsSync(own), false);
  assert.equal(exists('tools/claude-manners', cfgU), false);
  assert.equal(exists('skills/claude-manners-sync', cfgU), false);
  assert.deepEqual(j.result.kept, ['agents/b.md']);
  assert.deepEqual(j.result.restored, ['tools/gamma.txt']);
  assert.ok(j.result.removed.includes('tools/lambda/one.txt') && j.result.removed.includes('tools/lambda/two.txt') && j.result.removed.includes('tools/claude-manners/sync/sync.mjs'));
  assert.deepEqual(j.orphan_settings.map((o) => o.kind).sort(), ['hook', 'hook', 'statusLine']);
  assert.deepEqual(j.result.mcp, [{ name: 'gamma-mcp', action: 'removed' }]);
  assert.deepEqual(calls('mcp', 'remove').slice(removes), [['claude', 'mcp', 'remove', 'gamma-mcp', '-s', 'user']]);
  assert.deepEqual(fakeGet().mcp, {});
  assert.deepEqual(j.warnings, []);
  assert.match(j.redo, /sync[\\/]sync\.mjs" rollback --redo --json$/);

  const expected = { ...uOriginal };
  delete expected['tools/lambda/one.txt'];
  delete expected['settings.json'];
  expected['agents/b.md'] = sha('my edit of b\n');
  expected['tools/seedy.json'] = sha('{"token":""}\n');
  const now = snap(cfgU);
  const nowSettings = JSON.parse(read('settings.json', cfgU));
  delete now['settings.json'];
  assert.deepEqual(now, expected);
  assert.equal(read('tools/gamma.txt', cfgU), 'my gamma notes\n');
  assert.equal(read('hooks/plain.sh', cfgU), 'user original\r\n');
  assert.deepEqual(nowSettings, { theme: 'dark', env: { USER_KEY: '1' }, hooks: { Stop: [{ matcher: '', hooks: [hookCmd('echo mine'), hookCmd('~/.claude/hooks/mine.sh'), hookCmd('bash ~/.claude/tools/lambda/two.txt.bak'), hookCmd('node /opt/other/tools/lambda/two.txt')] }] } });

  const s = stateOf(cfgU);
  for (const k of ['parts', 'files', 'settings', 'mcp', 'answers']) assert.deepEqual(s[k], {}, k);
  assert.equal(path.resolve(s.repo.path), path.resolve(user));
  assert.equal(s.repo.commit, null);
  assert.ok(s.runs.length >= 3 && s.runs.at(-1).kind === 'rollback' && s.runs.at(-1).status === 'done');
  assert.deepEqual(s.values, uStateBefore.values);

  const events = readJournal(runDirOf(s.runs.at(-1), cfgU));
  const kinds = events.map((e) => (e.ev === 'file' ? (ENGINE_DEST.test(e.dest) ? 'engine' : 'file') : e.ev));
  assert.ok(kinds.includes('engine') && kinds.includes('settings-begin'));
  assert.ok(kinds.lastIndexOf('file') < kinds.indexOf('settings-begin'));
  assert.ok(kinds.indexOf('engine') > kinds.lastIndexOf('settings-end'));
  assert.ok(kinds.slice(kinds.indexOf('engine')).every((k) => k === 'engine'));

  assert.equal(ok(cli(['uninstall'], { dir: cfgU, exe: engineCli })).nothing_installed, true);
});

test('uninstall: redo from the clone brings back the files, settings, tool, MCP server and state exactly as before', () => {
  const j = ok(cli(['rollback', '--redo'], { dir: cfgU, exe: path.join(user, 'sync', 'sync.mjs') }));
  assert.equal(j.mode, 'applied');
  assert.deepEqual(snap(cfgU), uBefore);
  assert.deepEqual(fakeGet().mcp['gamma-mcp'], { command: 'node', args: ['g.js'] });
  const s = stateOf(cfgU);
  for (const k of ['parts', 'files', 'settings', 'answers', 'repo']) assert.deepEqual(s[k], uStateBefore[k], k);
  assert.deepEqual(s.mcp, { 'gamma-mcp': { part: 'gamma', prev: { $absent: true } } });
  assert.equal(ok(cli(['status'], { dir: cfgU, exe: path.join(cfgU, 'tools', 'claude-manners', 'sync', 'sync.mjs') })).parts, 7);
  const again = ok(cli(['uninstall', '--plan'], { dir: cfgU }));
  assert.deepEqual(again.plan.files, uPlan.plan.files);
  assert.deepEqual(again.orphan_settings, uPlan.orphan_settings);
});

test('uninstall: an invalid settings.json stops both the plan and the apply before anything changes', () => {
  const dir = path.join(root, 'config-uninstall-bad');
  write('settings.json', '{}\n', dir);
  const opts = { dir };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'lambda'], opts));
  write('settings.json', '{ "theme": ', dir);
  const before = snapAll(dir);
  for (const args of [['uninstall', '--plan'], ['uninstall']]) {
    const r = cli(args, opts);
    assert.equal(r.code, 1);
    assert.match(r.json.error, /invalid JSON.*Nothing was changed/);
  }
  assert.deepEqual(snapAll(dir), before);
});

test('uninstall: works without a known clone (a warning says so), removes a hook sync never recorded, and redo still brings it back', () => {
  const dir = path.join(root, 'config-uninstall-noclone');
  write('settings.json', JSON.stringify({ hooks: { Stop: [{ matcher: '', hooks: [hookCmd('bash $HOME/.claude/tools/lambda/two.txt')] }] } }, null, 2) + '\n', dir);
  const opts = { dir };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'lambda'], opts));
  const st = load(dir);
  st.repo.path = null;
  save(st, dir);
  const pre = snap(dir);
  const plan = ok(cli(['uninstall', '--plan'], opts));
  assert.match(plan.warnings.join('\n'), /clone is not known/);
  assert.deepEqual(plan.outside, []);
  assert.ok(plan.plan.files.some((f) => f.dest === 'tools/lambda/one.txt'));
  const j = ok(cli(['uninstall'], opts));
  assert.equal(exists('tools/lambda/one.txt', dir), false);
  assert.equal(exists('tools/claude-manners', dir), false);
  assert.equal(j.redo, null);
  assert.deepEqual(stateOf(dir).files, {});
  assert.equal(j.orphan_settings.length, 1);
  assert.deepEqual(JSON.parse(read('settings.json', dir)), {});
  ok(cli(['rollback', '--redo', '--repo', user], { dir, exe: path.join(user, 'sync', 'sync.mjs') }));
  assert.deepEqual(snap(dir), pre);
  assert.ok(Object.keys(stateOf(dir).files).length > 0);
});

test('uninstall: a setting the person changed and a missing backup are reported as warnings, not hidden', () => {
  const dir = path.join(root, 'config-uninstall-warn');
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', dir);
  write('hooks/plain.sh', 'user original\r\n', dir);
  const opts = { dir };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'alpha', '--confirm-risky', 'alpha'], opts));
  const s = JSON.parse(read('settings.json', dir));
  s.env.ALPHA_KEY = '9';
  write('settings.json', JSON.stringify(s, null, 2) + '\n', dir);
  fs.rmSync(path.join(dir, ...stateOf(dir).files['hooks/plain.sh'].backup.split('/')));
  const plan = ok(cli(['uninstall', '--plan'], opts));
  assert.deepEqual(plan.plan.problems.map((q) => [q.dest, q.reason]), [['hooks/plain.sh', 'backup-missing']]);
  const j = ok(cli(['uninstall'], opts));
  assert.match(j.warnings.join('\n'), /Setting \/env\/ALPHA_KEY was changed by you/);
  assert.match(j.warnings.join('\n'), /hooks\/plain\.sh could not be put back: its backup is missing/);
  assert.equal(read('hooks/plain.sh', dir), 'echo plain v2\n');
  assert.deepEqual(JSON.parse(read('settings.json', dir)).env, { ALPHA_KEY: '9' });
});

test('uninstall: an MCP server the state does not record is listed and left alone', () => {
  const dir = path.join(root, 'config-uninstall-mcp');
  write('settings.json', '{}\n', dir);
  const opts = { dir };
  fakeSet({ mcp: {}, mcpFail: false });
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'gamma', '--confirm-risky', 'gamma'], opts));
  const st = load(dir);
  delete st.mcp['gamma-mcp'];
  save(st, dir);
  const removes = calls('mcp', 'remove').length;
  const plan = ok(cli(['uninstall', '--plan'], opts));
  assert.deepEqual(plan.mcp_unrecorded, [{ name: 'gamma-mcp', part: 'gamma', exists: true }]);
  assert.deepEqual(plan.plan.mcp, []);
  const j = ok(cli(['uninstall'], opts));
  assert.deepEqual(j.mcp_unrecorded, [{ name: 'gamma-mcp', part: 'gamma', exists: true }]);
  assert.equal(calls('mcp', 'remove').length, removes);
  assert.deepEqual(fakeGet().mcp['gamma-mcp'], { command: 'node', args: ['g.js'] });
  fakeSet({ mcp: {} });
});

test('uninstall: nothing installed says so and changes nothing', () => {
  const dir = path.join(root, 'config-uninstall-none');
  write('settings.json', '{}\n', dir);
  const before = snapAll(dir);
  for (const args of [['uninstall', '--plan'], ['uninstall']]) assert.equal(ok(cli(args, { dir })).nothing_installed, true);
  assert.deepEqual(snapAll(dir), before);
});

test('apply with nothing to look at records the new version as synced; apply --plan does not', () => {
  const dir = path.join(root, 'config-synced');
  write('settings.json', '{}\n', dir);
  const opts = { dir };
  ok(cli(['bootstrap', '--repo', user], opts));
  ok(cli(['install', '--parts', 'beta'], opts));
  const was = stateOf(dir).repo.commit;
  write('payload/notes/no-part.txt', 'a file no part installs\n', owner);
  const head = release('Version with nothing for this PC', 'v-nothing');
  assert.deepEqual(ok(cli(['apply', '--plan'], opts)).pending, []);
  assert.equal(stateOf(dir).repo.commit, was);
  assert.deepEqual(ok(cli(['apply'], opts)).pending, []);
  assert.deepEqual([stateOf(dir).repo.commit, stateOf(dir).repo.tag], [head, 'v-nothing']);
  assert.equal(ok(cli(['status'], opts)).repo.tag, 'v-nothing');
});

const omegaHook = { type: 'command', command: '~/.claude/hooks/omega.sh', timeout: 10 };
const omegaFiles = { 'hooks/omega.sh': 'echo omega\n', 'hooks/omega.js': 'console.log("omega");\n' };
const omegaPart = (dropped) => {
  const e = entry('omega', {
    group: 'hooks',
    files: [{ src: 'payload/omega/skill/SKILL.md', dest: 'skills/omega/SKILL.md', mode: 'managed' }, ...(dropped ? [] : Object.keys(omegaFiles).map((dest) => ({ src: dest.replace('hooks/', 'payload/omega/hooks/'), dest, mode: 'managed' })))],
    settings: dropped ? [] : ['payload/settings/omega.json'],
  });
  return dropped ? Object.fromEntries(Object.entries(e).flatMap(([k, v]) => (k === 'settings' ? [[k, v], ['drop_settings', ['payload/settings/omega.json']]] : [[k, v]]))) : e;
};
const stopGroups = [
  { matcher: '', hooks: [{ type: 'command', command: '~/.claude/hooks/tg-stop.sh' }] },
  { matcher: '', hooks: [omegaHook] },
  { matcher: '', hooks: [{ type: 'command', command: '~/.claude/hooks/away-stop.sh' }] },
];
function omegaDir(name, { work = false } = {}) {
  const dir = path.join(root, `config-${name}`);
  write('settings.json', JSON.stringify(work ? { theme: 'dark', hooks: { Stop: stopGroups } } : { theme: 'dark' }, null, 2) + '\n', dir);
  if (work) for (const [dest, text] of Object.entries(omegaFiles)) write(dest, text, dir);
  ok(cli(['bootstrap', '--repo', user], { dir }));
  ok(cli(['install', '--parts', 'omega', '--repo', user, '--confirm-risky', 'omega'], { dir }));
  return dir;
}
const omegaSettingKeys = (dir) => Object.keys(stateOf(dir).settings).filter((k) => k.includes('omega.sh'));

test('dropped: a part that stops shipping a hook is pruned on update (work PC shape): files, settings entry and group go, neighbours stay, rollback restores the exact bytes', () => {
  write('payload/omega/skill/SKILL.md', 'omega skill\n', owner);
  for (const [dest, text] of Object.entries(omegaFiles)) write(dest.replace('hooks/', 'payload/omega/hooks/'), text, owner);
  write('payload/settings/omega.json', JSON.stringify({ hooks: { Stop: [{ matcher: '', hooks: [omegaHook] }] } }), owner);
  putEntry(omegaPart(false));
  release('Version twelve', 'v12');
  syncUser();
  const cfgD = omegaDir('omega-work', { work: true });
  omegaDir('omega-keep');
  omegaDir('omega-revert');
  omegaDir('omega-install');
  omegaDir('omega-adopt');
  const installed = stateOf(cfgD);
  for (const dest of Object.keys(omegaFiles)) {
    assert.equal(installed.files[dest].existed_before, true);
    assert.ok(installed.files[dest].backup);
    assert.equal(installed.files[dest].part, 'omega');
  }
  assert.deepEqual(omegaSettingKeys(cfgD), []);
  assert.ok(omegaSettingKeys(path.join(root, 'config-omega-keep')).length === 1);

  putEntry(omegaPart(true));
  proposal('p-omega-drop', { title: 'Omega without its hook', kind: 'change', part: 'omega', touches: [...Object.keys(omegaFiles), '/hooks/Stop'] });
  release('Version thirteen', 'v13');
  const opts = { dir: cfgD };
  const before = snap(cfgD);
  const settingsBefore = read('settings.json', cfgD);

  const plan = ok(cli(['apply', '--cards'], opts));
  const item = plan.pending.find((p) => p.id === 'p-omega-drop');
  assert.equal(item.noop, false);
  assert.deepEqual(item.files.map((f) => [f.dest, f.action, f.why]).sort(), [['hooks/omega.js', 'delete', 'dropped'], ['hooks/omega.sh', 'delete', 'dropped']]);
  assert.deepEqual(item.questions, []);
  assert.deepEqual(item.risky, []);
  assert.match(item.card, /hooks\/omega\.sh \(removed\)/);
  assert.match(item.card, /hooks\/omega\.js \(removed\)/);
  assert.match(item.card, /~ \/hooks\/Stop\/1\/hooks\/0: .*omega\.sh.* -> "\(removed\)"/);
  assert.deepEqual(snap(cfgD), before);

  const j = ok(cli(['apply', '--proposals', 'p-omega-drop'], opts));
  assert.deepEqual(j.result.removed.sort(), ['hooks/omega.js', 'hooks/omega.sh']);
  assert.deepEqual(j.result.restored, []);
  assert.deepEqual(j.result.settings_reverted, ['/hooks/Stop/1/hooks/0']);
  assert.deepEqual(j.result.settings_conflicts, []);
  for (const dest of Object.keys(omegaFiles)) assert.equal(exists(dest, cfgD), false);
  const doc = JSON.parse(read('settings.json', cfgD));
  assert.deepEqual(doc.hooks.Stop, [stopGroups[0], stopGroups[2]]);
  assert.equal(doc.theme, 'dark');
  assert.equal(read('skills/omega/SKILL.md', cfgD), 'omega skill\n');
  const after = stateOf(cfgD);
  for (const dest of Object.keys(omegaFiles)) assert.equal(after.files[dest], undefined);
  assert.equal(after.files['skills/omega/SKILL.md'].part, 'omega');
  assert.equal(after.parts.omega.at_commit, git(['rev-parse', 'HEAD'], user));
  assert.equal(after.answers['p-omega-drop'].answer, 'accept');

  const again = ok(cli(['plan', '--parts', 'omega', '--repo', user], opts));
  assert.deepEqual(again.parts[0].files, []);
  assert.deepEqual(again.parts[0].questions, []);
  assert.equal(read('settings.json', cfgD), JSON.stringify(doc, null, 2) + '\n');

  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(snap(cfgD), before);
  assert.equal(read('settings.json', cfgD), settingsBefore);
  assert.equal(stateOf(cfgD).files['hooks/omega.sh'].existed_before, true);
  assert.equal(stateOf(cfgD).answers['p-omega-drop'], undefined);
});

test('dropped: an edited file raises the local-edit question; keep leaves it and stops managing it, revert deletes it and rollback gives your edit back', () => {
  const run = (name, answer) => {
    const dir = path.join(root, `config-omega-${name}`);
    const opts = { dir };
    write('hooks/omega.js', 'edited by me\n', dir);
    const before = snap(dir);
    const q = needsAnswer(cli(['apply', '--proposals', 'p-omega-drop'], opts));
    assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit-remove', 'hooks/omega.js']]);
    assert.deepEqual(snap(dir), before);
    const card = ok(cli(['apply', '--cards'], opts)).pending.find((p) => p.id === 'p-omega-drop');
    assert.deepEqual(card.questions.map((x) => x.dest), ['hooks/omega.js']);
    const j = ok(cli(['apply', '--proposals', 'p-omega-drop', '--answers', `hooks/omega.js=${answer}`], opts));
    assert.deepEqual(j.result.settings_reverted.length, 1);
    assert.equal(exists('hooks/omega.sh', dir), false);
    assert.equal(stateOf(dir).files['hooks/omega.js'], undefined);
    assert.equal(stateOf(dir).files['hooks/omega.sh'], undefined);
    assert.deepEqual(omegaSettingKeys(dir), []);
    assert.ok(!read('settings.json', dir).includes('omega.sh'));
    return { dir, j, before };
  };
  const kept = run('keep', 'keep');
  assert.deepEqual(kept.j.result.removed, ['hooks/omega.sh']);
  assert.deepEqual(kept.j.result.kept, ['hooks/omega.js']);
  assert.equal(read('hooks/omega.js', kept.dir), 'edited by me\n');
  ok(cli(['rollback', '--last'], { dir: kept.dir }));
  assert.deepEqual(snap(kept.dir), kept.before);

  const reverted = run('revert', 'revert');
  assert.deepEqual(reverted.j.result.removed.sort(), ['hooks/omega.js', 'hooks/omega.sh']);
  assert.deepEqual(reverted.j.result.kept, []);
  assert.equal(exists('hooks/omega.js', reverted.dir), false);
  ok(cli(['rollback', '--last'], { dir: reverted.dir }));
  assert.deepEqual(snap(reverted.dir), reverted.before);
  assert.equal(read('hooks/omega.js', reverted.dir), 'edited by me\n');
});

test('dropped: install --parts prunes and takes --answers; adopt and repair do not prune; the engine part is never pruned', () => {
  syncUser();
  const dir = path.join(root, 'config-omega-install');
  const opts = { dir };
  write('hooks/omega.js', 'edited by me\n', dir);
  const plan = ok(cli(['plan', '--parts', 'omega', '--cards', '--repo', user], opts));
  assert.deepEqual(plan.parts[0].files.map((f) => [f.dest, f.action, f.why]).sort(), [['hooks/omega.js', 'delete', 'dropped'], ['hooks/omega.sh', 'delete', 'dropped']]);
  assert.match(plan.parts[0].card, /hooks\/omega\.sh \(removed\)/);
  const q = needsAnswer(cli(['install', '--parts', 'omega', '--repo', user], opts));
  assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit-remove', 'hooks/omega.js']]);
  const j = ok(cli(['install', '--parts', 'omega', '--repo', user, '--answers', 'hooks/omega.js=keep'], opts));
  assert.deepEqual(j.result.removed, ['hooks/omega.sh']);
  assert.deepEqual(j.result.kept, ['hooks/omega.js']);
  assert.equal(read('hooks/omega.js', dir), 'edited by me\n');
  assert.ok(!read('settings.json', dir).includes('omega.sh'));
  assert.equal(stateOf(dir).files['hooks/omega.sh'], undefined);

  const stale = 'tools/claude-manners/sync/zz-stale.txt';
  const st = load(dir);
  write(stale, 'stale\n', dir);
  st.files[stale] = { hash: sha('stale\n'), commit: st.repo.commit, part: 'sync-engine', mode: 'managed', existed_before: false, backup: null, held: false };
  save(st, dir);
  const eng = ok(cli(['install', '--parts', 'sync-engine', '--repo', user], opts));
  assert.ok(!eng.result.removed.includes(stale));
  assert.equal(read(stale, dir), 'stale\n');
  assert.ok(stateOf(dir).files[stale]);

  const dirA = path.join(root, 'config-omega-adopt');
  const hookFiles = Object.keys(omegaFiles);
  const mig = [{ pack: '05-skills/omega/SKILL.md', repo: 'payload/omega/skill/SKILL.md', installed_at: 'skills/omega/SKILL.md', sha256: sha('omega skill\n'), sha256_lf: sha('omega skill\n') }];
  write('migrations/pack-drop.json', JSON.stringify(mig, null, 2), owner);
  git(['add', '-A'], owner);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Add the drop migration map'], owner);
  git(['push', '-q', 'origin', 'main'], owner);
  syncUser();
  const settingsA = read('settings.json', dirA);
  const adopt = ok(cli(['adopt', '--from', 'pack-drop', '--repo', user], { dir: dirA }));
  assert.deepEqual(adopt.report.already, ['skills/omega/SKILL.md']);
  assert.equal(stateOf(dirA).parts.omega.at_commit, git(['rev-parse', 'HEAD'], user));
  ok(cli(['repair'], { dir: dirA }));
  for (const dest of hookFiles) {
    assert.equal(read(dest, dirA), omegaFiles[dest]);
    assert.equal(stateOf(dirA).files[dest].part, 'omega');
  }
  assert.equal(read('settings.json', dirA), settingsA);
  assert.equal(omegaSettingKeys(dirA).length, 1);
});

const mgText = { 'tools/mgshared/one.txt': 'mg one\n', 'tools/mgshared/two.txt': 'mg two\n', 'tools/mgshared/run.sh': 'echo mg run\n' };
const mgDests = Object.keys(mgText);
const mgHook = { type: 'command', command: '~/.claude/tools/mgshared/run.sh' };
const mgFragment = { env: { MG_KEY: '1' }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [mgHook] }] } };
const mgPackText = { 'tools/mgpack/one.txt': 'mgpack one\n', 'tools/mgpack/two.txt': 'mgpack two\n' };
const mgPackCopy = { 'tools/mgpack/one.txt': 'pack copy of one\n', 'tools/mgpack/two.txt': 'pack copy of two\n' };
const mgOwn = 'my older one\n';
const mgd = (name) => path.join(root, `config-mg-${name}`);
const sorted = (a) => [...a].sort();
const mgFiles = (from, text, to) => Object.keys(text).map((dest) => ({ src: dest.replace(to, `payload/${from}/`), dest, mode: 'managed' }));
const mgSettings = () => ({ theme: 'dark', hooks: { PreToolUse: [{ matcher: 'Write', hooks: [hookCmd('echo mine')] }] } });
function mgDir(name, { parts = 'mgold', orig = {}, settings = { theme: 'dark' } } = {}) {
  const dir = mgd(name);
  write('settings.json', JSON.stringify(settings, null, 2) + '\n', dir);
  for (const [dest, text] of Object.entries(orig)) write(dest, text, dir);
  ok(cli(['bootstrap', '--repo', user], { dir }));
  ok(cli(['install', '--parts', parts, '--repo', user, '--confirm-risky', parts], { dir }));
  return dir;
}
const mgOwned = (dir, owner) => {
  const s = stateOf(dir);
  for (const dest of mgDests) assert.equal(s.files[dest].part, owner, dest);
  assert.equal(Object.keys(s.settings).length, 2);
  for (const e of Object.values(s.settings)) assert.equal(e.part, owner);
};
const mgKept = (now, was) => {
  for (const dest of mgDests) for (const k of ['hash', 'existed_before', 'backup', 'held']) assert.deepEqual(now.files[dest][k], was.files[dest][k], `${dest} ${k}`);
};
const mgHookEntries = (dir) => Object.values(stateOf(dir).settings).filter((e) => e.match?.command === mgHook.command);
const mgClaimed = (dir) => {
  const pre = stateOf(dir);
  ok(cli(['install', '--parts', 'mgnew', '--confirm-risky', 'mgnew'], { dir }));
  assert.equal(stateOf(dir).parts.mgnew.installed, true);
  const st = load(dir);
  for (const dest of mgDests) st.files[dest] = pre.files[dest];
  st.settings = pre.settings;
  st.parts.mgold = pre.parts.mgold;
  save(st, dir);
  mgOwned(dir, 'mgold');
  return pre;
};

test('merge: setup, a part with files and settings, a part with pack copies, many config dirs, then the merge release', () => {
  if (!fs.existsSync(engineCli)) ok(cli(['bootstrap', '--repo', user], { exe: path.join(user, 'sync', 'sync.mjs') }));
  for (const [dest, text] of Object.entries(mgText)) write(dest.replace('tools/mgshared/', 'payload/mgold/'), text, owner);
  for (const [dest, text] of Object.entries(mgPackText)) write(dest.replace('tools/mgpack/', 'payload/mgpack/'), text, owner);
  write('payload/settings/mgold.json', JSON.stringify(mgFragment), owner);
  putEntry(entry('mgold', { group: 'tools', files: mgFiles('mgold', mgText, 'tools/mgshared/'), settings: ['payload/settings/mgold.json'], risk: 'Runs a hook before tools.' }));
  putEntry(entry('mgpack', { group: 'tools', files: mgFiles('mgpack', mgPackText, 'tools/mgpack/') }));
  release('Version fourteen', 'v14');
  syncUser();

  mgDir('same', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('addfirst');
  mgDir('removefirst', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('claim', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('claimok', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('refuse', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('refuselater', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('editsame');
  mgDir('editadd');
  mgDir('editclaim');
  mgDir('hookrun', { settings: mgSettings() });
  mgDir('hookclaim', { settings: mgSettings() });
  mgDir('d7i');
  mgDir('dryadd', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('drynone', { orig: { 'tools/mgshared/one.txt': mgOwn } });
  mgDir('packa', { parts: 'mgpack', orig: mgPackCopy });
  mgDir('packb', { parts: 'mgpack', orig: { ...mgPackCopy, 'tools/mgpack/one.txt': 'my own one\n' } });
  mgDir('unpacka', { parts: 'mgpack', orig: mgPackCopy });
  mgDir('unpackb', { parts: 'mgpack', orig: { ...mgPackCopy, 'tools/mgpack/one.txt': 'my own one\n' } });
  for (const name of ['hookrun', 'hookclaim']) {
    const dir = mgd(name);
    const s = JSON.parse(read('settings.json', dir));
    assert.equal(s.hooks.PreToolUse[1].matcher, 'Bash');
    s.hooks.PreToolUse.unshift({ matcher: 'Edit', hooks: [hookCmd('echo new')] });
    write('settings.json', JSON.stringify(s, null, 2) + '\n', dir);
    assert.equal(mgHookEntries(dir).length, 1);
  }
  for (const dest of mgDests) assert.equal(stateOf(mgd('same')).files[dest].part, 'mgold');
  assert.equal(stateOf(mgd('same')).files['tools/mgshared/one.txt'].existed_before, true);

  putEntry(entry('mgold', { group: 'tools', needs: ['cmd:retired-part'] }));
  putEntry(entry('mgpack', { group: 'tools', needs: ['cmd:retired-part'] }));
  for (const [dest, text] of Object.entries(mgText)) write(dest.replace('tools/mgshared/', 'payload/mgnew/'), text, owner);
  write('payload/settings/mgnew.json', JSON.stringify(mgFragment), owner);
  putEntry(entry('mgnew', { group: 'tools', files: mgFiles('mgnew', mgText, 'tools/mgshared/'), settings: ['payload/settings/mgnew.json'], risk: 'Runs a hook before tools.' }));
  write('payload/mgcur/x.txt', 'mgcur\n', owner);
  write('payload/settings/mgcur.json', JSON.stringify({ env: { MG_KEY: '1' } }), owner);
  putEntry(entry('mgcur', { group: 'tools', files: [{ src: 'payload/mgcur/x.txt', dest: 'tools/mgcur/x.txt', mode: 'managed' }], settings: ['payload/settings/mgcur.json'], risk: 'Sets an environment key.' }));
  const migPath = path.join(owner, 'migrations', 'pack-2026-11-21.json');
  const map = fs.existsSync(migPath) ? JSON.parse(fs.readFileSync(migPath, 'utf8')) : [];
  for (const [dest, text] of Object.entries(mgPackCopy)) map.push({ pack: `05-tools/${path.basename(dest)}`, repo: dest.replace('tools/mgpack/', 'payload/mgpack/'), installed_at: dest, sha256: sha(text.replace(/\n/g, '\r\n')), sha256_lf: sha(text) });
  write('migrations/pack-2026-11-21.json', JSON.stringify(map, null, 2), owner);
  proposal('p-mg-remove', { title: 'Remove mgold', kind: 'remove', part: 'mgold', touches: [...mgDests, '/env/MG_KEY', '/hooks/PreToolUse'] });
  proposal('p-mg-add', { title: 'Add mgnew', kind: 'add', part: 'new:mgnew', touches: [...mgDests, '/env/MG_KEY', '/hooks/PreToolUse'], risk: 'Runs a hook before tools.' });
  proposal('p-mg-remove-pack', { title: 'Remove mgpack', kind: 'remove', part: 'mgpack', touches: Object.keys(mgPackText) });
  release('Version fifteen', 'v15');
  syncUser();
});

test('merge: remove and add accepted in the same run move the owner only, change no file or setting, and rollback restores everything', () => {
  const dir = mgd('same');
  const opts = { dir };
  const before = snap(dir);
  const settingsBefore = read('settings.json', dir);
  const was = stateOf(dir);
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove,p-mg-add', '--confirm-risky', 'p-mg-add'], opts));
  assert.deepEqual(j.result.removed, []);
  assert.deepEqual(j.result.restored, []);
  assert.deepEqual(j.result.settings_reverted, []);
  assert.deepEqual(sorted(j.result.moved), sorted(mgDests));
  assert.equal(j.result.settings_moved.length, 2);
  assert.ok(j.result.settings_moved.includes('/env/MG_KEY'));
  assert.deepEqual(snap(dir), before);
  assert.equal(read('settings.json', dir), settingsBefore);
  mgOwned(dir, 'mgnew');
  const now = stateOf(dir);
  assert.equal(now.parts.mgold, undefined);
  assert.equal(now.parts.mgnew.installed, true);
  assert.equal(now.files['tools/mgshared/one.txt'].existed_before, true);
  mgKept(now, was);

  ok(cli(['rollback', '--last'], opts));
  assert.deepEqual(snap(dir), before);
  assert.equal(read('settings.json', dir), settingsBefore);
  const back = stateOf(dir);
  assert.deepEqual(back.files, was.files);
  assert.deepEqual(back.settings, was.settings);
  assert.deepEqual(back.parts, was.parts);
});

test('merge: add first, then remove: nothing is deleted or reverted and the owner is the new part', () => {
  const dir = mgd('addfirst');
  const opts = { dir };
  ok(cli(['apply', '--proposals', 'p-mg-add', '--confirm-risky', 'p-mg-add'], opts));
  assert.equal(stateOf(dir).parts.mgnew.installed, true);
  const before = snap(dir);
  const settingsBefore = read('settings.json', dir);
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove'], opts));
  assert.deepEqual(j.result.removed, []);
  assert.deepEqual(j.result.restored, []);
  assert.deepEqual(j.result.settings_reverted, []);
  assert.deepEqual(snap(dir), before);
  assert.equal(read('settings.json', dir), settingsBefore);
  mgOwned(dir, 'mgnew');
  assert.equal(stateOf(dir).parts.mgold, undefined);
});

test('merge: remove first with the new part absent and its add card skipped works as before, and installing the part brings the files back later', () => {
  const dir = mgd('removefirst');
  const opts = { dir };
  ok(cli(['apply', '--answers', 'p-mg-add=skip'], opts));
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove'], opts));
  assert.deepEqual(j.accepted, ['p-mg-remove']);
  assert.deepEqual(sorted(j.result.removed), ['tools/mgshared/run.sh', 'tools/mgshared/two.txt']);
  assert.deepEqual(j.result.restored, ['tools/mgshared/one.txt']);
  assert.deepEqual(j.result.moved, []);
  assert.deepEqual(j.result.settings_moved, []);
  assert.equal(j.result.settings_reverted.length, 2);
  assert.ok(j.result.settings_reverted.includes('/env/MG_KEY'));
  assert.equal(read('tools/mgshared/one.txt', dir), mgOwn);
  assert.equal(exists('tools/mgshared/two.txt', dir), false);
  assert.equal(exists('tools/mgshared/run.sh', dir), false);
  const raw = read('settings.json', dir);
  assert.ok(!raw.includes('MG_KEY') && !raw.includes('run.sh'));
  assert.equal(JSON.parse(raw).theme, 'dark');
  const s = stateOf(dir);
  assert.equal(s.parts.mgold, undefined);
  for (const dest of mgDests) assert.equal(s.files[dest], undefined);
  assert.deepEqual(s.settings, {});

  ok(cli(['install', '--parts', 'mgnew', '--confirm-risky', 'mgnew'], opts));
  for (const [dest, text] of Object.entries(mgText)) assert.equal(read(dest, dir), text);
  const doc = JSON.parse(read('settings.json', dir));
  assert.equal(doc.env.MG_KEY, '1');
  assert.ok(read('settings.json', dir).includes('tools/mgshared/run.sh'));
  mgOwned(dir, 'mgnew');
});

test('merge: a remove card is refused while its add card is postponed or skipped in the same run, and nothing is applied', () => {
  const dir = mgd('refuse');
  const opts = { dir };
  const before = snapAll(dir);
  const settingsBefore = read('settings.json', dir);
  const was = stateOf(dir);
  const unchanged = () => {
    assert.deepEqual(snapAll(dir), before);
    assert.equal(read('settings.json', dir), settingsBefore);
    const now = stateOf(dir);
    for (const k of ['files', 'settings', 'parts', 'answers']) assert.deepEqual(now[k], was[k], k);
  };
  const refused = (args) => {
    const r = cli(args, opts);
    assert.equal(r.code, 1, JSON.stringify(r.json, null, 1));
    assert.equal(typeof r.json.error, 'string');
    assert.match(r.json.error, /p-mg-remove/);
    assert.match(r.json.error, /p-mg-add/);
    assert.match(r.json.error, /would ship/);
    unchanged();
  };
  refused(['apply', '--proposals', 'p-mg-remove']);
  refused(['apply', '--proposals', 'p-mg-remove', '--answers', 'p-mg-add=later']);
  refused(['apply', '--proposals', 'p-mg-remove', '--answers', 'p-mg-add=skip']);

  const j = ok(cli(['plan', '--proposals', 'p-mg-remove'], opts));
  const item = j.pending.find((p) => p.id === 'p-mg-remove');
  assert.deepEqual(sorted(item.files.map((f) => `${f.dest}|${f.action}|${f.why}`)), sorted(mgDests.map((d) => `${d}|owner|claimed`)));
  unchanged();

  const later = mgd('refuselater');
  const r = ok(cli(['apply', '--proposals', 'p-mg-remove,p-mg-add', '--confirm-risky', 'p-mg-add'], { dir: later })).result;
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.restored, []);
  assert.deepEqual(r.settings_reverted, []);
  assert.deepEqual(sorted(r.moved), sorted(mgDests));
  mgOwned(later, 'mgnew');
  assert.equal(stateOf(later).parts.mgold, undefined);
});

test('merge: a remove card is not refused when the new part is already installed', () => {
  const dir = mgd('claimok');
  mgClaimed(dir);
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove'], { dir }));
  assert.deepEqual(sorted(j.result.moved), sorted(mgDests));
  mgOwned(dir, 'mgnew');
});

test('merge: remove alone with the new part already installed (state left by engine 2.4.0) only moves the owner, no question', () => {
  const dir = mgd('claim');
  const opts = { dir };
  const pre = mgClaimed(dir);
  const before = snap(dir);
  const settingsBefore = read('settings.json', dir);
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove'], opts));
  assert.deepEqual(j.result.removed, []);
  assert.deepEqual(j.result.restored, []);
  assert.deepEqual(j.result.settings_reverted, []);
  assert.deepEqual(sorted(j.result.moved), sorted(mgDests));
  assert.equal(j.result.settings_moved.length, 2);
  assert.deepEqual(snap(dir), before);
  assert.equal(read('settings.json', dir), settingsBefore);
  mgOwned(dir, 'mgnew');
  const now = stateOf(dir);
  assert.equal(now.parts.mgold, undefined);
  assert.equal(now.files['tools/mgshared/one.txt'].existed_before, true);
  assert.ok(now.files['tools/mgshared/one.txt'].backup);
  mgKept(now, pre);
});

test('merge: a kept edit survives the same run, add then remove, and remove with the claimer installed', () => {
  const edited = 'my edited one\n';
  const one = 'tools/mgshared/one.txt';

  const same = mgd('editsame');
  write(one, edited, same);
  const q = needsAnswer(cli(['apply', '--proposals', 'p-mg-remove,p-mg-add', '--confirm-risky', 'p-mg-add'], { dir: same }));
  assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit', one]]);
  assert.equal(read(one, same), edited);
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove,p-mg-add', '--confirm-risky', 'p-mg-add', '--keep', one], { dir: same }));
  assert.deepEqual(j.result.restored, []);
  assert.equal(read(one, same), edited);
  mgOwned(same, 'mgnew');
  assert.equal(stateOf(same).files[one].held, true);
  assert.equal(stateOf(same).parts.mgold, undefined);

  const add = mgd('editadd');
  write(one, edited, add);
  needsAnswer(cli(['apply', '--proposals', 'p-mg-add', '--confirm-risky', 'p-mg-add'], { dir: add }));
  ok(cli(['apply', '--proposals', 'p-mg-add', '--confirm-risky', 'p-mg-add', '--keep', one], { dir: add }));
  assert.equal(read(one, add), edited);
  const r = ok(cli(['apply', '--proposals', 'p-mg-remove'], { dir: add }));
  assert.deepEqual(r.result.removed, []);
  assert.deepEqual(r.result.restored, []);
  assert.equal(read(one, add), edited);
  mgOwned(add, 'mgnew');
  assert.equal(stateOf(add).files[one].held, true);
  assert.equal(stateOf(add).parts.mgold, undefined);

  const claim = mgd('editclaim');
  mgClaimed(claim);
  write(one, edited, claim);
  const st = load(claim);
  st.files[one].held = true;
  save(st, claim);
  const c = ok(cli(['apply', '--proposals', 'p-mg-remove'], { dir: claim }));
  assert.deepEqual(c.result.removed, []);
  assert.deepEqual(c.result.restored, []);
  assert.ok(c.result.moved.includes(one));
  assert.equal(read(one, claim), edited);
  mgOwned(claim, 'mgnew');
  assert.equal(stateOf(claim).files[one].held, true);
  assert.equal(stateOf(claim).parts.mgold, undefined);
});

test('merge: a hook that moved to another array index is matched by event, matcher and command and stays in settings.json', () => {
  const countHook = (dir) => read('settings.json', dir).split('tools/mgshared/run.sh').length - 1;
  const check = (dir, bytes) => {
    assert.equal(read('settings.json', dir), bytes);
    assert.equal(countHook(dir), 1);
    const doc = JSON.parse(bytes);
    assert.equal(doc.hooks.PreToolUse.length, 3);
    assert.equal(doc.hooks.PreToolUse[2].matcher, 'Bash');
    const entries = mgHookEntries(dir);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].part, 'mgnew');
    assert.equal(entries[0].match.matcher, 'Bash');
    assert.equal(Object.values(stateOf(dir).settings).filter((e) => e.part === 'mgold').length, 0);
  };

  const run = mgd('hookrun');
  const runBytes = read('settings.json', run);
  assert.equal(JSON.parse(runBytes).hooks.PreToolUse[2].matcher, 'Bash');
  const j = ok(cli(['apply', '--proposals', 'p-mg-remove,p-mg-add', '--confirm-risky', 'p-mg-add'], { dir: run }));
  assert.deepEqual(j.result.settings_reverted, []);
  check(run, runBytes);

  const claim = mgd('hookclaim');
  const claimBytes = read('settings.json', claim);
  mgClaimed(claim);
  assert.equal(read('settings.json', claim), claimBytes);
  const c = ok(cli(['apply', '--proposals', 'p-mg-remove'], { dir: claim }));
  assert.deepEqual(c.result.settings_reverted, []);
  check(claim, claimBytes);
});

test('merge: a retired part gives its settings to the new part, a current part that still ships them keeps them', () => {
  const dir = mgd('d7i');
  const settingsBefore = read('settings.json', dir);
  assert.equal(stateOf(dir).settings['/env/MG_KEY'].part, 'mgold');
  assert.equal(mgHookEntries(dir)[0].part, 'mgold');
  ok(cli(['install', '--parts', 'mgnew', '--confirm-risky', 'mgnew'], { dir }));
  const s = stateOf(dir);
  assert.equal(s.settings['/env/MG_KEY'].part, 'mgnew');
  assert.equal(mgHookEntries(dir).length, 1);
  assert.equal(mgHookEntries(dir)[0].part, 'mgnew');
  assert.equal(Object.keys(s.settings).length, 2);
  assert.equal(read('settings.json', dir), settingsBefore);

  const cur = mgd('d7ii');
  write('settings.json', '{}\n', cur);
  ok(cli(['bootstrap', '--repo', user], { dir: cur }));
  ok(cli(['install', '--parts', 'mgcur', '--confirm-risky', 'mgcur'], { dir: cur }));
  const was = stateOf(cur).settings['/env/MG_KEY'];
  assert.equal(was.part, 'mgcur');
  ok(cli(['install', '--parts', 'mgnew', '--confirm-risky', 'mgnew'], { dir: cur }));
  assert.deepEqual(stateOf(cur).settings['/env/MG_KEY'], was);
  assert.equal(mgHookEntries(cur)[0].part, 'mgnew');
});

test('merge: the dry plan shows the files as owner moves when the add card is visible, and as delete or restore when it is not', () => {
  const dir = mgd('dryadd');
  const before = snapAll(dir);
  const j = ok(cli(['plan', '--proposals', 'p-mg-remove'], { dir }));
  const item = j.pending.find((p) => p.id === 'p-mg-remove');
  assert.deepEqual(sorted(item.files.map((f) => `${f.dest}|${f.action}|${f.why}`)), sorted(mgDests.map((d) => `${d}|owner|claimed`)));
  assert.deepEqual(snapAll(dir), before);

  const none = mgd('drynone');
  ok(cli(['apply', '--answers', 'p-mg-add=skip'], { dir: none }));
  const beforeNone = snapAll(none);
  const n = ok(cli(['plan', '--proposals', 'p-mg-remove'], { dir: none }));
  assert.equal(n.pending.some((p) => p.id === 'p-mg-add'), false);
  const files = Object.fromEntries(n.pending.find((p) => p.id === 'p-mg-remove').files.map((f) => [f.dest, f]));
  assert.deepEqual([files['tools/mgshared/one.txt'].action, files['tools/mgshared/one.txt'].why], ['put', 'restore-original']);
  assert.equal(files['tools/mgshared/two.txt'].action, 'delete');
  assert.equal(files['tools/mgshared/run.sh'].action, 'delete');
  assert.deepEqual(snapAll(none), beforeNone);
});

test('merge: removing a part deletes a pre-existing file that was a pack copy and restores one that was the person own; uninstall restores both', () => {
  const one = 'tools/mgpack/one.txt';
  const two = 'tools/mgpack/two.txt';
  const a = mgd('packa');
  const b = mgd('packb');
  for (const dir of [a, b]) {
    assert.equal(stateOf(dir).files[one].existed_before, true);
    assert.ok(stateOf(dir).files[one].backup);
  }
  const ja = ok(cli(['apply', '--proposals', 'p-mg-remove-pack'], { dir: a }));
  assert.deepEqual(sorted(ja.result.removed), [one, two]);
  assert.deepEqual(ja.result.restored, []);
  assert.equal(exists(one, a), false);
  assert.equal(exists(two, a), false);
  assert.equal(stateOf(a).files[one], undefined);
  assert.equal(stateOf(a).parts.mgpack, undefined);

  const jb = ok(cli(['apply', '--proposals', 'p-mg-remove-pack'], { dir: b }));
  assert.deepEqual(jb.result.restored, [one]);
  assert.deepEqual(jb.result.removed, [two]);
  assert.equal(read(one, b), 'my own one\n');
  assert.equal(exists(two, b), false);

  const ua = mgd('unpacka');
  const ub = mgd('unpackb');
  ok(cli(['uninstall'], { dir: ua }));
  ok(cli(['uninstall'], { dir: ub }));
  assert.equal(read(one, ua), mgPackCopy[one]);
  assert.equal(read(two, ua), mgPackCopy[two]);
  assert.equal(read(one, ub), 'my own one\n');
  assert.equal(read(two, ub), mgPackCopy[two]);
});

test('merge: adopt never installs a retired part and maps the pack core rule to the orchestration part', () => {
  write('payload/mgorch/x.txt', 'mgorch\n', owner);
  putEntry(entry('orchestration', { group: 'tools', files: [{ src: 'payload/mgorch/x.txt', dest: 'tools/mgorch/x.txt', mode: 'managed' }] }));
  putEntry(entry('subagents', { group: 'tools', needs: ['cmd:retired-part'] }));
  release('Version sixteen', 'v16');
  syncUser();
  const dir = mgd('adopt');
  write('settings.json', '{}\n', dir);
  write('rules/setup-pack/core.md', 'pack core rules\n', dir);
  const opts = { dir, exe: path.join(user, 'sync', 'sync.mjs') };
  const pre = snap(dir);
  const dry = ok(cli(['adopt', '--plan', '--repo', user], opts));
  assert.ok(dry.parts.includes('orchestration'), dry.parts.join(','));
  assert.ok(!dry.parts.includes('subagents'));
  assert.deepEqual(snap(dir), pre);
  const j = ok(cli(['adopt', '--repo', user], opts));
  assert.ok(j.parts.includes('orchestration'));
  assert.ok(!j.parts.includes('subagents'));
  const s = stateOf(dir);
  assert.equal(s.parts.orchestration.installed, true);
  assert.equal(s.parts.subagents, undefined);
});
