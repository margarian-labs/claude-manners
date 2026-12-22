import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const NEVER = (id) => new RegExp(`Part ${id}: .*\\(not installed, never suggest; add it with: sync my setup, add ${id}\\)`);
const ASK = (id) => new RegExp(`Part ${id}: .*\\(not installed, add it with: sync my setup, add ${id}\\)`);

let env;
let clone;
let n = 0;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const bad = (r) => {
  assert.equal(r.status, 1, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, false);
  return r.json.error;
};
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const stateOf = (dir) => env.stateOf(dir);
const snap = (dir) => {
  const out = {};
  const rec = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out[r] = fs.readFileSync(path.join(d, e.name)).toString('base64');
    }
  };
  rec(dir, '');
  return out;
};
const setup = () => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  ok(cli(dir, ['install', '--choice', 'recommended']));
  return dir;
};

before(() => {
  env = createEnv({ questions: true });
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  env.putPart(entryV2('skill-clarify', { level: 'recommended', title: 'Part skill-clarify' }));
  env.putPart(entryV2('status-line'));
  env.putPart(entryV2('away-mode'));
  env.release('base', 'v2026.12.10.1');
  clone = env.user;
  env.cloneAt(env.git(['rev-parse', 'HEAD']));
});

after(() => env.cleanup());

test('offers --never writes the state and the rule file line', () => {
  const dir = setup();
  assert.match(read(dir, ENTRY), ASK('status-line'));
  const j = ok(cli(dir, ['offers', '--never', 'status-line,away-mode']));
  assert.equal(j.command, 'offers');
  assert.equal(j.mode, 'applied');
  assert.deepEqual(j.never_ask_before, []);
  assert.deepEqual(j.never_ask_after, ['away-mode', 'status-line']);
  assert.deepEqual(stateOf(dir).never_ask, ['away-mode', 'status-line']);
  const text = read(dir, ENTRY);
  assert.match(text, NEVER('status-line'));
  assert.match(text, NEVER('away-mode'));
  assert.match(text, /Part skill-clarify: .*\(installed\)/);
  const run = stateOf(dir).runs.at(-1);
  assert.equal(run.kind, 'offers');
  assert.equal(run.status, 'done');
  const again = ok(cli(dir, ['offers', '--never', 'status-line']));
  assert.deepEqual(again.never_ask_after, ['away-mode', 'status-line']);
  assert.equal(stateOf(dir).runs.length, 2);
});

test('offers --never of the same list changes nothing', () => {
  const dir = setup();
  ok(cli(dir, ['offers', '--never', 'status-line']));
  const before = snap(dir);
  const j = ok(cli(dir, ['offers', '--never', 'status-line']));
  assert.equal(j.mode, 'applied');
  assert.deepEqual(j.files, []);
  assert.deepEqual(snap(dir), before);
  const text = runCli(env, ['offers', '--never', 'status-line', '--repo', clone, '--no-fetch'], { dir, json: false }).text;
  assert.equal(text, 'Nothing to change.\n');
});

