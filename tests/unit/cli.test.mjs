import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2, SYNC } from '../helpers/cli-env.mjs';
import { spawnSync } from 'node:child_process';

let env;
let clone;
let c1;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const dash = (s) => s.includes(String.fromCharCode(0x2014)) || s.includes(String.fromCharCode(0x2013));

before(() => {
  env = createEnv();
  env.write('payload/x.txt', 'one\n');
  c1 = env.release('first', 'v0.1.0');
  clone = env.cloneAt(c1);
});

after(() => env.cleanup());

test('no command prints the usage and exits 2', () => {
  const r = spawnSync(process.execPath, [SYNC], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stdout, /usage: sync\.mjs <bootstrap\|catalog\|install\|update\|uninstall\|status\|rollback\|versions\|values\|verify\|steps\|offers>/);
  const u = runCli(env, ['frobnicate']);
  assert.equal(u.status, 2);
  assert.equal(u.json.ok, false);
});

test('a command that needs a clone fails without one', () => {
  const r = runCli(env, ['versions']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /no clone known yet/);
});

test('bootstrap needs --repo', () => {
  const r = runCli(env, ['bootstrap']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /no clone known yet|--repo/);
});

test('bootstrap installs only the engine and the skill', () => {
  const r = ok(runCli(env, ['bootstrap', '--repo', clone]));
  assert.equal(r.command, 'bootstrap');
  assert.equal(r.head, c1);
  assert.equal(env.exists('claude-manners/sync/sync.mjs'), true);
  assert.equal(env.exists('claude-manners/sync/lib/cli.mjs'), true);
  assert.equal(env.exists('skills/claude-manners-sync/SKILL.md'), true);
  assert.equal(env.exists('rules'), false);
  assert.equal(env.exists('claude-manners/rules'), false);
  assert.equal(r.engine, path.join(env.cfg, 'claude-manners', 'sync', 'sync.mjs'));
  const s = env.stateOf();
  assert.deepEqual(Object.keys(s.parts), ['sync-engine']);
  assert.equal(s.repo.path, clone);
  assert.equal(s.repo.commit, null);
  assert.deepEqual(JSON.parse(env.read('claude-manners/state/parts.json')), { parts: ['sync-engine'] });
  assert.equal(s.runs.length, 1);
  assert.equal(s.runs[0].status, 'done');
  assert.equal('proposals' in s.runs[0], false);
  assert.equal('answers' in s, false);
});

test('the installed engine runs from the config dir and shows the usage', () => {
  const exe = path.join(env.cfg, 'claude-manners', 'sync', 'sync.mjs');
  const r = runCli(env, ['versions'], { exe });
  const j = ok(r);
  assert.equal(j.current.commit, null);
  assert.deepEqual(j.tags.map((t) => t.tag), ['v0.1.0']);
  assert.equal(j.tags[0].current, false);
  assert.equal(j.runs.length, 1);
  assert.equal(j.runs[0].kind, 'apply');
});

test('verify passes for the installed engine', () => {
  const j = ok(runCli(env, ['verify']));
  assert.ok(j.results.length >= 1);
  assert.equal(j.results.every((x) => x.pass), true);
});

test('verify fails when an installed file is gone', () => {
  const f = path.join(env.cfg, 'claude-manners', 'sync', 'lib', 'fsx.mjs');
  const keep = fs.readFileSync(f);
  fs.rmSync(f);
  try {
    const r = runCli(env, ['verify']);
    assert.equal(r.status, 1);
    assert.equal(r.json.ok, false);
    assert.match(JSON.stringify(r.json.results), /missing/);
  } finally {
    fs.writeFileSync(f, keep);
  }
});

test('steps --done records once and ignores duplicates', () => {
  const r = ok(runCli(env, ['steps', '--done', 'core:0,core:1']));
  assert.deepEqual(r.recorded.map((s) => `${s.part}:${s.index}`), ['core:0', 'core:1']);
  const again = ok(runCli(env, ['steps', '--done', 'core:1,sync-engine:2']));
  assert.deepEqual(again.recorded.map((s) => `${s.part}:${s.index}`), ['sync-engine:2']);
  const s = env.stateOf();
  assert.equal(s.steps.length, 3);
  assert.ok(s.steps.every((x) => typeof x.at === 'string'));
  const bad = runCli(env, ['steps', '--done', 'nonsense']);
  assert.equal(bad.status, 1);
  assert.equal(runCli(env, ['steps']).status, 1);
});

test('values lists the values and rejects unknown keys', () => {
  const j = ok(runCli(env, ['values']));
  assert.deepEqual(j.values, []);
  const r = runCli(env, ['values', 'set', 'nope=1']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /unknown value key/);
});

