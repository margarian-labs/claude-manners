import test from 'node:test';
import assert from 'node:assert/strict';
import { PACKS } from '../../sync/lib/catalog.mjs';
import { decidedLevel, flagParts, forgetPacks, heldLevel, hiddenParts, livePacks, packFlags, packQuestion, packsAfterAskAgain, packsAfterNever, packsLine, recordHeld, recordPacks } from '../../sync/lib/packs.mjs';

const TOKENS = { 'plugin-claude-security': 2300 };
const entry = (id, over = {}) => ({ id, title: id, parent: null, needs: [], card: { what: `${id} what`, cost: { tokens_always_on: { value: TOKENS[id] ?? 10 } } }, ...over });
const ALL = Object.values(PACKS).flatMap((p) => [...p.minimum, ...p.full, ...p.tools]);
const catalog = (ids = ALL) => new Map(ids.map((id) => [id, entry(id, id === 'skill-code-full' ? { parent: 'skill-code' } : {})]));
const state = (installed = [], over = {}) => ({ parts: Object.fromEntries(installed.map((id) => [id, { installed: true }])), never_ask: [], packs: {}, ...over });
const ctx = (s, cat = catalog(), blocked = {}) => ({ state: s, cat, pitchOf: (id) => `${id} pitch`, blockedBy: (ids) => new Map(ids.filter((id) => blocked[id]).map((id) => [id, blocked[id]])) });
const choices = (q) => q.options.map((o) => o.choice);
const CODE = [...PACKS.code.minimum, ...PACKS.code.full];
const SECURITY = [...PACKS.security.minimum, ...PACKS.security.full];

test('a pack is live only when all its minimum and full parts are in the catalog', () => {
  assert.deepEqual(livePacks(catalog()), ['behavior', 'code', 'ui', 'security']);
  assert.deepEqual(livePacks(catalog(ALL.filter((id) => id !== 'skill-code-full'))), ['behavior', 'ui', 'security']);
  assert.equal(livePacks(catalog(ALL.filter((id) => id !== 'tool-skillspector'))).includes('security'), true);
});

test('the held level ignores the outside tools', () => {
  assert.equal(heldLevel(state(), 'security'), 'none');
  assert.equal(heldLevel(state(PACKS.security.minimum), 'security'), 'minimum');
  assert.equal(heldLevel(state(SECURITY), 'security'), 'full');
  assert.equal(heldLevel(state(PACKS.code.full), 'code'), 'none');
});

test('a pack is decided by its record, its held level or never marks', () => {
  assert.equal(decidedLevel(state(), 'code'), null);
  assert.equal(decidedLevel(state([], { packs: { code: 'none' } }), 'code'), 'none');
  assert.equal(decidedLevel(state(PACKS.code.minimum), 'code'), 'minimum');
  assert.equal(decidedLevel(state(CODE, { packs: { code: 'minimum' } }), 'code'), 'full');
  assert.equal(decidedLevel(state([], { never_ask: CODE }), 'code'), 'none');
  assert.equal(decidedLevel(state([], { never_ask: PACKS.code.minimum }), 'code'), null);
  assert.equal(decidedLevel(state(CODE, { packs: { code: 'ask' } }), 'code'), null);
});

test('flags are checked and name the parts to add', () => {
  assert.throws(() => packFlags((key) => (key === 'code' ? 'later' : undefined)), /--code needs none, minimum, full or decline/);
  assert.deepEqual(packFlags((key) => (key === 'ui' ? 'full' : undefined)), { ui: 'full' });
  assert.deepEqual(flagParts({ code: 'minimum', ui: 'none', security: 'decline' }, catalog()), PACKS.code.minimum);
  assert.deepEqual(flagParts({ security: 'full' }, catalog(ALL.filter((id) => id !== 'tool-skillspector'))), [...SECURITY, 'plugin-claude-security']);
});

test('none records nothing, decline records the answer', () => {
  const s = state();
  assert.equal(recordPacks(s, catalog(), { code: 'none', ui: 'decline' }), true);
  assert.deepEqual(s.packs, { ui: 'none' });
  assert.equal(recordPacks(s, catalog(), { code: 'none', ui: 'decline' }), false);
});

test('an update keeps the level a person already holds, so a later part of it is offered', () => {
  const s = state(CODE);
  recordPacks(s, catalog(), {});
  assert.deepEqual(s.packs, { code: 'full' });
  delete s.parts['skill-code-full'];
  assert.equal(hiddenParts(s, catalog(), {}).has('skill-code-full'), false);
});

test('parts are hidden while the pack is open or above the decided level', () => {
  const open = hiddenParts(state(), catalog(), {});
  assert.equal(CODE.every((id) => open.has(id)), true);
  const low = hiddenParts(state([], { packs: { security: 'minimum' } }), catalog(), {});
  assert.deepEqual([...PACKS.security.minimum, ...PACKS.security.full, ...PACKS.security.tools].filter((id) => !low.has(id)), PACKS.security.minimum);
  const full = hiddenParts(state(SECURITY), catalog(), {});
  assert.equal(PACKS.security.tools.some((id) => full.has(id)), false);
  assert.equal(hiddenParts(state(), catalog(), { code: 'full' }).has('skill-code-full'), false);
});

