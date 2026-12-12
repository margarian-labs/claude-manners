import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as merge from '../../sync/lib/settings-merge.mjs';
import { applyPlan, bytesFor, destKey, expandFiles, findCollisions, planDropped, planPart, render, renderBytes, revertEntry, setConstLine, setFrontmatter } from '../../sync/lib/install.mjs';
import { git, headCommit } from '../../sync/lib/repo.mjs';
import { catalogAt } from '../../sync/lib/rollback.mjs';
import { finishRun, newRun, runDirOf, save } from '../../sync/lib/state.mjs';
import { emptyState } from '../../sync/lib/state.mjs';
import { readJournal, removeEmptyDirs } from '../../sync/lib/fsx.mjs';

let root;
let cfg;
let repo;
let c1;
let state;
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
const val = (key, type, def, target, extra) => ({ key, type, default: def, ask: key, target, ...extra });
const putEntry = (e) => write(`catalog/${e.id}.json`, JSON.stringify(e, null, 2));
const commit = (msg) => {
  git(['add', '-A'], repo);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg], repo);
  return headCommit(repo);
};

const ALPHA = entry('alpha', {
  files: [
    { src: 'payload/hooks/alpha.js', dest: 'claude-manners/hooks/alpha.js', mode: 'rendered' },
    { src: 'payload/hooks/plain.sh', dest: 'claude-manners/hooks/plain.sh', mode: 'managed' },
    { src: 'payload/skills/s1', dest: 'skills/s1', mode: 'managed' },
    { src: 'payload/seed/seed.json', dest: 'claude-manners/tools/seed.json', mode: 'seed' },
    { src: 'payload/docs/alpha.md', dest: 'claude-manners/docs/alpha.md', mode: 'rendered' },
  ],
  settings: ['payload/settings/frag.json', 'payload/settings/skills.json'],
  mcp: [{ name: 'srv', config: { command: 'x' } }],
  machine_steps: [{ run: 'do a thing', undo: 'undo it', ask: 'Do a thing outside the config dir?' }],
  user_steps: ['log in'],
  values: [
    val('LABELS', 'string', '{}', { file: 'claude-manners/hooks/alpha.js' }),
    val('who', 'string', 'World', { file: 'claude-manners/docs/alpha.md' }),
  ],
});
const BETA = entry('beta', {
  files: [{ src: 'payload/agents/ag.md', dest: 'agents/ag.md', mode: 'rendered' }],
  values: [val('agent_model', 'string', 'fable', { file: 'agents/ag.md', frontmatter: 'model' })],
});

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-inst-'));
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
  write('payload/hooks/alpha.js', "const LABELS = {};\nconst ROOT = 1;\nmodule.exports = { LABELS, ROOT };\n");
  write('payload/hooks/plain.sh', 'echo plain v1\n');
  write('payload/skills/s1/SKILL.md', 'skill v1\n');
  write('payload/skills/s1/ref/a.md', 'ref v1\n');
  write('payload/seed/seed.json', '{"seed":1}\n');
  write('payload/docs/alpha.md', 'Hello {{who}} v1\n');
  write('payload/settings/frag.json', JSON.stringify({ env: { A_KEY: '1', B_KEY: 'x' } }));
  write('payload/settings/skills.json', JSON.stringify({ skillOverrides: { s1: 'off', ghost: 'off' } }));
  write('payload/agents/ag.md', '---\nname: ag\nmodel: opus\n---\nbody v1\n');
  putEntry(ALPHA);
  putEntry(BETA);
  c1 = commit('v1');

  write('notes/user.txt', 'user notes\r\n', cfg);
  write('claude-manners/hooks/plain.sh', 'user plain\r\nsecond line\r\n', cfg);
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

const ctxFor = (run, extra = {}) => ({ repo, commit: c1, configDir: cfg, state, values: state.values, runDir: runDirOf(run, cfg), merge, ...extra });
function applyAll(extra = {}, ids = ['alpha', 'beta']) {
  const run = newRun(state, 'apply', state.repo.commit, c1, cfg);
  save(state, cfg);
  const cat = catalogAt(repo, c1);
  const out = ids.map((id) => {
    const ctx = ctxFor(run, extra);
    const plan = planPart(cat.get(id), ctx);
    return { plan, result: applyPlan(plan, ctx) };
  });
  state.repo = { path: repo, commit: c1, tag: null };
  finishRun(state, run);
  save(state, cfg);
  return { run, out };
}

test('helpers: destKey, render, setFrontmatter, setConstLine', () => {
  assert.equal(destKey('hooks\\a.js'), 'hooks/a.js');
  assert.equal(destKey('claude-manners/hooks/a.js'), 'claude-manners/hooks/a.js');
  assert.equal(destKey('state/claude-manners/state.json'), 'state/claude-manners/state.json');
  assert.equal(destKey('backups/x'), 'backups/x');
  const reserved = ['../x', '/abs', 'C:/x', 'settings.json', '.claude.json', 'a/../../x', 'rules/claude-manners.md', 'claude-manners/state', 'claude-manners/state/state.json', 'claude-manners\\state\\parts.json', 'claude-manners/backups', 'claude-manners/backups/2026-01-01/x'];
  for (const bad of reserved) assert.throws(() => destKey(bad), /bad or reserved/, bad);
  assert.equal(render('a {{k}} b {{k}}', { k: 1 }), 'a 1 b 1');
  assert.equal(render('{{ not a key }} {{9}}', {}), '{{ not a key }} {{9}}');
  assert.throws(() => render('{{missing}}', {}), /no value for/);
  assert.equal(setFrontmatter('---\nmodel: a\nx: 1\n---\nbody\n', 'model', 'b'), '---\nmodel: b\nx: 1\n---\nbody\n');
  assert.equal(setFrontmatter('---\r\nx: 1\r\n---\r\nbody', 'model', 'b'), '---\r\nx: 1\nmodel: b\r\n---\r\nbody');
  assert.throws(() => setFrontmatter('no frontmatter', 'model', 'b'), /no frontmatter/);
  assert.equal(setConstLine('a\nconst K = [];\nb\n', 'K', '["x"]', 'f.js'), 'a\nconst K = ["x"];\nb\n');
  assert.equal(setConstLine('const K = [];\r\n', 'K', '', 'f.js'), 'const K = [];\r\n');
  assert.equal(setConstLine('const K = 1;\n', 'K', 'plain', 'f.js'), 'const K = "plain";\n');
  assert.throws(() => setConstLine('const Other = 1;\n', 'K', 'x', 'f.js'), /not found/);
});

test('expandFiles expands folders per file', () => {
  const items = expandFiles(ALPHA, repo, c1);
  assert.deepEqual(items.map((i) => i.dest), ['claude-manners/hooks/alpha.js', 'claude-manners/hooks/plain.sh', 'skills/s1/SKILL.md', 'skills/s1/ref/a.md', 'claude-manners/tools/seed.json', 'claude-manners/docs/alpha.md']);
  assert.throws(() => expandFiles(entry('x', { files: [{ src: 'payload/none', dest: 'n', mode: 'managed' }] }), repo, c1), /does not exist/);
});

