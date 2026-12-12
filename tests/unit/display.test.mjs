import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partCard, unifiedDiff, riskyPointers, hookPointers, previewCard, choicePreview, cardBlock, cardList } from '../../sync/lib/display.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog, loadPitches } from '../../sync/lib/catalog.mjs';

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
    'Cost: about 188 tokens in every session (estimated), about 1,225 tokens when it is used. Disk: About 40 KB. Needs installed: Python, ffmpeg. Network: Downloads a model. Writes to projects: DESIGN.md.',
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
  assert.ok(lineOf(partCard(zero), 'Cost').startsWith('Cost: nothing in every session, nothing when it is used. '));
  const mixed = withCard({ cost: cost({ tokens_always_on: { value: 882, how: 'estimated chars/2.6' } }) });
  assert.ok(lineOf(partCard(mixed), 'Cost').startsWith('Cost: about 882 tokens in every session (estimated), cost when used not measured. '));
});

test('partCard never writes an em or en dash and has no trailing newline', () => {
  const text = partCard(withCard({ example: 'x' }));
  assert.ok(!text.endsWith('\n'));
  assert.ok(!new RegExp('[' + String.fromCharCode(0x2014) + String.fromCharCode(0x2013) + ']').test(text));
});

const prow = (extra = {}) => ({ title: 'Part x', pitch: 'A short pitch.', level: 'optional', card: entryV2('tidy').card, ...extra });
const WHAT = 'Does one small thing for the person.';

test('previewCard: title, pitch, When and Costs, no Recommended line for an optional part', () => {
  assert.equal(previewCard(prow()), ['**Part x**', 'A short pitch.', '', 'When: Used when the person asks for it.', 'Costs: Not measured.'].join('\n'));
  assert.ok(!previewCard(prow({ level: 'core' })).includes('Recommended'));
});

test('previewCard: Recommended line only for recommended parts, card.what when there is no pitch', () => {
  assert.equal(previewCard(prow({ level: 'recommended', pitch: null })), ['**Part x**', WHAT, '', 'Recommended', 'When: Used when the person asks for it.', 'Costs: Not measured.'].join('\n'));
  assert.equal(previewCard(prow({ pitch: '' })).split('\n')[1], WHAT);
});

test('previewCard: Costs joins disk, installs, network and project writes', () => {
  const base = prow().card;
  const card = { ...base, cost: { ...base.cost, disk: 'About 2 MB.', installs: ['ffmpeg', 'yt-dlp'], network: 'Pages you ask for', writes_to_projects: ['notes.md', 'docs/'] } };
  assert.equal(previewCard(prow({ card })).split('\n').at(-1), 'Costs: About 2 MB. Installs ffmpeg, yt-dlp. Network: Pages you ask for. Writes to projects: notes.md; docs/.');
  const quiet = { ...base, cost: { ...base.cost, disk: 'About 2 MB.', network: 'None. Local only.' } };
  assert.equal(previewCard(prow({ card: quiet })).split('\n').at(-1), 'Costs: About 2 MB.');
});

test('previewCard: no Costs line when nothing costs, never more than 8 lines', () => {
  const base = prow().card;
  const card = { ...base, cost: { ...base.cost, disk: '' } };
  assert.ok(!previewCard(prow({ card })).includes('Costs:'));
  const full = { ...base, cost: { ...base.cost, installs: ['a'], network: 'Web', writes_to_projects: ['b'] } };
  assert.ok(previewCard(prow({ level: 'recommended', card: full })).split('\n').length <= 8);
});

test('choicePreview: one line per row with the pitch, card.what when there is none', () => {
  const rows = [prow({ title: 'A', pitch: 'Pa.' }), prow({ title: 'B', pitch: null })];
  assert.equal(choicePreview('Core only', rows), ['**Core only**', '- A: Pa.', `- B: ${WHAT}`].join('\n'));
  assert.equal(choicePreview('Empty', []), '**Empty**');
});

