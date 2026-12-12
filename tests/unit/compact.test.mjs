import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AUTO_TOKENS, compactCheck, compactRestoreLine, legacyWindow, managedFile, parseWindow, sizeText, windowsIn } from '../../sync/lib/compact.mjs';

const roots = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-compact-'));
  roots.push(d);
  return d;
};
const put = (dir, rel, obj) => {
  const p = path.join(dir, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof obj === 'string' ? obj : JSON.stringify(obj));
};
const quiet = (dir) => ({ env: {}, cwd: dir, managedPath: path.join(dir, 'managed.json') });
const win = (model) => `/modelSettings/${model}/autoCompactWindow`;
const TOP = '/autoCompactWindow';
const WINDOW_ENV = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW';

after(() => {
  for (const d of roots) fs.rmSync(d, { recursive: true, force: true });
});

test('Claude default is 400000 tokens', () => {
  assert.equal(AUTO_TOKENS, 400000);
});

test('parseWindow reads 1M, 1000k and bare numbers, and rejects the rest', () => {
  assert.equal(parseWindow('1M'), 1000000);
  assert.equal(parseWindow('1m'), 1000000);
  assert.equal(parseWindow('1000k'), 1000000);
  assert.equal(parseWindow(' 1.5M '), 1500000);
  assert.equal(parseWindow('1000'), 1000);
  assert.equal(parseWindow(600000), 600000);
  for (const bad of ['auto', '', '1G', 'M', '-5', '1 000', undefined, null, {}]) assert.equal(parseWindow(bad), null, String(bad));
});

test('windowsIn lists only numbers above 400000 and never throws on odd values', () => {
  const doc = { autoCompactWindow: 900000, modelSettings: { 'a/b': { autoCompactWindow: 1000000 }, m2: { autoCompactWindow: 'auto' }, m3: { autoCompactWindow: 350000 }, m4: { autoCompactWindow: '1M' }, m5: { autoCompactWindow: 400000 }, m6: { autoCompactWindow: true }, m7: 'x', m8: null, m9: { autoCompactWindow: 400001 } } };
  assert.deepEqual(windowsIn(doc), [
    { pointer: TOP, value: 900000 },
    { pointer: win('a~1b'), value: 1000000 },
    { pointer: win('m9'), value: 400001 },
  ]);
  for (const odd of [null, [], 'x', 5, { autoCompactWindow: 'auto' }, { autoCompactWindow: '1M' }, { modelSettings: 'x' }, { modelSettings: [] }]) assert.doesNotThrow(() => windowsIn(odd));
  assert.deepEqual(windowsIn({ autoCompactWindow: 'auto' }), []);
  assert.deepEqual(windowsIn({ autoCompactWindow: '1M' }), []);
});

test('compactCheck survives a missing or broken settings.json and skips auto', () => {
  const cfg = tmp();
  const q = quiet(tmp());
  assert.deepEqual(compactCheck(cfg, { values: {} }, q), { large: [], reported: [], answered: false });
  put(cfg, 'settings.json', '{ not json');
  assert.deepEqual(compactCheck(cfg, { values: {} }, q).large, []);
  put(cfg, 'settings.json', { autoCompactWindow: 900000, modelSettings: { m1: { autoCompactWindow: 'auto' } } });
  const c = compactCheck(cfg, { values: {} }, q);
  assert.deepEqual(c.large, [{ pointer: TOP, value: 900000 }]);
  assert.equal(c.answered, false);
});

