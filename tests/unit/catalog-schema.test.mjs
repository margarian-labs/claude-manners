import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PART_IDS, PART_QUESTIONS, PITCH_MAX, QUESTION_IDS, loadBefore, loadCatalog, loadChanges, loadPitches, loadQuestions, missingParts, pitchesAt, questionsAt, validateBefore, validateCatalog, validateChanges, validateEntry, validatePitches, validateQuestion } from '../../sync/lib/catalog.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const has = (errs, text) => errs.some((e) => e.includes(text));
const check = (id, extra) => validateEntry(entryV2(id, extra), PART_IDS);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cm-schema-'));
const rendered = [{ src: 'payload/hooks/x.js', dest: 'claude-manners/hooks/x.js', mode: 'rendered' }];
const val = (extra = {}) => ({ key: 'WORDS', type: 'string', default: '', ask: 'Which words?', target: { file: 'claude-manners/hooks/x.js' }, ...extra });
const checkVal = (v, extra = {}) => check('habit-plan-mode', { files: rendered, values: [v], ...extra });
const questionFile = (id) => JSON.parse(fs.readFileSync(path.join(repo, 'catalog', 'questions', `${id}.json`), 'utf8'));

test('a complete v2 entry is valid', () => {
  assert.deepEqual(check('skill-clarify'), []);
  assert.deepEqual(check('skill-clarify', { level: 'recommended', question: 'planning' }), []);
});

test('every part id gets a valid fixture entry', () => {
  for (const id of PART_IDS) assert.deepEqual(check(id), [], id);
});

test('removed v1 keys are rejected', () => {
  const removed = ['group', 'summary', 'benefit', 'solves', 'use_cases', 'details', 'use', 'trigger', 'rules', 'drop_settings', 'quality', 'risk', 'ask_alone', 'cost_note', 'tokens_always_on', 'tokens_on_use'];
  for (const k of removed) {
    const errs = check('skill-clarify', { [k]: 'x' });
    assert.ok(has(errs, 'removed v1 keys') && has(errs, k), k);
  }
});

test('unknown key and missing key are rejected', () => {
  assert.ok(has(check('skill-clarify', { colour: 'red' }), 'unknown keys: colour'));
  const e = entryV2('skill-clarify');
  delete e.verify;
  assert.ok(has(validateEntry(e, PART_IDS), 'missing keys: verify'));
});

test('wrong key order is rejected', () => {
  const e = entryV2('skill-clarify');
  const swapped = { title: e.title, id: e.id, ...Object.fromEntries(Object.entries(e).slice(2)) };
  assert.ok(has(validateEntry(swapped, PART_IDS), 'keys out of order'));
});

test('condition is accepted after default_ticked and rejected elsewhere', () => {
  assert.deepEqual(check('compact-window', { condition: '1M model only' }), []);
  assert.deepEqual(check('compact-window', { condition: null }), []);
  assert.ok(has(validateEntry({ ...entryV2('compact-window'), condition: 'x' }, PART_IDS), 'keys out of order'));
  assert.ok(has(check('compact-window', { condition: '' }), 'condition'));
  assert.ok(has(check('compact-window', { condition: 'x'.repeat(81) }), 'max 80'));
  assert.ok(has(check('compact-window', { condition: 5 }), 'condition'));
});

test('id must be a known part id and listed under the question', () => {
  assert.ok(has(validateEntry({ ...entryV2('skill-clarify'), id: 'not-a-part' }, PART_IDS), 'not a known part id'));
  assert.ok(has(validateEntry({ ...entryV2('skill-clarify'), id: 'Bad Id' }, PART_IDS), 'kebab-case'));
  assert.ok(has(check('skill-clarify', { question: 'writing', level: 'optional' }), 'not listed under "writing"'));
  assert.ok(has(check('skill-clarify', { question: 'nope' }), 'question: must be one of'));
});

test('title limit', () => {
  assert.ok(has(check('skill-clarify', { title: 'x'.repeat(61) }), 'max 60'));
  assert.ok(has(check('skill-clarify', { title: '' }), 'title'));
  assert.deepEqual(check('skill-clarify', { title: 'x'.repeat(60) }), []);
});

test('level rules', () => {
  assert.ok(has(check('core', { level: 'optional' }), 'core if and only if'));
  assert.ok(has(check('skill-clarify', { level: 'core' }), 'core if and only if'));
  assert.ok(has(check('skill-clarify', { level: 'maybe' }), 'level: must be one of'));
  assert.ok(has(check('bypass-mode', { level: 'recommended', parent: 'away-mode' }), 'bypass-mode must not be recommended'));
  assert.deepEqual(check('bypass-mode', { parent: 'away-mode' }), []);
});

