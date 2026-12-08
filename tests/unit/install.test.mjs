import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as merge from '../../sync/lib/settings-merge.mjs';
import { applyPlan, destKey, expandFiles, planDropped, planPart, render, setConstLine, setFrontmatter, settingIdentity, shippedSettingIds } from '../../sync/lib/install.mjs';
import { git, headCommit } from '../../sync/lib/repo.mjs';
import { catalogAt } from '../../sync/lib/rollback.mjs';
import { finishRun, newRun, runDirOf, save } from '../../sync/lib/state.mjs';
import { emptyState } from '../../sync/lib/state.mjs';
import { readJournal } from '../../sync/lib/fsx.mjs';

let root;
let cfg;
let repo;
let c1;
let state;
const HOME = 'C:\\Users\\some.one';
const saved = { ...process.env };

const raw = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const write = (rel, text, base = repo) => {
  const p = path.join(base, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};
const entry = (id, extra) => ({
  id, title: id, group: 'tools', level: 'optional', summary: 's', needs: [], files: [], settings: [], rules: [], mcp: [], plugins: [], values: [],
  user_steps: [], machine_steps: [], verify: [], tokens_always_on: { value: null, how: 'not measured yet' }, quality: 'tried', risk: 'r', ask_alone: false, license: null, ...extra,
});
const putEntry = (e) => write(`catalog/${e.id}.json`, JSON.stringify(e, null, 2));
const commit = (msg) => {
  git(['add', '-A'], repo);
  git(['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg], repo);
  return headCommit(repo);
};

const ALPHA = entry('alpha', {
  files: [
    { src: 'payload/hooks/alpha.js', dest: 'hooks/alpha.js', mode: 'rendered' },
    { src: 'payload/hooks/plain.sh', dest: 'hooks/plain.sh', mode: 'managed' },
    { src: 'payload/skills/s1', dest: 'skills/s1', mode: 'managed' },
    { src: 'payload/seed/seed.json', dest: 'tools/seed.json', mode: 'seed' },
  ],
  rules: ['payload/rules/alpha.md'],
  settings: ['payload/settings/frag.json', 'payload/settings/skills.json'],
  mcp: [{ name: 'srv', config: { command: 'x' } }],
  machine_steps: ['do a thing outside the config dir'],
  user_steps: ['log in'],
  values: [
    { key: 'LABELS', file: 'hooks/alpha.js', ask: 'labels', default: '{}' },
    { key: 'who', file: 'rules/alpha.md', ask: 'who', default: 'World' },
  ],
});
const BETA = entry('beta', {
  files: [{ src: 'payload/agents/ag.md', dest: 'agents/ag.md', mode: 'rendered' }],
  values: [{ key: 'agent_model', file: 'agents/ag.md', frontmatter: 'model', ask: 'model', default: 'fable' }],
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
  write('payload/rules/alpha.md', 'Hello {{who}} v1\n');
  write('payload/settings/frag.json', JSON.stringify({ env: { A_KEY: '1', B_KEY: 'x' } }));
  write('payload/settings/skills.json', JSON.stringify({ skillOverrides: { s1: 'off', ghost: 'off' } }));
  write('payload/agents/ag.md', '---\nname: ag\nmodel: opus\n---\nbody v1\n');
  putEntry(ALPHA);
  putEntry(BETA);
  c1 = commit('v1');

  write('notes/user.txt', 'user notes\r\n', cfg);
  write('hooks/plain.sh', 'user plain\r\nsecond line\r\n', cfg);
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

const ctxFor = (run, extra = {}) => ({ repo, commit: c1, configDir: cfg, state, values: state.values, runDir: runDirOf(run, cfg), home: HOME, merge, ...extra });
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
  assert.equal(destKey('{memory_dir}/note.md', HOME), 'projects/C--Users-some-one/memory/note.md');
  for (const bad of ['../x', '/abs', 'C:/x', 'settings.json', 'backups/x', 'state/claude-manners/state.json', 'state/claude-setup/state.json', 'a/../../x']) assert.throws(() => destKey(bad), /bad or reserved/, bad);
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

test('expandFiles expands folders per file and rules flat', () => {
  const items = expandFiles(ALPHA, repo, c1, { home: HOME });
  assert.deepEqual(items.map((i) => i.dest), ['hooks/alpha.js', 'hooks/plain.sh', 'skills/s1/SKILL.md', 'skills/s1/ref/a.md', 'tools/seed.json', 'rules/alpha.md']);
  assert.throws(() => expandFiles(entry('x', { files: [{ src: 'payload/none', dest: 'n', mode: 'managed' }] }), repo, c1), /does not exist/);
});

test('plan for a first install: writes, existing user file, mcp and machine steps only listed', () => {
  const run = newRun(state, 'apply', null, c1, cfg);
  const plan = planPart(ALPHA, ctxFor(run));
  assert.deepEqual(plan.conflicts, []);
  const by = Object.fromEntries(plan.ops.map((o) => [o.dest, o]));
  assert.equal(by['hooks/plain.sh'].why, 'replaces-user-file');
  assert.equal(by['hooks/alpha.js'].why, 'new');
  assert.equal(by['tools/seed.json'].why, 'seed');
  assert.deepEqual(plan.mcp, [{ name: 'srv', config: { command: 'x' }, part: 'alpha', action: 'add' }]);
  assert.deepEqual(plan.machine_steps, ['do a thing outside the config dir']);
  assert.ok(plan.settingsConflicts.length === 0);
  assert.doesNotThrow(() => JSON.stringify(plan));
  assert.equal('bytes' in JSON.parse(JSON.stringify(plan)).ops[0], false);
  state.runs.pop();
  fs.rmSync(runDirOf(run, cfg), { recursive: true, force: true });
});

test('first install: exact files, existed_before backup, tracking, settings, user data untouched', () => {
  const userNotes = raw(path.join(cfg, 'notes', 'user.txt'));
  const userPlain = fs.readFileSync(path.join(cfg, 'hooks', 'plain.sh'));
  const { run, out } = applyAll();

  assert.equal(fs.readFileSync(path.join(cfg, 'hooks/alpha.js'), 'utf8'), 'const LABELS = {"web":"WEB"};\nconst ROOT = 1;\nmodule.exports = { LABELS, ROOT };\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'rules/alpha.md'), 'utf8'), 'Hello Alex v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'agents/ag.md'), 'utf8'), '---\nname: ag\nmodel: opus\n---\nbody v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'hooks/plain.sh'), 'utf8'), 'echo plain v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'skills/s1/ref/a.md'), 'utf8'), 'ref v1\n');
  assert.equal(fs.readFileSync(path.join(cfg, 'tools/seed.json'), 'utf8'), '{"seed":1}\n');

  const f = state.files;
  assert.equal(f['hooks/plain.sh'].existed_before, true);
  assert.ok(f['hooks/plain.sh'].backup.startsWith('state/claude-manners/backups/'));
  assert.deepEqual(fs.readFileSync(path.join(cfg, ...f['hooks/plain.sh'].backup.split('/'))), userPlain);
  for (const k of ['hooks/alpha.js', 'rules/alpha.md', 'skills/s1/SKILL.md', 'skills/s1/ref/a.md', 'agents/ag.md']) {
    assert.equal(f[k].existed_before, false, k);
    assert.equal(f[k].backup, null, k);
    assert.equal(f[k].commit, c1);
  }
  assert.equal(f['tools/seed.json'].mode, 'seed');
  assert.equal(f['hooks/alpha.js'].mode, 'rendered');
  assert.equal(f['rules/alpha.md'].mode, 'managed');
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
  assert.ok(events.some((e) => e.ev === 'file' && e.dest === 'hooks/plain.sh' && e.existed === true && e.backup));
  assert.ok(events.some((e) => e.ev === 'settings-begin') && events.some((e) => e.ev === 'settings-end'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(cfg, 'state', 'claude-manners', 'state.json'), 'utf8')).parts.alpha.installed, true);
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
  fs.writeFileSync(path.join(cfg, 'tools/seed.json'), '{"mine":true}\n');
  const run = newRun(state, 'apply', c1, c1, cfg);
  const plan = planPart(ALPHA, ctxFor(run));
  assert.ok(!plan.ops.some((o) => o.dest === 'tools/seed.json'));
  assert.deepEqual(plan.conflicts, []);
  fs.rmSync(path.join(cfg, 'tools/seed.json'));
  assert.ok(!planPart(ALPHA, ctxFor(run)).ops.some((o) => o.dest === 'tools/seed.json'));
  finishRun(state, run);
});

