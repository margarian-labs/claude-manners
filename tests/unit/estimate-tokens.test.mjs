import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { estimate, estimateOnUse, parseFrontmatter, destsFor, allIds, readEntry } from '../../owner/estimate-tokens.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../owner/estimate-tokens.mjs');

function write(dir, rel, content) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), content);
}

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estimate-'));
  write(dir, 'payload/always-on/skill-clarify.md', 'a'.repeat(101));
  write(dir, 'payload/skills/s/SKILL.md', `---\nname: s\ndescription: ${'b'.repeat(40)}\n---\n${'body '.repeat(500)}\n`);
  write(dir, 'payload/skills/q/SKILL.md', `---\nname: q\ndescription: "${'c'.repeat(8)}"\n---\nbody\n`);
  write(dir, 'payload/agents/ag.md', `---\nname: ag\ndescription: >-\n  ${'d'.repeat(20)}\n  ${'e'.repeat(19)}\nmodel: x\n---\nbody ${'z'.repeat(1000)}\n`);
  write(dir, 'payload/hooks/h.js', 'x'.repeat(5000));
  const entry = entryV2('skill-clarify', {
    always_on: 'payload/always-on/skill-clarify.md',
    files: [
      { src: 'payload/skills/s', dest: 'skills/s', mode: 'managed' },
      { src: 'payload/skills/q', dest: 'skills/q', mode: 'managed' },
      { src: 'payload/agents/ag.md', dest: 'agents/ag.md', mode: 'managed' },
      { src: 'payload/hooks/h.js', dest: 'claude-manners/hooks/h.js', mode: 'managed' },
    ],
  });
  write(dir, 'catalog/skill-clarify.json', JSON.stringify(entry, null, 2) + '\n');
  write(dir, 'catalog/tidy.json', JSON.stringify(entryV2('tidy'), null, 2) + '\n');
  return dir;
}

test('parseFrontmatter handles scalars, quotes, folded text and lists', () => {
  const fm = parseFrontmatter('---\na: one\nb: "two words"\nc: [x, y]\nd:\n  - p\n  - q\ne: >\n  folded\n  text\n---\nbody');
  assert.deepEqual(fm, { a: 'one', b: 'two words', c: ['x', 'y'], d: ['p', 'q'], e: 'folded text' });
});