test('default_ticked true only for setting-utf8, update-check and orchestration', () => {
  assert.deepEqual(check('setting-utf8', { default_ticked: true }), []);
  assert.deepEqual(check('update-check', { default_ticked: true }), []);
  assert.deepEqual(check('orchestration', { default_ticked: true }), []);
  assert.ok(has(check('skill-clarify', { default_ticked: true }), 'default_ticked'));
  assert.ok(has(check('skill-clarify', { default_ticked: 'yes' }), 'default_ticked'));
});

test('parent syntax', () => {
  assert.ok(has(check('bypass-mode', { parent: 'bypass-mode' }), 'refers to itself'));
  assert.ok(has(check('bypass-mode', { parent: 5 }), 'parent: must be null or a part id'));
  assert.ok(has(check('bypass-mode', { parent: 'Away Mode' }), 'parent'));
});

test('card limits', () => {
  const card = (patch, cost = {}) => {
    const c = entryV2('skill-clarify').card;
    return { ...c, ...patch, cost: { ...c.cost, ...cost } };
  };
  assert.ok(has(check('skill-clarify', { card: card({ what: 'x'.repeat(161) }) }), 'card.what: 161 characters, max 160'));
  assert.ok(has(check('skill-clarify', { card: card({ when: '' }) }), 'card.when'));
  assert.ok(has(check('skill-clarify', { card: card({ gain: 'x'.repeat(161) }) }), 'card.gain'));
  assert.ok(has(check('skill-clarify', { card: card({ example: 'x'.repeat(321) }) }), 'card.example'));
  assert.deepEqual(check('skill-clarify', { card: card({ example: 'x'.repeat(320) }) }), []);
  assert.ok(has(check('skill-clarify', { card: card({ example: '' }) }), 'card.example'));
  assert.ok(has(check('skill-clarify', { card: card({}, { disk: 'x'.repeat(101) }) }), 'card.cost.disk'));
  assert.ok(has(check('skill-clarify', { card: card({}, { network: '' }) }), 'card.cost.network'));
  assert.ok(has(check('skill-clarify', { card: card({}, { installs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }) }), 'max 6'));
  assert.ok(has(check('skill-clarify', { card: card({}, { installs: ['x'.repeat(61)] }) }), 'card.cost.installs[0]'));
  assert.ok(has(check('skill-clarify', { card: card({}, { writes_to_projects: ['x'.repeat(81)] }) }), 'card.cost.writes_to_projects[0]'));
  assert.deepEqual(check('skill-clarify', { card: card({}, { installs: ['Python'], writes_to_projects: ['.brainstorm/'] }) }), []);
  const { example, ...noExample } = card({});
  assert.ok(has(check('skill-clarify', { card: noExample }), 'card: keys must be'));
  assert.ok(has(check('skill-clarify', { card: { ...card({}), cost: { disk: 'x' } } }), 'card.cost: keys must be'));
});

test('card tokens', () => {
  const tok = (t) => {
    const c = entryV2('skill-clarify').card;
    return { ...c, cost: { ...c.cost, tokens_always_on: t } };
  };
  assert.deepEqual(check('skill-clarify', { card: tok({ value: 120, how: 'estimated chars/2.6' }) }), []);
  assert.ok(has(check('skill-clarify', { card: tok({ value: null, how: 'estimated chars/2.6' }) }), 'must be "not measured yet" when value is null'));
  assert.ok(has(check('skill-clarify', { card: tok({ value: '5', how: 'measured /context' }) }), 'must be a number or null'));
  assert.ok(has(check('skill-clarify', { card: tok({ value: 5, how: 'guess' }) }), 'how: must be one of'));
  assert.ok(has(check('skill-clarify', { card: tok({ value: 5 }) }), 'keys must be value, how'));
});

test('use_when', () => {
  assert.ok(has(check('skill-clarify', { use_when: '' }), 'use_when'));
  assert.ok(has(check('skill-clarify', { use_when: 'a\nb' }), 'one line'));
  assert.ok(has(check('skill-clarify', { use_when: 'x'.repeat(201) }), 'max 200'));
});

test('always_on and needs', () => {
  assert.deepEqual(check('skill-clarify', { always_on: 'payload/always-on/clarify.md' }), []);
  assert.ok(has(check('skill-clarify', { always_on: 'payload/x.txt' }), 'always_on'));
  assert.ok(has(check('skill-clarify', { always_on: '../x.md' }), 'always_on'));
  assert.ok(has(check('skill-clarify', { always_on: '' }), 'always_on'));
  assert.deepEqual(check('away-mode', { needs: ['windows', 'cmd:node', 'part:status-line'] }), []);
  assert.ok(has(check('away-mode', { needs: ['part:away-mode'] }), 'refers to itself'));
  assert.ok(has(check('away-mode', { needs: ['part:ghost'] }), 'does not exist'));
  assert.deepEqual(check('away-mode', { needs: ['macos', 'linux'] }), []);
  assert.ok(has(check('away-mode', { needs: ['freebsd'] }), 'not an allowed form'));
});

