import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const TOP = '/autoCompactWindow';
const MODEL = 'model-big';
const win = (model) => `/modelSettings/${model}/autoCompactWindow`;
const BIG = { autoCompactWindow: 900000, modelSettings: { [MODEL]: { autoCompactWindow: 1000000, other: 1 }, small: { autoCompactWindow: 'auto' } } };
const PAIRS = [{ pointer: TOP, value: 900000 }, { pointer: win(MODEL), value: 1000000 }];
const OLD_VALUES = [{ key: 'AUTO_COMPACT_WINDOW', type: 'number', default: 400000, ask: 'At how many tokens should compaction start?', target: { setting: TOP }, min: 100000, whole: true }];
const CORE_FILES = { 'payload/core/core.md': 'Core rule line.\n' };

const fleet = [];
let n = 0;

after(() => {
  for (const e of fleet) e.cleanup();
});

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const build = (compactExtra) => {
  const e = createEnv({ questions: true });
  fleet.push(e);
  e.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), CORE_FILES);
  e.putPart(entryV2('compact-window', compactExtra));
  const head = e.release('fixture', 'v2026.12.13.1');
  return { e, clone: e.cloneAt(head) };
};
const fresh = (f) => {
  const d = path.join(f.e.root, `cfg-${++n}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const cli = (f, dir, args) => runCli(f.e, [...args, '--repo', f.clone, '--no-fetch'], { dir });
const plain = (f, dir, args) => runCli(f.e, [...args, '--repo', f.clone, '--no-fetch'], { dir, json: false }).text;
const seed = (dir, obj) => fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(obj, null, 2) + '\n');
const settings = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
const stateOf = (f, dir) => f.e.stateOf(dir);
const INSTALL = ['install', '--choice', 'core-recommended'];

const F = build({});

test('the plan shows compact_check only when a saved window is above 400000, and writes nothing', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  const j = ok(cli(F, dir, [...INSTALL, '--plan']));
  assert.deepEqual(j.compact_check.large, PAIRS);
  assert.ok(Array.isArray(j.compact_check.reported));
  assert.deepEqual(settings(dir), BIG);
  const calm = fresh(F);
  seed(calm, { autoCompactWindow: 'auto', modelSettings: { m: { autoCompactWindow: 350000 } } });
  assert.equal('compact_check' in ok(cli(F, calm, [...INSTALL, '--plan'])), false);
  const none = fresh(F);
  assert.equal('compact_check' in ok(cli(F, none, [...INSTALL, '--plan'])), false);
  const only = fresh(F);
  seed(only, BIG);
  assert.deepEqual(ok(cli(F, only, ['install', '--choice', 'core-only', '--plan'])).compact_check.large, PAIRS);
});

test('the check runs on a core-only install and needs no part: core-only asks, then writes', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  const r = cli(F, dir, ['install', '--choice', 'core-only']);
  assert.equal(r.status, 2, r.text);
  assert.deepEqual(r.json.questions.find((x) => x.kind === 'compact').large, PAIRS);
  const j = ok(cli(F, dir, ['install', '--choice', 'core-only', '--compact', 'auto']));
  assert.deepEqual(j.parts, ['core', 'sync-engine', 'compact-window']);
  assert.equal('autoCompactWindow' in settings(dir), false);
});

test('compact-window is core: it is always part of an install and sits in the core list of the catalog', () => {
  const dir = fresh(F);
  const cat = ok(cli(F, dir, ['catalog']));
  assert.deepEqual(cat.core, ['core', 'sync-engine', 'compact-window']);
  assert.equal(cat.questions.some((q) => q.parts.some((p) => p.id === 'compact-window')), false);
  assert.ok(cat.choices['core-only'].includes('compact-window'));
  const r = cli(F, dir, ['install', '--choice', 'core-recommended', '--without', 'compact-window']);
  assert.match(r.json.error, /compact-window cannot be left out/);
});

test('an old install without the part still gets the check on update, and the part is not added', () => {
  const dir = fresh(F);
  ok(cli(F, dir, INSTALL));
  ok(cli(F, dir, ['uninstall', '--parts', 'compact-window']));
  assert.equal(stateOf(F, dir).parts['compact-window']?.installed === true, false);
  seed(dir, BIG);
  const plan = ok(cli(F, dir, ['update', '--plan']));
  assert.deepEqual(plan.compact_check.large, PAIRS);
  assert.equal(plan.new_parts.some((p) => p.id === 'compact-window'), false);
  assert.equal(plan.not_added.some((p) => p.id === 'compact-window'), false);
  ok(cli(F, dir, ['update', '--compact', 'auto']));
  assert.equal('autoCompactWindow' in settings(dir), false);
  assert.equal(stateOf(F, dir).parts['compact-window']?.installed === true, false);
});

test('the compaction part card says a check only', () => {
  const dir = fresh(F);
  const j = ok(cli(F, dir, [...INSTALL, '--plan']));
  assert.ok(j.short_summary.some((l) => l.includes('a check only, nothing written unless you agree')));
});

test('an install without the flag stops with the compact question and writes nothing', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  const r = cli(F, dir, INSTALL);
  assert.equal(r.status, 2, r.text);
  const q = r.json.questions.find((x) => x.kind === 'compact');
  assert.deepEqual(q.large, PAIRS);
  assert.equal(q.flag, '--compact');
  assert.deepEqual(settings(dir), BIG);
});

test('--compact needs auto or keep', () => {
  const dir = fresh(F);
  assert.match(cli(F, dir, [...INSTALL, '--compact', 'maybe']).json.error, /--compact needs auto or keep/);
  const calm = fresh(F);
  seed(calm, { autoCompactWindow: 'auto' });
  ok(cli(F, calm, [...INSTALL, '--compact', 'auto']));
  assert.deepEqual(settings(calm), { autoCompactWindow: 'auto' });
});

test('--compact auto sets per-model windows to auto, deletes the top-level key and records both', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  const j = ok(cli(F, dir, [...INSTALL, '--compact', 'auto']));
  const s = settings(dir);
  assert.equal('autoCompactWindow' in s, false);
  assert.equal(s.modelSettings[MODEL].autoCompactWindow, 'auto');
  assert.equal(s.modelSettings[MODEL].other, 1);
  assert.equal(s.modelSettings.small.autoCompactWindow, 'auto');
  const rec = stateOf(F, dir).settings;
  assert.deepEqual(rec[TOP], { part: 'compact-window', pointer: TOP, value: { $absent: true }, prev: 900000, run: j.run });
  assert.equal(rec[win(MODEL)].part, 'compact-window');
  assert.equal(rec[win(MODEL)].value, 'auto');
  assert.equal(rec[win(MODEL)].prev, 1000000);
  assert.ok(j.result.settings_written.includes(TOP));
  assert.equal('compact_check' in ok(cli(F, dir, ['update', '--plan'])), false);
});

test('removing the part puts both old values back and the plan names it', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  ok(cli(F, dir, [...INSTALL, '--compact', 'auto']));
  const text = plain(F, dir, ['uninstall', '--parts', 'compact-window', '--plan']);
  assert.ok(text.includes('Compaction window: back to your earlier 900K'), text);
  assert.ok(text.includes('Compaction window: back to your earlier 1M'), text);
  ok(cli(F, dir, ['uninstall', '--parts', 'compact-window']));
  assert.deepEqual(settings(dir), BIG);
});

test('removing everything puts both old values back', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  ok(cli(F, dir, [...INSTALL, '--compact', 'auto']));
  ok(cli(F, dir, ['uninstall']));
  assert.deepEqual(settings(dir), BIG);
});

test('rollback of the install run puts both old values back', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  ok(cli(F, dir, [...INSTALL, '--compact', 'auto']));
  ok(cli(F, dir, ['rollback', '--last']));
  assert.deepEqual(settings(dir), BIG);
  assert.equal(stateOf(F, dir).settings[TOP], undefined);
});

test('--compact keep stores the pairs, asks no more, and asks again for a new or changed pair', () => {
  const dir = fresh(F);
  seed(dir, BIG);
  ok(cli(F, dir, [...INSTALL, '--compact', 'keep']));
  assert.deepEqual(settings(dir), BIG);
  assert.deepEqual(stateOf(F, dir).values['compact-window'], { KEPT: { [TOP]: 900000, [win(MODEL)]: 1000000 } });
  assert.equal('compact_check' in ok(cli(F, dir, ['update', '--plan'])), false);
  seed(dir, { ...BIG, autoCompactWindow: 950000 });
  assert.deepEqual(ok(cli(F, dir, ['update', '--plan'])).compact_check.large[0], { pointer: TOP, value: 950000 });
  seed(dir, { ...BIG, modelSettings: { ...BIG.modelSettings, another: { autoCompactWindow: 800000 } } });
  assert.equal(ok(cli(F, dir, ['update', '--plan'])).compact_check.large.length, 3);
});

test('update --compact auto applies even when nothing else changed', () => {
  const dir = fresh(F);
  ok(cli(F, dir, INSTALL));
  seed(dir, BIG);
  const plan = ok(cli(F, dir, ['update', '--plan', '--compact', 'auto']));
  assert.equal(plan.nothing_to_do, false);
  ok(cli(F, dir, ['update', '--compact', 'auto']));
  assert.equal('autoCompactWindow' in settings(dir), false);
  assert.equal(settings(dir).modelSettings[MODEL].autoCompactWindow, 'auto');
});

test('update --plan with a saved large window and nothing else to do is not nothing_to_do', () => {
  const dir = fresh(F);
  ok(cli(F, dir, INSTALL));
  seed(dir, { modelSettings: { [MODEL]: { autoCompactWindow: 1000000 } } });
  const plan = ok(cli(F, dir, ['update', '--plan']));
  assert.deepEqual(plan.compact_check.large, [{ pointer: win(MODEL), value: 1000000 }]);
  assert.notEqual(plan.nothing_to_do, true);
  const r = cli(F, dir, ['update']);
  assert.equal(r.status, 2, r.text);
  assert.equal(r.json.questions.some((x) => x.kind === 'compact'), true);
  ok(cli(F, dir, ['update', '--compact', 'keep']));
  assert.equal(cli(F, dir, ['update']).status, 0);
});

const legacy = (value, before) => {
  const e = createEnv({ questions: true });
  fleet.push(e);
  e.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), CORE_FILES);
  e.putPart(entryV2('compact-window', { values: OLD_VALUES }));
  const old = e.cloneAt(e.release('old', 'v2026.12.13.1'));
  const f = { e, clone: old };
  const dir = fresh(f);
  if (before !== undefined) seed(dir, { autoCompactWindow: before });
  ok(cli(f, dir, [...INSTALL, '--values', `AUTO_COMPACT_WINDOW=${value}`, ...(before === undefined ? [] : ['--accept-settings', TOP, '--compact', 'keep'])]));
  e.putPart(entryV2('compact-window'));
  e.cloneAt(e.release('new', 'v2026.12.13.2'));
  return { f, dir };
};

test('migration: an old fixed 400000 window goes back to Claude auto on update', () => {
  const { f, dir } = legacy(400000);
  assert.equal(settings(dir).autoCompactWindow, 400000);
  const plan = ok(cli(f, dir, ['update', '--plan']));
  assert.ok(plan.summary.includes("Compaction window: back to Claude Code's auto (400K today)."));
  assert.equal(plan.nothing_to_do, false);
  const j = ok(cli(f, dir, ['update']));
  assert.equal('autoCompactWindow' in settings(dir), false);
  assert.equal(stateOf(f, dir).settings[TOP], undefined);
  assert.ok(j.result.settings_reverted.includes(TOP));
});

test('migration: an old fixed 400000 over an earlier large window goes to Claude auto, and uninstall brings the earlier size back', () => {
  const { f, dir } = legacy(400000, 600000);
  assert.equal(settings(dir).autoCompactWindow, 400000);
  assert.equal(stateOf(f, dir).settings[TOP].prev, 600000);
  const plan = ok(cli(f, dir, ['update', '--plan']));
  assert.ok(plan.summary.includes("Compaction window: back to Claude Code's auto (400K today); removing claude-manners puts your earlier 600K back."), plan.summary.join('\n'));
  assert.equal('compact_check' in plan, false);
  ok(cli(f, dir, ['update']));
  assert.equal('autoCompactWindow' in settings(dir), false);
  assert.equal(stateOf(f, dir).settings[TOP].prev, 600000);
  assert.equal('compact_check' in ok(cli(f, dir, ['update', '--plan'])), false);
  ok(cli(f, dir, ['uninstall', '--parts', 'compact-window']));
  assert.equal(settings(dir).autoCompactWindow, 600000);
});

test('--only without compact-window leaves the legacy revert and the compact choice alone', () => {
  const { f, dir } = legacy(400000);
  const plan = ok(cli(f, dir, ['update', '--plan', '--only', 'core']));
  assert.equal(plan.summary.some((l) => l.includes('Compaction window')), false);
  ok(cli(f, dir, ['update', '--only', 'core']));
  assert.equal(settings(dir).autoCompactWindow, 400000);
  const big = legacy(600000);
  const p2 = ok(cli(big.f, big.dir, ['update', '--plan', '--only', 'core']));
  assert.equal('compact_check' in p2, false);
  ok(cli(big.f, big.dir, ['update', '--only', 'core', '--compact', 'auto']));
  assert.equal(settings(big.dir).autoCompactWindow, 600000);
});

test('--compact auto over an old record of the part restores the value the file held before the edit', () => {
  const { f, dir } = legacy(600000);
  assert.equal(stateOf(f, dir).settings[TOP].value, 600000);
  ok(cli(f, dir, ['update', '--compact', 'auto']));
  assert.equal('autoCompactWindow' in settings(dir), false);
  assert.equal(stateOf(f, dir).settings[TOP].prev, 600000);
  ok(cli(f, dir, ['uninstall', '--parts', 'compact-window']));
  assert.equal(settings(dir).autoCompactWindow, 600000);
});

test('migration: a window the person chose below 400000 stays', () => {
  const { f, dir } = legacy(200000);
  const plan = ok(cli(f, dir, ['update', '--plan']));
  assert.equal(plan.summary.some((l) => l.includes('back to Claude Code')), false);
  assert.equal('compact_check' in plan, false);
  ok(cli(f, dir, ['update']));
  assert.equal(settings(dir).autoCompactWindow, 200000);
  assert.equal(stateOf(f, dir).settings[TOP].value, 200000);
});

test('migration: a window above 400000 stays and shows up as large', () => {
  const { f, dir } = legacy(600000);
  const plan = ok(cli(f, dir, ['update', '--plan']));
  assert.equal(plan.summary.some((l) => l.includes('back to Claude Code')), false);
  assert.deepEqual(plan.compact_check.large, [{ pointer: TOP, value: 600000 }]);
  assert.equal(cli(f, dir, ['update']).status, 2);
  assert.equal(settings(dir).autoCompactWindow, 600000);
  ok(cli(f, dir, ['update', '--compact', 'auto']));
  assert.equal('autoCompactWindow' in settings(dir), false);
});

test('the five newly recommended parts come back as now_recommended for a state that saw the old list', () => {
  const ids = ['away-mode', 'tidy', 'style-short', 'habit-plan-mode', 'inbound-sessions'];
  const e = createEnv({ questions: true });
  fleet.push(e);
  e.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), CORE_FILES);
  e.putPart(entryV2('compact-window'));
  for (const id of ids) e.putPart(entryV2(id));
  const f = { e, clone: e.cloneAt(e.release('old', 'v2026.12.13.1')) };
  const dir = fresh(f);
  ok(cli(f, dir, INSTALL));
  assert.deepEqual(stateOf(f, dir).seen_recommended, []);
  for (const id of ids) e.putPart(entryV2(id, { level: 'recommended' }));
  e.cloneAt(e.release('new', 'v2026.12.13.2'));
  const plan = ok(cli(f, dir, ['update', '--plan']));
  assert.deepEqual(plan.new_parts.filter((p) => p.now_recommended).map((p) => p.id).sort(), [...ids].sort());
  assert.ok(plan.summary.includes('Now recommended and not installed (pass --parts <id> to add):'));
});
