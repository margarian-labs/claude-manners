import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { footprint, validateStory, model, render, problems, partsHtml, startsHtml, flagsHtml, momentsHtml, hiddenFromSite } from '../../owner/build-site.mjs';
import { PART_IDS } from '../../sync/lib/catalog.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function makeRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-site-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

const part = (over = {}) => ({
  id: 'p1', title: 'A <b> & "c"', group: 'rules', level: 'recommended', use: 'you', trigger: 'Say <go> & "now"',
  summary: 'sum', when: 'b & c', gain: 'x < y', use_cases: ['case "1" <i>'], affects: 'aff', cost: 'cost', needs: '',
  tokens_always_on: 12, tokens_on_use: null, ...over,
});

test('generated html escapes <, & and "', () => {
  const parts = partsHtml([part()]);
  assert.ok(parts.includes('A &lt;b&gt; &amp; &quot;c&quot;'));
  assert.ok(parts.includes('Say &lt;go&gt; &amp; &quot;now&quot;'));
  assert.ok(parts.includes('case &quot;1&quot; &lt;i&gt;'));
  assert.ok(!parts.includes('<b>') && !parts.includes('<go>'));
  const starts = startsHtml([part()]);
  assert.ok(starts.includes('A &lt;b&gt; &amp; &quot;c&quot;') && starts.includes('Say &lt;go&gt;') && !starts.includes('<i>'));
  const flags = flagsHtml([{ flag: '-x"', does: 'a <b> & c' }]);
  assert.ok(flags.includes('data-flag="-x&quot;"') && flags.includes('a &lt;b&gt; &amp; c'));
  const moments = momentsHtml([{ id: 'm', event: null, title: '<t>', what: '& "w"', actor: 'you', parts: [{ id: 'p1', title: 'T & <>', does: '"d"' }] }]);
  assert.ok(moments.includes('&lt;t&gt;') && moments.includes('&amp; &quot;w&quot;') && moments.includes('T &amp; &lt;&gt;') && moments.includes('&quot;d&quot;'));
  assert.ok(moments.includes('data-event=""'));
});

test('a part without a trigger has no start line; tokens that are not counted or zero show a dash', () => {
  const html = partsHtml([part({ use: 'auto', trigger: '', tokens_always_on: null })]);
  assert.ok(!html.includes('You start it by'));
  assert.ok(html.includes('<span class="part__cost measured">-</span>'));
  assert.ok(partsHtml([part({ tokens_always_on: 0 })]).includes('<span class="part__cost measured">-</span>'));
  assert.ok(partsHtml([part()]).includes('<dt>You start it by</dt>'));
  assert.ok(partsHtml([part()]).includes('12 tokens'));
});