test('plan for a first install: writes, existing user file, mcp and machine steps only listed', () => {
  const run = newRun(state, 'apply', null, c1, cfg);
  const plan = planPart(ALPHA, ctxFor(run));
  assert.deepEqual(plan.conflicts, []);
  const by = Object.fromEntries(plan.ops.map((o) => [o.dest, o]));
  assert.equal(by['claude-manners/hooks/plain.sh'].why, 'replaces-user-file');
  assert.equal(by['claude-manners/hooks/alpha.js'].why, 'new');
  assert.equal(by['claude-manners/tools/seed.json'].why, 'seed');
  assert.deepEqual(plan.mcp, [{ name: 'srv', config: { command: 'x' }, part: 'alpha', action: 'add' }]);
  assert.deepEqual(plan.machine_steps, ALPHA.machine_steps);
  assert.ok(plan.settingsConflicts.length === 0);
  assert.doesNotThrow(() => JSON.stringify(plan));
  assert.equal('bytes' in JSON.parse(JSON.stringify(plan)).ops[0], false);
  state.runs.pop();
  fs.rmSync(runDirOf(run, cfg), { recursive: true, force: true });
});

test('first install: exact files, existed_before backup, tracking, settings, user data untouched', () => {
  const userNotes = raw(path.join(cfg, 'notes', 'user.txt'));
  const userPlain = fs.readFileSync(path.join(cfg, 'claude-manners', 'hooks', 'plain.sh'));
  const { run, out } = applyAll();

  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/alpha.js'), 'utf8'), 'const LABELS = {"web":"WEB"};\nconst ROOT = 1;\nmodule.exports = { LABELS, ROOT };\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/docs/alpha.md'), 'utf8'), 'Hello Alex v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'agents/ag.md'), 'utf8'), '---\nname: ag\nmodel: opus\n---\nbody v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/hooks/plain.sh'), 'utf8'), 'echo plain v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'skills/s1/ref/a.md'), 'utf8'), 'ref v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/tools/seed.json'), 'utf8'), '{"seed":1}\n');

  const f = state.files;
  assert.equal(f['claude-manners/hooks/plain.sh'].existed_before, true);
  assert.ok(f['claude-manners/hooks/plain.sh'].backup.startsWith('claude-manners/backups/'));
  assert.deepEqual(fs.readFileSync(path.join(cfg, ...f['claude-manners/hooks/plain.sh'].backup.split('/'))), userPlain);
  for (const k of ['claude-manners/hooks/alpha.js', 'claude-manners/docs/alpha.md', 'skills/s1/SKILL.md', 'skills/s1/ref/a.md', 'agents/ag.md']) {
    assert.equal(f[k].existed_before, false, k);
    assert.equal(f[k].backup, null, k);
    assert.equal(f[k].commit, c1);
  }
  assert.equal(f['claude-manners/tools/seed.json'].mode, 'seed');
  assert.equal(f['claude-manners/hooks/alpha.js'].mode, 'rendered');
  assert.equal(f['claude-manners/docs/alpha.md'].mode, 'rendered');
  assert.equal(f['agents/ag.md'].part, 'beta');

  assert.equal(raw(path.join(cfg, 'notes', 'user.txt')), userNotes);
  const settings = JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8'));
  assert.deepEqual(settings, { theme: 'dark', env: { USER_KEY: '1', A_KEY: '1', B_KEY: 'x' }, skillOverrides: { s1: 'off' } });
  assert.deepEqual(state.settings['/env/A_KEY'], { part: 'alpha', pointer: '/env/A_KEY', value: '1', prev: { $absent: true }, run: run.id });
  assert.ok(state.settings['/env/B_KEY']);
  assert.ok(state.settings['/skillOverrides/s1']);
  assert.equal(state.settings['/skillOverrides/ghost'], undefined);
  assert.deepEqual(state.parts.alpha, { installed: true, at_commit: c1 });
  assert.deepEqual(out[0].result.mcp.map((m) => m.name), ['srv']);
  assert.equal(state.mcp.srv, undefined);

  const events = readJournal(runDirOf(run, cfg));
  assert.ok(events.some((e) => e.ev === 'file' && e.dest === 'claude-manners/hooks/plain.sh' && e.existed === true && e.backup));
  assert.ok(events.some((e) => e.ev === 'settings-begin') && events.some((e) => e.ev === 'settings-end'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, 'claude-manners', 'state', 'state.json'), 'utf8')).parts.alpha.installed, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cfg, 'claude-manners', 'state', 'parts.json'), 'utf8')), { parts: ['alpha', 'beta'] });
});

test('second install is a no-op', () => {
  const before = JSON.stringify(state.files);
  const run = newRun(state, 'apply', c1, c1, cfg);
  for (const e of [ALPHA, BETA]) {
    const plan = planPart(e, ctxFor(run));
    assert.deepEqual(plan.ops, []);
    assert.deepEqual(plan.conflicts, []);
    assert.ok(plan.unchanged > 0);
    assert.ok(plan.settings.every((s) => s.ops.every((o) => o.op === 'keep')));
    const r = applyPlan(plan, ctxFor(run));
    assert.deepEqual([r.written, r.adopted, r.tracked, r.held, r.settings.written], [[], [], [], [], []]);
  }
  assert.equal(JSON.stringify(state.files), before);
  finishRun(state, run);
});

test('seed files are never rewritten or reported', () => {
  fs.writeFileSync(path.join(cfg, 'claude-manners/tools/seed.json'), '{"mine":true}\n');
  const run = newRun(state, 'apply', c1, c1, cfg);
  const plan = planPart(ALPHA, ctxFor(run));
  assert.ok(!plan.ops.some((o) => o.dest === 'claude-manners/tools/seed.json'));
  assert.deepEqual(plan.conflicts, []);
  fs.rmSync(path.join(cfg, 'claude-manners/tools/seed.json'));
  assert.ok(!planPart(ALPHA, ctxFor(run)).ops.some((o) => o.dest === 'claude-manners/tools/seed.json'));
  finishRun(state, run);
});

test('local edit is a conflict; apply refuses; keep marks held; overwrite backs up and writes', () => {
  const p = path.join(cfg, 'claude-manners/hooks/alpha.js');
  const mine = fs.readFileSync(p, 'utf8') + '// my edit\n';
  fs.writeFileSync(p, mine);
  const run = newRun(state, 'apply', c1, c1, cfg);

  let plan = planPart(ALPHA, ctxFor(run));
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].dest, 'claude-manners/hooks/alpha.js');
  assert.equal(plan.conflicts[0].reason, 'local-edit');
  assert.throws(() => applyPlan(plan, ctxFor(run)), /unresolved local edits/);
  assert.equal(fs.readFileSync(p, 'utf8'), mine);

  const keepCtx = ctxFor(run, { keep: ['claude-manners/hooks/alpha.js'] });
  plan = planPart(ALPHA, keepCtx);
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.ops.map((o) => o.kind), ['hold']);
  const res = applyPlan(plan, keepCtx);
  assert.deepEqual(res.held, ['claude-manners/hooks/alpha.js']);
  assert.equal(state.files['claude-manners/hooks/alpha.js'].held, true);
  assert.equal(fs.readFileSync(p, 'utf8'), mine);

  plan = planPart(ALPHA, ctxFor(run));
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.held, ['claude-manners/hooks/alpha.js']);
  assert.deepEqual(plan.ops, []);

  const owCtx = ctxFor(run, { overwrite: ['claude-manners/hooks/alpha.js'] });
  plan = planPart(ALPHA, owCtx);
  assert.equal(plan.ops[0].why, 'overwrite-local-edit');
  applyPlan(plan, owCtx);
  assert.equal(fs.readFileSync(p, 'utf8'), 'const LABELS = {"web":"WEB"};\nconst ROOT = 1;\nmodule.exports = { LABELS, ROOT };\n');
  assert.equal(state.files['claude-manners/hooks/alpha.js'].held, false);
  assert.equal(fs.readFileSync(path.join(runDirOf(run, cfg), 'files/claude-manners/hooks/alpha.js'), 'utf8'), mine);
  assert.equal(state.files['claude-manners/hooks/alpha.js'].existed_before, false);
  finishRun(state, run);
});

