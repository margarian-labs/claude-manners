import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as merge from '../../sync/lib/settings-merge.mjs';
import { applyPlan, planPart } from '../../sync/lib/install.mjs';
import { git, headCommit } from '../../sync/lib/repo.mjs';
import { applyRollback, catalogAt, planRollback, planUndo } from '../../sync/lib/rollback.mjs';
import { emptyState, finishRun, findCrashedRun, load, newRun, runDirOf, save } from '../../sync/lib/state.mjs';
import { readJournal, walk } from '../../sync/lib/fsx.mjs';

let root;
let cfg;
let repo;
let state;
let c1;
let c2;
let c3;
const saved = { ...process.env };

const raw = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const write = (rel, text, base = repo) => {
  const p = path.join(base, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};
const entry = (id, extra) => ({
  id, title: id, question: 'planning', parent: null, level: 'optional', default_ticked: false, needs: [], files: [], settings: [], mcp: [], plugins: [], values: [],
  user_steps: [], machine_steps: [], verify: [], license: null, ...extra,
});
const val = (key, type, def, target) => ({ key, type, default: def, ask: key, target });
const putEntry = (e) => write(`catalog/${e.id}.json`, JSON.stringify(e, null, 2));
const commit = (msg, tag) => {
  git(['add', '-A'], repo);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg], repo);
  git(['tag', tag], repo);
  return headCommit(repo);
};
const snap = (dir = cfg) => {
  const out = {};
  for (const rel of walk(dir)) if (!rel.startsWith('claude-manners/state/') && !rel.startsWith('claude-manners/backups/')) out[rel] = raw(path.join(dir, rel));
  return out;
};
const trackedCopy = (s) => JSON.parse(JSON.stringify({ repo: s.repo, parts: s.parts, files: s.files, settings: s.settings }));

const alpha = (v) => entry('alpha', {
  files: [
    { src: 'payload/hooks/alpha.js', dest: 'claude-manners/hooks/alpha.js', mode: 'rendered' },
    { src: 'payload/hooks/plain.sh', dest: 'claude-manners/hooks/plain.sh', mode: 'managed' },
    { src: 'payload/skills/s1', dest: 'skills/s1', mode: 'managed' },
    { src: 'payload/seed/seed.json', dest: 'claude-manners/tools/seed.json', mode: 'seed' },
    { src: 'payload/docs/alpha.md', dest: 'claude-manners/docs/alpha.md', mode: 'rendered' },
    ...(v >= 2 ? [{ src: 'payload/hooks/new.js', dest: 'claude-manners/hooks/new.js', mode: 'managed' }, { src: 'payload/docs/extra.md', dest: 'claude-manners/docs/extra.md', mode: 'managed' }] : []),
  ],
  settings: ['payload/settings/frag.json', ...(v >= 2 ? ['payload/settings/hook.json'] : [])],
  values: [
    val('LABELS', 'string', '{}', { file: 'claude-manners/hooks/alpha.js' }),
    val('who', 'string', 'World', { file: 'claude-manners/docs/alpha.md' }),
  ],
});
const beta = entry('beta', {
  files: [{ src: 'payload/agents/ag.md', dest: 'agents/ag.md', mode: 'rendered' }],
  values: [val('agent_model', 'string', 'fable', { file: 'agents/ag.md', frontmatter: 'model' })],
});

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-roll-'));
  cfg = path.join(root, 'config');
  repo = path.join(root, 'repo');
  fs.mkdirSync(cfg);
  fs.mkdirSync(repo);
  Object.assign(process.env, {
    CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: root, CLAUDE_CONFIG_DIR: cfg,
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  });
  git(['init', '-q', '-b', 'main'], repo);
  git(['config', 'core.autocrlf', 'false'], repo);
  write('payload/hooks/alpha.js', 'const LABELS = {};\nmodule.exports = { LABELS };\n');
  write('payload/hooks/plain.sh', 'echo plain v1\n');
  write('payload/skills/s1/SKILL.md', 'skill v1\n');
  write('payload/skills/s1/ref/a.md', 'ref v1\n');
  write('payload/seed/seed.json', '{"seed":1}\n');
  write('payload/docs/alpha.md', 'Hello {{who}} v1\n');
  write('payload/settings/frag.json', JSON.stringify({ env: { A_KEY: '1', B_KEY: 'x' } }));
  write('payload/agents/ag.md', '---\nname: ag\nmodel: opus\n---\nbody v1\n');
  putEntry(alpha(1));
  putEntry(beta);
  c1 = commit('v1', 'v1');

  write('payload/hooks/plain.sh', 'echo plain v2\n');
  write('payload/hooks/new.js', "console.log('new v2');\n");
  write('payload/docs/extra.md', 'Extra rule\n');
  write('payload/settings/frag.json', JSON.stringify({ env: { A_KEY: '1', B_KEY: 'x', C_KEY: '3' } }));
  write('payload/settings/hook.json', JSON.stringify({ hooks: { SessionStart: [{ matcher: '', hooks: [{ type: 'command', command: 'node x.js' }] }] } }));
  putEntry(alpha(2));
  c2 = commit('v2', 'v2');

  write('payload/settings/frag.json', JSON.stringify({ env: { A_KEY: '2', B_KEY: 'x', C_KEY: '3' } }));
  c3 = commit('v3', 'v3');

  write('notes/user.txt', 'user notes\r\n', cfg);
  write('claude-manners/hooks/new.js', 'user original\r\nline2\r\n', cfg);
  write('hooks/user-hook.js', 'mine\n', cfg);
  write('skills/mine/SKILL.md', 'my skill\n', cfg);
  write('settings.json', JSON.stringify({ theme: 'dark', env: { USER_KEY: '1' } }, null, 2) + '\n', cfg);
  state = emptyState();
  state.values = { LABELS: '{"web":"WEB"}', who: 'Alex', agent_model: 'opus' };
});

