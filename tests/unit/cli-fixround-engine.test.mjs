import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const VBC = 'skills/verification-before-completion';
const ENGINE_SKILL = 'skills/claude-manners-sync';
const AWAY = 'skills/away-mode/SKILL.md';
const FRAG = 'payload/settings/fragments/fix-key.json';

let env;
let clone;
let c1;
let c2;
let c3;
let n = 0;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const fresh = () => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  env.cloneAt(c1);
  return dir;
};
const settings = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
const frag = (value) => JSON.stringify({ cleanupPeriodDays: value });

before(() => {
  env = createEnv();
  env.putPart(entryV2('core', {
    always_on: 'payload/core/core.md',
    files: [
      { src: 'payload/skills/verification-before-completion', dest: VBC, mode: 'managed' },
      { src: 'payload/tools/core.sh', dest: 'claude-manners/tools/core.sh', mode: 'managed' },
    ],
  }), {
    'payload/core/core.md': 'Core rule line.\n',
    'payload/skills/verification-before-completion/SKILL.md': '# Ours\n',
    'payload/skills/verification-before-completion/ref.md': 'ours ref\n',
    'payload/tools/core.sh': 'echo core\n',
  });
  env.putPart(entryV2('update-check', { default_ticked: true, settings: [FRAG] }), { [FRAG]: frag('one') });
  const on = (id) => ({ always_on: `payload/always-on/${id}.md` });
  env.putPart(entryV2('away-mode', { ...on('away-mode'), files: [{ src: 'payload/skills/away-mode', dest: 'skills/away-mode', mode: 'managed' }] }), {
    'payload/always-on/away-mode.md': 'Away rule.\n',
    'payload/skills/away-mode/SKILL.md': 'Away base.\n<!-- if part:bypass-mode -->\nBypass-only text.\n<!-- endif -->\n<!-- if part:status-line -->\nStatus-line-only text.\n<!-- endif -->\nAway end.\n',
  });
  env.putPart(entryV2('bypass-mode', on('bypass-mode')), { 'payload/always-on/bypass-mode.md': 'Bypass rule.\n' });
  env.putPart(entryV2('status-line', on('status-line')), { 'payload/always-on/status-line.md': 'Status rule.\n' });
  c1 = env.release('base', 'v2026.12.09.1');
  env.write(FRAG, frag('two'));
  c2 = env.release('key two', 'v2026.12.09.2');
  env.write(FRAG, frag('three'));
  c3 = env.release('key three', 'v2026.12.09.3');
  clone = env.user;
  env.cloneAt(c1);
});

after(() => env.cleanup());

test('core and the engine skip a user skill of the same name and install the rest', () => {
  const dir = fresh();
  fs.mkdirSync(path.join(dir, VBC), { recursive: true });
  fs.mkdirSync(path.join(dir, ENGINE_SKILL), { recursive: true });
  const mine = 'my own skill\r\nno final newline';
  fs.writeFileSync(path.join(dir, VBC, 'SKILL.md'), mine);
  fs.writeFileSync(path.join(dir, ENGINE_SKILL, 'SKILL.md'), 'my sync skill\n');
  const j = ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.equal(j.mode, 'applied');
  assert.equal(fs.readFileSync(path.join(dir, VBC, 'SKILL.md'), 'utf8'), mine);
  assert.ok(!fs.existsSync(path.join(dir, VBC, 'ref.md')));
  assert.equal(fs.readFileSync(path.join(dir, ENGINE_SKILL, 'SKILL.md'), 'utf8'), 'my sync skill\n');
  const st = env.stateOf(dir);
  assert.deepEqual(Object.keys(st.files).filter((k) => k.startsWith(VBC) || k.startsWith(ENGINE_SKILL)), []);
  assert.equal(fs.readFileSync(path.join(dir, 'claude-manners/tools/core.sh'), 'utf8'), 'echo core\n');
  assert.ok(st.files['claude-manners/tools/core.sh']);
  assert.ok(Object.keys(st.files).some((k) => k.startsWith('claude-manners/sync/')));
  assert.equal(st.parts.core.installed, true);
  ok(cli(dir, ['update']));
  assert.equal(fs.readFileSync(path.join(dir, VBC, 'SKILL.md'), 'utf8'), mine);
  assert.deepEqual(Object.keys(env.stateOf(dir).files).filter((k) => k.startsWith(VBC) || k.startsWith(ENGINE_SKILL)), []);
});