test('a changed value rewrites the rendered file; a deleted managed file is restored', () => {
  state.values.who = 'Bob';
  const run = newRun(state, 'apply', c1, c1, cfg);
  let ctx = ctxFor(run);
  let plan = planPart(ALPHA, ctx);
  assert.deepEqual(plan.ops.map((o) => [o.dest, o.why]), [['claude-manners/docs/alpha.md', 'update']]);
  applyPlan(plan, ctx);
  assert.equal(fs.readFileSync(path.join(cfg, 'claude-manners/docs/alpha.md'), 'utf8'), 'Hello Bob v1\n');
  fs.rmSync(path.join(cfg, 'skills/s1/SKILL.md'));
  ctx = ctxFor(run);
  plan = planPart(ALPHA, ctx);
  assert.deepEqual(plan.ops.map((o) => [o.dest, o.why]), [['skills/s1/SKILL.md', 'restore-missing']]);
  applyPlan(plan, ctx);
  assert.equal(fs.readFileSync(path.join(cfg, 'skills/s1/SKILL.md'), 'utf8'), 'skill v1\n');
  finishRun(state, run);
});

test('a plan that went stale (file changed after planning) is refused', () => {
  const run = newRun(state, 'apply', c1, c1, cfg);
  state.values.who = 'Carol';
  const ctx = ctxFor(run);
  const plan = planPart(ALPHA, ctx);
  fs.writeFileSync(path.join(cfg, 'claude-manners/docs/alpha.md'), 'edited meanwhile\n');
  assert.throws(() => applyPlan(plan, ctx), /changed after the plan/);
  fs.writeFileSync(path.join(cfg, 'claude-manners/docs/alpha.md'), 'Hello Bob v1\n');
  state.values.who = 'Bob';
  finishRun(state, run);
});

test('settings conflicts are reported and left alone unless accepted', () => {
  const run = newRun(state, 'apply', c1, c1, cfg);
  const sp = path.join(cfg, 'settings.json');
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  doc.env.A_KEY = 'mine';
  fs.writeFileSync(sp, JSON.stringify(doc, null, 2) + '\n');
  const ctx = ctxFor(run);
  const plan = planPart(ALPHA, ctx);
  assert.deepEqual(plan.settingsConflicts.map((c) => c.pointer), ['/env/A_KEY']);
  const res = applyPlan(plan, ctx);
  assert.deepEqual(res.settings.skipped, ['/env/A_KEY']);
  assert.equal(JSON.parse(fs.readFileSync(sp, 'utf8')).env.A_KEY, 'mine');
  assert.equal(state.settings['/env/A_KEY'].value, '1');
  finishRun(state, run);
});

test('test-mode guard: applyPlan refuses a config dir outside the test root and writes nothing', () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-out-'));
  try {
    const run = newRun(state, 'apply', c1, c1, cfg);
    const ctx = ctxFor(run, { configDir: outside });
    const plan = planPart(BETA, ctx);
    assert.throws(() => applyPlan(plan, ctx), /refusing/);
    assert.deepEqual(fs.readdirSync(outside), []);
    finishRun(state, run);
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});


const dropDest = (f) => `claude-manners/tools/drp/${f}.txt`;
const dropFile = (f, mode = 'managed') => ({ src: `payload/drp/${f}.txt`, dest: dropDest(f), mode });
let drop;

function dropFixture(name) {
  if (!drop) {
    for (const f of ['keep', 'old1', 'old2', 'old3', 'shared', 'seed']) write(`payload/drp/${f}.txt`, `${f} v1\n`);
    write('payload/oth/shared.txt', 'oth shared\n');
    const v1 = entry('drp', { files: ['keep', 'old1', 'old2', 'old3', 'shared'].map((f) => dropFile(f)).concat(dropFile('seed', 'seed')) });
    putEntry(v1);
    putEntry(entry('oth'));
    const cA = commit('drop v1');
    const v2 = entry('drp', { files: [dropFile('keep')] });
    const oth = entry('oth', { files: [{ src: 'payload/oth/shared.txt', dest: dropDest('shared'), mode: 'managed' }] });
    putEntry(v2);
    putEntry(oth);
    drop = { v1, v2, oth, cA, cB: commit('drop v2') };
  }
  const c = path.join(root, `config-drop-${name}`);
  const st = emptyState();
  const run = newRun(st, 'apply', null, drop.cA, c);
  save(st, c);
  const ctxA = { repo, commit: drop.cA, configDir: c, state: st, runDir: runDirOf(run, c), merge };
  applyPlan(planPart(drop.v1, ctxA), ctxA);
  finishRun(st, run);
  const ctx = { repo, commit: drop.cB, configDir: c, state: st, merge, catalog: new Map([['drp', drop.v2], ['oth', drop.oth]]) };
  return { c, st, ctx };
}

test('planDropped files: a dropped file is deleted, a missing one untracked, an edited or held one asks; seeds and files another part ships are left', () => {
  const { c, st, ctx } = dropFixture('files');
  for (const f of ['keep', 'old1', 'old2', 'old3', 'shared', 'seed']) assert.ok(st.files[dropDest(f)], f);
  assert.equal(st.files[dropDest('seed')].mode, 'seed');
  fs.rmSync(path.join(c, dropDest('old2')));
  fs.writeFileSync(path.join(c, dropDest('old3')), 'edited\n');
  const d = planDropped(drop.v2, ctx);
  const by = Object.fromEntries(d.ops.map((o) => [o.dest, o]));
  assert.deepEqual(Object.keys(by).sort(), [dropDest('old1'), dropDest('old2'), dropDest('old3')]);
  assert.deepEqual(by[dropDest('old1')], { kind: 'delete', dest: dropDest('old1'), expect: st.files[dropDest('old1')].hash, why: 'dropped' });
  assert.deepEqual(by[dropDest('old2')], { kind: 'untrack', dest: dropDest('old2'), expect: null, why: 'dropped' });
  assert.deepEqual([by[dropDest('old3')].kind, by[dropDest('old3')].ask, by[dropDest('old3')].expect], ['delete', true, raw(path.join(c, dropDest('old3')))]);
  assert.deepEqual(d.asks.map((a) => [a.dest, a.reason, a.options]), [[dropDest('old3'), 'local-edit', ['keep', 'revert']]]);

  st.files[dropDest('old1')].held = true;
  assert.equal(planDropped(drop.v2, ctx).ops.find((o) => o.dest === dropDest('old1')).ask, true);
  st.files[dropDest('old1')].held = false;

  const alone = planDropped(drop.v2, { ...ctx, catalog: new Map([['drp', drop.v2]]) });
  assert.ok(alone.ops.some((o) => o.dest === dropDest('shared') && o.kind === 'delete'));
  assert.ok(!alone.ops.some((o) => o.dest === dropDest('seed') || o.dest === dropDest('keep')));
  assert.deepEqual(planDropped(drop.v1, ctx), { ops: [], asks: [] });
});

const mvDest = (f) => `claude-manners/tools/mv/${f}.txt`;
const mvFiles = ['a', 'b'].map((f) => ({ src: `payload/mv/${f}.txt`, dest: mvDest(f), mode: 'managed' }));
let mv;