test('local edit is a conflict; apply refuses; keep marks held; overwrite backs up and writes', () => {
  const p = path.join(cfg, 'hooks/alpha.js');
  const mine = fs.readFileSync(p, 'utf8') + '// my edit\n';
  fs.writeFileSync(p, mine);
  const run = newRun(state, 'apply', c1, c1, cfg);

  let plan = planPart(ALPHA, ctxFor(run));
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].dest, 'hooks/alpha.js');
  assert.equal(plan.conflicts[0].reason, 'local-edit');
  assert.throws(() => applyPlan(plan, ctxFor(run)), /unresolved local edits/);
  assert.equal(fs.readFileSync(p, 'utf8'), mine);

  const keepCtx = ctxFor(run, { keep: ['hooks/alpha.js'] });
  plan = planPart(ALPHA, keepCtx);
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.ops.map((o) => o.kind), ['hold']);
  const res = applyPlan(plan, keepCtx);
  assert.deepEqual(res.held, ['hooks/alpha.js']);
  assert.equal(state.files['hooks/alpha.js'].held, true);
  assert.equal(fs.readFileSync(p, 'utf8'), mine);

  plan = planPart(ALPHA, ctxFor(run));
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.held, ['hooks/alpha.js']);
  assert.deepEqual(plan.ops, []);

  const owCtx = ctxFor(run, { overwrite: ['hooks/alpha.js'] });
  plan = planPart(ALPHA, owCtx);
  assert.equal(plan.ops[0].why, 'overwrite-local-edit');
  applyPlan(plan, owCtx);
  assert.equal(fs.readFileSync(p, 'utf8'), 'const LABELS = {"web":"WEB"};\nconst ROOT = 1;\nmodule.exports = { LABELS, ROOT };\n');
  assert.equal(state.files['hooks/alpha.js'].held, false);
  assert.equal(fs.readFileSync(path.join(runDirOf(run, cfg), 'files/hooks/alpha.js'), 'utf8'), mine);
  assert.equal(state.files['hooks/alpha.js'].existed_before, false);
  finishRun(state, run);
});