test('a first question offers none, minimum and full', () => {
  const q = packQuestion(ctx(state()), 'code', 'first');
  assert.deepEqual(choices(q), ['decline', 'minimum', 'full']);
  assert.equal(q.flag, '--code');
  assert.equal(q.options[0].label, 'None');
  assert.deepEqual(q.options[2].parts, CODE);
  assert.match(q.options[1].description, /^Recommended\. Adds skill-code\. About 10 tokens/);
});

test('an update question also offers never, and nothing once the pack is decided', () => {
  assert.deepEqual(choices(packQuestion(ctx(state()), 'code', 'update')), ['decline', 'minimum', 'full', 'never']);
  assert.equal(packQuestion(ctx(state(PACKS.code.minimum)), 'code', 'update'), null);
  const some = packQuestion(ctx(state(['skill-pr-description'])), 'code', 'update');
  assert.equal(some.options[0].label, 'Keep what I have');
  assert.equal(some.options[2].parts.includes('skill-pr-description'), false);
});

test('tools are named apart and their tokens are not in the sum', () => {
  const full = packQuestion(ctx(state()), 'security', 'first').options[2];
  assert.match(full.description, /Outside tools, each after its own yes: plugin-claude-security \(about 2,300 tokens more\)/);
  assert.match(full.description, /About 20 tokens in every session/);
});

test('a blocked part is named and left out', () => {
  const q = packQuestion(ctx(state(), catalog(), { 'skill-code': 'you already have your own skills/code-craft' }), 'code', 'first');
  assert.deepEqual(choices(q), ['decline', 'full']);
  assert.match(q.options[1].description, /Not available here: skill-code \(you already have your own skills\/code-craft\)/);
});

test('change mode shows the level now and what each other level adds or removes', () => {
  const q = packQuestion(ctx(state(CODE)), 'code', 'change');
  assert.deepEqual(choices(q), ['keep', 'none', 'minimum']);
  assert.equal(q.options[0].label, 'Full (now)');
  assert.deepEqual(q.options[2].remove.sort(), [...PACKS.code.full].sort());
  assert.match(q.options[2].description, /Saves about 30 tokens/);
  const up = packQuestion(ctx(state(PACKS.code.minimum)), 'code', 'change');
  assert.deepEqual(choices(up), ['keep', 'none', 'full', 'never']);
});

test('lowering a pack also names installed parts that need a removed one', () => {
  const cat = catalog();
  cat.set('bypass-mode', entry('bypass-mode', { parent: 'away-mode' }));
  const held = [...PACKS.behavior.minimum, 'bypass-mode'];
  const none = packQuestion(ctx(state(held), cat), 'behavior', 'change').options.find((o) => o.choice === 'none');
  assert.equal(none.remove.includes('bypass-mode'), true);
});

test('change mode on an open pack answers it, so it is not asked again', () => {
  const q = packQuestion(ctx(state()), 'code', 'change');
  assert.equal(q.options[0].choice, 'decline');
  assert.equal(q.options.length, 4);
});

test('ask again reopens a decided pack until it is answered', () => {
  const s = state(CODE, { packs: { ui: 'none' } });
  assert.deepEqual(packsAfterAskAgain(s, catalog(), []), { ui: 'ask' });
  assert.deepEqual(packsAfterAskAgain(s, catalog(), ['skill-code-full']), { ui: 'none', code: 'ask' });
  s.packs = { ui: 'ask' };
  assert.notEqual(packQuestion(ctx(s), 'ui', 'update'), null);
  recordPacks(s, catalog(), { ui: 'none' });
  assert.equal(s.packs.ui, 'ask');
  recordPacks(s, catalog(), { ui: 'decline' });
  assert.equal(s.packs.ui, 'none');
});

test('a never answer closes a pack that was reopened', () => {
  const s = state([], { packs: { code: 'ask' } });
  assert.deepEqual(packsAfterNever(s, CODE), {});
  assert.deepEqual(packsAfterNever(s, ['skill-code']), { code: 'ask' });
});

test('a removed part lowers the record, a rollback asks again', () => {
  const s = state(PACKS.code.minimum, { packs: { code: 'full', ui: 'none' } });
  recordHeld(s, ['code']);
  assert.deepEqual(s.packs, { code: 'minimum', ui: 'none' });
  forgetPacks(s, ['skill-code']);
  assert.deepEqual(s.packs, { code: 'ask', ui: 'none' });
});

test('the packs line names every level', () => {
  assert.equal(packsLine(state(CODE, { packs: { ui: 'none' } }), catalog()), 'Packs: Behavior not chosen yet, Code Full, UI/UX None, Security not chosen yet. Say "sync my setup, change my packs" to change them.');
});