function mvFixture(name) {
  if (!mv) {
    for (const f of ['a', 'b']) write(`payload/mv/${f}.txt`, `${f} v1\n`);
    write('payload/mv/plain.json', JSON.stringify({ env: { MV_A: '1' } }));
    mv = { commit: commit('move fixtures') };
  }
  const c = path.join(root, `config-mv-${name}`);
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', c);
  write(mvDest('a'), 'user a\n', c);
  const st = emptyState();
  const old = entry('mvold', { files: mvFiles, settings: ['payload/mv/plain.json'] });
  const nu = entry('mvnew', { files: mvFiles, settings: ['payload/mv/plain.json'] });
  const ctxAt = (run, extra = {}) => ({ repo, commit: mv.commit, configDir: c, state: st, runDir: runDirOf(run, c), merge, ...extra });
  const run = newRun(st, 'apply', null, mv.commit, c);
  save(st, c);
  const ctxOld = ctxAt(run);
  applyPlan(planPart(old, ctxOld), ctxOld);
  finishRun(st, run);
  const run2 = newRun(st, 'apply', mv.commit, mv.commit, c);
  save(st, c);
  return { c, st, old, nu, ctx: (extra) => ctxAt(run2, extra) };
}

test('move: an unchanged file owned by another part gets a track op, the new owner keeps existed_before and backup, bytes untouched', () => {
  const { c, st, nu, ctx } = mvFixture('files');
  const a = st.files[mvDest('a')];
  assert.equal(a.part, 'mvold');
  assert.equal(a.existed_before, true);
  assert.ok(a.backup);
  const before = { a: raw(path.join(c, mvDest('a'))), b: raw(path.join(c, mvDest('b'))) };
  const plan = planPart(nu, ctx());
  assert.deepEqual(plan.ops.map((o) => [o.kind, o.dest, o.why, o.part]), [['track', mvDest('a'), 'owner-moved', 'mvnew'], ['track', mvDest('b'), 'owner-moved', 'mvnew']]);
  assert.equal(plan.unchanged, 0);
  const res = applyPlan(plan, ctx());
  assert.deepEqual(res.tracked, [mvDest('a'), mvDest('b')]);
  assert.equal(st.files[mvDest('a')].part, 'mvnew');
  assert.equal(st.files[mvDest('b')].part, 'mvnew');
  assert.equal(st.files[mvDest('a')].existed_before, true);
  assert.equal(st.files[mvDest('a')].backup, a.backup);
  assert.equal(st.files[mvDest('b')].existed_before, false);
  assert.equal(st.files[mvDest('a')].held, false);
  assert.equal(raw(path.join(c, mvDest('a'))), before.a);
  assert.equal(raw(path.join(c, mvDest('b'))), before.b);
  assert.equal(fs.readFileSync(path.join(c, mvDest('a')), 'utf8'), 'a v1\n');
});

test('move: a held file with a user edit and keep goes to the new part and stays held', () => {
  const { c, st, nu, ctx } = mvFixture('hold');
  const p = path.join(c, mvDest('a'));
  fs.writeFileSync(p, 'a v1\nmy edit\n');
  const extra = { keep: [mvDest('a')] };
  const plan = planPart(nu, ctx(extra));
  assert.deepEqual(plan.conflicts, []);
  const hold = plan.ops.find((o) => o.dest === mvDest('a'));
  assert.deepEqual([hold.kind, hold.part], ['hold', 'mvnew']);
  const oldEntry = { ...st.files[mvDest('a')] };
  applyPlan(plan, ctx(extra));
  assert.equal(st.files[mvDest('a')].part, 'mvnew');
  assert.equal(st.files[mvDest('a')].held, true);
  assert.equal(st.files[mvDest('a')].hash, oldEntry.hash);
  assert.equal(fs.readFileSync(p, 'utf8'), 'a v1\nmy edit\n');
});

test('move: the same owner stays a no-op and an unchanged untracked file is still adopted', () => {
  const { st, old, nu, ctx } = mvFixture('same');
  const plan = planPart(old, ctx());
  assert.deepEqual(plan.ops, []);
  assert.equal(plan.unchanged, 2);
  assert.deepEqual(applyPlan(plan, ctx()).tracked, []);
  assert.equal(st.files[mvDest('a')].part, 'mvold');

  const c2 = path.join(root, 'config-mv-adopt');
  write(mvDest('a'), 'a v1\n', c2);
  write(mvDest('b'), 'b v1\n', c2);
  const st2 = emptyState();
  const adopt = planPart(nu, { ...ctx(), configDir: c2, state: st2 });
  assert.deepEqual(adopt.ops.map((o) => [o.kind, o.why]), [['adopt', 'same-as-existing'], ['adopt', 'same-as-existing']]);
});

const NO_EXEC_BIT = process.platform === 'win32' ? 'win32 has no exec bit' : false;

function execFixture(name) {
  const repoX = path.join(root, `repo-${name}`);
  const cfgX = path.join(root, `config-${name}`);
  fs.mkdirSync(repoX);
  git(['init', '-q', '-b', 'main'], repoX);
  git(['config', 'core.autocrlf', 'false'], repoX);
  write('payload/hooks/x.sh', 'echo x\n', repoX);
  git(['add', '-A'], repoX);
  git(['update-index', '--chmod=+x', 'payload/hooks/x.sh'], repoX);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'x'], repoX);
  const e = entry('execp', { files: [{ src: 'payload/hooks/x.sh', dest: 'claude-manners/hooks/x.sh', mode: 'managed' }] });
  const dest = path.join(cfgX, 'claude-manners', 'hooks', 'x.sh');
  const st = emptyState();
  const commitX = headCommit(repoX);
  const run = newRun(st, 'apply', null, commitX, cfgX);
  save(st, cfgX);
  const ctx = { repo: repoX, commit: commitX, configDir: cfgX, state: st, values: {}, runDir: runDirOf(run, cfgX), merge };
  return { cfgX, e, dest, st, ctx };
}
const opsOf = (plan) => plan.ops.map((o) => [o.kind, o.why]);

test('an identical file without the exec bit is planned as a rewrite (not on Windows)', { skip: NO_EXEC_BIT }, () => {
  const { cfgX, e, dest, ctx } = execFixture('exec');
  write('claude-manners/hooks/x.sh', 'echo x\n', cfgX);
  fs.chmodSync(dest, 0o644);
  assert.deepEqual(opsOf(planPart(e, ctx)), [['write', 'fix-mode']]);
  fs.chmodSync(dest, 0o755);
  assert.deepEqual(opsOf(planPart(e, ctx)), [['adopt', 'same-as-existing']]);
});

test('applying a fix-mode rewrite sets the exec bit and the next plan has no write (not on Windows)', { skip: NO_EXEC_BIT }, () => {
  const { cfgX, e, dest, ctx } = execFixture('exec-apply');
  write('claude-manners/hooks/x.sh', 'echo x\n', cfgX);
  fs.chmodSync(dest, 0o644);
  applyPlan(planPart(e, ctx), ctx);
  assert.ok((fs.statSync(dest).mode & 0o111) !== 0);
  assert.equal(planPart(e, ctx).ops.some((o) => o.kind === 'write'), false);
});

test('a tracked identical file whose exec bit was removed later is left alone (not on Windows)', { skip: NO_EXEC_BIT }, () => {
  const { e, dest, ctx } = execFixture('exec-tracked');
  applyPlan(planPart(e, ctx), ctx);
  fs.chmodSync(dest, 0o644);
  const plan = planPart(e, ctx);
  assert.equal(plan.ops.some((o) => o.kind === 'write'), false);
  assert.equal(plan.unchanged, 1);
});

test('a symlink to an identical file without the exec bit gets no fix-mode rewrite (not on Windows)', { skip: NO_EXEC_BIT }, () => {
  const { cfgX, e, dest, ctx } = execFixture('exec-link');
  write('elsewhere/x.sh', 'echo x\n', cfgX);
  fs.chmodSync(path.join(cfgX, 'elsewhere', 'x.sh'), 0o644);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.symlinkSync(path.join(cfgX, 'elsewhere', 'x.sh'), dest);
  assert.equal(planPart(e, ctx).ops.some((o) => o.why === 'fix-mode'), false);
});