test('values set stores a coerced value for a key a part defines', () => {
  env.putPart(entryV2('tidy', { values: [{ key: 'days', type: 'number', default: 30, ask: 'Days to keep', target: { setting: '/cleanupPeriodDays' }, min: 1, whole: true }] }));
  env.release('values', 'v0.2.0');
  const dir = env.cloneAt(env.git(['rev-parse', 'HEAD']));
  const list = ok(runCli(env, ['values', '--repo', dir]));
  const v = list.values.find((x) => x.key === 'days');
  assert.ok(v);
  assert.deepEqual(v.parts, ['tidy']);
  assert.equal(v.current, null);
  const set = ok(runCli(env, ['values', 'set', 'days=45', '--repo', dir]));
  assert.equal(set.set.days, 45);
  assert.equal(env.stateOf().values.days, 45);
  assert.equal(ok(runCli(env, ['values', '--repo', dir])).values.find((x) => x.key === 'days').current, 45);
  const bad = runCli(env, ['values', 'set', 'days=0', '--repo', dir]);
  assert.equal(bad.status, 1);
  assert.equal(env.stateOf().values.days, 45);
});

test('rollback needs a mode and --plan shows the undo of the last run', () => {
  assert.equal(runCli(env, ['rollback']).status, 1);
  const j = ok(runCli(env, ['rollback', '--last', '--plan']));
  assert.equal(j.mode, 'plan');
  assert.ok(j.plan.files.length > 0);
  assert.ok(j.plan.files.every((f) => f.action));
});

test('rollback --last removes what bootstrap wrote and --redo brings it back', () => {
  const r = ok(runCli(env, ['rollback', '--last']));
  assert.equal(r.mode, 'applied');
  assert.equal(env.exists('claude-manners/sync/sync.mjs'), false);
  assert.equal(env.exists('skills/claude-manners-sync/SKILL.md'), false);
  const s = env.stateOf();
  assert.equal(s.runs.at(-1).kind, 'rollback');
  assert.equal(s.runs[0].status, 'rolled-back');
  const back = ok(runCli(env, ['rollback', '--redo', '--repo', clone]));
  assert.equal(back.mode, 'applied');
  assert.equal(env.exists('claude-manners/sync/sync.mjs'), true);
  assert.equal(env.exists('skills/claude-manners-sync/SKILL.md'), true);
});

test('rollback --last asks before it throws away an edit of yours', () => {
  const f = path.join(env.cfg, 'claude-manners', 'sync', 'sync.mjs');
  fs.appendFileSync(f, '\n// my edit\n');
  const plan = ok(runCli(env, ['rollback', '--last', '--plan']));
  const hit = plan.plan.files.find((x) => x.dest === 'claude-manners/sync/sync.mjs');
  assert.ok(hit);
  const asked = runCli(env, ['rollback', '--last']);
  assert.equal(asked.status, 2);
  assert.equal(asked.json.status, 'needs-answer');
  assert.equal(asked.json.questions[0].kind, 'rollback-ask');
  assert.equal(fs.readFileSync(f, 'utf8').includes('my edit'), true);
  const done = ok(runCli(env, ['rollback', '--last', '--answers', 'claude-manners/sync/sync.mjs=keep']));
  assert.equal(done.mode, 'applied');
  assert.equal(fs.readFileSync(f, 'utf8').includes('my edit'), true);
});

test('a crashed run blocks the next command until it is handled', () => {
  const s = env.stateOf();
  s.runs.push({ id: '20990101-000000', kind: 'apply', at: new Date().toISOString(), from: null, to: null, status: 'started', backup: 'claude-manners/backups/2099-01-01/20990101-000000' });
  fs.writeFileSync(path.join(env.cfg, 'claude-manners', 'state', 'state.json'), JSON.stringify(s));
  const r = runCli(env, ['bootstrap', '--repo', clone]);
  assert.equal(r.status, 2);
  assert.equal(r.json.status, 'needs-answer');
  assert.match(JSON.stringify(r.json.questions), /crash/i);
});

test('state functions refuse a config dir outside the test root', () => {
  const other = fs.mkdtempSync(path.join(path.dirname(env.root), 'cs-out-'));
  try {
    const r = runCli(env, ['versions', '--repo', clone], { dir: other });
    assert.equal(r.status, 1);
    assert.match(r.json.error, /refusing/);
    assert.equal(fs.existsSync(path.join(other, 'claude-manners')), false);
  } finally {
    fs.rmSync(other, { recursive: true, force: true });
  }
});

test('no output contains an em or en dash', () => {
  const r = runCli(env, ['versions', '--repo', clone], { json: false });
  assert.equal(r.status, 0);
  assert.equal(dash(r.text), false);
  assert.equal(dash(runCli(env, ['steps']).text), false);
});