test('a changed value rewrites the rendered file; a deleted managed file is restored', () => {
  state.values.who = 'Bob';
  const run = newRun(state, 'apply', c1, c1, cfg);
  let ctx = ctxFor(run);
  let plan = planPart(ALPHA, ctx);
  assert.deepEqual(plan.ops.map((o) => [o.dest, o.why]), [['rules/alpha.md', 'update']]);
  applyPlan(plan, ctx);
  assert.equal(fs.readFileSync(path.join(cfg, 'rules/alpha.md'), 'utf8'), 'Hello Bob v1\n');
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
  fs.writeFileSync(path.join(cfg, 'rules/alpha.md'), 'edited meanwhile\n');
  assert.throws(() => applyPlan(plan, ctx), /changed after the plan/);
  fs.writeFileSync(path.join(cfg, 'rules/alpha.md'), 'Hello Bob v1\n');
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

const DROP_HOOK = { type: 'command', command: '~/.claude/hooks/drp.sh', timeout: 10 };
const DROP_FRAG = { env: { DRP_KEY: '1' }, hooks: { Stop: [{ matcher: '', hooks: [DROP_HOOK] }] } };
const DROP_USER = { theme: 'dark', hooks: { Stop: [{ matcher: '', hooks: [{ type: 'command', command: '~/.claude/hooks/other.sh' }] }] } };
const dropDest = (f) => `tools/drp/${f}.txt`;
const dropFile = (f, mode = 'managed') => ({ src: `payload/drp/${f}.txt`, dest: dropDest(f), mode });
let drop;

function dropFixture(name) {
  if (!drop) {
    for (const f of ['keep', 'old1', 'old2', 'old3', 'shared', 'seed']) write(`payload/drp/${f}.txt`, `${f} v1\n`);
    write('payload/oth/shared.txt', 'oth shared\n');
    write('payload/drp/frag.json', JSON.stringify(DROP_FRAG));
    const v1 = entry('drp', { files: ['keep', 'old1', 'old2', 'old3', 'shared'].map((f) => dropFile(f)).concat(dropFile('seed', 'seed')), settings: ['payload/drp/frag.json'] });
    putEntry(v1);
    putEntry(entry('oth'));
    const cA = commit('drop v1');
    const v2 = entry('drp', { files: [dropFile('keep')], drop_settings: ['payload/drp/frag.json'] });
    const oth = entry('oth', { files: [{ src: 'payload/oth/shared.txt', dest: dropDest('shared'), mode: 'managed' }] });
    putEntry(v2);
    putEntry(oth);
    drop = { v1, v2, oth, cA, cB: commit('drop v2') };
  }
  const c = path.join(root, `config-drop-${name}`);
  write('settings.json', JSON.stringify(DROP_USER, null, 2) + '\n', c);
  const st = emptyState();
  const run = newRun(st, 'apply', null, drop.cA, c);
  save(st, c);
  const ctxA = { repo, commit: drop.cA, configDir: c, state: st, runDir: runDirOf(run, c), home: HOME, merge };
  applyPlan(planPart(drop.v1, ctxA), ctxA);
  finishRun(st, run);
  const ctx = { repo, commit: drop.cB, configDir: c, state: st, home: HOME, merge, catalog: new Map([['drp', drop.v2], ['oth', drop.oth]]) };
  return { c, st, ctx, sp: path.join(c, 'settings.json') };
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
  assert.deepEqual(planDropped(drop.v1, ctx), { ops: [], asks: [], entries: [] });
});

test('planDropped settings: entries come from the present fragment hooks and values; a tracked entry brings its recorded prev and created', () => {
  const { st, ctx, sp } = dropFixture('settings');
  const hookKey = '/hooks/Stop/0/hooks/1#~/.claude/hooks/drp.sh';
  assert.ok(st.settings[hookKey] && st.settings['/env/DRP_KEY']);
  const d = planDropped(drop.v2, ctx);
  assert.equal(d.ops.length, 3);
  assert.deepEqual(d.entries, [
    { key: '/env/DRP_KEY', entry: { pointer: '/env/DRP_KEY', value: '1', prev: { $absent: true }, created: ['/env'] } },
    { key: hookKey, entry: { pointer: '/hooks/Stop/0/hooks/1', value: DROP_HOOK, prev: { $absent: true }, match: { matcher: '', command: DROP_HOOK.command }, created: ['/hooks/Stop/0'] } },
  ]);
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  assert.deepEqual(doc.hooks.Stop[0].hooks, [DROP_USER.hooks.Stop[0].hooks[0], DROP_HOOK]);

  st.settings['/env/DRP_KEY'].prev = 'old';
  assert.equal(planDropped(drop.v2, ctx).entries[0].entry.prev, 'old');
  st.settings['/env/DRP_KEY'].prev = { $absent: true };

  const out = merge.revert(sp, d.entries.map((e) => e.entry));
  assert.deepEqual(out.conflicts, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(sp, 'utf8')), DROP_USER);

  assert.deepEqual(planDropped(drop.v2, ctx).entries, []);
  fs.writeFileSync(sp, JSON.stringify({ env: { DRP_KEY: 'mine' }, hooks: { Stop: [{ matcher: 'x', hooks: [DROP_HOOK] }] } }));
  assert.deepEqual(planDropped(drop.v2, ctx).entries, []);
});