test('a skill the setup installed itself stays tracked and is not skipped on the next run', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const st = env.stateOf(dir);
  assert.ok(st.files[`${VBC}/SKILL.md`]);
  assert.ok(st.files[`${ENGINE_SKILL}/SKILL.md`]);
  env.cloneAt(c2);
  ok(cli(dir, ['update']));
  const after = env.stateOf(dir);
  assert.ok(after.files[`${VBC}/SKILL.md`]);
  assert.ok(after.files[`${ENGINE_SKILL}/SKILL.md`]);
  assert.equal(fs.readFileSync(path.join(dir, VBC, 'SKILL.md'), 'utf8'), '# Ours\n');
});

test('bootstrap leaves the engine skill tracked so a later install keeps it', () => {
  const dir = fresh();
  ok(runCli(env, ['bootstrap', '--repo', clone], { dir }));
  assert.ok(env.stateOf(dir).files[`${ENGINE_SKILL}/SKILL.md`]);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.ok(env.stateOf(dir).files[`${ENGINE_SKILL}/SKILL.md`]);
  assert.ok(fs.existsSync(path.join(dir, ENGINE_SKILL, 'SKILL.md')));
});

test('F1: update writes a changed value the setup wrote earlier, as an update and not a conflict', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  assert.equal(settings(dir).cleanupPeriodDays, 'one');
  env.cloneAt(c2);
  const plan = ok(cli(dir, ['update', '--plan']));
  const s = plan.settings.find((x) => x.pointer === '/cleanupPeriodDays');
  assert.equal(s.op, 'update');
  assert.equal(s.conflict, false);
  assert.equal(s.value, 'two');
  assert.equal(s.prev, 'one');
  assert.equal(settings(dir).cleanupPeriodDays, 'one');
  ok(cli(dir, ['update']));
  assert.equal(settings(dir).cleanupPeriodDays, 'two');
  assert.equal(env.stateOf(dir).settings['/cleanupPeriodDays'].value, 'two');
});

test('F1: a value the person changed by hand stays untouched and is shown as a conflict', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  fs.writeFileSync(path.join(dir, 'settings.json'), `${JSON.stringify({ cleanupPeriodDays: 'mine' }, null, 2)}\n`);
  env.cloneAt(c3);
  const plan = ok(cli(dir, ['update', '--plan']));
  const s = plan.settings.find((x) => x.pointer === '/cleanupPeriodDays');
  assert.equal(s.op, 'conflict');
  assert.equal(s.conflict, true);
  ok(cli(dir, ['update']));
  assert.equal(settings(dir).cleanupPeriodDays, 'mine');
});

test('state.dirs lists a folder the install created and never the config root', () => {
  const dir = fresh();
  fs.mkdirSync(path.join(dir, 'skills'));
  ok(cli(dir, ['install', '--choice', 'core-only']));
  const dirs = env.stateOf(dir).dirs;
  assert.ok(Array.isArray(dirs));
  assert.ok(dirs.includes('rules'));
  assert.ok(dirs.includes('claude-manners/tools'));
  assert.ok(dirs.includes(VBC));
  assert.ok(!dirs.includes('skills'));
  assert.ok(dirs.every((d) => d && d !== '.' && !d.includes('\\') && !d.startsWith('/') && !d.includes('..')));
  assert.equal(dirs.length, new Set(dirs).size);
});