const NOTE = 'Line one\n<!-- if part:extra -->\nExtra line\n<!-- endif -->\n<!-- if !part:extra -->\nNo extra\n<!-- endif -->\nDone\n';
const NOTE_EXTRA = 'Line one\nExtra line\nDone\n';
const NOTE_PLAIN = 'Line one\nNo extra\nDone\n';
const PLAIN_MD = 'Hello {{who}} <!-- a note -->\r\nsecond\r\n';
const GDEST = { note: 'claude-manners/docs/note.md', plain: 'claude-manners/docs/plain.md', typed: 'claude-manners/docs/typed.md', js: 'claude-manners/hooks/typed.js' };
const TYPED_MD = '---\nname: t\nlimit: 1\n---\nMax {{MAX}} tags {{TAGS}}\n';
const TYPED_JS = 'const MAX = 1;\nconst TAGS = [];\nmodule.exports = { MAX, TAGS };\n';
let gamma;

function gammaFixture(name) {
  if (!gamma) {
    write('payload/g/note.md', NOTE);
    write('payload/g/plain.md', PLAIN_MD);
    write('payload/g/typed.md', TYPED_MD);
    write('payload/g/typed.js', TYPED_JS);
    write('payload/g/frag.json', JSON.stringify({ numberKey: '{{MAX}}', listKey: '{{TAGS}}', env: { TEXT: 'n={{MAX}} t={{TAGS}}' } }));
    const g = entry('gamma', {
      files: [
        { src: 'payload/g/note.md', dest: GDEST.note, mode: 'managed' },
        { src: 'payload/g/plain.md', dest: GDEST.plain, mode: 'managed' },
        { src: 'payload/g/typed.md', dest: GDEST.typed, mode: 'rendered' },
        { src: 'payload/g/typed.js', dest: GDEST.js, mode: 'rendered' },
      ],
      settings: ['payload/g/frag.json'],
      values: [
        val('MAX', 'number', 3, { file: GDEST.js }),
        val('MAX', 'number', 3, { file: GDEST.typed }),
        val('TAGS', 'list', ['a', 'b'], { file: GDEST.js }),
        val('TAGS', 'list', ['a', 'b'], { file: GDEST.typed }),
        val('LIMIT', 'number', 7, { file: GDEST.typed, frontmatter: 'limit' }, { min: 1, max: 50, whole: true }),
      ],
    });
    const d = entry('delta', {
      files: [{ src: 'payload/skills/s1', dest: 'skills/s1', mode: 'managed' }],
      values: [
        val('DAYS', 'number', 30, { setting: '/cleanupPeriodDays' }, { min: 1, whole: true }),
        val('PY', 'string', '1', { setting: '/env/PYTHONUTF8' }),
        val('OFF', 'list', ['s1', 'ghost'], { setting: '/skillOverrides', map_to: 'off' }),
      ],
    });
    putEntry(g);
    putEntry(d);
    gamma = { g, d, commit: commit('gamma fixtures') };
  }
  const c = path.join(root, `config-g-${name}`);
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', c);
  const st = emptyState();
  const run = newRun(st, 'apply', null, gamma.commit, c);
  save(st, c);
  const ctx = (extra = {}) => ({ repo, commit: gamma.commit, configDir: c, state: st, runDir: runDirOf(run, c), merge, ...extra });
  return { c, st, ctx, sp: path.join(c, 'settings.json') };
}

const opOf = (plan, dest) => plan.ops.find((o) => o.dest === dest);

test('managed .md with conditions: bytes follow the chosen set and an installed file is updated when the set changes', () => {
  const { c, st, ctx } = gammaFixture('cond');
  const withExtra = planPart(gamma.g, ctx({ chosen: new Set(['gamma', 'extra']) }));
  const without = planPart(gamma.g, ctx({ chosen: new Set(['gamma']) }));
  assert.equal(opOf(withExtra, GDEST.note).bytes.toString('utf8'), NOTE_EXTRA);
  assert.equal(opOf(without, GDEST.note).bytes.toString('utf8'), NOTE_PLAIN);
  assert.notEqual(opOf(withExtra, GDEST.note).hash, opOf(without, GDEST.note).hash);

  applyPlan(withExtra, ctx({ chosen: new Set(['gamma', 'extra']) }));
  assert.equal(fs.readFileSync(path.join(c, GDEST.note), 'utf8'), NOTE_EXTRA);
  const same = planPart(gamma.g, ctx({ chosen: new Set(['gamma', 'extra']) }));
  assert.deepEqual(same.ops, []);

  const changed = planPart(gamma.g, ctx({ chosen: new Set(['gamma']) }));
  assert.deepEqual(changed.ops.map((o) => [o.kind, o.dest, o.why]), [['write', GDEST.note, 'update']]);
  applyPlan(changed, ctx({ chosen: new Set(['gamma']) }));
  assert.equal(fs.readFileSync(path.join(c, GDEST.note), 'utf8'), NOTE_PLAIN);
  assert.equal(st.parts.gamma.installed, true);
});

test('chosen defaults to the installed parts in state plus the part being planned', () => {
  const { c, st, ctx } = gammaFixture('default-chosen');
  applyPlan(planPart(gamma.g, ctx()), ctx());
  assert.equal(fs.readFileSync(path.join(c, GDEST.note), 'utf8'), NOTE_PLAIN);
  st.parts.extra = { installed: false, at_commit: gamma.commit };
  assert.deepEqual(planPart(gamma.g, ctx()).ops, []);
  st.parts.extra = { installed: true, at_commit: gamma.commit };
  const plan = planPart(gamma.g, ctx());
  assert.deepEqual(plan.ops.map((o) => [o.dest, o.why]), [[GDEST.note, 'update']]);
  assert.equal(plan.ops[0].bytes.toString('utf8'), NOTE_EXTRA);
});

test('bytesFor and renderBytes: .md without directives stays byte for byte, only .md is resolved, seed is untouched', () => {
  gammaFixture('bytes');
  const item = (dest, mode, src) => ({ src, dest, mode });
  const values = { who: 'X' };
  const plain = bytesFor(gamma.g, item(GDEST.plain, 'managed', 'payload/g/plain.md'), repo, gamma.commit, values, [], new Set());
  assert.deepEqual(plain, Buffer.from(PLAIN_MD));
  assert.ok(plain.toString('utf8').includes('{{who}}'));
  const seeded = bytesFor(gamma.g, item(GDEST.note, 'seed', 'payload/g/note.md'), repo, gamma.commit, values, [], new Set());
  assert.equal(seeded.toString('utf8'), NOTE);
  const sh = Buffer.from('<!-- if part:x -->\nkeep me\n');
  assert.deepEqual(renderBytes(entry('x'), item('claude-manners/hooks/x.sh', 'rendered'), sh, {}, [], new Set()), sh);
  assert.throws(() => renderBytes(entry('x'), item(GDEST.note, 'rendered'), Buffer.from('<!-- if part:x -->\n'), {}, [], new Set()), /claude-manners\/docs\/note\.md: line 1: if is never closed/);
});

test('plain managed .md is installed unchanged and is not touched by values', () => {
  const { c, ctx } = gammaFixture('plain');
  applyPlan(planPart(gamma.g, ctx()), ctx());
  assert.deepEqual(fs.readFileSync(path.join(c, GDEST.plain)), Buffer.from(PLAIN_MD));
});