test('file dest rules', () => {
  const dest = (d) => check('skill-clarify', { files: [{ src: 'payload/x', dest: d, mode: 'managed' }] });
  for (const d of ['claude-manners/hooks/x.js', 'skills/foo/SKILL.md', 'skills/foo', 'agents/x.md', 'claude-manners/sync']) assert.deepEqual(dest(d), [], d);
  for (const d of ['rules/x.md', 'settings.json', '.claude.json', 'claude-manners/state/x', 'claude-manners/backups/x', '../x', 'claude-manners/../x', '/abs/x', 'C:/x', '{memory_dir}/x', 'tools/x', '']) assert.ok(has(dest(d), 'files[0].dest'), d);
});

test('file shape, src and mode', () => {
  const one = (f) => check('skill-clarify', { files: [f] });
  assert.ok(has(one({ dest: 'claude-manners/x', src: 'a', mode: 'managed' }), 'keys must be src, dest, mode'));
  assert.ok(has(one({ src: '../a', dest: 'claude-manners/x', mode: 'managed' }), 'files[0].src'));
  assert.ok(has(one({ src: 'a', dest: 'claude-manners/x', mode: 'copy' }), 'files[0].mode'));
  assert.ok(has(check('skill-clarify', { files: 'x' }), 'files: must be an array'));
});

test('settings, mcp and plugins', () => {
  assert.deepEqual(check('status-line', { settings: ['payload/settings/fragments/a.json'] }), []);
  assert.ok(has(check('status-line', { settings: ['payload/settings/a.txt'] }), 'settings[0]'));
  assert.ok(has(check('status-line', { settings: ['/abs/a.json'] }), 'settings[0]'));
  assert.deepEqual(check('plugin-playwright', { mcp: [{ name: 'x', config: { command: 'y' } }], plugins: [{ name: 'p', marketplace: 'o/r' }] }), []);
  assert.ok(has(check('plugin-playwright', { mcp: [{ name: 'x' }] }), 'mcp[0]'));
  assert.ok(has(check('plugin-playwright', { plugins: [{ name: 'p', marketplace: 'bad' }] }), 'plugins[0]'));
});

test('typed values: each type and each target', () => {
  assert.deepEqual(checkVal(val()), []);
  assert.deepEqual(checkVal(val({ type: 'number', default: 5, min: 1, max: 10, whole: true })), []);
  assert.deepEqual(checkVal(val({ type: 'number', default: 2.5 })), []);
  assert.deepEqual(checkVal(val({ type: 'list', default: ['a', 'b'] })), []);
  assert.deepEqual(checkVal(val({ type: 'list', default: [] })), []);
  assert.deepEqual(checkVal(val({ target: { file: 'claude-manners/hooks/x.js', frontmatter: 'model' } })), []);
  assert.deepEqual(checkVal(val({ target: { file: 'claude-manners/hooks/x.js' } }), { files: [{ src: 'payload/hooks', dest: 'claude-manners/hooks', mode: 'rendered' }] }), []);
  assert.deepEqual(checkVal(val({ type: 'number', default: 30, target: { setting: '/cleanupPeriodDays' } })), []);
  assert.deepEqual(checkVal(val({ default: '1', target: { setting: '/env/PYTHONUTF8' } })), []);
  assert.deepEqual(checkVal(val({ type: 'list', default: [], target: { setting: '/skillOverrides', map_to: 'off' } })), []);
  assert.deepEqual(checkVal(val({ target: { always_on: true } }), { always_on: 'payload/x.md' }), []);
});

test('typed values: shape and key rules', () => {
  assert.ok(has(checkVal(val({ extra: 1 })), 'keys must be key, type'));
  const { key, ...rest } = val();
  assert.ok(has(checkVal({ ...rest, key }), 'in this order'));
  assert.ok(has(checkVal(val({ key: '1abc' })), 'values[0].key'));
  assert.ok(has(checkVal(val({ key: 'a-b' })), 'values[0].key'));
  assert.ok(has(checkVal(val({ type: 'bool' })), 'values[0].type'));
  assert.ok(has(checkVal(val({ ask: '' })), 'values[0].ask'));
  assert.ok(has(checkVal('x'), 'values[0]: must be an object'));
});

test('typed values: invalid defaults', () => {
  assert.ok(has(checkVal(val({ default: 5 })), 'default: must be a string'));
  assert.ok(has(checkVal(val({ type: 'number', default: '5' })), 'default: must be a finite number'));
  assert.ok(has(checkVal(val({ type: 'number', default: NaN })), 'default: must be a finite number'));
  assert.ok(has(checkVal(val({ type: 'list', default: 'a,b' })), 'default: must be a list'));
  assert.ok(has(checkVal(val({ type: 'list', default: ['a', ''] })), 'default: must be a list'));
  assert.ok(has(checkVal(val({ type: 'number', default: 0, min: 1 })), 'below min'));
  assert.ok(has(checkVal(val({ type: 'number', default: 20, max: 10 })), 'above max'));
  assert.ok(has(checkVal(val({ type: 'number', default: 1.5, whole: true })), 'whole number'));
});