test('R3: uninstall --parts re-renders every remaining file with conditions, and rollback --last undoes it', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'away-mode,bypass-mode,status-line']));
  const full = fs.readFileSync(path.join(dir, AWAY), 'utf8');
  assert.match(full, /Bypass-only text\./);
  assert.match(full, /Status-line-only text\./);
  const j = ok(cli(dir, ['uninstall', '--parts', 'bypass-mode,status-line']));
  assert.equal(j.partial, true);
  const text = fs.readFileSync(path.join(dir, AWAY), 'utf8');
  assert.doesNotMatch(text, /Bypass-only text\./);
  assert.doesNotMatch(text, /Status-line-only text\./);
  assert.equal(text, 'Away base.\nAway end.\n');
  const st = env.stateOf(dir);
  assert.deepEqual(Object.keys(st.parts).sort(), ['away-mode', 'compact-window', 'core', 'sync-engine']);
  assert.ok(st.files[AWAY]);
  assert.equal(st.runs.at(-1).kind, 'remove');
  ok(cli(dir, ['rollback', '--last']));
  assert.equal(fs.readFileSync(path.join(dir, AWAY), 'utf8'), full);
});

test('R3: a skill file the person edited is asked about, not overwritten', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'away-mode,bypass-mode']));
  fs.appendFileSync(path.join(dir, AWAY), 'my own line\n');
  const q = cli(dir, ['uninstall', '--parts', 'bypass-mode']);
  assert.equal(q.status, 2, `${q.text}\n${q.stderr}`);
  assert.ok(q.json.questions.some((x) => x.kind === 'local-edit' && x.dest === AWAY));
  ok(cli(dir, ['uninstall', '--parts', 'bypass-mode', '--keep', AWAY]));
  assert.match(fs.readFileSync(path.join(dir, AWAY), 'utf8'), /my own line/);
});

test('R20: full uninstall removes a rules folder the setup created and keeps one that was there before', () => {
  const made = fresh();
  ok(cli(made, ['install', '--choice', 'core-only']));
  assert.ok(fs.existsSync(path.join(made, 'rules')));
  ok(cli(made, ['uninstall']));
  assert.ok(!fs.existsSync(path.join(made, 'rules')));
  assert.deepEqual(fs.readdirSync(path.join(made, 'claude-manners')), ['backups']);
  const kept = fresh();
  fs.mkdirSync(path.join(kept, 'rules'));
  ok(cli(kept, ['install', '--choice', 'core-only']));
  ok(cli(kept, ['uninstall']));
  assert.ok(fs.statSync(path.join(kept, 'rules')).isDirectory());
  assert.deepEqual(fs.readdirSync(path.join(kept, 'rules')), []);
});

test('R11: uninstall reports a setting the person changed and writes nothing outside the test root', () => {
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  fs.writeFileSync(path.join(dir, 'settings.json'), `${JSON.stringify({ cleanupPeriodDays: 'mine' }, null, 2)}\n`);
  const tmpNow = () => fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith('cm-uninstall-')).sort();
  const tmpBefore = tmpNow();
  const plan = ok(cli(dir, ['uninstall', '--plan']));
  const s = plan.settings.find((x) => x.pointer === '/cleanupPeriodDays');
  assert.equal(s.action, 'conflict');
  assert.ok(plan.questions.some((x) => x.kind === 'settings-conflict' && x.pointer === '/cleanupPeriodDays'));
  const q = cli(dir, ['uninstall']);
  assert.equal(q.status, 2, `${q.text}\n${q.stderr}`);
  const j = ok(cli(dir, ['uninstall', '--keep', '/cleanupPeriodDays']));
  assert.deepEqual(j.settings_conflicts, ['/cleanupPeriodDays']);
  assert.equal(settings(dir).cleanupPeriodDays, 'mine');
  assert.deepEqual(tmpNow(), tmpBefore);
});