test('rendered file with typed values: number and list in text, .js const lines and frontmatter', () => {
  const { c, ctx } = gammaFixture('typed');
  const plan = planPart(gamma.g, ctx());
  assert.deepEqual(plan.warnings, []);
  assert.equal(opOf(plan, GDEST.typed).bytes.toString('utf8'), '---\nname: t\nlimit: 7\n---\nMax 3 tags a, b\n');
  assert.equal(opOf(plan, GDEST.js).bytes.toString('utf8'), 'const MAX = 3;\nconst TAGS = ["a","b"];\nmodule.exports = { MAX, TAGS };\n');

  const given = { MAX: '5', TAGS: 'x, y ,z', LIMIT: '9' };
  applyPlan(planPart(gamma.g, ctx({ values: given })), ctx({ values: given }));
  assert.equal(fs.readFileSync(path.join(c, GDEST.typed), 'utf8'), '---\nname: t\nlimit: 9\n---\nMax 5 tags x, y, z\n');
  assert.equal(fs.readFileSync(path.join(c, GDEST.js), 'utf8'), 'const MAX = 5;\nconst TAGS = ["x","y","z"];\nmodule.exports = { MAX, TAGS };\n');

  assert.throws(() => planPart(gamma.g, ctx({ values: { LIMIT: '100' } })), /value LIMIT: .*above the maximum 50/);
  assert.throws(() => planPart(gamma.g, ctx({ values: { LIMIT: '2.5' } })), /value LIMIT: .*whole/);
});

test('settings fragment with "{{KEY}}" keeps the type of the value; embedded placeholders use the text form', () => {
  const { sp, st, ctx } = gammaFixture('frag');
  const plan = planPart(gamma.g, ctx({ values: { MAX: '5' } }));
  assert.deepEqual(plan.settings.map((s) => s.src), ['payload/g/frag.json']);
  applyPlan(plan, ctx({ values: { MAX: '5' } }));
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  assert.equal(doc.numberKey, 5);
  assert.deepEqual(doc.listKey, ['a', 'b']);
  assert.equal(doc.env.TEXT, 'n=5 t=a, b');
  assert.equal(doc.theme, 'dark');
  assert.equal(st.settings['/numberKey'].value, 5);
  assert.throws(() => planPart({ ...gamma.g, values: [] }, ctx({ values: {} })), /no value for \{\{MAX\}\}/);
});

test('setting-target values write their pointer; a list with map_to writes the skillOverrides object', () => {
  const { sp, st, ctx } = gammaFixture('setting');
  const values = { DAYS: '14' };
  const plan = planPart(gamma.d, ctx({ values }));
  assert.deepEqual(plan.settings.map((s) => s.src), ['value:DAYS', 'value:PY', 'value:OFF']);
  assert.deepEqual(plan.settingsConflicts, []);
  const res = applyPlan(plan, ctx({ values }));
  assert.deepEqual(res.settings.written.sort(), ['/cleanupPeriodDays', '/env/PYTHONUTF8', '/skillOverrides/s1']);
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  assert.equal(doc.cleanupPeriodDays, 14);
  assert.equal(doc.env.PYTHONUTF8, '1');
  assert.deepEqual(doc.skillOverrides, { s1: 'off' });
  assert.equal(doc.theme, 'dark');
  assert.equal(st.settings['/cleanupPeriodDays'].part, 'delta');
  assert.deepEqual(st.settings['/cleanupPeriodDays'].prev, { $absent: true });
});

test('setting-target values: an empty list writes nothing and a differing existing value is a conflict', () => {
  const { sp, ctx } = gammaFixture('setting-empty');
  fs.writeFileSync(sp, JSON.stringify({ cleanupPeriodDays: 99 }, null, 2) + '\n');
  const plan = planPart(gamma.d, ctx({ values: { OFF: '' } }));
  assert.deepEqual(plan.settings.map((s) => s.src), ['value:DAYS', 'value:PY']);
  assert.deepEqual(plan.settingsConflicts.map((c) => [c.src, c.pointer, c.current, c.wanted]), [['value:DAYS', '/cleanupPeriodDays', 99, 30]]);
  const res = applyPlan(plan, ctx({ values: { OFF: '' } }));
  assert.deepEqual(res.settings.skipped, ['/cleanupPeriodDays']);
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  assert.equal(doc.cleanupPeriodDays, 99);
  assert.equal(doc.skillOverrides, undefined);
});

const EP = 'rules/claude-manners.md';

function coreFixture(name) {
  const c = path.join(root, `config-core-${name}`);
  const st = emptyState();
  const run = newRun(st, 'apply', null, c1, c);
  save(st, c);
  const core = entry('core', { question: 'core', level: 'core' });
  const ctx = (text, extra = {}) => ({ repo, commit: c1, configDir: c, state: st, runDir: runDirOf(run, c), merge, synthetic: [{ dest: EP, bytes: Buffer.from(text) }], ...extra });
  return { c, st, core, ctx, p: path.join(c, EP) };
}

test('synthetic entry point is planned and applied like a managed file of the part', () => {
  const { st, core, ctx, p, c } = coreFixture('apply');
  const plan = planPart(core, ctx('entry v1\n'));
  assert.deepEqual(plan.ops.map((o) => [o.kind, o.dest, o.why, o.part, o.mode]), [['write', EP, 'new', 'core', 'rendered']]);
  assert.doesNotThrow(() => JSON.stringify(plan));
  const res = applyPlan(plan, ctx('entry v1\n'));
  assert.deepEqual(res.written, [EP]);
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry v1\n');
  assert.equal(st.files[EP].part, 'core');
  assert.equal(st.files[EP].hash, raw(p));
  assert.equal(st.files[EP].existed_before, false);
  assert.equal(st.files[EP].held, false);
  assert.equal(st.parts.core.installed, true);
  assert.ok(readJournal(runDirOf(st.runs[0], c)).some((e) => e.ev === 'file' && e.dest === EP && e.action === 'write' && e.existed === false));
});

test('synthetic entry point: second run is a no-op, a changed text is an update', () => {
  const { st, core, ctx, p } = coreFixture('noop');
  applyPlan(planPart(core, ctx('entry v1\n')), ctx('entry v1\n'));
  const before = JSON.stringify(st.files);
  const again = planPart(core, ctx('entry v1\n'));
  assert.deepEqual(again.ops, []);
  assert.equal(again.unchanged, 1);
  assert.deepEqual(applyPlan(again, ctx('entry v1\n')).written, []);
  assert.equal(JSON.stringify(st.files), before);
  const upd = planPart(core, ctx('entry v2\n'));
  assert.deepEqual(upd.ops.map((o) => [o.kind, o.why]), [['write', 'update']]);
  applyPlan(upd, ctx('entry v2\n'));
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry v2\n');
});

test('synthetic entry point: an existing identical file is adopted, a different untracked one is replaced with a backup', () => {
  const a = coreFixture('adopt');
  fs.mkdirSync(path.dirname(a.p), { recursive: true });
  fs.writeFileSync(a.p, 'same\n');
  assert.deepEqual(planPart(a.core, a.ctx('same\n')).ops.map((o) => [o.kind, o.why]), [['adopt', 'same-as-existing']]);
  const b = coreFixture('user-file');
  fs.mkdirSync(path.dirname(b.p), { recursive: true });
  fs.writeFileSync(b.p, 'mine\n');
  const plan = planPart(b.core, b.ctx('entry\n'));
  assert.deepEqual(plan.ops.map((o) => [o.kind, o.why]), [['write', 'replaces-user-file']]);
  applyPlan(plan, b.ctx('entry\n'));
  assert.equal(b.st.files[EP].existed_before, true);
  assert.equal(fs.readFileSync(path.join(b.c, ...b.st.files[EP].backup.split('/')), 'utf8'), 'mine\n');
});

