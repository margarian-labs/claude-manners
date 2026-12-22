import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const A_FILE = 'claude-manners/tools/a.sh';
const B_FILE = 'claude-manners/tools/b.sh';
const X_FILE = 'claude-manners/tools/x.sh';
const dash = (s) => s.includes(String.fromCharCode(0x2014)) || s.includes(String.fromCharCode(0x2013));

let env;
let clone;
let head;
let n = 0;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const asked = (r) => {
  assert.equal(r.status, 2, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.status, 'needs-answer');
  return r.json.questions;
};
const failed = (r, re) => {
  assert.equal(r.status, 1, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, false);
  assert.match(r.json.error, re);
  assert.equal(dash(r.json.error), false);
  assert.equal(r.stderr.includes('    at '), false, r.stderr);
};
const fresh = () => {
  const d = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const put = (dir, rel, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), text);
};
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));
const stateOf = (dir) => env.stateOf(dir);
const listing = (dir) => {
  const out = {};
  const rec = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out[r] = crypto.createHash('sha256').update(fs.readFileSync(path.join(d, e.name))).digest('hex');
    }
  };
  rec(dir, '');
  return out;
};
const install = (dir, parts) => ok(cli(dir, ['install', '--choice', 'pick', '--parts', parts]));

before(() => {
  env = createEnv({ questions: true });
  const text = (id) => ({ [`payload/always-on/${id}.md`]: `Rule text of ${id}.\n` });
  const on = (id) => `payload/always-on/${id}.md`;
  const sh = (dest, id) => ({ files: [{ src: `payload/tools/${id}.sh`, dest, mode: 'managed' }] });
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  env.putPart(entryV2('skill-clarify', {
    always_on: on('skill-clarify'), ...sh(A_FILE, 'a'), settings: ['payload/settings/fragments/a.json'],
  }), { ...text('skill-clarify'), 'payload/tools/a.sh': 'echo a\n', 'payload/settings/fragments/a.json': JSON.stringify({ outputStyle: 'a-style' }) });
  env.putPart(entryV2('orchestration', { always_on: on('orchestration'), ...sh(B_FILE, 'b') }), { ...text('orchestration'), 'payload/tools/b.sh': 'echo b\n' });
  env.putPart(entryV2('tidy', { needs: ['part:orchestration'], always_on: on('tidy') }), text('tidy'));
  env.putPart(entryV2('inbound-sessions', { always_on: on('inbound-sessions'), ...sh(X_FILE, 'x') }), { ...text('inbound-sessions'), 'payload/tools/x.sh': 'echo x\n' });
  env.putPart(entryV2('remote-control', { always_on: on('remote-control') }), text('remote-control'));
  head = env.release('fixture catalog', 'v2026.12.09.1');
  clone = env.cloneAt(head);
});

after(() => env.cleanup());

test('uninstall --parts removes one part: file, setting and rule text go, the other part stays', () => {
  const dir = fresh();
  put(dir, 'settings.json', `${JSON.stringify({ theme: 'dark' }, null, 2)}\n`);
  install(dir, 'skill-clarify,orchestration');
  assert.match(read(dir, ENTRY), /Rule text of skill-clarify\./);
  assert.equal(JSON.parse(read(dir, 'settings.json')).outputStyle, 'a-style');
  const before = stateOf(dir);
  const bFile = before.files[B_FILE];
  const j = ok(cli(dir, ['uninstall', '--parts', 'skill-clarify']));
  assert.equal(j.mode, 'applied');
  assert.equal(j.partial, true);
  assert.deepEqual(j.removed_parts, ['skill-clarify']);
  assert.deepEqual(j.parts.map((p) => p.id), ['skill-clarify']);
  assert.deepEqual(j.removed, [A_FILE]);
  assert.deepEqual(j.settings_reverted, ['/outputStyle']);
  assert.equal(j.stays.clone, clone);
  for (const k of ['restored', 'kept', 'settings_conflicts', 'mcp', 'outside', 'warnings']) assert.ok(k in j, k);
  assert.equal(has(dir, A_FILE), false);
  assert.equal(JSON.parse(read(dir, 'settings.json')).outputStyle, undefined);
  assert.equal(JSON.parse(read(dir, 'settings.json')).theme, 'dark');
  assert.equal(read(dir, B_FILE), 'echo b\n');
  assert.doesNotMatch(read(dir, ENTRY), /Rule text of skill-clarify\./);
  assert.match(read(dir, ENTRY), /Rule text of orchestration\./);
  assert.match(read(dir, ENTRY), /Core rule line\./);
  const st = stateOf(dir);
  assert.deepEqual(Object.keys(st.parts).sort(), ['compact-window', 'core', 'orchestration', 'sync-engine']);
  assert.equal(st.files[A_FILE], undefined);
  assert.deepEqual(st.files[B_FILE], bFile);
  assert.deepEqual(st.settings, {});
  assert.deepEqual(st.repo, before.repo);
  assert.deepEqual(st.seen, before.seen);
  assert.deepEqual(st.values, before.values);
  assert.equal(st.runs.at(-1).status, 'done');
  assert.equal(st.runs.length, before.runs.length + 1);
  assert.ok(st.runs.every((r) => r.status === 'done'));
  assert.equal(has(dir, 'claude-manners/state/state.json'), true);
  assert.equal(has(dir, 'claude-manners/sync/sync.mjs'), true);
  ok(cli(dir, ['status']));
});

