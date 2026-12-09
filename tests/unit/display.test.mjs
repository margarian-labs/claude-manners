import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partCard, unifiedDiff, riskyPointers, hookPointers } from '../../sync/lib/display.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

const set = (op, pointer, value, prev) => ({ kind: 'settings', op, pointer, value, prev });

test('diff snapshot', () => {
  const oldT = 'l1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9\nl10\nl11\nl12\n';
  const newT = 'l1\nL2\nl3\nl4\nl5\nl6\nl7\nl8\nl9\nl10\nl11\nl12\nl13\n';
  const d = unifiedDiff(oldT, newT, 'hooks/a.js');
  assert.equal(d.text, [
    '--- a/hooks/a.js',
    '+++ b/hooks/a.js',
    '@@ -1,5 +1,5 @@',
    ' l1',
    '-l2',
    '+L2',
    ' l3',
    ' l4',
    ' l5',
    '@@ -10,3 +10,4 @@',
    ' l10',
    ' l11',
    ' l12',
    '+l13',
  ].join('\n'));
  assert.deepEqual(d.added, ['L2', 'l13']);
});

test('diff: new file, removed file, no change, CRLF ignored, cap', () => {
  assert.equal(unifiedDiff('', 'a\nb\n', 'x', { oldMissing: true }).text, '--- /dev/null\n+++ b/x\n@@ -0,0 +1,2 @@\n+a\n+b');
  assert.equal(unifiedDiff('a\nb\n', '', 'x', { newMissing: true }).text, '--- a/x\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-a\n-b');
  assert.equal(unifiedDiff('a\r\nb\r\n', 'a\nb\n', 'x').changed, false);
  const big = Array.from({ length: 300 }, (_, i) => 'n' + i).join('\n');
  const t = unifiedDiff('', big, 'x', { oldMissing: true }).text.split('\n');
  assert.equal(t.length, 2 + 200 + 1);
  assert.equal(t[t.length - 1], '... 101 more lines');
});

test('riskyPointers gates only bypass-mode; hookPointers lists hook changes', () => {
  const plan = { ops: [set('add', '/env/A', 1), set('add', '/permissions/allow', []), set('add', '/hooks/Stop', []), set('add', '/apiKeyHelper', 'x'), set('add', '/mcpServers/m', {}), set('add', '/model', 'x'), set('keep', '/env/K', 1), set('keep', '/hooks/K', [])] };
  assert.deepEqual(riskyPointers(plan, 'bypass-mode'), ['/env/A', '/permissions/allow', '/hooks/Stop', '/apiKeyHelper', '/mcpServers/m', '/model']);
  assert.deepEqual(riskyPointers(plan, 'setting-utf8'), []);
  assert.deepEqual(riskyPointers(plan), []);
  assert.deepEqual(hookPointers(plan), ['/hooks/Stop']);
  assert.deepEqual(riskyPointers({ ops: [{ kind: 'mcp', name: 'srv' }] }, 'bypass-mode'), []);
  assert.deepEqual(riskyPointers({ ops: [set('change', '/hooks/Stop/1/hooks/0', '(removed)')] }, 'bypass-mode'), []);
});

const withCard = (card, extra = {}) => entryV2('skill-clarify', { title: 'Clarify', level: 'recommended', card: { ...entryV2('skill-clarify').card, ...card }, ...extra });
const cost = (over) => ({ ...entryV2('skill-clarify').card.cost, ...over });
const lineOf = (text, label) => text.split('\n').find((l) => l.startsWith(`${label}: `));

test('partCard: the full card with measured numbers, installs, network and project writes', () => {
  const e = withCard({
    what: 'Asks the open questions first.', when: 'Before a large task.', gain: 'Fewer wrong turns.',
    cost: cost({ tokens_always_on: { value: 188, how: 'estimated chars/2.6' }, tokens_on_use: { value: 1225, how: 'measured /context' }, disk: 'About 40 KB', installs: ['Python', 'ffmpeg'], network: 'Downloads a model', writes_to_projects: ['DESIGN.md'] }),
    example: 'You say: build a login page.',
  });
  assert.equal(partCard(e), [
    'Clarify (recommended)',
    'What it is: Asks the open questions first.',
    'When: Before a large task.',
    'Gain: Fewer wrong turns.',
    'Cost: about 188 tokens in every session, about 1,225 tokens when it is used. Disk: About 40 KB. Needs installed: Python, ffmpeg. Network: Downloads a model. Writes to projects: DESIGN.md.',
    'Example: You say: build a login page.',
  ].join('\n'));
});

test('partCard: not measured values are said so, none and empty lists are left out, no example line without one', () => {
  const text = partCard(entryV2('skill-clarify'));
  assert.equal(lineOf(text, 'Cost'), 'Cost: session cost not measured, cost when used not measured. Disk: Not measured.');
  assert.ok(!text.includes('Example:') && !text.includes('Network:') && !text.includes('Needs installed:'));
  assert.deepEqual(text.split('\n').map((l) => l.split(':')[0]), ['Part skill-clarify (optional)', 'What it is', 'When', 'Gain', 'Cost']);
});

test('partCard: zero tokens read as no tokens, one measured side can sit next to an unmeasured one', () => {
  const zero = withCard({ cost: cost({ tokens_always_on: { value: 0, how: 'estimated chars/4' }, tokens_on_use: { value: 0, how: 'estimated chars/4' } }) });
  assert.ok(lineOf(partCard(zero), 'Cost').startsWith('Cost: no tokens in every session, no tokens when it is used. '));
  const mixed = withCard({ cost: cost({ tokens_always_on: { value: 882, how: 'estimated chars/2.6' } }) });
  assert.ok(lineOf(partCard(mixed), 'Cost').startsWith('Cost: about 882 tokens in every session, cost when used not measured. '));
});

test('partCard never writes an em or en dash and has no trailing newline', () => {
  const text = partCard(withCard({ example: 'x' }));
  assert.ok(!text.endsWith('\n'));
  assert.ok(!new RegExp('[' + String.fromCharCode(0x2014) + String.fromCharCode(0x2013) + ']').test(text));
});