const MV_HOOK = { type: 'command', command: '~/.claude/hooks/mv.sh' };
const MV_FRAGS = {
  plain: { env: { MV_A: '1' } },
  hook: { hooks: { Stop: [{ matcher: '', hooks: [MV_HOOK] }] } },
  mixed: { env: { MV_A: '1', MV_NEW: '2' } },
  other: { env: { MV_OTHER: '1' } },
  multi: { env: { MV_A: '1' }, hooks: { Stop: [{ matcher: '', hooks: [MV_HOOK] }], PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'b1.sh' }, { type: 'command', command: 'b2.sh' }] }] } },
};
const mvRetired = () => new Map([['mvold', entry('mvold', { needs: ['cmd:retired-part'] })]]);
const mvDest = (f) => `tools/mv/${f}.txt`;
const mvFiles = ['a', 'b'].map((f) => ({ src: `payload/mv/${f}.txt`, dest: mvDest(f), mode: 'managed' }));
let mv;

function mvFixture(name, fragKey, userSettings = { theme: 'dark' }) {
  if (!mv) {
    for (const f of ['a', 'b']) write(`payload/mv/${f}.txt`, `${f} v1\n`);
    for (const [k, v] of Object.entries(MV_FRAGS)) write(`payload/mv/${k}.json`, JSON.stringify(v));
    mv = { commit: commit('move fixtures') };
  }
  const c = path.join(root, `config-mv-${name}`);
  const sp = path.join(c, 'settings.json');
  write('settings.json', JSON.stringify(userSettings, null, 2) + '\n', c);
  write(mvDest('a'), 'user a\n', c);
  const st = emptyState();
  const old = entry('mvold', { files: mvFiles, settings: [`payload/mv/${fragKey}.json`] });
  const nu = entry('mvnew', { files: mvFiles, settings: [`payload/mv/${fragKey}.json`] });
  const ctxAt = (run, extra = {}) => ({ repo, commit: mv.commit, configDir: c, state: st, runDir: runDirOf(run, c), home: HOME, merge, ...extra });
  const run = newRun(st, 'apply', null, mv.commit, c);
  save(st, c);
  const ctxOld = ctxAt(run);
  applyPlan(planPart(old, ctxOld), ctxOld);
  finishRun(st, run);
  const run2 = newRun(st, 'apply', mv.commit, mv.commit, c);
  save(st, c);
  return { c, sp, st, old, nu, ctx: (extra) => ctxAt(run2, extra) };
}

