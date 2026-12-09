import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChanges, compareTags, entriesBetween, entryFor, changesSummary } from '../../sync/lib/changes.mjs';

const TEXT = `# Changes

Some preamble.
- not an entry

## v2026.12.09.2 - 2026-12-09

- Second change
- Settings:
  - hooks: added
  - statusLine: set

## v2026.12.09.1 - 2026-12-09

- First change
- Another change

## v2026.12.03.2 - 2026-12-03

- Old change
`;

test('parseChanges reads entries in file order with lines and settings', () => {
  const list = parseChanges(TEXT);
  assert.deepEqual(list.map((e) => e.tag), ['v2026.12.09.2', 'v2026.12.09.1', 'v2026.12.03.2']);
  assert.equal(list[0].date, '2026-12-09');
  assert.deepEqual(list[0].lines, ['Second change']);
  assert.deepEqual(list[0].settings, ['hooks: added', 'statusLine: set']);
  assert.deepEqual(list[1].lines, ['First change', 'Another change']);
  assert.deepEqual(list[1].settings, []);
});

test('compareTags compares dotted numbers', () => {
  assert.ok(compareTags('v2026.12.09.2', 'v2026.12.09.1') > 0);
  assert.ok(compareTags('v2026.12.09.1', 'v2026.12.03.2') > 0);
  assert.ok(compareTags('v2026.12.09.10', 'v2026.12.09.9') > 0);
  assert.equal(compareTags('v2026.12.09.1', 'v2026.12.09.1'), 0);
});

test('entriesBetween', () => {
  const tags = (from, to) => entriesBetween(TEXT, from, to).map((e) => e.tag);
  assert.deepEqual(tags(null, 'v2026.12.09.1'), ['v2026.12.09.1']);
  assert.deepEqual(tags(null, 'v2026.12.09.5'), []);
  assert.deepEqual(tags('v2026.12.03.2', 'v2026.12.09.2'), ['v2026.12.09.2', 'v2026.12.09.1']);
  assert.deepEqual(tags('v2026.12.09.1', 'v2026.12.09.2'), ['v2026.12.09.2']);
  assert.deepEqual(tags('v2026.01.01.1', 'v2026.12.09.1'), ['v2026.12.09.1', 'v2026.12.03.2']);
  assert.deepEqual(tags('v2026.12.09.2', 'v2026.12.09.2'), []);
  assert.deepEqual(tags('v2026.12.03.2', 'v2026.12.09.7'), ['v2026.12.09.2', 'v2026.12.09.1']);
});

test('entryFor and changesSummary', () => {
  assert.equal(entryFor(TEXT, 'v2026.12.09.1').lines.length, 2);
  assert.equal(entryFor(TEXT, 'v1'), null);
  assert.deepEqual(changesSummary([entryFor(TEXT, 'v2026.12.09.2')]), ['v2026.12.09.2:', '- Second change', '- Settings:', '  - hooks: added', '  - statusLine: set']);
  assert.deepEqual(changesSummary([]), []);
});

test('malformed input does not throw and bad entries are skipped', () => {
  for (const bad of [undefined, null, '', 42, '## ', '## nope - x\n- a', '- a\n## v1 - bad date\n- b']) assert.deepEqual(parseChanges(bad), []);
  const mixed = '## bad heading\n- x\n## v2026.01.01.1 - 2026-01-01\n- ok\n';
  assert.deepEqual(parseChanges(mixed).map((e) => e.tag), ['v2026.01.01.1']);
  assert.deepEqual(entriesBetween('', null, 'v1'), []);
  assert.equal(entryFor(null, 'v1'), null);
});