test('estimate sums the always-on text, skill descriptions and agent descriptions', () => {
  const dir = makeRepo();
  const r = estimate(dir, 'skill-clarify');
  assert.equal(r.how, 'estimated chars/2.6');
  assert.deepEqual(r.breakdown.map((b) => [b.kind, b.tokens]), [
    ['always-on', 39],
    ['skill', 16 + 10],
    ['skill', 4 + 10],
    ['agent', 16 + 10],
  ]);
  assert.equal(r.tokens, 39 + 26 + 14 + 26);
  assert.equal(r.recorded, null);
  assert.equal(estimate(dir, 'tidy').recorded, null);
  const p = path.join(dir, 'catalog/skill-clarify.json');
  const e = readEntry(dir, 'skill-clarify');
  e.card.cost.tokens_always_on = { value: 7, how: 'measured /context' };
  fs.writeFileSync(p, JSON.stringify(e));
  assert.equal(estimate(dir, 'skill-clarify').recorded, 7);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('estimate throws on a missing source', () => {
  const dir = makeRepo();
  fs.rmSync(path.join(dir, 'payload/always-on/skill-clarify.md'));
  assert.throws(() => estimate(dir, 'skill-clarify'), /missing file/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--write changes only the card.cost token values and keeps key order and format', () => {
  const dir = makeRepo();
  const before = fs.readFileSync(path.join(dir, 'catalog/skill-clarify.json'), 'utf8');
  const r = spawnSync(process.execPath, [SCRIPT, 'skill-clarify', '--write', '--repo', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).tokens, 105);
  const after = fs.readFileSync(path.join(dir, 'catalog/skill-clarify.json'), 'utf8');
  const want = JSON.parse(before);
  want.card.cost.tokens_always_on = { value: 105, how: 'estimated chars/2.6' };
  want.card.cost.tokens_on_use = { value: estimateOnUse(dir, 'skill-clarify').tokens, how: 'estimated chars/2.6' };
  assert.equal(after, JSON.stringify(want, null, 2) + '\n');
  assert.deepEqual(Object.keys(JSON.parse(after)), Object.keys(JSON.parse(before)));
  assert.deepEqual(Object.keys(JSON.parse(after).card.cost), Object.keys(JSON.parse(before).card.cost));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--all prints every part and --write updates each file', () => {
  const dir = makeRepo();
  const r = spawnSync(process.execPath, [SCRIPT, '--all', '--write', '--repo', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).map((x) => [x.id, x.tokens]), [['skill-clarify', 105], ['tidy', 0]]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'catalog/tidy.json'), 'utf8')).card.cost.tokens_always_on, { value: 0, how: 'estimated chars/2.6' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--write keeps an always-on value set by hand only for a part with a plugin', () => {
  const dir = makeRepo();
  const file = path.join(dir, 'catalog/tidy.json');
  const e = JSON.parse(fs.readFileSync(file, 'utf8'));
  e.card.cost.tokens_always_on = { value: 2300, how: 'estimated chars/2.6' };
  for (const [plugins, expected] of [[[{ name: 'x' }], 2300], [[], 0]]) {
    fs.writeFileSync(file, JSON.stringify({ ...e, plugins }, null, 2));
    assert.equal(spawnSync(process.execPath, [SCRIPT, '--all', '--write', '--repo', dir], { encoding: 'utf8' }).status, 0);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).card.cost.tokens_always_on.value, expected);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('usage error exits 2', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});

test('estimateOnUse: full skill and agent text; 0 for text-only parts; unknown for hook, plugin and MCP parts', () => {
  const dir = makeRepo();
  const r = estimateOnUse(dir, 'skill-clarify');
  const len = (rel) => Math.ceil(fs.readFileSync(path.join(dir, rel), 'utf8').length / 2.6);
  assert.deepEqual(r.breakdown.map((b) => [b.kind, b.tokens]), [
    ['skill', len('payload/skills/s/SKILL.md')],
    ['skill', len('payload/skills/q/SKILL.md')],
    ['agent', len('payload/agents/ag.md')],
  ]);
  assert.equal(r.tokens, r.breakdown.reduce((a, b) => a + b.tokens, 0));
  assert.equal(r.how, 'estimated chars/2.6');
  assert.deepEqual(estimateOnUse(dir, 'tidy'), { tokens: 0, how: 'estimated chars/2.6', breakdown: [] });

  const put = (id, extra) => write(dir, `catalog/${id}.json`, JSON.stringify({ id, files: [], settings: [], ...extra }));
  write(dir, 'payload/settings/h.json', JSON.stringify({ hooks: { Stop: [] } }));
  write(dir, 'payload/settings/s.json', JSON.stringify({ model: 'x' }));
  put('hooked', { settings: ['payload/settings/h.json'] });
  put('plain-setting', { settings: ['payload/settings/s.json'] });
  put('plug', { plugins: [{ name: 'p', marketplace: 'a/b' }] });
  put('server', { mcp: [{ name: 'm', config: {} }] });
  for (const id of ['hooked', 'plug', 'server']) assert.deepEqual(estimateOnUse(dir, id), { tokens: null, how: 'not measured yet', breakdown: [] }, id);
  assert.equal(estimateOnUse(dir, 'plain-setting').tokens, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--write fills card.cost.tokens_on_use, and keeps a value set to unknown by hand', () => {
  const dir = makeRepo();
  const p = path.join(dir, 'catalog/skill-clarify.json');
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--all', '--write', '--repo', dir], { encoding: 'utf8' }).status, 0);
  const demo = JSON.parse(fs.readFileSync(p, 'utf8'));
  assert.deepEqual(demo.card.cost.tokens_on_use, { value: estimateOnUse(dir, 'skill-clarify').tokens, how: 'estimated chars/2.6' });
  assert.deepEqual(Object.keys(demo.card.cost).slice(0, 2), ['tokens_always_on', 'tokens_on_use']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'catalog/tidy.json'), 'utf8')).card.cost.tokens_on_use, { value: null, how: 'not measured yet' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('--write keeps a number set by hand when the script finds nothing to count', () => {
  const dir = makeRepo();
  const p = path.join(dir, 'catalog/tidy.json');
  const byHand = { value: 5000, how: 'estimated chars/2.6' };
  const e = readEntry(dir, 'tidy');
  e.card.cost.tokens_on_use = byHand;
  fs.writeFileSync(p, JSON.stringify(e, null, 2) + '\n');
  assert.equal(estimateOnUse(dir, 'tidy').tokens, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--all', '--write', '--repo', dir], { encoding: 'utf8' }).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(p, 'utf8')).card.cost.tokens_on_use, byHand);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('destsFor maps files, the always-on text and settings fragments to their destinations', () => {
  const e = entryV2('skill-clarify', {
    always_on: 'payload/always-on/skill-clarify.md',
    files: [{ src: 'payload/skills/s', dest: 'skills/s', mode: 'managed' }],
    settings: ['payload/settings/fragments/h.json'],
  });
  assert.deepEqual(destsFor([e], 'payload/skills/s/SKILL.md'), ['skills/s/SKILL.md']);
  assert.deepEqual(destsFor([e], 'payload/always-on/skill-clarify.md'), ['rules/claude-manners.md']);
  assert.deepEqual(destsFor([e], 'payload/settings/fragments/h.json'), ['settings.json']);
  assert.deepEqual(destsFor([e], 'payload/other.md'), []);
});

test('allIds lists the catalog files and readEntry reads one', () => {
  const dir = makeRepo();
  assert.deepEqual(allIds(dir), ['skill-clarify', 'tidy']);
  assert.equal(readEntry(dir, 'tidy').id, 'tidy');
  assert.throws(() => readEntry(dir, 'nope'), /no catalog entry/);
  fs.rmSync(dir, { recursive: true, force: true });
});
