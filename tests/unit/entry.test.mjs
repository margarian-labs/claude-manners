import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as merge from '../../sync/lib/settings-merge.mjs';
import { ENTRY_MARK, entryDest, entryStatus, renderEntry } from '../../sync/lib/entry.mjs';
import { hashBuffer } from '../../sync/lib/fsx.mjs';
import { applyPlan, planPart } from '../../sync/lib/install.mjs';
import { ENTRY_POINT } from '../../sync/lib/layout.mjs';
import { emptyState, newRun, runDirOf, save } from '../../sync/lib/state.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

const TEXTS = {
  'payload/core/core.md': 'Core rule one.\n\n',
  'payload/always-on/skill-clarify.md': 'Clarify first.\n<!-- if part:orchestration -->\nAlso hand work to workers.\n<!-- endif -->\n<!-- if !part:orchestration -->\nDo the work yourself.\n<!-- endif -->\n',
  'payload/always-on/orchestration.md': 'Orchestrate for {{WHO}}.\r\n',
  'payload/always-on/style-short.md': 'Keep answers short.\n',
};
const cat = new Map([
  ['core', entryV2('core', { always_on: 'payload/core/core.md', use_when: 'Never listed.' })],
  ['sync-engine', entryV2('sync-engine')],
  ['skill-clarify', entryV2('skill-clarify', { title: 'Clarify', use_when: 'The request is vague.', always_on: 'payload/always-on/skill-clarify.md' })],
  ['orchestration', entryV2('orchestration', { title: 'Orchestration', use_when: 'The task splits into parts.', always_on: 'payload/always-on/orchestration.md' })],
  ['style-short', entryV2('style-short', { title: 'Short answers', use_when: 'The person wants brief replies.', always_on: 'payload/always-on/style-short.md' })],
  ['handoff', entryV2('handoff', { title: 'Handoff', use_when: 'A session ends and work continues.' })],
  ['update-check', entryV2('update-check', { title: 'Update check', use_when: null })],
]);
const EXPLAINER = [
  'The index below lists every part of my setup, installed or not. For an installed part the line says when to use it.',
  'When my task clearly matches a part marked not installed, mention it once, in one line with what it gives me, and say I can add it with `sync my setup, add <part>`. Never mention a part marked never suggest.',
  'Once per task at most; if I say no, do not bring it up again in that task.',
  'Never install anything without my yes.',
];
const values = { WHO: 'Alex' };
const readText = (e) => TEXTS[e.always_on] ?? null;
const render = (ids, extra = {}) => renderEntry({ cat, chosen: new Set(ids), values, readText, ...extra });

test('renderEntry: mark first, header, core text, other parts in part id order, then the index', () => {
  const text = render(['core', 'sync-engine', 'style-short', 'skill-clarify', 'orchestration']);
  const lines = text.split('\n');
  assert.equal(lines[0], ENTRY_MARK);
  assert.equal(lines[1], '');
  assert.match(lines[2], /claude-manners/);
  assert.match(lines[2], /"remove claude-manners"/);
  assert.match(lines[2], /"sync my setup"/);
  const at = (s) => text.indexOf(s);
  assert.ok(at('Core rule one.') > at(lines[2]));
  assert.ok(at('Clarify first.') > at('Core rule one.'));
  assert.ok(at('Orchestrate for Alex.') > at('Clarify first.'));
  assert.ok(at('Keep answers short.') > at('Orchestrate for Alex.'));
  assert.ok(at('## Setup index') > at('Keep answers short.'));
  assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'));
  assert.equal(text.includes('\r'), false);
  assert.equal(text.includes('\n\n\n'), false);
});