test('typed values: min, max and whole', () => {
  assert.ok(has(checkVal(val({ min: 1 })), 'min: allowed only when type is number'));
  assert.ok(has(checkVal(val({ max: 1 })), 'max: allowed only when type is number'));
  assert.ok(has(checkVal(val({ whole: true })), 'whole: allowed only when type is number'));
  assert.ok(has(checkVal(val({ type: 'list', default: [], min: 1 })), 'min: allowed only'));
  assert.ok(has(checkVal(val({ type: 'number', default: 1, min: 'a' })), 'min: must be a finite number'));
  assert.ok(has(checkVal(val({ type: 'number', default: 1, whole: 'yes' })), 'whole: must be true or false'));
  assert.ok(has(checkVal(val({ type: 'number', default: 5, min: 9, max: 1 })), 'min is greater than max'));
  assert.ok(has(checkVal(val({ type: 'number', default: 5, max: 9, min: 1 })), 'in this order'));
});

test('typed values: silent', () => {
  assert.deepEqual(checkVal(val({ silent: true })), []);
  assert.deepEqual(checkVal(val({ silent: false })), []);
  assert.ok(has(checkVal(val({ silent: 'yes' })), '.silent: must be true or false'));
  assert.ok(has(checkVal(val({ type: 'number', default: 5, silent: true, whole: true })), 'in this order'));
});

test('typed values: detect_dirs', () => {
  assert.deepEqual(checkVal(val({ detect_dirs: ['Desktop/code', 'repos'] })), []);
  assert.ok(has(checkVal(val({ detect_dirs: [] })), 'detect_dirs: must be a non-empty list'));
  assert.ok(has(checkVal(val({ detect_dirs: ['a', ''] })), 'detect_dirs: must be a non-empty list'));
  assert.ok(has(checkVal(val({ detect_dirs: ['../x'] })), 'detect_dirs: must be a non-empty list'));
  assert.ok(has(checkVal(val({ detect_dirs: ['/abs'] })), 'detect_dirs: must be a non-empty list'));
  assert.ok(has(checkVal(val({ detect_dirs: 'a' })), 'detect_dirs: must be a non-empty list'));
  assert.ok(has(checkVal(val({ type: 'list', default: [], detect_dirs: ['a'] })), 'detect_dirs: allowed only when type is string'));
  assert.deepEqual(checkVal(val({ silent: true, detect_dirs: ['a'] })), []);
  assert.ok(has(checkVal({ ...val(), detect_dirs: ['a'], silent: true }), 'in this order'));
});

test('typed values: targets', () => {
  assert.ok(has(checkVal(val({ type: 'string', target: { setting: '/a', map_to: 'off' } })), 'map_to: allowed only when type is list'));
  assert.ok(has(checkVal(val({ target: { always_on: true } })), 'has no always_on file'));
  assert.ok(has(checkVal(val({ target: { always_on: false } }), { always_on: 'payload/x.md' }), 'must be true'));
  assert.ok(has(checkVal(val({ target: { file: 'claude-manners/hooks/other.js' } })), 'rendered files entry'));
  assert.ok(has(checkVal(val(), { files: [{ src: 'a', dest: 'claude-manners/hooks/x.js', mode: 'managed' }] }), 'rendered files entry'));
  assert.ok(has(checkVal(val({ target: { file: 'rules/x.md' } })), 'target.file'));
  assert.ok(has(checkVal(val({ target: { file: 'claude-manners/hooks/x.js', frontmatter: '' } })), 'frontmatter'));
  for (const p of ['cleanupPeriodDays', '/', '/a//b', '/hooks/x', '/hooks', '/statusLine', '/statusLine/command', '/a~2b', '']) assert.ok(has(checkVal(val({ target: { setting: p } })), 'target.setting'), p);
  assert.ok(has(checkVal(val({ target: { setting: '/a', frontmatter: 'x' } })), 'target: must be'));
  assert.ok(has(checkVal(val({ target: {} })), 'target: must be'));
  assert.ok(has(checkVal(val({ target: 'x' })), 'target: must be an object'));
  assert.ok(has(checkVal(val({ target: { setting: '/a', map_to: '' }, type: 'list', default: [] })), 'map_to: must be a non-empty string'));
});