test('a file the part replaced is put back from its backup', () => {
  const dir = fresh();
  put(dir, A_FILE, 'mine\n');
  install(dir, 'skill-clarify,orchestration');
  assert.equal(read(dir, A_FILE), 'echo a\n');
  assert.equal(stateOf(dir).files[A_FILE].existed_before, true);
  const j = ok(cli(dir, ['uninstall', '--parts', 'skill-clarify']));
  assert.equal(read(dir, A_FILE), 'mine\n');
  assert.deepEqual(j.restored, [A_FILE]);
  assert.equal(stateOf(dir).files[A_FILE], undefined);
});

test('a file you edited is asked keep or revert; keep leaves it and stops managing it', () => {
  const dir = fresh();
  install(dir, 'skill-clarify,orchestration');
  put(dir, A_FILE, 'echo mine\n');
  const q = asked(cli(dir, ['uninstall', '--parts', 'skill-clarify']));
  assert.equal(q.length, 1);
  assert.equal(q[0].kind, 'local-edit-remove');
  assert.equal(q[0].dest, A_FILE);
  assert.deepEqual(q[0].options, ['keep', 'revert']);
  assert.equal(stateOf(dir).parts['skill-clarify'].installed, true);
  assert.match(read(dir, ENTRY), /Rule text of skill-clarify\./);

  const j = ok(cli(dir, ['uninstall', '--parts', 'skill-clarify', '--keep', A_FILE]));
  assert.deepEqual(j.kept, [A_FILE]);
  assert.deepEqual(j.stays.files, [A_FILE]);
  assert.equal(read(dir, A_FILE), 'echo mine\n');
  const st = stateOf(dir);
  assert.equal(st.parts['skill-clarify'], undefined);
  assert.equal(st.files[A_FILE], undefined);
  assert.doesNotMatch(read(dir, ENTRY), /Rule text of skill-clarify\./);
});

test('a file you edited answered revert is removed', () => {
  const dir = fresh();
  install(dir, 'skill-clarify,orchestration');
  put(dir, A_FILE, 'echo mine\n');
  const j = ok(cli(dir, ['uninstall', '--parts', 'skill-clarify', '--answers', `${A_FILE}=revert`]));
  assert.deepEqual(j.removed, [A_FILE]);
  assert.equal(has(dir, A_FILE), false);
});

test('--plan writes nothing and says partial', () => {
  const dir = fresh();
  install(dir, 'skill-clarify,orchestration');
  const before = listing(dir);
  const j = ok(cli(dir, ['uninstall', '--parts', 'skill-clarify', '--plan']));
  assert.deepEqual(listing(dir), before);
  assert.equal(j.mode, 'plan');
  assert.equal(j.partial, true);
  assert.deepEqual(j.removed_parts, ['skill-clarify']);
  assert.deepEqual(j.parts.map((p) => p.id), ['skill-clarify']);
  assert.ok(j.files.some((f) => f.dest === A_FILE && f.action === 'delete'));
  assert.ok(j.files.some((f) => f.dest === ENTRY && f.action === 'write'));
  assert.ok(!j.files.some((f) => f.dest === B_FILE));
  assert.deepEqual(j.settings.map((s) => [s.pointer, s.action]), [['/outputStyle', 'revert']]);
  assert.deepEqual(j.questions, []);
  assert.match(runCli(env, ['uninstall', '--parts', 'skill-clarify', '--plan', '--repo', clone], { dir, json: false }).text, /Remove skill-clarify \(the rest of claude-manners stays\)\./);
  assert.equal(stateOf(dir).parts['skill-clarify'].installed, true);
});

test('an edited entry point is a question; with --keep it stays and a warning says it still lists the part', () => {
  const dir = fresh();
  install(dir, 'skill-clarify,orchestration');
  fs.appendFileSync(path.join(dir, ENTRY), 'my own line\n');
  const q = asked(cli(dir, ['uninstall', '--parts', 'skill-clarify']));
  assert.deepEqual(q.map((x) => [x.kind, x.dest]), [['local-edit', ENTRY]]);
  assert.equal(has(dir, A_FILE), true);
  const j = ok(cli(dir, ['uninstall', '--parts', 'skill-clarify', '--keep', ENTRY]));
  assert.equal(has(dir, A_FILE), false);
  assert.match(read(dir, ENTRY), /my own line/);
  assert.match(read(dir, ENTRY), /Rule text of skill-clarify\./);
  assert.ok(j.warnings.some((w) => w.includes('still lists skill-clarify')), j.warnings.join('|'));
  assert.equal(stateOf(dir).files[ENTRY].held, true);
});

