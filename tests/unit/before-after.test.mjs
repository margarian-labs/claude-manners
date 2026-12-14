import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';
import { buildTable, snapshot } from '../../sync/lib/before-after.mjs';

const EM = String.fromCharCode(0x2014);
const HEAD = '| Part | Before | After |\n|---|---|---|\n';
const FOOT_AFTER = "After is Claude Code's default unless a row names your own setting.";
const FOOT_BEFORE = "Before is Claude Code's default unless a row names your own setting; your own rules may already cover some of it.";
const FOOT_CHANGED = 'Before is the version you had and After the one you have now.';
const FULL = 'Everything is back to how it was before claude-manners.';
const LINE = { type: 'command', command: 'bash ~/.claude/claude-manners/tools/statusline.sh', padding: 0 };
const BEFORE = { core: 'Claude Code starts with no rules of yours.', 'skill-clarify': 'Claude Code guesses what you mean.', 'status-line': 'Claude Code shows no status line.' };
const PITCH = { core: 'Keeps your rules in place.', 'skill-clarify': 'Asks what you mean first.', 'status-line': 'Shows a status line.' };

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
const build = (parts, { extra = {} } = {}) => {
  const e = createEnv({ questions: true });
  fleet.push(e);
  e.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  for (const p of parts) e.putPart(p, extra);
  e.write('catalog/cards/before.json', JSON.stringify(BEFORE));
  e.write('catalog/cards/pitches.json', JSON.stringify(PITCH));
  const tag = `v2026.12.14.${++n}`;
  return { e, clone: e.cloneAt(e.release('fixture', tag)) };
};
const cfgOf = (f) => {
  const d = path.join(f.e.root, `cfg-${++n}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const cli = (f, dir, args) => runCli(f.e, [...args, '--repo', f.clone, '--no-fetch'], { dir });
const rowsOf = (table) => table.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Part |'));
const st = (ids, tag = 'v1.0.0', settings = {}) => ({ ids, tag, settings });
const pure = (snap, now, extra = {}) => buildTable({ snap, now, cat: new Map(), before: {}, after: {}, changes: {}, ...extra });

test('a first install lists one row per installed part with its before line and pitch', () => {
  const f = build([]);
  const dir = cfgOf(f);
  const j = ok(cli(f, dir, ['install', '--choice', 'core-only']));
  const installed = Object.values(f.e.stateOf(dir).parts).filter((p) => p.installed !== false);
  const table = j.before_after;
  assert.ok(table.startsWith(HEAD));
  assert.ok(table.endsWith(`\n\n${FOOT_BEFORE}`));
  assert.equal(rowsOf(table).length, installed.length);
  assert.ok(table.includes('| Part core | Claude Code starts with no rules of yours. | Keeps your rules in place. |'));
});

test('an accepted statusLine setting is named in the Before cell of its row', () => {
  const f = build([entryV2('status-line', {
    files: [{ src: 'payload/tools/statusline.sh', dest: 'claude-manners/tools/statusline.sh', mode: 'managed' }],
    settings: ['payload/settings/fragments/status-line.json'],
  })], { extra: { 'payload/tools/statusline.sh': '#!/bin/sh\necho line\n', 'payload/settings/fragments/status-line.json': JSON.stringify({ statusLine: LINE }) } });
  const dir = cfgOf(f);
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ statusLine: { type: 'command', command: 'my-line', padding: 0 } }, null, 2));
  const j = ok(cli(f, dir, ['install', '--choice', 'pick', '--parts', 'status-line', '--accept-settings', '/statusLine']));
  const row = rowsOf(j.before_after).find((l) => l.startsWith('| Part status-line |'));
  assert.match(row, /^\| Part status-line \| Your setting statusLine: `my-line` \| /);
  assert.equal(row, '| Part status-line | Your setting statusLine: `my-line` | Shows a status line. |');
});

test('update adds one row, uninstall of one part gives a reversed row, full uninstall gives the fixed line', () => {
  const f = build([entryV2('skill-clarify', { files: [{ src: 'payload/skills/clarify', dest: 'skills/clarify', mode: 'managed' }] })], { extra: { 'payload/skills/clarify/SKILL.md': '# Clarify\n' } });
  const dir = cfgOf(f);
  ok(cli(f, dir, ['install', '--choice', 'core-only']));
  const up = ok(cli(f, dir, ['update', '--parts', 'skill-clarify']));
  assert.deepEqual(rowsOf(up.before_after), ['| Part skill-clarify | Claude Code guesses what you mean. | Asks what you mean first. |']);
  assert.ok(up.before_after.endsWith(`\n\n${FOOT_BEFORE}`));
  const part = ok(cli(f, dir, ['uninstall', '--parts', 'skill-clarify']));
  assert.deepEqual(rowsOf(part.before_after), ['| Part skill-clarify | Asks what you mean first. | Claude Code guesses what you mean. |']);
  assert.ok(part.before_after.endsWith(`\n\n${FOOT_AFTER}`));
  const all = ok(cli(f, dir, ['uninstall']));
  assert.equal(all.before_after, FULL);
});

test('a plan result has no before_after', () => {
  const f = build([]);
  const j = ok(cli(f, cfgOf(f), ['install', '--choice', 'core-only', '--plan']));
  assert.equal(Object.hasOwn(j, 'before_after'), false);
});

test('a snapshot keeps the installed ids, the tag and a copy of the settings', () => {
  const state = { parts: { a: {}, b: { installed: false }, c: { installed: true } }, repo: { tag: 'v1.0.0' }, settings: { '/x': { part: 'a', prev: 1 } } };
  const s = snapshot(state);
  assert.deepEqual(s.ids, ['a', 'c']);
  assert.equal(s.tag, 'v1.0.0');
  assert.deepEqual(s.settings, state.settings);
  assert.notEqual(s.settings, state.settings);
});

test('a changed part shows its oldest before and its newest after across the tags passed', () => {
  const changes = {
    'v1.1.0': { x: { before: 'First before', after: 'Mid after' } },
    'v1.2.0': { x: { before: 'Mid before', after: 'Last after' } },
    'v1.3.0': { x: { before: 'Later before', after: 'Later after' } },
  };
  const t = pure(st(['x'], 'v1.0.0'), st(['x'], 'v1.2.0'), { changes });
  assert.equal(t, `${HEAD}| x | First before | Last after |\n\n${FOOT_CHANGED}`);
});

test('a change marked no visible change gives no row, and no tag move gives no table', () => {
  const changes = { 'v1.1.0': { x: 'no visible change' } };
  assert.equal(pure(st(['x'], 'v1.0.0'), st(['x'], 'v1.1.0'), { changes }), null);
  assert.equal(pure(st(['x'], 'v1.0.0'), st(['x'], 'v1.0.0'), { changes: { 'v1.1.0': { x: { before: 'a', after: 'b' } } } }), null);
});

test('a backward move (rollback) reverses the row: newest after, then oldest before', () => {
  const changes = {
    'v1.1.0': { x: { before: 'First before', after: 'Mid after' } },
    'v1.2.0': { x: { before: 'Mid before', after: 'Last after' } },
  };
  const t = pure(st(['x'], 'v1.2.0'), st(['x'], 'v1.0.0'), { changes });
  assert.equal(t, `${HEAD}| x | Last after | First before |\n\n${FOOT_CHANGED}`);
});

test('cells are cleaned: pipes escaped, em dash to hyphen, newlines joined, cut to 70 with dots', () => {
  const after = { x: `pipe a|b${EM}dash\nnext line ${'y'.repeat(80)}` };
  const t = pure(st(['x', 'core']), st(['core']), { after, before: { x: 'Old' } });
  assert.equal(t, `${HEAD}| x | pipe a\\|b-dash next line ${'y'.repeat(43)}... | Old |\n\n${FOOT_AFTER}`);
  assert.ok(!t.includes(EM));
});

test('a mixed table names each kind in its footer, and an own Windows path keeps its backslashes inside code quotes', () => {
  const settings = { k: { part: 'y', pointer: '/statusLine/command', value: 'ours', prev: 'C:\\Users\\me\\.claude\\line.ps1', run: 1 } };
  const changes = { 'v1.0.1': { x: { before: 'Old', after: 'New' } } };
  const t = pure(st(['x', 'y'], 'v1.0.0', settings), st(['x'], 'v1.0.1'), { changes, after: { y: 'Y on' }, before: { y: 'Y off' } });
  assert.match(t, /\| y \| Y on \| Your setting statusLine: `C:\\Users\\me\\\.claude\\line\.ps1` \|/);
  assert.ok(t.endsWith("For a removed part, After is Claude Code's default unless the row names your own setting. For a changed part, Before is the version you had and After the one you have now."));
  const long = { k: { part: 'y', pointer: '/statusLine/command', value: 'ours', prev: 'z'.repeat(200), run: 1 } };
  const row = pure(st(['x', 'y'], 'v1.0.0', long), st(['x'], 'v1.0.0')).split('\n')[2];
  assert.match(row, /Your setting statusLine: `z+\.\.\.` \|$/);
  assert.ok(row.split(' | ')[2].length <= 72);
});