test('typed values: shared keys inside one entry', () => {
  const second = val({ target: { file: 'claude-manners/hooks/y.js' } });
  const files = [...rendered, { src: 'payload/hooks/y.js', dest: 'claude-manners/hooks/y.js', mode: 'rendered' }];
  assert.deepEqual(check('habit-plan-mode', { files, values: [val(), second] }), []);
  assert.ok(has(check('habit-plan-mode', { files, values: [val(), { ...second, default: 'other' }] }), 'defined twice'));
  assert.ok(has(check('habit-plan-mode', { files, values: [val(), { ...second, type: 'number', default: 1 }] }), 'defined twice'));
});

test('user_steps, machine_steps, verify, license', () => {
  const step = { run: 'npm install -g puppeteer-core', undo: 'npm uninstall -g puppeteer-core', ask: 'Install puppeteer-core with npm install -g?' };
  assert.deepEqual(check('skill-liteparse', { machine_steps: [step], user_steps: ['Make a key.'], verify: ['node -v'], license: 'MIT' }), []);
  assert.ok(has(check('skill-liteparse', { machine_steps: ['npm i'] }), 'machine_steps[0]: keys must be run, undo, ask'));
  assert.ok(has(check('skill-liteparse', { machine_steps: [{ run: 'a', ask: 'b', undo: 'c' }] }), 'machine_steps[0]: keys must be'));
  assert.ok(has(check('skill-liteparse', { machine_steps: [{ ...step, undo: '' }] }), 'machine_steps[0].undo'));
  assert.ok(has(check('skill-liteparse', { machine_steps: [{ ...step, ask: 5 }] }), 'machine_steps[0].ask'));
  const skip = { ...step, skip_if: 'cmd:jq' };
  assert.deepEqual(check('skill-liteparse', { machine_steps: [skip] }), []);
  for (const bad of ['jq', 'cmd:', 'windows', 'part:core', 'cmd:JQ', '', 5]) assert.ok(has(check('skill-liteparse', { machine_steps: [{ ...step, skip_if: bad }] }), 'machine_steps[0].skip_if: must be cmd:<exe>'), String(bad));
  assert.ok(has(check('skill-liteparse', { machine_steps: [{ run: step.run, undo: step.undo, skip_if: 'cmd:jq', ask: step.ask }] }), 'machine_steps[0]: keys must be'));
  assert.ok(has(check('skill-liteparse', { machine_steps: 'x' }), 'machine_steps: must be an array'));
  assert.ok(has(check('skill-liteparse', { user_steps: [''] }), 'user_steps[0]'));
  assert.ok(has(check('skill-liteparse', { verify: [1] }), 'verify[0]'));
  assert.ok(has(check('skill-liteparse', { license: '' }), 'license'));
});

test('em and en dashes are rejected anywhere in the entry', () => {
  const em = String.fromCharCode(0x2014);
  const en = String.fromCharCode(0x2013);
  assert.ok(has(check('skill-clarify', { use_when: `a ${em} b` }), 'dash'));
  assert.ok(has(check('skill-clarify', { user_steps: [`a ${en} b`] }), 'dash'));
  const e = entryV2('skill-clarify');
  e.card.what = `a ${em} b`;
  assert.ok(has(validateEntry(e, PART_IDS), 'dash'));
});

test('validateEntry rejects a non-object', () => {
  assert.deepEqual(validateEntry(null, PART_IDS), ['entry must be an object']);
});

test('validateCatalog parent rules', () => {
  const cat = (...es) => new Map(es.map((e) => [e.id, e]));
  const away = entryV2('away-mode');
  const bypass = entryV2('bypass-mode', { parent: 'away-mode' });
  assert.deepEqual(validateCatalog(cat(away, bypass), new Map()), []);
  assert.ok(has(validateCatalog(cat(bypass), new Map()), 'parent "away-mode" does not exist'));
  assert.ok(has(validateCatalog(cat(entryV2('skill-clarify', { parent: 'away-mode' }), away), new Map()), 'in another question'));
  assert.ok(has(validateCatalog(cat(entryV2('away-mode', { parent: 'bypass-mode' }), bypass), new Map()), 'has a parent itself'));
});

test('validateCatalog needs, value types and question files', () => {
  const cat = (...es) => new Map(es.map((e) => [e.id, e]));
  assert.ok(has(validateCatalog(cat(entryV2('away-mode', { needs: ['part:status-line'] })), new Map()), 'needs part "status-line" does not exist'));
  const mk = (id, type, def) => entryV2(id, { files: [{ src: 'a', dest: `claude-manners/hooks/${id}.js`, mode: 'rendered' }], values: [val({ type, default: def, target: { file: `claude-manners/hooks/${id}.js` } })] });
  assert.deepEqual(validateCatalog(cat(mk('habit-plan-mode', 'string', ''), mk('habit-use-skills', 'string', 'a')), new Map()), []);
  assert.ok(has(validateCatalog(cat(mk('habit-plan-mode', 'string', ''), mk('habit-use-skills', 'number', 1)), new Map()), 'has type number'));
  const questions = loadQuestions(repo);
  assert.ok(has(validateCatalog(cat(entryV2('skill-clarify')), new Map([['writing', questions.get('writing')]])), 'question "planning" has parts but no file'));
  assert.deepEqual(validateCatalog(cat(entryV2('skill-clarify'), entryV2('core')), questions), []);
  assert.ok(has(validateCatalog(cat({ ...entryV2('skill-clarify'), question: 'nope' }), questions), 'does not exist'));
  assert.ok(has(validateCatalog(new Map([['core', entryV2('sync-engine')]]), questions), 'does not match its key'));
});