test('move: an unchanged file owned by another part gets a track op, the new owner keeps existed_before and backup, bytes untouched', () => {
  const { c, st, nu, ctx } = mvFixture('files', 'plain');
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
  const { c, st, nu, ctx } = mvFixture('hold', 'plain');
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
  const { st, old, nu, ctx } = mvFixture('same', 'plain');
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

test('move: a plain setting owned by another part with all keep ops moves to the new part, prev kept, settings.json untouched', () => {
  const { sp, st, nu, ctx } = mvFixture('plain', 'plain');
  const before = st.settings['/env/MV_A'];
  assert.equal(before.part, 'mvold');
  assert.deepEqual(before.prev, { $absent: true });
  const bytes = fs.readFileSync(sp);
  const plan = planPart(nu, ctx({ catalog: mvRetired() }));
  assert.ok(plan.settings.every((s) => s.ops.every((o) => o.op === 'keep')));
  assert.deepEqual(plan.settings[0].movable, ['set:/env/MV_A']);
  const res = applyPlan(plan, ctx());
  assert.deepEqual(res.settings.written, []);
  assert.deepEqual(fs.readFileSync(sp), bytes);
  const e = st.settings['/env/MV_A'];
  assert.equal(e.part, 'mvnew');
  assert.equal(e.pointer, '/env/MV_A');
  assert.equal(e.value, '1');
  assert.deepEqual(e.prev, { $absent: true });
  assert.deepEqual(e.created, before.created);
  assert.equal(e.run, path.basename(ctx().runDir));
  assert.deepEqual(e.history, [{ run: before.run, value: '1' }]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(sp), 'state', 'claude-manners', 'state.json'), 'utf8')).settings['/env/MV_A'].part, 'mvnew');
});