test('errors: core, engine, not installed, needed by a staying part, --delete-backups, no clone', () => {
  const dir = fresh();
  install(dir, 'skill-clarify,orchestration,tidy');
  const before = listing(dir);
  failed(cli(dir, ['uninstall', '--parts', 'core']), /core cannot be removed alone; use uninstall without --parts/);
  failed(cli(dir, ['uninstall', '--parts', 'sync-engine']), /sync-engine cannot be removed alone; use uninstall without --parts/);
  failed(cli(dir, ['uninstall', '--parts', 'skill-clarify,remote-control']), /not installed: remote-control/);
  failed(cli(dir, ['uninstall', '--parts', 'orchestration']), /tidy needs orchestration: remove it too \(--parts orchestration,tidy\) or leave both/);
  failed(cli(dir, ['uninstall', '--parts', 'skill-clarify', '--delete-backups']), /--delete-backups cannot be used with --parts/);
  assert.deepEqual(listing(dir), before);
  ok(cli(dir, ['uninstall', '--parts', 'orchestration,tidy']));
  assert.deepEqual(Object.keys(stateOf(dir).parts).sort(), ['compact-window', 'core', 'skill-clarify', 'sync-engine']);

  const st = stateOf(dir);
  st.repo.path = null;
  fs.writeFileSync(path.join(dir, 'claude-manners', 'state', 'state.json'), JSON.stringify(st));
  failed(runCli(env, ['uninstall', '--parts', 'skill-clarify'], { dir }), /the clone is needed to update the rule file \(pass --repo <path to the clone>\)/);
  assert.equal(has(dir, A_FILE), true);
});

test('switch flow: a one-of question blocks the second part until the first is removed', () => {
  const dir = fresh();
  install(dir, 'inbound-sessions');
  assert.match(read(dir, ENTRY), /Rule text of inbound-sessions\./);
  failed(cli(dir, ['update', '--parts', 'remote-control']), /these parts exclude each other: inbound-sessions, remote-control \(question "Sessions and remote access"\)\. Remove one first: sync\.mjs uninstall --parts <id>/);
  failed(cli(dir, ['update', '--parts', 'remote-control', '--plan']), /exclude each other/);
  assert.equal(has(dir, X_FILE), true);
  ok(cli(dir, ['uninstall', '--parts', 'inbound-sessions']));
  assert.equal(has(dir, X_FILE), false);
  assert.doesNotMatch(read(dir, ENTRY), /Rule text of inbound-sessions\./);
  const j = ok(cli(dir, ['update', '--parts', 'remote-control']));
  assert.equal(j.mode, 'applied');
  assert.ok(j.applied.includes('remote-control'));
  assert.match(read(dir, ENTRY), /Rule text of remote-control\./);
  assert.deepEqual(Object.keys(stateOf(dir).parts).sort(), ['compact-window', 'core', 'remote-control', 'sync-engine']);
});

test('install with both parts of a one-of question is refused before anything is written', () => {
  const dir = fresh();
  failed(cli(dir, ['install', '--choice', 'pick', '--parts', 'inbound-sessions,remote-control']), /these parts exclude each other: inbound-sessions, remote-control/);
  failed(cli(dir, ['install', '--choice', 'pick', '--parts', 'inbound-sessions,remote-control', '--plan']), /exclude each other/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('rollback --last after a partial removal undoes the whole removal in one run', () => {
  const dir = fresh();
  put(dir, 'settings.json', `${JSON.stringify({ theme: 'dark' }, null, 2)}\n`);
  install(dir, 'skill-clarify,orchestration');
  const runs = stateOf(dir).runs.length;
  ok(cli(dir, ['uninstall', '--parts', 'skill-clarify']));
  assert.equal(stateOf(dir).runs.length, runs + 1);
  const plan = ok(cli(dir, ['rollback', '--last', '--plan']));
  assert.equal(plan.command, 'rollback');
  assert.ok(plan.plan.files.some((f) => f.dest === A_FILE), JSON.stringify(plan.plan.files));
  assert.ok(plan.plan.files.some((f) => f.dest === ENTRY), JSON.stringify(plan.plan.files));
  for (const args of [['--runs', '2'], ['--to', 'v2026.12.09.1']]) {
    const r = cli(dir, ['rollback', ...args, '--plan']);
    assert.ok([0, 2].includes(r.status), `${args.join(' ')}: ${r.text}\n${r.stderr}`);
    assert.equal(r.stderr.includes('    at '), false, r.stderr);
    assert.equal(r.json.command, 'rollback');
  }
  ok(cli(dir, ['rollback', '--last']));
  assert.equal(read(dir, A_FILE), 'echo a\n');
  assert.match(read(dir, ENTRY), /Rule text of skill-clarify\./);
  assert.match(read(dir, ENTRY), /Rule text of orchestration\./);
  assert.equal(JSON.parse(read(dir, 'settings.json')).outputStyle, 'a-style');
  const st = stateOf(dir);
  assert.equal(st.parts['skill-clarify'].installed, true);
  assert.ok(st.files[A_FILE]);
  assert.ok(Object.values(st.settings).some((s) => s.part === 'skill-clarify'));
});