test('missingParts lists the ids that are not in the catalog', () => {
  assert.equal(missingParts(new Map()).length, 47);
  const some = new Map(['core', 'sync-engine', 'tidy'].map((id) => [id, entryV2(id)]));
  const miss = missingParts(some);
  assert.equal(miss.length, 44);
  assert.ok(!miss.includes('tidy') && miss.includes('memohopper'));
  assert.deepEqual(miss, [...miss].sort());
  assert.deepEqual(missingParts(new Map([...PART_IDS].map((id) => [id, entryV2(id)]))), []);
});

test('part id tables', () => {
  assert.equal(PART_IDS.size, 47);
  assert.equal(QUESTION_IDS.length, 14);
  assert.equal(new Set(QUESTION_IDS).size, 14);
  assert.equal(Object.values(PART_QUESTIONS).flat().length, 47);
  assert.deepEqual(Object.keys(PART_QUESTIONS).sort(), [...QUESTION_IDS, 'core', 'outside'].sort());
  assert.deepEqual(PART_QUESTIONS.core, ['core', 'sync-engine', 'compact-window']);
  assert.deepEqual(PART_QUESTIONS['terminal-look'].slice(0, 2), ['status-line', 'jq']);
  assert.deepEqual(PART_QUESTIONS.outside, ['update-check', 'contribute']);
});