test('the environment variable is reported from the process env and from the settings env, never edited', () => {
  const cfg = tmp();
  const q = quiet(tmp());
  put(cfg, 'settings.json', { env: { [WINDOW_ENV]: '800k' } });
  const before = fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8');
  const c = compactCheck(cfg, { values: {} }, { ...q, env: { [WINDOW_ENV]: '1M' } });
  assert.deepEqual(c.reported.map((r) => [r.value, r.tokens]), [['1M', 1000000], ['800k', 800000]]);
  assert.match(c.reported[0].source, /environment variable/);
  assert.match(c.reported[1].source, /settings\.json/);
  for (const raw of ['1000', '400k', 'auto', '']) {
    const r = compactCheck(cfg, { values: {} }, { ...q, env: { [WINDOW_ENV]: raw } });
    assert.deepEqual(r.reported.map((x) => x.value), ['800k'], raw);
  }
  assert.equal(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8'), before);
});

test('project and managed settings are reported with their value and left alone', () => {
  const cfg = tmp();
  const dir = tmp();
  put(dir, '.claude/settings.json', { autoCompactWindow: 700000, modelSettings: { m: { autoCompactWindow: 'auto' } } });
  put(dir, 'managed.json', { env: { [WINDOW_ENV]: '2M' }, modelSettings: { m: { autoCompactWindow: 650000 } } });
  const before = fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8');
  const c = compactCheck(cfg, { values: {} }, { env: {}, cwd: dir, managedPath: path.join(dir, 'managed.json') });
  assert.deepEqual(c.large, []);
  assert.deepEqual(c.reported.map((r) => r.tokens), [700000, 650000, 2000000]);
  assert.match(c.reported[0].source, /project/);
  assert.match(c.reported[1].source, /managed/);
  assert.match(c.reported[2].source, /managed/);
  assert.equal(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'), before);
});

test('a project or managed file that is the user settings file is not reported twice', () => {
  const dir = tmp();
  const cfg = path.join(dir, '.claude');
  put(cfg, 'settings.json', { autoCompactWindow: 900000, env: { [WINDOW_ENV]: '2M' } });
  const c = compactCheck(cfg, { values: {} }, { env: {}, cwd: dir, managedPath: path.join(cfg, 'settings.json') });
  assert.deepEqual(c.large, [{ pointer: TOP, value: 900000 }]);
  assert.deepEqual(c.reported.map((r) => r.tokens), [2000000]);
  assert.match(c.reported[0].source, /env section/);
});

test('sizeText prints whole millions as M and the rest as K', () => {
  assert.equal(sizeText(1000000), '1M');
  assert.equal(sizeText(2000000), '2M');
  assert.equal(sizeText(600000), '600K');
  assert.equal(sizeText(400000), '400K');
  assert.equal(sizeText(1500000), '1500K');
});

test('answered is true only when every large pair was kept with the same value', () => {
  const cfg = tmp();
  const q = quiet(tmp());
  put(cfg, 'settings.json', { autoCompactWindow: 900000, modelSettings: { m1: { autoCompactWindow: 1000000 } } });
  const kept = (o) => ({ values: { 'compact-window': { KEPT: o } } });
  const both = { [TOP]: 900000, [win('m1')]: 1000000 };
  assert.equal(compactCheck(cfg, kept(both), q).answered, true);
  assert.equal(compactCheck(cfg, kept({ [TOP]: 900000 }), q).answered, false);
  assert.equal(compactCheck(cfg, kept({ ...both, [TOP]: 950000 }), q).answered, false);
  assert.equal(compactCheck(cfg, { values: {} }, q).answered, false);
  assert.equal(compactCheck(cfg, { values: { 'compact-window': 'x' } }, q).answered, false);
  assert.equal(compactCheck(cfg, {}, q).answered, false);
});

test('managedFile gives the documented path per platform', () => {
  assert.equal(managedFile('win32'), 'C:/Program Files/ClaudeCode/managed-settings.json');
  assert.equal(managedFile('darwin'), '/Library/Application Support/' + 'ClaudeCode/managed-settings.json');
  assert.equal(managedFile('linux'), '/etc/claude-code/managed-settings.json');
});

test('legacyWindow matches only an exact 400000 owned by compact-window and still in the file', () => {
  const cfg = tmp();
  const rec = (value, part = 'compact-window') => ({ settings: { [TOP]: { part, pointer: TOP, value, prev: { $absent: true }, run: 'r1' } } });
  put(cfg, 'settings.json', { autoCompactWindow: 400000 });
  assert.equal(legacyWindow({ cfg, state: rec(400000) })?.value, 400000);
  assert.equal(legacyWindow({ cfg, state: rec(400000, 'other') }), null);
  assert.equal(legacyWindow({ cfg, state: rec(200000) }), null);
  assert.equal(legacyWindow({ cfg, state: { settings: {} } }), null);
  put(cfg, 'settings.json', { autoCompactWindow: 500000 });
  assert.equal(legacyWindow({ cfg, state: rec(400000) }), null);
  put(cfg, 'settings.json', { autoCompactWindow: 400000 });
  assert.equal(legacyWindow({ cfg, state: rec(500000) }), null);
});

test('compactRestoreLine names the earlier value, or Claude auto when there was none', () => {
  assert.equal(compactRestoreLine({ pointer: TOP, prev: 900000 }), 'Compaction window: back to your earlier 900K (setting /autoCompactWindow)');
  assert.equal(compactRestoreLine({ pointer: TOP, prev: { $absent: true } }), "Compaction window: back to Claude Code's auto (setting /autoCompactWindow)");
});