test('choicePreview: 11 rows fit in 12 lines, more rows end with an "and n more" line', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => prow({ title: `P${i + 1}`, pitch: `Pitch ${i + 1}.` }));
  assert.equal(choicePreview('T', many(11)).split('\n').length, 12);
  const t = choicePreview('T', many(15)).split('\n');
  assert.equal(t.length, 12);
  assert.equal(t[10], '- P10: Pitch 10.');
  assert.equal(t[11], '- and 5 more');
});

test('every real part gives a preview of at most 8 lines that carries its pitch', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const pitches = loadPitches(root);
  const cat = loadCatalog(root);
  assert.ok(cat.size > 0);
  for (const [id, e] of cat) {
    assert.ok(typeof pitches[id] === 'string', id);
    const t = previewCard({ title: e.title, pitch: pitches[id], level: e.level, card: e.card });
    assert.ok(t.split('\n').length <= 8, id);
    assert.ok(t.split('\n')[1] === pitches[id], id);
  }
});

test('previewCard: the network line is hidden for plain None and shown when None has an exception', () => {
  const base = prow().card;
  const withNet = (network) => ({ ...base, cost: { ...base.cost, network } });
  assert.ok(!previewCard(prow({ card: withNet('None') })).includes('Network:'));
  assert.ok(!previewCard(prow({ card: withNet('None. Local only.') })).includes('Network:'));
  assert.ok(previewCard(prow({ card: withNet('None, except Wikimedia photos') })).includes('Network: None, except Wikimedia photos'));
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const real = loadCatalog(root).get('skill-real-design');
  const t = previewCard({ title: real.title, pitch: null, level: real.level, card: real.card });
  assert.ok(t.includes('Network: None, except library photos from Wikimedia Commons when a build saves them'));
  assert.ok(t.split('\n').length <= 8);
});

test('previewCard: a token with angle brackets is wrapped in backticks', () => {
  const base = prow().card;
  const card = { ...base, cost: { ...base.cost, writes_to_projects: ['docs/specs/<date>-<topic>-design.md', 'notes.md'] } };
  assert.equal(previewCard(prow({ card })).split('\n').at(-1), 'Costs: Not measured. Writes to projects: `docs/specs/<date>-<topic>-design.md`; notes.md.');
  assert.equal(previewCard(prow({ pitch: 'Use <id> to add.' })).split('\n')[1], 'Use `<id>` to add.');
});

test('cardBlock: title, pitch and Adds lines', () => {
  const card = prow().card;
  assert.equal(cardBlock({ title: 'Handoff', pitch: 'Move a big session into a fresh one.', card, adds: 'skill handoff' }), '▸ Handoff\n  Move a big session into a fresh one.\n  Adds: skill handoff');
  assert.equal(cardBlock({ title: 'Handoff', pitch: 'Move it.', card, adds: 'skill handoff', recommended: true }).split('\n')[0], '▸ Handoff (recommended)');
  assert.equal(cardBlock({ title: 'x', pitch: 'p', card, adds: 'a', recommended: false }).split('\n')[0], '▸ x');
});

test('cardBlock: two lines without adds, card.what when there is no pitch', () => {
  const card = prow().card;
  assert.equal(cardBlock({ title: 'x', pitch: 'p', card, adds: '' }), '▸ x\n  p');
  assert.equal(cardBlock({ title: 'x', card }), `▸ x\n  ${card.what}`);
  assert.equal(cardBlock({ title: 'x', pitch: null, card, adds: 'a' }).split('\n')[1], `  ${card.what}`);
});

test('cardList: header, blank line, blocks one blank line apart, then a footer after a blank line', () => {
  assert.equal(cardList('H', ['a\nb', 'c'], 'F'), 'H\n\na\nb\n\nc\n\nF');
  assert.equal(cardList('H', ['a', 'b'], ''), 'H\n\na\n\nb');
  assert.equal(cardList('H', ['a'], undefined), 'H\n\na');
  assert.equal(cardList('H', [], ''), 'H');
});