test('the 14 real question files validate and load in order', () => {
  const dir = path.join(repo, 'catalog', 'questions');
  assert.deepEqual(fs.readdirSync(dir).sort(), QUESTION_IDS.map((id) => `${id}.json`).sort());
  for (const id of QUESTION_IDS) {
    const q = questionFile(id);
    assert.deepEqual(validateQuestion(q), [], id);
    assert.equal(q.order, QUESTION_IDS.indexOf(id) + 1, id);
    assert.equal(q.condition, null, id);
  }
  const qs = loadQuestions(repo);
  assert.deepEqual([...qs.keys()], QUESTION_IDS);
  assert.deepEqual([...qs.values()].map((q) => q.order), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  assert.equal(qs.get('away-mode').kind, 'yes-no');
  assert.equal(qs.get('design').kind, 'yes-no');
  assert.equal(qs.get('sessions').kind, 'one-of');
  assert.equal(qs.get('sessions').title, 'Sessions and remote access');
});

test('validateQuestion rules', () => {
  const q = () => questionFile('planning');
  assert.ok(has(validateQuestion({ title: 'x', id: 'planning', order: 1, kind: 'multi', intro: 'x', condition: null }), 'keys must be'));
  assert.ok(has(validateQuestion({ ...q(), id: 'other' }), 'id: must be one of'));
  assert.ok(has(validateQuestion({ ...q(), title: 'x'.repeat(41) }), 'max 40'));
  assert.ok(has(validateQuestion({ ...q(), order: 0 }), 'order'));
  assert.ok(has(validateQuestion({ ...q(), order: 15 }), 'order'));
  assert.ok(has(validateQuestion({ ...q(), order: 1.5 }), 'order'));
  assert.ok(has(validateQuestion({ ...q(), kind: 'radio' }), 'kind: must be one of'));
  assert.ok(has(validateQuestion({ ...q(), intro: 'x'.repeat(201) }), 'max 200'));
  assert.ok(has(validateQuestion({ ...q(), intro: '' }), 'intro'));
  assert.ok(has(validateQuestion({ ...q(), condition: 'x'.repeat(81) }), 'max 80'));
  assert.deepEqual(validateQuestion({ ...q(), condition: '1M model only' }), []);
  assert.ok(has(validateQuestion({ ...q(), intro: `a ${String.fromCharCode(0x2014)} b` }), 'dash'));
  assert.deepEqual(validateQuestion(null), ['question must be an object']);
});

test('loadQuestions throws on a bad file and ignores non-json files', () => {
  const dir = tmp();
  const qdir = path.join(dir, 'catalog', 'questions');
  fs.mkdirSync(qdir, { recursive: true });
  const put = (name, obj) => fs.writeFileSync(path.join(qdir, name), typeof obj === 'string' ? obj : JSON.stringify(obj));
  try {
    put('planning.json', questionFile('planning'));
    put('writing.json', questionFile('writing'));
    put('notes.txt', 'ignore me');
    fs.mkdirSync(path.join(qdir, 'sub.json'));
    assert.deepEqual([...loadQuestions(dir).keys()], ['planning', 'writing']);
    put('design.json', { ...questionFile('design'), id: 'planning' });
    assert.throws(() => loadQuestions(dir), /id must equal the file name "design"/);
    put('design.json', { ...questionFile('design'), order: 1 });
    assert.throws(() => loadQuestions(dir), /order 1 is already used/);
    put('design.json', '{ not json');
    assert.throws(() => loadQuestions(dir), /catalog\/questions\/design\.json/);
    put('design.json', { ...questionFile('design'), kind: 'radio' });
    assert.throws(() => loadQuestions(dir), /kind: must be one of/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('loadQuestions sorts by order, not by file name', () => {
  const dir = tmp();
  const empty = tmp();
  const qdir = path.join(dir, 'catalog', 'questions');
  fs.mkdirSync(qdir, { recursive: true });
  try {
    for (const id of ['writing', 'planning', 'design']) fs.writeFileSync(path.join(qdir, `${id}.json`), JSON.stringify(questionFile(id)));
    assert.deepEqual([...loadQuestions(dir).keys()], ['planning', 'writing', 'design']);
    assert.equal(loadQuestions(empty).size, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('loadCatalog reads only .json files directly in catalog and ignores folders', () => {
  const dir = tmp();
  const cdir = path.join(dir, 'catalog');
  fs.mkdirSync(path.join(cdir, 'questions'), { recursive: true });
  fs.mkdirSync(path.join(cdir, 'folder.json'));
  try {
    fs.writeFileSync(path.join(cdir, 'questions', 'planning.json'), JSON.stringify(questionFile('planning')));
    fs.writeFileSync(path.join(cdir, 'SCHEMA.md'), '# doc');
    fs.writeFileSync(path.join(cdir, 'tidy.json'), JSON.stringify(entryV2('tidy')));
    const cat = loadCatalog(dir);
    assert.deepEqual([...cat.keys()], ['tidy']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('loadCatalog rejects an id that differs from the file name', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'catalog'));
  try {
    fs.writeFileSync(path.join(dir, 'catalog', 'tidy.json'), JSON.stringify(entryV2('handoff')));
    assert.throws(() => loadCatalog(dir), /id must equal the file name "tidy"/);
    fs.writeFileSync(path.join(dir, 'catalog', 'tidy.json'), '{ nope');
    assert.throws(() => loadCatalog(dir), /catalog\/tidy\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('questionsAt reads the question files from a git commit', () => {
  const dir = tmp();
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git('init', '-q');
    const qdir = path.join(dir, 'catalog', 'questions');
    fs.mkdirSync(qdir, { recursive: true });
    for (const id of ['writing', 'planning', 'design']) fs.writeFileSync(path.join(qdir, `${id}.json`), JSON.stringify(questionFile(id)));
    fs.writeFileSync(path.join(dir, 'catalog', 'tidy.json'), JSON.stringify(entryV2('tidy')));
    git('add', '-A');
    git('commit', '-q', '-m', 'one');
    const first = git('rev-parse', 'HEAD');
    const qs = questionsAt(dir, first);
    assert.deepEqual([...qs.keys()], ['planning', 'writing', 'design']);
    assert.deepEqual(qs.get('planning'), questionFile('planning'));
    assert.equal(questionsAt(dir, '').size, 0);
    fs.writeFileSync(path.join(qdir, 'writing.json'), JSON.stringify({ ...questionFile('writing'), kind: 'radio' }));
    git('add', '-A');
    git('commit', '-q', '-m', 'two');
    assert.throws(() => questionsAt(dir, git('rev-parse', 'HEAD')), /kind: must be one of/);
    assert.equal(questionsAt(dir, first).size, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the real sync-engine entry validates alone and with the real questions', () => {
  const e = JSON.parse(fs.readFileSync(path.join(repo, 'catalog', 'sync-engine.json'), 'utf8'));
  assert.deepEqual(validateEntry(e, PART_IDS), []);
  assert.deepEqual(validateCatalog(new Map([[e.id, e]]), loadQuestions(repo)), []);
  assert.equal(e.question, 'core');
  assert.equal(e.level, 'core');
  assert.deepEqual(e.files.map((f) => f.dest), ['claude-manners/sync', 'skills/claude-manners-sync']);
});

test('validatePitches accepts a full set and reports each kind of error', () => {
  const ids = ['a', 'b'];
  const good = { a: 'One.', b: 'Two.' };
  assert.equal(PITCH_MAX, 70);
  assert.deepEqual(validatePitches(good, ids), []);
  assert.deepEqual(validatePitches([], ids), ['pitches: must be an object']);
  assert.deepEqual(validatePitches(null, ids), ['pitches: must be an object']);
  assert.deepEqual(validatePitches({ a: 'One.' }, ids), ['pitches: missing pitch for b']);
  assert.deepEqual(validatePitches({ ...good, b: 5 }, ids), ['pitches: missing pitch for b']);
  assert.deepEqual(validatePitches({ ...good, c: 'Three.' }, ids), ['pitches: unknown part c']);
  assert.deepEqual(validatePitches({ ...good, a: '   ' }, ids), ['pitches: a is empty']);
  assert.deepEqual(validatePitches({ ...good, a: '' }, ids), ['pitches: a is empty']);
  assert.deepEqual(validatePitches({ ...good, a: 'x'.repeat(71) }, ids), ['pitches: a is longer than 70 characters']);
  assert.deepEqual(validatePitches({ ...good, a: 'x'.repeat(70) }, ids), []);
  assert.deepEqual(validatePitches({ ...good, a: `One${String.fromCharCode(0x2014)}two` }, ids), ['pitches: a has an em or en dash']);
  assert.deepEqual(validatePitches({ ...good, b: `One${String.fromCharCode(0x2013)}two` }, ids), ['pitches: b has an em or en dash']);
  assert.deepEqual(validatePitches(good, new Set(ids)), []);
});

test('validateBefore accepts the real before.json and reports each kind of error', () => {
  const ids = ['a', 'b'];
  const good = { a: 'One.', b: 'Two.' };
  assert.deepEqual(validateBefore(loadBefore(repo), PART_IDS), []);
  assert.deepEqual(validateBefore(good, ids), []);
  assert.deepEqual(validateBefore({ a: 'One.' }, ids), ['before: missing line for b']);
  assert.deepEqual(validateBefore({ ...good, c: 'Three.' }, ids), ['before: unknown part c']);
  assert.deepEqual(validateBefore({ ...good, a: '   ' }, ids), ['before: a is empty']);
  assert.deepEqual(validateBefore({ ...good, a: 'x'.repeat(71) }, ids), ['before: a is longer than 70 characters']);
  assert.deepEqual(validateBefore({ ...good, a: `One${String.fromCharCode(0x2014)}two` }, ids), ['before: a has an em or en dash']);
});

test('validateChanges accepts the real changes.json and reports each kind of error', () => {
  const row = { before: 'Old.', after: 'New.' };
  const shape = 'changes: v1.0 a: must be "no visible change" or an object with before and after';
  assert.deepEqual(validateChanges(loadChanges(repo)), []);
  assert.deepEqual(validateChanges({ 'v1.0': { a: row, b: 'no visible change' } }), []);
  assert.deepEqual(validateChanges({ 'release-1': { a: row } }), ['changes: bad tag release-1']);
  assert.deepEqual(validateChanges({ 'v1.0': { a: { before: 'Old.' } } }), [shape]);
  assert.deepEqual(validateChanges({ 'v1.0': { a: { ...row, note: 'x' } } }), [shape]);
  assert.deepEqual(validateChanges({ 'v1.0': { a: { ...row, before: 'x'.repeat(71) } } }), ['changes: v1.0 a: before is longer than 70 characters']);
});

test('pitchesAt and loadPitches read catalog/cards/pitches.json and never throw', () => {
  const dir = tmp();
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' };
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git('init', '-q');
    fs.mkdirSync(path.join(dir, 'catalog'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'tidy.json'), JSON.stringify(entryV2('tidy')));
    git('add', '-A');
    git('commit', '-q', '-m', 'one');
    const first = git('rev-parse', 'HEAD');
    assert.deepEqual(pitchesAt(dir, first), {});
    assert.deepEqual(pitchesAt(dir, ''), {});
    assert.deepEqual(loadPitches(dir), {});
    assert.equal(loadCatalog(dir).size, 1);
    const file = path.join(dir, 'catalog', 'cards', 'pitches.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ tidy: 'No stray files left.' }));
    git('add', '-A');
    git('commit', '-q', '-m', 'two');
    const second = git('rev-parse', 'HEAD');
    assert.deepEqual(pitchesAt(dir, second), { tidy: 'No stray files left.' });
    assert.deepEqual(loadPitches(dir), { tidy: 'No stray files left.' });
    assert.deepEqual(pitchesAt(dir, first), {});
    assert.equal(loadCatalog(dir).size, 1);
    fs.writeFileSync(file, '{ nope');
    git('add', '-A');
    git('commit', '-q', '-m', 'three');
    assert.deepEqual(pitchesAt(dir, git('rev-parse', 'HEAD')), {});
    assert.deepEqual(loadPitches(dir), {});
    fs.writeFileSync(file, '[1]');
    assert.deepEqual(loadPitches(dir), {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