test('renderEntry: conditions follow the chosen set and a part outside the set adds no text', () => {
  const both = render(['core', 'skill-clarify', 'orchestration']);
  assert.match(both, /Also hand work to workers\./);
  assert.doesNotMatch(both, /Do the work yourself\./);
  const alone = render(['core', 'skill-clarify']);
  assert.match(alone, /Do the work yourself\./);
  assert.doesNotMatch(alone, /Also hand work to workers\./);
  assert.doesNotMatch(alone, /Orchestrate for/);
  assert.doesNotMatch(alone, /Keep answers short\./);
});

test('renderEntry: index lists parts with use_when in part id order, installed or not, never core', () => {
  const text = render(['core', 'sync-engine', 'orchestration']);
  const index = text.slice(text.indexOf('## Setup index')).split('\n').filter(Boolean);
  assert.deepEqual(index, [
    '## Setup index',
    ...EXPLAINER,
    '- Clarify: The request is vague. (not installed, add it with: sync my setup, add skill-clarify)',
    '- Orchestration: The task splits into parts. (installed)',
    '- Handoff: A session ends and work continues. (not installed, add it with: sync my setup, add handoff)',
    '- Short answers: The person wants brief replies. (not installed, add it with: sync my setup, add style-short)',
  ]);
});

test('renderEntry: the index explainer appears once, under the index heading and above the first list line', () => {
  const text = render(['core', 'sync-engine', 'orchestration']);
  const block = EXPLAINER.join('\n');
  assert.equal(text.split(block).length - 1, 1);
  const head = text.indexOf('## Setup index');
  assert.ok(text.indexOf(block) === head + '## Setup index\n'.length);
  assert.ok(text.indexOf(block) + block.length + 1 === text.indexOf('- Clarify:'));
  assert.equal(text.slice(0, head).includes('The index below'), false);
});

test('renderEntry: a missing text is skipped, no index heading without index lines', () => {
  const text = renderEntry({ cat: new Map([['core', cat.get('core')]]), chosen: new Set(['core']), values, readText: () => null });
  assert.equal(text, `${ENTRY_MARK}\n\n${text.split('\n')[2]}\n`);
  assert.doesNotMatch(text, /Setup index/);
});

test('renderEntry: deterministic and free of em and en dashes', () => {
  const ids = ['core', 'sync-engine', 'skill-clarify', 'orchestration', 'style-short'];
  assert.equal(render(ids), render([...ids].reverse()));
  assert.equal(render(ids), render(ids));
  const text = render(ids);
  assert.equal(text.includes(String.fromCharCode(0x2014)), false);
  assert.equal(text.includes(String.fromCharCode(0x2013)), false);
  assert.equal(ENTRY_MARK.includes('\n'), false);
  assert.equal(entryDest, ENTRY_POINT);
});

let root;
let cfg;
const saved = { ...process.env };

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-entry-'));
  cfg = path.join(root, 'config');
  fs.mkdirSync(cfg);
  Object.assign(process.env, { CLAUDE_SETUP_TEST: '1', CLAUDE_SETUP_TEST_ROOT: root, CLAUDE_CONFIG_DIR: cfg });
});