test('move: a hook at a different array index is matched by event, matcher and command; the entry and key follow the new index', () => {
  const { sp, st, nu, ctx } = mvFixture('hook', 'hook');
  const oldKey = `/hooks/Stop/0/hooks/0#${MV_HOOK.command}`;
  const before = st.settings[oldKey];
  assert.equal(before.part, 'mvold');
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  doc.hooks.Stop.unshift({ matcher: 'x', hooks: [{ type: 'command', command: 'other.sh' }] });
  fs.writeFileSync(sp, JSON.stringify(doc, null, 2) + '\n');
  const bytes = fs.readFileSync(sp);
  const plan = planPart(nu, ctx({ catalog: mvRetired() }));
  assert.deepEqual(plan.settings[0].ops.map((o) => [o.op, o.pointer]), [['keep', '/hooks/Stop/1/hooks/0']]);
  assert.deepEqual(plan.settings[0].movable, [`hook:Stop||${MV_HOOK.command}`]);
  applyPlan(plan, ctx());
  assert.deepEqual(fs.readFileSync(sp), bytes);
  const newKey = `/hooks/Stop/1/hooks/0#${MV_HOOK.command}`;
  assert.equal(st.settings[oldKey], undefined);
  const e = st.settings[newKey];
  assert.equal(e.part, 'mvnew');
  assert.equal(e.pointer, '/hooks/Stop/1/hooks/0');
  assert.deepEqual(e.match, before.match);
  assert.deepEqual(e.prev, before.prev);
  assert.deepEqual(e.created, before.created);
  assert.deepEqual(e.value, MV_HOOK);
  assert.deepEqual(e.history, [{ run: before.run, value: MV_HOOK }]);
  assert.equal(Object.keys(st.settings).filter((k) => k.includes('mv.sh')).length, 1);
});

test('move: a keep op for a setting sync never tracked creates no state entry', () => {
  const { st, nu, ctx } = mvFixture('untracked', 'plain', { env: { MV_A: '1' } });
  assert.deepEqual(Object.keys(st.settings), []);
  const plan = planPart(nu, ctx({ catalog: mvRetired() }));
  assert.ok(plan.settings.every((s) => s.ops.every((o) => o.op === 'keep')));
  applyPlan(plan, ctx());
  assert.deepEqual(Object.keys(st.settings), []);
});

test('move: a conflict op that is not accepted does not move the owner', () => {
  const { sp, st, nu, ctx } = mvFixture('conflict', 'plain');
  const doc = JSON.parse(fs.readFileSync(sp, 'utf8'));
  doc.env.MV_A = 'mine';
  fs.writeFileSync(sp, JSON.stringify(doc, null, 2) + '\n');
  const before = JSON.stringify(st.settings);
  const plan = planPart(nu, ctx({ catalog: mvRetired() }));
  assert.deepEqual(plan.settingsConflicts.map((x) => x.pointer), ['/env/MV_A']);
  const res = applyPlan(plan, ctx());
  assert.deepEqual(res.settings.skipped, ['/env/MV_A']);
  assert.equal(JSON.stringify(st.settings), before);
  assert.equal(st.settings['/env/MV_A'].part, 'mvold');
  assert.equal(JSON.parse(fs.readFileSync(sp, 'utf8')).env.MV_A, 'mine');
});

test('move: a mixed fragment writes and records the add and moves the keep entry', () => {
  const { sp, st, nu, ctx } = mvFixture('mixed', 'plain');
  const nuMixed = { ...nu, settings: ['payload/mv/mixed.json'] };
  const before = st.settings['/env/MV_A'];
  const plan = planPart(nuMixed, ctx({ catalog: mvRetired() }));
  assert.deepEqual(plan.settings[0].ops.map((o) => [o.op, o.pointer]), [['keep', '/env/MV_A'], ['add', '/env/MV_NEW']]);
  const res = applyPlan(plan, ctx());
  assert.deepEqual(res.settings.written, ['/env/MV_NEW']);
  assert.deepEqual(JSON.parse(fs.readFileSync(sp, 'utf8')).env, { MV_A: '1', MV_NEW: '2' });
  assert.equal(st.settings['/env/MV_NEW'].part, 'mvnew');
  assert.deepEqual(st.settings['/env/MV_NEW'].prev, { $absent: true });
  assert.equal(st.settings['/env/MV_A'].part, 'mvnew');
  assert.deepEqual(st.settings['/env/MV_A'].prev, before.prev);
  assert.equal(st.settings['/env/MV_A'].history.length, 1);
});

