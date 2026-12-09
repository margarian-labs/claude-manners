import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BACKUPS_DIR, ENTRY_POINT, GUEST, GUEST_DIRS, PARTS_FILE, STATE_DIR, STATE_FILE, backupsDir, destAllowed, entryPointFile, isEngineOwned, partsFile, stateFile, writePartsJson } from '../../sync/lib/layout.mjs';

let root;
let cfg;
const saved = { ...process.env };

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-layout-'));
  cfg = path.join(root, 'config');
  Object.assign(process.env, { CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: root });
});

after(() => {
  for (const k of ['CLAUDE_SETUP_TEST', 'CLAUDE_SETUP_TEST_ROOT']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  fs.rmSync(root, { recursive: true, force: true });
});

test('constants and absolute paths', () => {
  assert.equal(GUEST, 'claude-manners');
  assert.deepEqual(GUEST_DIRS, ['sync', 'hooks', 'tools', 'scripts', 'state', 'backups']);
  assert.equal(STATE_FILE, 'claude-manners/state/state.json');
  assert.equal(PARTS_FILE, 'claude-manners/state/parts.json');
  assert.equal(STATE_DIR, 'claude-manners/state');
  assert.equal(BACKUPS_DIR, 'claude-manners/backups');
  assert.equal(ENTRY_POINT, 'rules/claude-manners.md');
  assert.equal(stateFile(cfg), path.join(cfg, 'claude-manners', 'state', 'state.json'));
  assert.equal(partsFile(cfg), path.join(cfg, 'claude-manners', 'state', 'parts.json'));
  assert.equal(backupsDir(cfg), path.join(cfg, 'claude-manners', 'backups'));
  assert.equal(entryPointFile(cfg), path.join(cfg, 'rules', 'claude-manners.md'));
});

test('isEngineOwned: entry point, state and backups with everything below', () => {
  for (const d of ['rules/claude-manners.md', 'claude-manners/state', 'claude-manners/state/state.json', 'claude-manners/state/a/b', 'claude-manners/backups', 'claude-manners/backups/2026-01-01/x', 'claude-manners\\state\\parts.json', 'claude-manners/./state/x']) assert.equal(isEngineOwned(d), true, d);
  for (const d of ['claude-manners/hooks/a.js', 'claude-manners/statex/a', 'claude-manners/sync/state/a', 'rules/other.md', 'skills/s1/SKILL.md', 'settings.json']) assert.equal(isEngineOwned(d), false, d);
});

test('destAllowed accepts guest, skills and agents paths', () => {
  for (const d of ['claude-manners/hooks/a.js', 'claude-manners/sync/x/y.mjs', 'claude-manners/scripts/s.mjs', 'claude-manners\\tools\\t.sh', 'skills/s1', 'skills/s1/SKILL.md', 'skills/s1/ref/a.md', 'agents/ag.md']) assert.equal(destAllowed(d), true, d);
});

test('destAllowed rejects everything else', () => {
  const bad = ['..', '../x', 'claude-manners/../settings.json', 'skills/../x', '/abs/x', 'C:/x', 'C:\\x', 'settings.json', '.claude.json', 'rules/a.md', 'rules/claude-manners.md', 'claude-manners', 'claude-manners/', 'claude-manners/state/state.json', 'claude-manners/state', 'claude-manners/backups/x', 'claude-manners/State/x', 'skills', 'skills/', 'agents', 'agents/sub/ag.md', 'hooks/a.js', 'tools/x', '', '{memory_dir}/x.md'];
  for (const d of bad) assert.equal(destAllowed(d), false, d);
});

test('writePartsJson writes sorted unique ids with a trailing newline and skips an identical rewrite', () => {
  const file = partsFile(cfg);
  assert.equal(writePartsJson(cfg, ['b', 'a', 'b', 'c']), file);
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(text, JSON.stringify({ parts: ['a', 'b', 'c'] }, null, 2) + '\n');
  assert.deepEqual(JSON.parse(text), { parts: ['a', 'b', 'c'] });
  assert.ok(text.endsWith('\n'));
  const before = fs.statSync(file).mtimeMs;
  writePartsJson(cfg, ['c', 'a', 'b']);
  assert.equal(fs.statSync(file).mtimeMs, before);
  writePartsJson(cfg, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { parts: [] });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['parts.json']);
});

test('writePartsJson refuses a config dir outside the test root', () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-out-'));
  try {
    assert.throws(() => writePartsJson(outside, ['a']), /refusing/);
    assert.deepEqual(fs.readdirSync(outside), []);
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});