test('synthetic entry point: a local edit is a keep/overwrite conflict; overwrite backs up the old bytes', () => {
  const { st, core, ctx, p, c } = coreFixture('edit');
  applyPlan(planPart(core, ctx('entry v1\n')), ctx('entry v1\n'));
  fs.writeFileSync(p, 'entry v1\nmy line\n');

  const plan = planPart(core, ctx('entry v2\n'));
  assert.deepEqual(plan.conflicts.map((x) => [x.dest, x.reason, x.part]), [[EP, 'local-edit', 'core']]);
  assert.throws(() => applyPlan(plan, ctx('entry v2\n')), /unresolved local edits/);

  const keep = ctx('entry v2\n', { keep: [EP] });
  const kp = planPart(core, keep);
  assert.deepEqual(kp.ops.map((o) => o.kind), ['hold']);
  assert.deepEqual(applyPlan(kp, keep).held, [EP]);
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry v1\nmy line\n');
  assert.equal(st.files[EP].held, true);

  const ow = ctx('entry v2\n', { overwrite: [EP] });
  const op = planPart(core, ow);
  assert.equal(op.ops[0].why, 'overwrite-local-edit');
  applyPlan(op, ow);
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry v2\n');
  assert.equal(st.files[EP].held, false);
  assert.equal(st.files[EP].existed_before, false);
  assert.equal(fs.readFileSync(path.join(runDirOf(st.runs[0], c), 'files', ...EP.split('/')), 'utf8'), 'entry v1\nmy line\n');
});

test('synthetic entry point is never written through a file symlink', (t) => {
  const { st, core, ctx, p, c } = coreFixture('link');
  const target = path.join(root, 'elsewhere.md');
  fs.writeFileSync(target, 'user target\n');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  try {
    fs.symlinkSync(target, p, 'file');
  } catch (e) {
    return t.skip(`no file symlinks here: ${e.code}`);
  }
  const plan = planPart(core, ctx('entry\n'));
  assert.deepEqual(plan.ops.map((o) => [o.kind, o.why]), [['write', 'replaces-user-file']]);
  applyPlan(plan, ctx('entry\n'));
  assert.equal(fs.lstatSync(p).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry\n');
  assert.equal(fs.readFileSync(target, 'utf8'), 'user target\n');
  assert.equal(fs.readFileSync(path.join(c, ...st.files[EP].backup.split('/')), 'utf8'), 'user target\n');
});

test('synthetic entry point: a directory is replaced with a backup of its content', () => {
  const { st, core, ctx, p, c } = coreFixture('dir');
  fs.mkdirSync(p, { recursive: true });
  fs.writeFileSync(path.join(p, 'inner.txt'), 'inside\n');
  const plan = planPart(core, ctx('entry\n'));
  assert.deepEqual(plan.ops.map((o) => [o.kind, o.why]), [['write', 'replaces-user-file']]);
  applyPlan(plan, ctx('entry\n'));
  assert.equal(fs.statSync(p).isFile(), true);
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry\n');
  assert.equal(fs.readFileSync(path.join(runDirOf(st.runs[0], c), 'files', ...EP.split('/'), 'inner.txt'), 'utf8'), 'inside\n');
  assert.equal(planPart(core, ctx('entry\n')).ops.length, 0);
});

test('synthetic entry point: a link to a directory is removed, its target is left alone', (t) => {
  const { core, ctx, p } = coreFixture('dirlink');
  const target = path.join(root, 'elsewhere-dir');
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, 'keep.txt'), 'kept\n');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  try {
    fs.symlinkSync(target, p, 'junction');
  } catch (e) {
    return t.skip(`no directory links here: ${e.code}`);
  }
  applyPlan(planPart(core, ctx('entry\n')), ctx('entry\n'));
  assert.equal(fs.lstatSync(p).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(p, 'utf8'), 'entry\n');
  assert.equal(fs.readFileSync(path.join(target, 'keep.txt'), 'utf8'), 'kept\n');
});

test('synthetic dest must pass destAllowed unless it is the entry point', () => {
  const { core, ctx } = coreFixture('allowed');
  assert.throws(() => planPart(core, ctx('x\n', { synthetic: [{ dest: 'rules/other.md', bytes: 'x' }] })), /synthetic dest not allowed/);
  assert.throws(() => planPart(core, ctx('x\n', { synthetic: [{ dest: 'claude-manners/state/x.json', bytes: 'x' }] })), /synthetic dest not allowed/);
  assert.deepEqual(planPart(core, ctx('x\n', { synthetic: [{ dest: 'claude-manners/docs/x.md', bytes: 'x' }] })).ops.map((o) => o.dest), ['claude-manners/docs/x.md']);
});

test('findCollisions: an untracked skill folder or agent file is reported, a tracked one is not', () => {
  const c = path.join(root, 'config-collide');
  write('skills/s1/SKILL.md', 'mine\n', c);
  write('agents/ag.md', 'mine\n', c);
  write('skills/other/SKILL.md', 'mine\n', c);
  const st = emptyState();
  const e = entry('x', {
    files: [
      { src: 'a', dest: 'skills/s1', mode: 'managed' },
      { src: 'b', dest: 'skills/s1/ref/a.md', mode: 'managed' },
      { src: 'c', dest: 'skills/new/SKILL.md', mode: 'managed' },
      { src: 'd', dest: 'agents/ag.md', mode: 'rendered' },
      { src: 'e', dest: 'agents/fresh.md', mode: 'rendered' },
      { src: 'f', dest: 'claude-manners/hooks/h.sh', mode: 'managed' },
    ],
  });
  assert.deepEqual(findCollisions(e, c, st), [{ dest: 'skills/s1', reason: 'skill-exists' }, { dest: 'agents/ag.md', reason: 'agent-exists' }]);
  st.files['skills/s1/SKILL.md'] = { hash: 'h', part: 'x' };
  st.files['agents/ag.md'] = { hash: 'h', part: 'x' };
  assert.deepEqual(findCollisions(e, c, st), []);
  assert.deepEqual(findCollisions(entry('y', { files: [{ src: 'a', dest: 'skills/other', mode: 'managed' }] }), c, emptyState()), [{ dest: 'skills/other', reason: 'skill-exists' }]);
});

const FIXG = entry('fixg', {
  files: [
    { src: 'payload/skills/g1', dest: 'skills/g1', mode: 'managed' },
    { src: 'payload/nest/z.txt', dest: 'deep/er/z.txt', mode: 'managed' },
  ],
  settings: ['payload/settings/g.json'],
});
const freshCfg = (cfgName) => {
  const c = path.join(root, cfgName);
  fs.mkdirSync(c, { recursive: true });
  return { c, st: emptyState() };
};
function applyAt(c, st, e, at, extra = {}) {
  const run = newRun(st, 'apply', null, at, c);
  save(st, c);
  const ctx = { repo, commit: at, configDir: c, state: st, values: st.values, runDir: runDirOf(run, c), merge, ...extra };
  const plan = planPart(e, ctx);
  return { plan, result: applyPlan(plan, ctx) };
}
const settingsOf = (c) => JSON.parse(fs.readFileSync(path.join(c, 'settings.json'), 'utf8'));