after(() => {
  for (const k of ['CLAUDE_SETUP_TEST', 'CLAUDE_SETUP_TEST_ROOT', 'CLAUDE_CONFIG_DIR']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  fs.rmSync(root, { recursive: true, force: true });
});

const ep = (c) => path.join(c, ...ENTRY_POINT.split('/'));
const put = (c, text) => {
  fs.mkdirSync(path.dirname(ep(c)), { recursive: true });
  fs.writeFileSync(ep(c), text);
};

test('entryStatus: absent, missing, ok, edited and not-a-file', () => {
  const c = path.join(root, 'config-status');
  fs.mkdirSync(c);
  const st = emptyState();
  assert.equal(entryStatus(c, st).state, 'absent');
  assert.equal(entryStatus(c, st).path, ep(c));

  st.parts.core = { installed: true, at_commit: 'x' };
  assert.equal(entryStatus(c, st).state, 'missing');
  st.parts = {};
  st.files[ENTRY_POINT] = { hash: hashBuffer(Buffer.from('v1\n')), part: 'core' };
  const missing = entryStatus(c, st);
  assert.deepEqual([missing.state, missing.expected_hash, missing.actual_hash], ['missing', st.files[ENTRY_POINT].hash, null]);

  put(c, 'v1\n');
  const ok = entryStatus(c, st);
  assert.deepEqual([ok.state, ok.expected_hash === ok.actual_hash], ['ok', true]);

  put(c, 'v1\nmine\n');
  const edited = entryStatus(c, st);
  assert.equal(edited.state, 'edited');
  assert.notEqual(edited.actual_hash, edited.expected_hash);

  fs.rmSync(ep(c));
  fs.mkdirSync(ep(c));
  assert.equal(entryStatus(c, st).state, 'not-a-file');
});

test('entryStatus: a symlink is not-a-file', (t) => {
  const c = path.join(root, 'config-status-link');
  const target = path.join(root, 'link-target.md');
  fs.writeFileSync(target, 'v1\n');
  fs.mkdirSync(path.dirname(ep(c)), { recursive: true });
  try {
    fs.symlinkSync(target, ep(c), 'file');
  } catch (e) {
    return t.skip(`no file symlinks here: ${e.code}`);
  }
  const st = emptyState();
  st.files[ENTRY_POINT] = { hash: hashBuffer(Buffer.from('v1\n')), part: 'core' };
  assert.equal(entryStatus(c, st).state, 'not-a-file');
});

test('planPart with the rendered entry writes it as a file of core and entryStatus reads ok; a second run is a no-op', () => {
  const c = path.join(root, 'config-plan');
  const st = emptyState();
  const run = newRun(st, 'apply', null, 'c0', c);
  save(st, c);
  const text = render(['core', 'sync-engine', 'skill-clarify']);
  const ctx = { repo: root, commit: 'c0', configDir: c, state: st, runDir: runDirOf(run, c), merge, synthetic: [{ dest: ENTRY_POINT, bytes: Buffer.from(text) }] };
  const core = { ...cat.get('core'), files: [] };
  assert.equal(entryStatus(c, st).state, 'absent');
  const res = applyPlan(planPart(core, ctx), ctx);
  assert.deepEqual(res.written, [ENTRY_POINT]);
  assert.equal(fs.readFileSync(ep(c), 'utf8'), text);
  assert.equal(st.files[ENTRY_POINT].part, 'core');
  assert.equal(st.files[ENTRY_POINT].hash, hashBuffer(Buffer.from(text)));
  assert.equal(entryStatus(c, st).state, 'ok');

  const again = planPart(core, ctx);
  assert.deepEqual(again.ops, []);
  assert.deepEqual(again.conflicts, []);

  fs.rmSync(ep(c));
  assert.equal(entryStatus(c, st).state, 'missing');
  assert.deepEqual(planPart(core, ctx).ops.map((o) => [o.kind, o.why]), [['write', 'restore-missing']]);

  put(c, `${text}my line\n`);
  assert.equal(entryStatus(c, st).state, 'edited');
  assert.equal(planPart(core, ctx).conflicts[0].reason, 'local-edit');
});

test('renderEntry: a never id says never suggest; installed and other parts keep their suffix', () => {
  const text = render(['core', 'sync-engine', 'orchestration'], { never: ['handoff', 'orchestration'] });
  assert.match(text, /- Handoff: A session ends and work continues\. \(not installed, never suggest; add it with: sync my setup, add handoff\)/);
  assert.match(text, /- Orchestration: The task splits into parts\. \(installed\)/);
  assert.match(text, /- Clarify: The request is vague\. \(not installed, add it with: sync my setup, add skill-clarify\)/);
  assert.ok(text.includes('Never mention a part marked never suggest.'));
  assert.equal(render(['core'], { never: new Set(['handoff']) }), render(['core'], { never: ['handoff'] }));
  assert.equal(render(['core']), render(['core'], { never: [] }));
});