after(() => {
  for (const k of ['CLAUDE_SETUP_TEST', 'CLAUDE_SETUP_TEST_ROOT', 'CLAUDE_CONFIG_DIR', 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  fs.rmSync(root, { recursive: true, force: true });
});

function applyAt(st, dir, commitSha, extra = {}) {
  const run = newRun(st, 'apply', st.repo.commit, commitSha, dir);
  save(st, dir);
  const cat = catalogAt(repo, commitSha);
  for (const e of cat.values()) {
    const ctx = { repo, commit: commitSha, configDir: dir, state: st, values: st.values, runDir: runDirOf(run, dir), merge, ...extra };
    applyPlan(planPart(e, ctx), ctx);
  }
  st.repo = { path: repo, commit: commitSha, tag: null };
  finishRun(st, run);
  save(st, dir);
  return run;
}
const rctx = (extra = {}) => ({ repo, configDir: cfg, state, merge, ...extra });

let snap0;
let snap1;
let snap2;
let tracked2;

test('install v1 into a config with user files, then update to v2 (existed_before backup)', () => {
  snap0 = snap();
  applyAt(state, cfg, c1);
  snap1 = snap();
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/new.js'), 'utf8'), 'user original\r\nline2\r\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/plain.sh'), 'utf8'), 'echo plain v1\n');

  applyAt(state, cfg, c2);
  snap2 = snap();
  tracked2 = trackedCopy(state);
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/new.js'), 'utf8'), "console.log('new v2');\n");
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/plain.sh'), 'utf8'), 'echo plain v2\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/docs/extra.md'), 'utf8'), 'Extra rule\n');
  const f = state.files['claude-manners/hooks/new.js'];
  assert.equal(f.existed_before, true);
  assert.equal(raw(path.join(cfg, ...f.backup.split('/'))), crypto.createHash('sha256').update('user original\r\nline2\r\n').digest('hex'));
  const s = JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8'));
  assert.equal(s.env.C_KEY, '3');
  assert.equal(s.hooks.SessionStart[0].hooks[0].command, 'node x.js');
  assert.equal(s.theme, 'dark');
});

test('updating again to v2 is a no-op', () => {
  const cat = catalogAt(repo, c2);
  const run = newRun(state, 'apply', c2, c2, cfg);
  for (const e of cat.values()) {
    const ctx = { repo, commit: c2, configDir: cfg, state, values: state.values, runDir: runDirOf(run, cfg), merge };
    const plan = planPart(e, ctx);
    assert.deepEqual(plan.ops, []);
    assert.deepEqual(plan.conflicts, []);
  }
  state.runs.pop();
  fs.rmSync(runDirOf(run, cfg), { recursive: true, force: true });
});

test('v3 changes a setting value: accepted conflict keeps history; rollback to v2 restores the v2 value', () => {
  const cat = catalogAt(repo, c3);
  const run0 = newRun(state, 'apply', c2, c3, cfg);
  const ctx0 = { repo, commit: c3, configDir: cfg, state, values: state.values, runDir: runDirOf(run0, cfg), merge };
  const p = planPart(cat.get('alpha'), ctx0);
  assert.deepEqual(p.settingsConflicts.map((c) => c.pointer), ['/env/A_KEY']);
  state.runs.pop();
  fs.rmSync(runDirOf(run0, cfg), { recursive: true, force: true });

  applyAt(state, cfg, c3, { acceptSettings: ['/env/A_KEY'] });
  const e = state.settings['/env/A_KEY'];
  assert.equal(e.value, '2');
  assert.deepEqual(e.prev, { $absent: true });
  assert.equal(e.history.length, 1);
  assert.equal(e.history[0].value, '1');
  assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8')).env.A_KEY, '2');

  const plan = planRollback(state, c2, rctx());
  assert.deepEqual(plan.ops, []);
  assert.deepEqual(plan.asks, []);
  assert.equal(plan.settings.entries.length, 1);
  const res = applyRollback(plan, rctx());
  assert.deepEqual(res.settings.conflicts, []);
  assert.deepEqual(snap(), snap2);
  assert.equal(state.settings['/env/A_KEY'].value, '1');
  assert.equal(state.repo.commit, c2);
  assert.equal(state.repo.tag, 'v2');
  assert.deepEqual(trackedCopy(state).files, tracked2.files);
});

test('rollback --to v1: exact bytes, v2 additions removed, user original restored, user data untouched', () => {
  tracked2 = trackedCopy(state);

  const plan = planRollback(state, c1, rctx());
  assert.deepEqual(plan.asks, []);
  const ops = Object.fromEntries(plan.ops.map((o) => [o.dest, o.why]));
  assert.equal(ops['claude-manners/hooks/plain.sh'], 'target-content');
  assert.equal(ops['claude-manners/hooks/new.js'], 'restore-original');
  assert.equal(ops['claude-manners/docs/extra.md'], 'not-in-target');
  assert.ok(!('claude-manners/hooks/alpha.js' in ops) && !('claude-manners/docs/alpha.md' in ops) && !('skills/s1/SKILL.md' in ops));
  assert.doesNotThrow(() => JSON.stringify(plan));

  const res = applyRollback(plan, rctx());
  assert.deepEqual(snap(), snap1);
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/new.js'), 'utf8'), 'user original\r\nline2\r\n');
  assert.equal(fs.existsSync(path.join(cfg, 'claude-manners/docs/extra.md')), false);
  assert.equal(state.files['claude-manners/hooks/new.js'], undefined);
  assert.equal(state.files['claude-manners/docs/extra.md'], undefined);
  assert.equal(state.settings['/env/C_KEY'], undefined);
  assert.equal(state.repo.commit, c1);
  assert.equal(state.repo.tag, 'v1');
  assert.deepEqual(state.parts.alpha, { installed: true, at_commit: c1 });
  const last = state.runs.at(-1);
  assert.equal(last.kind, 'rollback');
  assert.equal(last.status, 'done');
  assert.equal(last.id, res.run);
  assert.deepEqual(state.runs.filter((r) => r.status === 'rolled-back').map((r) => r.to).sort(), [c2, c3].sort());
  for (const keepUser of ['notes/user.txt', 'hooks/user-hook.js', 'skills/mine/SKILL.md']) assert.equal(raw(path.join(cfg, keepUser)), snap0[keepUser]);
  const s = JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8'));
  assert.equal(s.env.USER_KEY, '1');
  assert.equal(s.theme, 'dark');
  assert.equal(s.hooks, undefined);
});

test('rollback of the rollback returns to the v2 state exactly', () => {
  const plan = planUndo(state, rctx(), { runs: 1 });
  assert.deepEqual(plan.asks, []);
  assert.deepEqual(plan.problems, []);
  applyRollback(plan, rctx());
  assert.deepEqual(snap(), snap2);
  const now = trackedCopy(state);
  assert.deepEqual(now.files, tracked2.files);
  assert.deepEqual(now.settings, tracked2.settings);
  assert.deepEqual(now.parts, tracked2.parts);
  assert.deepEqual(now.repo, tracked2.repo);
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/new.js'), 'utf8'), "console.log('new v2');\n");
  const statuses = Object.fromEntries(state.runs.map((r) => [r.id, r.status]));
  assert.equal(state.runs.filter((r) => r.status === 'rolled-back').length, 2);
  assert.equal(statuses[state.runs.at(-1).id], 'done');
});

test('local edit: asks keep or revert; no answer refuses; keep holds; undo; revert backs up the edit', () => {
  const p = path.join(cfg, 'claude-manners/hooks/plain.sh');
  fs.writeFileSync(p, 'my own edit\n');
  const snapEdited = snap();

  const plan = planRollback(state, c1, rctx());
  assert.deepEqual(plan.asks.map((a) => [a.dest, a.reason, a.options]), [['claude-manners/hooks/plain.sh', 'local-edit', ['keep', 'revert']]]);
  assert.throws(() => applyRollback(plan, rctx()), /no answer for: claude-manners\/hooks\/plain\.sh/);
  assert.deepEqual(snap(), snapEdited);

  const res = applyRollback(plan, rctx(), { 'claude-manners/hooks/plain.sh': 'keep' });
  assert.deepEqual(res.kept, ['claude-manners/hooks/plain.sh']);
  assert.equal(fs.readFileSync(p, 'utf8'), 'my own edit\n');
  assert.equal(state.files['claude-manners/hooks/plain.sh'].held, true);
  assert.equal(fs.existsSync(path.join(cfg, 'claude-manners/docs/extra.md')), false);

  applyRollback(planUndo(state, rctx(), { runs: 1 }), rctx());
  assert.deepEqual(snap(), snapEdited);
  assert.equal(state.repo.commit, c2);

  const plan2 = planRollback(state, c1, rctx());
  const res2 = applyRollback(plan2, rctx(), { 'claude-manners/hooks/plain.sh': 'revert' });
  assert.deepEqual(res2.kept, []);
  assert.equal(fs.readFileSync(p, 'utf8'), 'echo plain v1\n');
  const run = state.runs.find((r) => r.id === res2.run);
  assert.equal(fs.readFileSync(path.join(runDirOf(run, cfg), 'files/claude-manners/hooks/plain.sh'), 'utf8'), 'my own edit\n');
  assert.equal(state.files['claude-manners/hooks/plain.sh'].held, false);
});

test('rollback to before everything restores the original user config exactly', () => {
  const plan = planRollback(state, null, rctx());
  assert.deepEqual(plan.asks, []);
  applyRollback(plan, rctx());
  const now = snap();
  assert.equal(raw(path.join(cfg, 'claude-manners/tools/seed.json')), now['claude-manners/tools/seed.json']);
  delete now['claude-manners/tools/seed.json'];
  assert.deepEqual(now, snap0);
  assert.deepEqual(Object.keys(state.files), ['claude-manners/tools/seed.json']);
  assert.equal(state.files['claude-manners/tools/seed.json'].mode, 'seed');
  assert.deepEqual(state.settings, {});
  assert.deepEqual(state.parts, {});
  assert.equal(state.repo.commit, null);
  assert.equal(fs.existsSync(path.join(cfg, 'skills/s1')), false);
});

test('a crash mid-run leaves a started run that can be found and undone exactly', () => {
  const cfg2 = path.join(root, 'config2');
  write('notes/user.txt', 'other user\n', cfg2);
  write('claude-manners/hooks/plain.sh', 'user plain\r\n', cfg2);
  write('settings.json', JSON.stringify({ theme: 'light' }, null, 2) + '\n', cfg2);
  const before2 = snap(cfg2);
  const st = emptyState();
  st.values = { LABELS: '{}', who: 'W', agent_model: 'opus' };
  const boom = { ...merge, applyOps() { throw new Error('boom'); } };
  assert.throws(() => applyAt(st, cfg2, c1, { merge: boom }), /boom/);

  assert.notDeepEqual(snap(cfg2), before2);
  const onDisk = load(cfg2);
  const crashed = findCrashedRun(onDisk);
  assert.ok(crashed);
  assert.equal(crashed.status, 'started');
  assert.equal(crashed.kind, 'apply');
  assert.ok(Object.keys(onDisk.files).length > 0);

  const ctx = { repo, configDir: cfg2, state: onDisk, merge };
  const plan = planUndo(onDisk, ctx, { runs: 1 });
  assert.deepEqual(plan.asks, []);
  applyRollback(plan, ctx);
  assert.deepEqual(snap(cfg2), before2);
  assert.deepEqual(onDisk.files, {});
  assert.deepEqual(onDisk.settings, {});
  assert.equal(findCrashedRun(onDisk), null);
});

test('test-mode guard: rollback refuses a config dir outside the test root', () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-out-'));
  try {
    const plan = { kind: 'rollback', target: null, from: null, ops: [], asks: [], settings: null, mcp: [], problems: [], parts: { remove: [], update: [] }, runs: [], suffix: [] };
    assert.throws(() => applyRollback(plan, rctx({ configDir: outside })), /refusing/);
    assert.deepEqual(fs.readdirSync(outside), []);
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

function tailScenario(name) {
  const dir = path.join(root, name);
  write('settings.json', JSON.stringify({ theme: 'light' }, null, 2) + '\n', dir);
  const st = emptyState();
  st.values = { LABELS: '{}', who: 'W', agent_model: 'opus' };
  applyAt(st, dir, c2);
  const ctx = { repo, configDir: dir, state: st, merge };
  const plan = planRollback(st, null, ctx);
  const tail = plan.ops.filter((o) => ['agents/ag.md', 'claude-manners/hooks/plain.sh'].includes(o.dest));
  assert.equal(tail.length, 2);
  return { dir, st, ctx, plan: { ...plan, ops: plan.ops.filter((o) => !tail.includes(o)) }, tail };
}

test('tailOps run last, after the settings revert, inside the same run', () => {
  const { dir, st, ctx, plan, tail } = tailScenario('config-tail');
  const seen = [];
  const plainThere = () => fs.existsSync(path.join(dir, 'claude-manners/hooks/plain.sh'));
  const spy = { ...merge, revert(sp, entries) { seen.push(['revert', plainThere()]); return merge.revert(sp, entries); } };
  const runs = st.runs.length;
  const res = applyRollback(plan, { ...ctx, merge: spy }, {}, { tailOps: tail, afterSettings: () => seen.push(['after', plainThere()]) });
  assert.deepEqual(seen, [['revert', true], ['after', true]]);
  assert.equal(plainThere(), false);
  assert.equal(fs.existsSync(path.join(dir, 'agents/ag.md')), false);
  assert.deepEqual(res.removed.slice(-2), tail.map((o) => o.dest));
  assert.equal(st.runs.length, runs + 1);
  assert.equal(st.files['claude-manners/hooks/plain.sh'], undefined);
  assert.deepEqual(st.settings, {});
  const kinds = readJournal(runDirOf(st.runs.at(-1), dir)).map((e) => (e.ev === 'file' ? `file:${e.dest}` : e.ev));
  const first = kinds.findIndex((k) => k === `file:${tail[0].dest}`);
  assert.ok(kinds.indexOf('settings-begin') > -1 && first > kinds.indexOf('settings-end'));
  assert.deepEqual(kinds.slice(first).sort(), tail.map((o) => `file:${o.dest}`).sort());
});

test('tailOps with a local edit follow the same asks: no answer refuses everything, keep leaves the file', () => {
  const { dir, st, ctx, plan, tail } = tailScenario('config-tail-ask');
  fs.writeFileSync(path.join(dir, 'claude-manners/hooks/plain.sh'), 'my own edit\n');
  const withAsk = planRollback(st, null, ctx);
  const before = snap(dir);
  assert.deepEqual(withAsk.asks.map((a) => a.dest), ['claude-manners/hooks/plain.sh']);
  assert.throws(() => applyRollback({ ...plan, asks: withAsk.asks }, ctx, {}, { tailOps: tail }), /no answer for: claude-manners\/hooks\/plain\.sh/);
  assert.deepEqual(snap(dir), before);
  const res = applyRollback({ ...plan, asks: withAsk.asks }, ctx, { 'claude-manners/hooks/plain.sh': 'keep' }, { tailOps: withAsk.ops.filter((o) => ['agents/ag.md', 'claude-manners/hooks/plain.sh'].includes(o.dest)) });
  assert.deepEqual(res.kept, ['claude-manners/hooks/plain.sh']);
  assert.equal(fs.readFileSync(path.join(dir, 'claude-manners/hooks/plain.sh'), 'utf8'), 'my own edit\n');
  assert.equal(fs.existsSync(path.join(dir, 'agents/ag.md')), false);
});

test('expected content resolves conditions with the installed parts that stay in the target', () => {
  write('payload/docs/cond.md', 'Base\n<!-- if part:beta -->\nWith beta\n<!-- endif -->\n<!-- if part:nothere -->\nHidden\n<!-- endif -->\n');
  putEntry(entry('cond', { files: [{ src: 'payload/docs/cond.md', dest: 'claude-manners/docs/cond.md', mode: 'managed' }] }));
  const c4 = commit('v4', 'v4');
  const dir = path.join(root, 'config-cond');
  write('settings.json', JSON.stringify({ theme: 'light' }, null, 2) + '\n', dir);
  const st = emptyState();
  st.values = { LABELS: '{}', who: 'W', agent_model: 'opus' };
  applyAt(st, dir, c4);
  assert.equal(fs.readFileSync(path.join(dir, 'claude-manners/docs/cond.md'), 'utf8'), 'Base\nWith beta\n');
  const ctx = { repo, configDir: dir, state: st, merge };
  const same = planRollback(st, c4, ctx);
  assert.deepEqual(same.ops, []);
  assert.ok(same.unchanged > 0);
  st.parts.beta.installed = false;
  const op = planRollback(st, c4, ctx).ops.find((o) => o.dest === 'claude-manners/docs/cond.md');
  assert.deepEqual([op.kind, op.why], ['put', 'target-content']);
  assert.equal(op.bytes.toString('utf8'), 'Base\n');
});

test('partial apply leaves state.repo and the status of earlier runs alone', () => {
  const { dir, st, ctx } = tailScenario('config-partial');
  const repoBefore = { ...st.repo };
  const plan = planRollback(st, null, ctx);
  assert.ok(plan.runs.length > 0);
  const res = applyRollback(plan, ctx, {}, { partial: true });
  assert.ok(res.removed.length > 0);
  assert.deepEqual(st.repo, repoBefore);
  assert.deepEqual(st.runs.slice(0, -1).map((r) => r.status), ['done']);
  assert.equal(st.runs.at(-1).kind, 'rollback');
  assert.equal(st.runs.at(-1).status, 'done');
  assert.deepEqual(st.parts, {});
  assert.equal(fs.existsSync(path.join(dir, 'agents/ag.md')), false);
});