test('move: an old owner that is a current part still shipping the setting keeps it (plain key and hook)', () => {
  for (const key of ['plain', 'hook']) {
    const { st, old, nu, ctx } = mvFixture(`ships-${key}`, key);
    const before = JSON.stringify(st.settings);
    const plan = planPart(nu, ctx({ catalog: new Map([['mvold', old]]) }));
    assert.deepEqual(plan.settings[0].movable, [], key);
    applyPlan(plan, ctx());
    assert.equal(JSON.stringify(st.settings), before, key);
    assert.ok(Object.values(st.settings).every((e) => e.part === 'mvold'), key);
  }
});

test('move: an old owner whose fragment no longer has the setting, or that is absent from the catalog, hands it over', () => {
  const dropped = mvFixture('dropped', 'plain');
  const oldNow = { ...dropped.old, settings: ['payload/mv/other.json'] };
  const plan = planPart(dropped.nu, dropped.ctx({ catalog: new Map([['mvold', oldNow]]) }));
  assert.deepEqual(plan.settings[0].movable, ['set:/env/MV_A']);
  applyPlan(plan, dropped.ctx());
  assert.equal(dropped.st.settings['/env/MV_A'].part, 'mvnew');

  const absent = mvFixture('absent', 'hook');
  const plan2 = planPart(absent.nu, absent.ctx({ catalog: new Map() }));
  assert.deepEqual(plan2.settings[0].movable, [`hook:Stop||${MV_HOOK.command}`]);
  applyPlan(plan2, absent.ctx());
  assert.deepEqual(Object.values(absent.st.settings).map((e) => e.part), ['mvnew']);
});

test('move: without a catalog no setting ever moves', () => {
  const { st, nu, ctx } = mvFixture('nocatalog', 'plain');
  const before = JSON.stringify(st.settings);
  const plan = planPart(nu, ctx());
  assert.deepEqual(plan.settings[0].movable, []);
  applyPlan(plan, ctx());
  assert.equal(JSON.stringify(st.settings), before);
});

test('settingIdentity and shippedSettingIds: plain key, hook in an existing group and hook group added whole share one identity independent of index', () => {
  const { c, nu } = mvFixture('identity', 'multi');
  assert.equal(settingIdentity({ pointer: '/env/MV_A' }), 'set:/env/MV_A');
  const ids = shippedSettingIds({ ...nu, settings: ['payload/mv/multi.json'] }, { repo, commit: mv.commit, values: {}, merge });
  assert.deepEqual([...ids].sort(), ['hook:PreToolUse|Bash|b1.sh', 'hook:PreToolUse|Bash|b2.sh', `hook:Stop||${MV_HOOK.command}`, 'set:/env/MV_A']);
  const inGroup = merge.planMerge({ hooks: { Stop: [{ matcher: 'x', hooks: [] }, { matcher: '', hooks: [{ type: 'command', command: 'z.sh' }, MV_HOOK] }] } }, MV_FRAGS.hook);
  assert.deepEqual([inGroup[0].op, inGroup[0].pointer], ['keep', '/hooks/Stop/1/hooks/1']);
  assert.equal(settingIdentity(inGroup[0]), `hook:Stop||${MV_HOOK.command}`);
  assert.ok(ids.has(settingIdentity(inGroup[0])));
  const whole = merge.planMerge({}, MV_FRAGS.hook)[0];
  assert.equal(whole.pointer, '/hooks/Stop/-');
  assert.equal(whole.match.command, undefined);
  assert.ok(ids.has(`hook:Stop||${MV_HOOK.command}`));
  assert.equal(settingIdentity({ pointer: '/hooks/Stop/7/hooks/3', match: { command: MV_HOOK.command } }), `hook:Stop||${MV_HOOK.command}`);
  assert.equal(settingIdentity({ pointer: '/env/MV_A', value: '1', prev: { $absent: true }, run: 'r' }), 'set:/env/MV_A');
  assert.ok(c);
});