test('footprint counts files, settings keys and skill references', () => {
  const dir = makeRepo({
    'src/folder/a.md': 'a', 'src/folder/sub/b.md': 'b', 'src/one.txt': '1',
    'src/skill/SKILL.md': 's', 'src/skill/extra.md': 'e', 'src/bare/SKILL.md': 's',
    'set/x.json': JSON.stringify({ hooks: {}, statusLine: {} }), 'set/y.json': JSON.stringify({ hooks: {}, env: {} }),
  });
  const byId = new Map();
  assert.equal(footprint(dir, { files: [{ src: 'src/folder', dest: 'tools/f' }] }, byId).files, 2);
  assert.equal(footprint(dir, { files: [{ src: 'src/one.txt', dest: 'tools/one.txt' }] }, byId).files, 1);
  assert.deepEqual(footprint(dir, { settings: ['set/x.json', 'set/y.json'] }, byId).settings, ['hooks', 'statusLine', 'env']);
  assert.equal(footprint(dir, { files: [{ src: 'src/skill', dest: 'skills/s' }] }, byId).references, true);
  assert.equal(footprint(dir, { files: [{ src: 'src/bare', dest: 'skills/b' }] }, byId).references, false);
  assert.equal(footprint(dir, { files: [{ src: 'src/folder', dest: 'tools/f' }] }, byId).references, false);
  assert.equal(footprint(dir, { always_on: 'payload/always-on/x.md' }, byId).rules, 1);
  assert.equal(footprint(dir, { always_on: null }, byId).rules, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

const MOMENTS = [['every-session', null], ['session-start', 'SessionStart'], ['prompt', 'UserPromptSubmit'], ['skill-fits', null],
  ['tool-call', 'PreToolUse'], ['permission', 'PermissionRequest'], ['notification', 'Notification'], ['compaction', 'PreCompact'], ['stop', 'Stop']];
const PARTS = { 'every-session': ['c'], 'skill-fits': ['c'], 'session-start': ['a'], stop: ['a', 'b'] };
const goodStory = () => ({ moments: MOMENTS.map(([id, event]) => ({ id, event, title: 'T', what: 'W', actor: 'setup', parts: (PARTS[id] ?? []).map((p) => ({ id: p, does: 'D' })) })) });

test('validateStory accepts a correct story and names each mistake', () => {
  const dir = makeRepo({
    's/a.json': JSON.stringify({ hooks: { SessionStart: [], Stop: [] } }),
    's/b.json': JSON.stringify({ hooks: { Stop: [] } }),
  });
  const entries = [{ id: 'a', settings: ['s/a.json'] }, { id: 'b', settings: ['s/b.json'] }, { id: 'c' }];
  const check = (change) => { const s = goodStory(); change(s.moments); return validateStory(dir, s, entries); };
  const has = (errs, re) => assert.ok(errs.some((e) => re.test(e)), errs.join('\n'));
  assert.deepEqual(validateStory(dir, goodStory(), entries), []);
  has(check((m) => { m[8].parts.pop(); }), /stop: missing parts with a Stop hook: b/);
  has(check((m) => { m[1].parts.push({ id: 'b', does: 'D' }); }), /session-start: parts without a SessionStart hook: b/);
  has(check((m) => { [m[0], m[1]] = [m[1], m[0]]; }), /in that order/);
  has(check((m) => { m[0].parts[0].does = 'x'.repeat(111); }), /every-session: c does must be/);
  has(check((m) => { m[3].parts.push({ id: 'zzz', does: 'D' }); }), /skill-fits: unknown part zzz/);
  const flagged = (flags) => validateStory(dir, { ...goodStory(), flags }, entries);
  assert.deepEqual(flagged([{ flag: '-d', does: 'Discuss only.' }]), []);
  has(flagged([{ flag: 'd', does: 'x' }]), /flags must be a list/);
  has(flagged([{ flag: '-d', does: ' ' }]), /flags must be a list/);
  fs.rmSync(dir, { recursive: true, force: true });
});

const FRAGMENT = (events) => JSON.stringify({ hooks: Object.fromEntries(events.map((ev) => [ev, []])) });

function siteRepo() {
  const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'owner/site/story.json'), 'utf8'));
  const events = new Map();
  for (const m of story.moments) for (const p of m.parts) if (m.event) events.set(p.id, [...(events.get(p.id) ?? []), m.event]);
  const ids = new Set(['core', 'sync-engine', ...story.moments.flatMap((m) => m.parts.map((p) => p.id))]);
  const dir = makeRepo({});
  for (const id of ids) {
    const extra = { title: `Title of ${id}` };
    if (events.has(id)) {
      fs.mkdirSync(path.join(dir, 'payload/settings/fragments'), { recursive: true });
      fs.writeFileSync(path.join(dir, `payload/settings/fragments/${id}.json`), FRAGMENT(events.get(id)));
      extra.settings = [`payload/settings/fragments/${id}.json`];
    }
    if (id === 'core') extra.level = 'core';
    fs.mkdirSync(path.join(dir, 'catalog'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', `${id}.json`), JSON.stringify(entryV2(id, extra)));
  }
  fs.cpSync(path.join(ROOT, 'owner/site'), path.join(dir, 'owner/site'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'sync/lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'sync/lib/display.mjs'), path.join(dir, 'sync/lib/display.mjs'));
  return { dir, ids };
}

test('story.json uses only part ids of the v2 catalog and carries the flags', () => {
  const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'owner/site/story.json'), 'utf8'));
  for (const m of story.moments) for (const p of m.parts) assert.ok(PART_IDS.has(p.id), `${m.id}: ${p.id}`);
  assert.ok(story.flags.length >= 8);
  assert.ok(story.flags.every((x) => /^-[a-z]+$/.test(x.flag) && x.does));
});

test('model from v2 entries: card fields, question groups in catalog order, sync-engine hidden, no problems', async () => {
  const { dir, ids } = siteRepo();
  try {
    const m = await model(dir);
    assert.deepEqual(m.parts.map((p) => p.id).sort(), [...ids].filter((id) => id !== 'sync-engine').sort());
    assert.equal(new Set(m.parts.map((p) => p.id)).size, m.parts.length);
    assert.equal(m.parts[0].id, 'core');
    assert.deepEqual(m.groups.slice(0, 2), ['core', 'outside']);
    const p = m.parts.find((x) => x.id === 'away-mode');
    assert.equal(p.group, 'away-mode');
    assert.equal(p.summary, 'Does one small thing for the person.');
    assert.equal(p.when, 'Used when the person asks for it.');
    assert.equal(p.gain, 'Saves a few minutes each time.');
    assert.equal(p.trigger, 'The user asks for this part by name.');
    assert.equal(p.use, 'auto');
    assert.equal(p.cost, 'session cost not measured, cost when used not measured. Disk: Not measured.');
    assert.equal(p.tokens_always_on, null);
    assert.equal(m.parts.find((x) => x.id === 'skill-clarify').use, 'you');
    assert.ok(m.flags.length >= 8);
    assert.equal(m.stats.parts, m.parts.length);
    assert.equal(m.stats.auto + m.stats.you, m.stats.parts);
    const html = partsHtml(m.parts);
    for (const x of m.parts) assert.equal(html.split(`id="part-${x.id}"`).length, 2, x.id);
    assert.deepEqual(await problems(dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('model carries measured tokens and the card cost into the page data', async () => {
  const dir = makeRepo({});
  fs.mkdirSync(path.join(dir, 'catalog'));
  const base = entryV2('skill-clarify');
  const cost = { ...base.card.cost, tokens_always_on: { value: 1200, how: 'measured /context' }, tokens_on_use: { value: 300, how: 'estimated chars/4' }, installs: ['Python'] };
  fs.writeFileSync(path.join(dir, 'catalog/skill-clarify.json'), JSON.stringify(entryV2('skill-clarify', { level: 'recommended', card: { ...base.card, cost, example: 'You say: go.' } })));
  fs.mkdirSync(path.join(dir, 'sync/lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'sync/lib/display.mjs'), path.join(dir, 'sync/lib/display.mjs'));
  try {
    const m = await model(dir);
    assert.equal(m.parts[0].tokens_always_on, 1200);
    assert.equal(m.parts[0].tokens_on_use, 300);
    assert.deepEqual(m.parts[0].use_cases, ['You say: go.']);
    assert.ok(m.parts[0].cost.startsWith('about 1,200 tokens in every session, about 300 tokens when it is used.'));
    assert.equal(m.stats['tokens-recommended'], 1200);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a part whose only settings fragment is permissions is started by the person; other settings make it automatic', async () => {
  const dir = makeRepo({});
  fs.mkdirSync(path.join(dir, 'catalog'));
  fs.mkdirSync(path.join(dir, 'payload/settings/fragments'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'payload/settings/fragments/p-deny.json'), '{"permissions":{"deny":["Agent(x)"]}}');
  fs.writeFileSync(path.join(dir, 'payload/settings/fragments/p-env.json'), '{"env":{"A":"1"}}');
  fs.writeFileSync(path.join(dir, 'catalog/skill-clarify.json'), JSON.stringify(entryV2('skill-clarify', { settings: ['payload/settings/fragments/p-deny.json'] })));
  fs.writeFileSync(path.join(dir, 'catalog/away-mode.json'), JSON.stringify(entryV2('away-mode', { settings: ['payload/settings/fragments/p-env.json'] })));
  fs.mkdirSync(path.join(dir, 'sync/lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'sync/lib/display.mjs'), path.join(dir, 'sync/lib/display.mjs'));
  try {
    const m = await model(dir);
    assert.equal(m.parts.find((x) => x.id === 'skill-clarify').use, 'you');
    assert.equal(m.parts.find((x) => x.id === 'away-mode').use, 'auto');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('hiddenFromSite hides sync-engine only', () => {
  assert.equal(hiddenFromSite({ id: 'sync-engine' }), true);
  assert.equal(hiddenFromSite({ id: 'core' }), false);
  assert.equal(hiddenFromSite({ id: 'skill-clarify', needs: [] }), false);
});

test('render from v2 entries is deterministic, has no carriage returns and no preview of core', async () => {
  const { dir } = siteRepo();
  try {
    const a = await render(dir);
    assert.equal(await render(dir), a);
    assert.ok(!a.includes('\r'));
    assert.ok(!a.includes('Install Title of core?'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('attribute values and ids are escaped too', () => {
  const evil = 'a"><img src=x onerror=alert(1)>';
  const html = [
    partsHtml([part({ id: evil, group: evil, level: evil, use: evil, tokens_always_on: evil })]),
    startsHtml([part({ id: evil })]),
    momentsHtml([{ id: evil, event: evil, title: 't', what: 'w', actor: evil, parts: [{ id: evil, title: 'T', does: 'd' }] }]),
  ].join('\n');
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes(evil));
  assert.ok(html.includes('data-id="a&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"'));
  assert.ok(html.includes('href="#part-a&quot;&gt;&lt;img'));
});

test('render escapes a script tag in a catalog text and in every other catalog string', async () => {
  const hostile = '<script>alert(1)</script>';
  const base = entryV2('skill-clarify');
  const entry = entryV2('skill-clarify', {
    title: hostile, use_when: hostile,
    card: { what: hostile, when: hostile, gain: hostile, cost: { ...base.card.cost, disk: hostile, installs: [hostile], network: hostile, writes_to_projects: [hostile] }, example: hostile },
  });
  const dir = makeRepo({ 'catalog/skill-clarify.json': JSON.stringify(entry) });
  fs.mkdirSync(path.join(dir, 'sync/lib'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'sync/lib/display.mjs'), path.join(dir, 'sync/lib/display.mjs'));
  const html = await render(dir);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  const lt = `${String.fromCharCode(92)}u003c`;
  assert.ok(html.includes(`${lt}script>alert(1)${lt}/script>`));
  assert.equal(html.split('<script').length - 1, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('token stats are null when no cost is measured and a sum when one is', async () => {
  const mk = async (values) => {
    const dir = makeRepo({});
    fs.mkdirSync(path.join(dir, 'catalog'));
    fs.mkdirSync(path.join(dir, 'sync/lib'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'sync/lib/display.mjs'), path.join(dir, 'sync/lib/display.mjs'));
    values.forEach((v, i) => {
      const id = ['skill-clarify', 'skill-research'][i];
      const base = entryV2(id);
      const cost = { ...base.card.cost, tokens_always_on: { value: v, how: 'x' } };
      fs.writeFileSync(path.join(dir, `catalog/${id}.json`), JSON.stringify(entryV2(id, { level: 'recommended', card: { ...base.card, cost } })));
    });
    try { return (await model(dir)).stats; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
  const none = await mk([null, null]);
  assert.equal(none['tokens-recommended'], null);
  assert.equal(none['tokens-all'], null);
  const mixed = await mk([null, 500]);
  assert.equal(mixed['tokens-recommended'], 500);
  assert.equal(mixed['tokens-all'], 500);
});