test('ctx.exclude: an excluded skill folder gets no op, no state entry and stays byte for byte', () => {
  const { c, st } = freshCfg('config-exclude');
  st.values = state.values;
  write('skills/s1/SKILL.md', 'my own skill\r\nline two', c);
  write('skills/s1/extra.txt', 'mine too\n', c);
  const before = { a: fs.readFileSync(path.join(c, 'skills/s1/SKILL.md')), b: fs.readFileSync(path.join(c, 'skills/s1/extra.txt')) };
  const { plan, result } = applyAt(c, st, ALPHA, c1, { exclude: ['skills/s1'] });
  assert.ok(!plan.ops.some((o) => o.dest.startsWith('skills/s1/')));
  assert.ok(plan.ops.some((o) => o.dest === 'claude-manners/hooks/plain.sh'));
  assert.ok(!result.written.concat(result.adopted, result.tracked).some((d) => d.startsWith('skills/s1')));
  assert.ok(fs.readFileSync(path.join(c, 'skills/s1/SKILL.md')).equals(before.a));
  assert.ok(fs.readFileSync(path.join(c, 'skills/s1/extra.txt')).equals(before.b));
  assert.ok(!fs.existsSync(path.join(c, 'skills/s1/ref')));
  assert.deepEqual(Object.keys(st.files).filter((k) => k.startsWith('skills/s1')), []);
  assert.ok(st.files['claude-manners/hooks/plain.sh']);
  const again = planPart(ALPHA, { repo, commit: c1, configDir: c, state: st, values: st.values, merge, exclude: ['skills/s1'] });
  assert.ok(!again.ops.some((o) => o.dest.startsWith('skills/s1')));
  assert.ok(!planDropped(ALPHA, { repo, commit: c1, configDir: c, state: st, catalog: catalogAt(repo, c1), exclude: ['skills/s1'] }).ops.length);
});

test('ctx.exclude: a single excluded file dest is skipped and an overwrite request cannot bring it back', () => {
  const { c, st } = freshCfg('config-exclude-file');
  st.values = state.values;
  write('agents/ag.md', 'my agent\n', c);
  const { plan } = applyAt(c, st, BETA, c1, { exclude: ['agents/ag.md'], overwrite: ['agents/ag.md'] });
  assert.deepEqual(plan.ops, []);
  assert.equal(fs.readFileSync(path.join(c, 'agents/ag.md'), 'utf8'), 'my agent\n');
  assert.equal(st.files['agents/ag.md'], undefined);
});

test('F1: a setting value the setup wrote is updated, not a conflict; a hand-changed value is a conflict', () => {
  write('payload/skills/g1/SKILL.md', 'g1\n');
  write('payload/nest/z.txt', 'z\n');
  write('payload/settings/g.json', JSON.stringify({ env: { G_KEY: 'one' } }));
  putEntry(FIXG);
  const ca = commit('gamma one');
  write('payload/settings/g.json', JSON.stringify({ env: { G_KEY: 'two' } }));
  const cb = commit('gamma two');
  write('payload/settings/g.json', JSON.stringify({ env: { G_KEY: 'three' } }));
  const cc = commit('gamma three');

  const { c, st } = freshCfg('config-f1');
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', c);
  applyAt(c, st, FIXG, ca);
  assert.equal(settingsOf(c).env.G_KEY, 'one');

  const plan = planPart(FIXG, { repo, commit: cb, configDir: c, state: st, values: st.values, merge });
  const op = plan.settings[0].ops.find((o) => o.pointer === '/env/G_KEY');
  assert.deepEqual({ op: op.op, value: op.value, prev: op.prev }, { op: 'update', value: 'two', prev: 'one' });
  assert.deepEqual(plan.settingsConflicts, []);
  const { result } = applyAt(c, st, FIXG, cb);
  assert.deepEqual(result.settings.written, ['/env/G_KEY']);
  assert.equal(settingsOf(c).env.G_KEY, 'two');
  const rec = st.settings['/env/G_KEY'];
  assert.equal(rec.value, 'two');
  assert.deepEqual(rec.prev, { $absent: true });
  assert.equal(rec.history.length, 1);
  const rev = merge.revert(path.join(c, 'settings.json'), [revertEntry(rec)]);
  assert.deepEqual(rev.conflicts, []);
  assert.deepEqual(settingsOf(c), { theme: 'dark' });

  const mine = freshCfg('config-f1-mine');
  write('settings.json', JSON.stringify({ theme: 'dark' }, null, 2) + '\n', mine.c);
  applyAt(mine.c, mine.st, FIXG, ca);
  fs.writeFileSync(path.join(mine.c, 'settings.json'), JSON.stringify({ theme: 'dark', env: { G_KEY: 'mine' } }, null, 2) + '\n');
  const p3 = planPart(FIXG, { repo, commit: cc, configDir: mine.c, state: mine.st, values: mine.st.values, merge });
  assert.equal(p3.settings[0].ops.find((o) => o.pointer === '/env/G_KEY').op, 'conflict');
  assert.equal(p3.settingsConflicts.length, 1);
  const { result: r3 } = applyAt(mine.c, mine.st, FIXG, cc);
  assert.deepEqual(r3.settings.skipped, ['/env/G_KEY']);
  assert.equal(settingsOf(mine.c).env.G_KEY, 'mine');
  const r4 = applyAt(mine.c, mine.st, FIXG, cc, { acceptSettings: ['/env/G_KEY'] });
  assert.equal(settingsOf(mine.c).env.G_KEY, 'three');
  assert.deepEqual(r4.result.settings.written, ['/env/G_KEY']);
});

test('state.dirs records the folders the install created and not ones that existed', () => {
  const one = freshCfg('config-dirs-new');
  one.st.values = {};
  const head = headCommit(repo);
  applyAt(one.c, one.st, FIXG, head);
  assert.deepEqual(one.st.dirs.filter((d) => d.startsWith('deep')), ['deep', 'deep/er']);
  assert.ok(one.st.dirs.includes('skills'));
  assert.ok(one.st.dirs.includes('skills/g1'));
  assert.ok(!one.st.dirs.includes(''));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(one.c, 'claude-manners/state/state.json'), 'utf8')).dirs, one.st.dirs);

  const two = freshCfg('config-dirs-old');
  two.st.values = {};
  fs.mkdirSync(path.join(two.c, 'deep'), { recursive: true });
  fs.mkdirSync(path.join(two.c, 'skills'));
  applyAt(two.c, two.st, FIXG, head);
  assert.deepEqual(two.st.dirs.filter((d) => d.startsWith('deep')), ['deep/er']);
  assert.ok(!two.st.dirs.includes('skills'));
  assert.ok(two.st.dirs.includes('skills/g1'));
});

test('removeEmptyDirs removes empty folders from the end, keeps used ones and never the config dir', () => {
  const c = path.join(root, 'config-rmdirs');
  fs.mkdirSync(path.join(c, 'a/b'), { recursive: true });
  write('used/f.txt', 'x', c);
  fs.mkdirSync(path.join(c, 'gone'));
  fs.rmdirSync(path.join(c, 'gone'));
  const removed = removeEmptyDirs(c, ['a', 'a/b', 'used', 'gone', '', '.', '..']);
  assert.deepEqual(removed, ['a/b', 'a']);
  assert.ok(!fs.existsSync(path.join(c, 'a')));
  assert.ok(fs.existsSync(path.join(c, 'used/f.txt')));
  assert.ok(fs.existsSync(c));
  assert.deepEqual(removeEmptyDirs(c, []), []);
  write('plain', 'file', c);
  assert.deepEqual(removeEmptyDirs(c, ['plain']), []);
  assert.ok(fs.existsSync(path.join(c, 'plain')));
});

test('removeEmptyDirs refuses a path outside the test root', () => {
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-out-'));
  try {
    fs.mkdirSync(path.join(other, 'e'));
    assert.throws(() => removeEmptyDirs(other, ['e']), /refusing/);
    assert.ok(fs.existsSync(path.join(other, 'e')));
  } finally {
    fs.rmSync(other, { recursive: true, force: true });
  }
});

test('emptyState starts with no recommended parts offered', () => {
  assert.deepEqual(emptyState().seen_recommended, []);
});