test('offers --plan writes nothing and says which parts get the mark or lose it', () => {
  const dir = setup();
  const before = snap(dir);
  const plan = ok(cli(dir, ['offers', '--never', 'status-line', '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.deepEqual(plan.never_ask_before, []);
  assert.deepEqual(plan.never_ask_after, ['status-line']);
  assert.deepEqual(plan.files.map((f) => [f.dest, f.action]), [[ENTRY, 'write']]);
  assert.deepEqual(snap(dir), before);
  const lines = runCli(env, ['offers', '--never', 'status-line', '--plan', '--repo', clone, '--no-fetch'], { dir, json: false }).text;
  assert.equal(lines, `Never suggest: Part status-line.\nThe index in ${ENTRY} is updated.\n`);
  ok(cli(dir, ['offers', '--never', 'status-line,away-mode']));
  const back = runCli(env, ['offers', '--ask-again', 'away-mode', '--plan', '--repo', clone, '--no-fetch'], { dir, json: false }).text;
  assert.equal(back, `Ask about again: Part away-mode.\nThe index in ${ENTRY} is updated.\n`);
  assert.deepEqual(stateOf(dir).never_ask, ['away-mode', 'status-line']);
});

test('offers --ask-again removes the named ids, or all when it has no value', () => {
  const dir = setup();
  ok(cli(dir, ['offers', '--never', 'status-line,away-mode']));
  const one = ok(cli(dir, ['offers', '--ask-again', 'status-line']));
  assert.deepEqual(one.never_ask_after, ['away-mode']);
  assert.match(read(dir, ENTRY), ASK('status-line'));
  assert.match(read(dir, ENTRY), NEVER('away-mode'));
  const all = ok(runCli(env, ['offers', '--repo', clone, '--no-fetch', '--ask-again'], { dir }));
  assert.deepEqual(all.never_ask_after, []);
  assert.deepEqual(stateOf(dir).never_ask, []);
  assert.match(read(dir, ENTRY), ASK('away-mode'));
  const mid = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(mid, { recursive: true });
  ok(cli(mid, ['install', '--choice', 'recommended']));
  ok(cli(mid, ['offers', '--never', 'away-mode']));
  assert.deepEqual(ok(runCli(env, ['offers', '--ask-again', '--repo', clone, '--no-fetch'], { dir: mid })).never_ask_after, []);
});

test('offers errors: unknown id, installed id, core id, and the flag rule', () => {
  const dir = setup();
  const before = snap(dir);
  assert.match(bad(cli(dir, ['offers', '--never', 'nope'])), /unknown part\(s\): nope/);
  assert.match(bad(cli(dir, ['offers', '--ask-again', 'nope'])), /unknown part\(s\): nope/);
  assert.match(bad(cli(dir, ['offers', '--never', 'skill-clarify'])), /installed or core part\(s\) as never suggest: skill-clarify/);
  assert.match(bad(cli(dir, ['offers', '--never', 'core'])), /installed or core/);
  assert.match(bad(cli(dir, ['offers'])), /exactly one of/);
  assert.match(bad(cli(dir, ['offers', '--never', 'status-line', '--ask-again', 'away-mode'])), /exactly one of/);
  assert.deepEqual(snap(dir), before);
});

test('rollback --last after offers puts back the rule file and the old never_ask; --redo brings the mark back', () => {
  const dir = setup();
  ok(cli(dir, ['offers', '--never', 'away-mode']));
  const marked = read(dir, ENTRY);
  ok(cli(dir, ['offers', '--never', 'status-line']));
  assert.deepEqual(stateOf(dir).never_ask, ['away-mode', 'status-line']);
  ok(cli(dir, ['rollback', '--last']));
  assert.deepEqual(stateOf(dir).never_ask, ['away-mode']);
  assert.equal(read(dir, ENTRY), marked);
  ok(cli(dir, ['rollback', '--last']));
  assert.deepEqual(stateOf(dir).never_ask, []);
  assert.match(read(dir, ENTRY), ASK('away-mode'));
  ok(cli(dir, ['rollback', '--redo']));
  assert.deepEqual(stateOf(dir).never_ask, ['away-mode']);
  assert.equal(read(dir, ENTRY), marked);
});

test('a local edit of the rule file asks keep or overwrite before offers writes anything', () => {
  const dir = setup();
  fs.appendFileSync(path.join(dir, ENTRY), 'my own line\n');
  const r = cli(dir, ['offers', '--never', 'status-line']);
  assert.equal(r.status, 2);
  assert.deepEqual(r.json.questions.map((q) => [q.kind, q.dest]), [['local-edit', ENTRY]]);
  assert.deepEqual(stateOf(dir).never_ask, []);
  ok(cli(dir, ['offers', '--never', 'status-line', '--overwrite', ENTRY]));
  assert.deepEqual(stateOf(dir).never_ask, ['status-line']);
  assert.match(read(dir, ENTRY), NEVER('status-line'));
});

test('update right after offers changes nothing and sees no local edit', () => {
  const dir = setup();
  ok(cli(dir, ['offers', '--never', 'status-line']));
  const text = read(dir, ENTRY);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.equal(plan.nothing_to_do, true);
  assert.deepEqual(plan.files, []);
  assert.deepEqual(plan.questions, []);
  assert.deepEqual(plan.never_ask, ['status-line']);
  ok(cli(dir, ['update']));
  assert.equal(read(dir, ENTRY), text);
  assert.deepEqual(stateOf(dir).never_ask, ['status-line']);
});

test('offers --keep on an edited rule file keeps the edit, stores the mark and says so', () => {
  const dir = setup();
  fs.appendFileSync(path.join(dir, ENTRY), 'my own line\n');
  const j = ok(cli(dir, ['offers', '--never', 'status-line', '--keep', ENTRY]));
  assert.deepEqual(stateOf(dir).never_ask, ['status-line']);
  assert.match(read(dir, ENTRY), /my own line/);
  assert.match(read(dir, ENTRY), ASK('status-line'));
  assert.ok(j.result.held.includes(ENTRY));
});

test('offers --never accepts a part that is new in the clone and not yet installed', () => {
  const e2 = createEnv();
  try {
    e2.putPart(entryV2('core', { always_on: 'payload/core/core.md', files: [] }), { 'payload/core/core.md': 'Core rule line.\n' });
    const r1 = e2.release('base', 'v2026.12.15.1');
    e2.putPart(entryV2('skill-research'));
    const r2 = e2.release('research added', 'v2026.12.15.2');
    e2.cloneAt(r1);
    const dir = path.join(e2.root, 'cfg-new');
    fs.mkdirSync(dir, { recursive: true });
    const run = (args) => runCli(e2, [...args, '--repo', e2.user, '--no-fetch'], { dir });
    ok(run(['install', '--choice', 'core-only']));
    e2.cloneAt(r2);
    assert.equal(ok(run(['offers', '--never', 'skill-research'])).ok, true);
    assert.deepEqual(e2.stateOf(dir).never_ask, ['skill-research']);
    assert.match(bad(run(['offers', '--never', 'nope'])), /unknown part\(s\): nope/);
    e2.write('catalog/broken.json', '{');
    e2.cloneAt(e2.release('broken catalog', 'v2026.12.15.3'));
    assert.match(bad(run(['offers', '--never', 'nope'])), /newest catalog could not be read.*nope/);
  } finally {
    e2.cleanup();
  }
});

test('a part whose question in the clone is an old one is still installed, and its rule stays in the rule file', () => {
  const e2 = createEnv({ questions: true });
  try {
    e2.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
    e2.putPart(entryV2('tidy', { level: 'recommended', question: 'behavior', always_on: 'payload/rules/tidy.md' }), { 'payload/rules/tidy.md': 'Tidy rule line.\n' });
    e2.putPart(entryV2('away-mode'));
    e2.cloneAt(e2.release('base', 'v2026.12.15.4'));
    const dir = path.join(e2.root, 'cfg-old-question');
    fs.mkdirSync(dir, { recursive: true });
    const run = (args) => runCli(e2, [...args, '--repo', e2.user, '--no-fetch'], { dir });
    ok(run(['install', '--choice', 'recommended']));
    assert.match(read(dir, ENTRY), /Tidy rule line\./);
    ok(run(['offers', '--never', 'away-mode']));
    assert.match(read(dir, ENTRY), /Tidy rule line\./);
    assert.match(read(dir, ENTRY), NEVER('away-mode'));
  } finally {
    e2.cleanup();
  }
});
