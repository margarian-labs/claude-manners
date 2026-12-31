import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { footprint, addsText, validateStory, model, render, renderAll, problems, choicesHtml, packHtml, packsHtml, baseHtml, extrasHtml, flagsHtml, hiddenFromSite } from '../../owner/build-site.mjs';
import { entryV2 } from '../fixtures/catalog-v2/entry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EM = String.fromCharCode(0x2014);
const STORY_FLAGS = JSON.parse(fs.readFileSync(path.join(ROOT, 'owner/site/story.json'), 'utf8')).flags;
const findData = (html) => JSON.parse(/<script type="application\/json" id="find-data">([\s\S]*?)<\/script>/.exec(html)[1]);
const coreMd = (flags) => `# Core\n\n## Flags\nA flag is a \`-x\` token.\n${flags.map((f) => `<!-- if part:x -->\n- \`${f}\` does it.\n<!-- endif -->\n`).join('')}- \`${flags[0]}\` again.\n\n## Other\n- \`-zz\` not a flag line of this section.\n`;

function makeRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-site-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

const copyLib = (dir) => fs.cpSync(path.join(ROOT, 'sync/lib'), path.join(dir, 'sync/lib'), { recursive: true });

const cardOf = (over = {}) => ({
  what: 'Does a <b> thing & "more', when: 'Used when "x', gain: 'Saves < 5 min', example: null,
  cost: { tokens_always_on: { value: null, how: 'not measured yet' }, tokens_on_use: { value: null, how: 'not measured yet' }, disk: 'Not measured', installs: [], network: 'None', writes_to_projects: [] },
  ...over,
});
const cpart = (over = {}) => ({ id: 'p1', title: 'T <b> & "c"', group: 'q1', level: 'optional', parent: null, pitch: null, card: cardOf(), ...over });
const mdl = (parts, questions) => ({ parts, questions: questions ?? [{ id: 'q1', title: 'Q <t> & "u', intro: 'Intro <i> & "v' }], flags: [], stats: {}, groups: ['q1'] });

const SITE_IDS = ['core', 'sync-engine', 'update-check', 'orchestration', 'skill-clarify', 'away-mode'];
const QUESTIONS = [['planning', 'Planning', 1], ['behavior', 'Behavior', 3]];
const TEMPLATE = '<!doctype html>\n<html><head><!-- site:css --></head><body>\n<p><!-- site:stat:parts --> / <!-- site:stat:recommended --></p>\n<section id="always-on"></section>\n<section id="choices"></section>\n<!-- site:choices -->\n<section id="pack"><!-- site:pack --></section>\n<h3 id="flags">Flags</h3>\n<!-- site:flags -->\n<section id="faq"><details><summary>Do I type <code>-o</code>?</summary><p>No. The lead&rsquo;s own\n  <a href="https://example.com">context</a> stays &ldquo;small&rdquo; &amp;amp; safe.</p></details></section>\n<!-- site:js -->\n</body></html>\n';
const PAGE_TEMPLATE = '<!doctype html>\n<html><head><!-- site:css --></head><body>\n<a href="details.html#part-skill-clarify">x</a>\n<section id="packs"><!-- site:base --><!-- site:packs --><!-- site:extras --></section>\n<h3 id="flags">Flags</h3>\n<!-- site:flags -->\n<!-- site:find -->\n<script src="vendor/gsap.min.js"></script>\n<script src="vendor/MotionPathPlugin.min.js"></script>\n<!-- site:js -->\n</body></html>\n';

function siteRepo() {
  const dir = makeRepo({});
  fs.mkdirSync(path.join(dir, 'catalog/questions'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'catalog/cards'), { recursive: true });
  for (const id of SITE_IDS) {
    const extra = { title: `Title of ${id}` };
    if (id === 'core') extra.level = 'core';
    if (id === 'orchestration' || id === 'skill-clarify') extra.level = 'recommended';
    fs.writeFileSync(path.join(dir, 'catalog', `${id}.json`), JSON.stringify(entryV2(id, extra)));
  }
  for (const [id, title, order] of QUESTIONS) {
    fs.writeFileSync(path.join(dir, `catalog/questions/${id}.json`), JSON.stringify({ id, title, order, kind: 'multi', intro: `About ${id}.`, condition: null }));
  }
  fs.writeFileSync(path.join(dir, 'catalog/cards/pitches.json'), JSON.stringify({ orchestration: 'Big tasks split over cheap workers.', 'skill-clarify': 'Every open choice settled first.' }));
  const site = {
    'page.html': PAGE_TEMPLATE, 'details.html': TEMPLATE, 'tokens.css': ':root{--a:1}', 'base.css': 'body{margin:0}', 'page.css': '.x{color:red}',
    'guide.js': 'var g = 1;', 'film.js': 'var f = 2;', 'story.json': fs.readFileSync(path.join(ROOT, 'owner/site/story.json'), 'utf8'),
  };
  fs.mkdirSync(path.join(dir, 'owner/site'), { recursive: true });
  for (const [n, c] of Object.entries(site)) fs.writeFileSync(path.join(dir, 'owner/site', n), c);
  fs.mkdirSync(path.join(dir, 'docs/vendor'), { recursive: true });
  for (const f of ['gsap.min.js', 'MotionPathPlugin.min.js']) fs.writeFileSync(path.join(dir, 'docs/vendor', f), '/* test */');
  copyLib(dir);
  return dir;
}

test('choicesHtml escapes <, & and " in titles, intros, catalog text and pitches', () => {
  const html = choicesHtml(mdl([cpart({ pitch: 'Pitch <i> & "p' })]));
  for (const s of ['T &lt;b&gt; &amp; &quot;c&quot;', 'Q &lt;t&gt; &amp; &quot;u', 'Intro &lt;i&gt; &amp; &quot;v', 'Pitch &lt;i&gt; &amp; &quot;p', 'Does a &lt;b&gt; thing &amp; &quot;more', 'Saves &lt; 5 min']) {
    assert.ok(html.includes(s), s);
  }
  assert.ok(!html.includes('<b>') && !html.includes('<i>') && !html.includes('<t>'));
});

test('flagsHtml escapes flag names and text', () => {
  const flags = flagsHtml([{ flag: '-x"', does: 'a <b> & c' }]);
  assert.ok(flags.includes('data-flag="-x&quot;"') && flags.includes('a &lt;b&gt; &amp; c'));
});

test('choicesHtml shows Recommended only for recommended parts', () => {
  const rec = choicesHtml(mdl([cpart({ id: 'a', level: 'recommended' })]));
  const opt = choicesHtml(mdl([cpart({ id: 'b', level: 'optional' })]));
  assert.ok(rec.includes('<span class="rec">Recommended</span>'));
  assert.ok(!opt.includes('Recommended'));
  const mixed = choicesHtml(mdl([cpart({ id: 'a', level: 'recommended' }), cpart({ id: 'b' })]));
  assert.ok(!mixed.split('id="part-b"')[1].includes('Recommended'));
});

test('choicesHtml renders a pitch line only when a pitch exists', () => {
  assert.ok(choicesHtml(mdl([cpart({ pitch: 'A pitch.' })])).includes('<p class="pb__pitch">A pitch.</p>'));
  assert.ok(!choicesHtml(mdl([cpart({ pitch: null })])).includes('pb__pitch'));
});

test('attribute values and ids are escaped too', () => {
  const evil = 'a"><img src=x onerror=alert(1)>';
  const html = choicesHtml({ parts: [cpart({ id: evil, group: evil, level: evil })], questions: [{ id: evil, title: 't', intro: 'i' }], flags: [], stats: {}, groups: [evil] });
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes(evil));
  assert.ok(html.includes('id="part-a&quot;&gt;&lt;img src=x onerror=alert(1)&gt;"'));
  assert.ok(html.includes('id="card-a&quot;&gt;&lt;img'));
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

test('validateStory accepts a good flags list and names each mistake', () => {
  const has = (errs, re) => assert.ok(errs.some((e) => re.test(e)), errs.join('\n'));
  assert.deepEqual(validateStory({ flags: [{ flag: '-d', does: 'Discuss only.' }] }), []);
  assert.deepEqual(validateStory({}), []);
  has(validateStory({ flags: [{ flag: 'd', does: 'x' }] }), /flags must be a list/);
  has(validateStory({ flags: [{ flag: '-d', does: ' ' }] }), /flags must be a list/);
  has(validateStory({ flags: 'no' }), /flags must be a list/);
});

test('story.json carries the flags and nothing else', () => {
  const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'owner/site/story.json'), 'utf8'));
  assert.deepEqual(Object.keys(story), ['flags']);
  assert.ok(story.flags.length >= 8);
  assert.ok(story.flags.every((x) => /^-[a-z]+$/.test(x.flag) && x.does));
});

test('model from v2 entries: card fields, pitches, question order, sync-engine hidden, no problems', async () => {
  const dir = siteRepo();
  try {
    const m = await model(dir);
    assert.deepEqual(m.parts.map((p) => p.id), ['core', 'update-check', 'skill-clarify', 'orchestration', 'away-mode']);
    assert.deepEqual(m.groups, ['core', 'outside', 'planning', 'behavior']);
    assert.deepEqual(m.questions.map((q) => q.id), ['planning', 'behavior']);
    const p = m.parts.find((x) => x.id === 'away-mode');
    assert.equal(p.group, 'behavior');
    assert.equal(p.parent, null);
    assert.equal(p.summary, 'Does one small thing for the person.');
    assert.equal(p.when, 'Used when the person asks for it.');
    assert.equal(p.gain, 'Saves a few minutes each time.');
    assert.equal(p.trigger, 'The user asks for this part by name.');
    assert.equal(p.use, 'you');
    assert.equal(p.pitch, null);
    assert.equal(m.parts.find((x) => x.id === 'orchestration').pitch, 'Big tasks split over cheap workers.');
    assert.equal(m.stats.parts, 5);
    assert.equal(m.stats.recommended, 2);
    assert.ok(m.flags.length >= 8);
    const html = choicesHtml(m);
    for (const id of ['skill-clarify', 'orchestration', 'away-mode']) assert.equal(html.split(`id="part-${id}"`).length, 2, id);
    for (const id of ['core', 'update-check', 'sync-engine']) assert.ok(!html.includes(`id="part-${id}"`), id);
    assert.deepEqual(await problems(dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('pitches come from catalog/cards/pitches.json; a missing or broken file or a non-text value gives none', async () => {
  const dir = siteRepo();
  try {
    const file = path.join(dir, 'catalog/cards/pitches.json');
    fs.writeFileSync(file, JSON.stringify({ 'skill-clarify': 'Settle it first.', orchestration: 5 }));
    let m = await model(dir);
    assert.equal(m.parts.find((x) => x.id === 'skill-clarify').pitch, 'Settle it first.');
    assert.equal(m.parts.find((x) => x.id === 'orchestration').pitch, null);
    fs.writeFileSync(file, '{ not json');
    m = await model(dir);
    assert.ok(m.parts.every((p) => p.pitch === null));
    fs.rmSync(file);
    m = await model(dir);
    assert.ok(m.parts.every((p) => p.pitch === null));
    assert.ok(!choicesHtml(m).includes('pb__pitch'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('model carries measured tokens and the card cost into the page data', async () => {
  const dir = makeRepo({});
  fs.mkdirSync(path.join(dir, 'catalog'));
  const base = entryV2('skill-clarify');
  const cost = { ...base.card.cost, tokens_always_on: { value: 1200, how: 'measured /context' }, tokens_on_use: { value: 300, how: 'estimated chars/4' }, installs: ['Python'] };
  fs.writeFileSync(path.join(dir, 'catalog/skill-clarify.json'), JSON.stringify(entryV2('skill-clarify', { level: 'recommended', card: { ...base.card, cost, example: 'You say: go.' } })));
  copyLib(dir);
  try {
    const m = await model(dir);
    assert.equal(m.parts[0].tokens_always_on, 1200);
    assert.equal(m.parts[0].tokens_on_use, 300);
    assert.deepEqual(m.parts[0].use_cases, ['You say: go.']);
    assert.ok(m.parts[0].cost.startsWith('about 1,200 tokens in every session, about 300 tokens when it is used (estimated).'));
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
  copyLib(dir);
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

test('render is deterministic, has no carriage returns, fills every marker and inlines css and js once', async () => {
  const dir = siteRepo();
  try {
    const a = await render(dir, 'details.html');
    assert.equal(await render(dir, 'details.html'), a);
    assert.ok(!a.includes('\r'));
    assert.ok(!/<!-- (?:site|include):/.test(a));
    assert.equal(a.split('<style>').length - 1, 1);
    assert.equal(a.split('<script>').length - 1, 1);
    assert.ok(a.indexOf('var g = 1;') < a.indexOf('var f = 2;'));
    assert.ok(a.includes('<p>5 / 2</p>'));
    assert.ok(a.includes('id="part-skill-clarify"') && a.includes('class="flags"') && a.includes('<span class="rec">Recommended</span>'));
    assert.ok(a.includes('<p class="pb__pitch">Every open choice settled first.</p>'));
    assert.ok(!a.includes('id="part-sync-engine"'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('problems is clean for a good site and names a missing vendor file, a missing site file, too few flags and a dash', async () => {
  const dir = siteRepo();
  try {
    assert.deepEqual(await problems(dir), []);
    fs.rmSync(path.join(dir, 'docs/vendor/MotionPathPlugin.min.js'));
    assert.deepEqual(await problems(dir), ['missing docs/vendor/MotionPathPlugin.min.js']);
    fs.rmSync(path.join(dir, 'docs/vendor/gsap.min.js'));
    assert.ok((await problems(dir)).includes('missing docs/vendor/gsap.min.js'));
    fs.rmSync(path.join(dir, 'owner/site/film.js'));
    assert.ok((await problems(dir)).includes('missing owner/site/film.js'));
    fs.writeFileSync(path.join(dir, 'owner/site/story.json'), JSON.stringify({ flags: [{ flag: '-d', does: 'x' }] }));
    assert.ok((await problems(dir)).some((e) => /only 1 flags/.test(e)));
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), `${PAGE_TEMPLATE}<p>a ${EM} b</p>`);
    assert.ok((await problems(dir)).some((e) => /em or en dash on line/.test(e)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('render escapes a script tag in a catalog text, a question text and a pitch', async () => {
  const hostile = '<script>alert(1)</script>';
  const base = entryV2('skill-clarify');
  const entry = entryV2('skill-clarify', {
    title: hostile, use_when: hostile,
    card: { what: hostile, when: hostile, gain: hostile, cost: { ...base.card.cost, disk: hostile, installs: [hostile], network: hostile, writes_to_projects: [hostile] }, example: hostile },
  });
  const dir = makeRepo({
    'catalog/skill-clarify.json': JSON.stringify(entry),
    'catalog/questions/planning.json': JSON.stringify({ id: 'planning', title: hostile, order: 1, kind: 'multi', intro: hostile, condition: null }),
    'catalog/cards/pitches.json': JSON.stringify({ 'skill-clarify': hostile }),
  });
  copyLib(dir);
  try {
    const html = await render(dir);
    assert.ok(!html.includes('<script>alert'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.equal(html.split('<script').length - 1, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('token stats are null when no cost is measured and a sum when one is', async () => {
  const mk = async (values) => {
    const dir = makeRepo({});
    fs.mkdirSync(path.join(dir, 'catalog'));
    copyLib(dir);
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

test('problems names a missing marker in details.html and a missing vendor script tag in page.html', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:flags -->', ''));
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE.replace('<script src="vendor/gsap.min.js"></script>', ''));
    const p = await problems(dir);
    assert.ok(p.includes('details.html: missing marker <!-- site:flags -->'));
    assert.ok(p.includes('page.html: missing script vendor/gsap.min.js'));
    assert.ok(!p.some((e) => /missing script vendor\/Motion/.test(e)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('problems names a broken anchor and a part missing from the page', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:js -->', '<a href="#nowhere">x</a><!-- site:js -->'));
    assert.ok((await problems(dir)).includes('broken link #nowhere'));
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE);
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE.replace('<!-- site:js -->', '<a href="#gone">x</a><a href="./details.html?v=1#nope">y</a><!-- site:js -->'));
    const p = await problems(dir);
    assert.ok(p.includes('broken link #gone'));
    assert.ok(p.includes('broken link details.html#nope'));
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE);
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:choices -->', '<!-- site:choices --><i id="part-skill-clarify"></i>'));
    assert.ok((await problems(dir)).includes('part missing from the page: skill-clarify'));
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:choices -->', ''));
    assert.ok((await problems(dir)).some((e) => /^part missing from the page: /.test(e)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an invalid or null story.json does not throw and is reported', async () => {
  const dir = siteRepo();
  try {
    for (const bad of ['{not json', 'null']) {
      fs.writeFileSync(path.join(dir, 'owner/site/story.json'), bad);
      assert.ok((await problems(dir)).includes('story.json: not valid JSON'));
      assert.ok((await render(dir, 'details.html')).includes('class="flags"'));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('flags that are not an array do not throw', async () => {
  assert.ok(flagsHtml({ a: 1 }).includes('class="flags"'));
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/story.json'), JSON.stringify({ flags: 'x' }));
    assert.ok((await render(dir, 'details.html')).includes('class="flags"'));
    assert.ok((await problems(dir)).includes('story.json: flags must be a list of { flag, does }'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stat markers render the recommended and question counts', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:js -->', '<b><!-- site:stat:questions --></b><!-- site:js -->'));
    const html = await render(dir, 'details.html');
    assert.ok(html.includes('<b>2</b>') && html.includes('<p>5 / 2</p>'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const ppart = (over = {}) => cpart({ needs_raw: [], default_ticked: false, adds: '1 file', tokens_always_on: null, ...over });

test('packHtml groups the parts: always installed, recommended, on by default', () => {
  const html = packHtml({
    ...mdl([
      ppart({ id: 'c0', title: 'Core <b>', level: 'core' }),
      ppart({ id: 'a1', title: 'A <b> & "x"', level: 'recommended', pitch: 'Pitch <i>' }),
      ppart({ id: 'b2', title: 'Not rec', level: 'optional' }),
      ppart({ id: 'd4', title: 'Ticked', level: 'optional', default_ticked: true }),
      ppart({ id: 'c3', title: 'Third', level: 'recommended' }),
    ]),
    hidden: [ppart({ id: 'eng', title: 'Engine', level: 'core' })],
  });
  assert.ok(html.includes('<h2 id="pack-h">What Recommended installs</h2>'));
  const at = (s) => html.indexOf(s);
  assert.ok(at('>Always installed<') < at('>Base<') && at('>Base<') < at('>On by default<'));
  assert.ok(html.includes('href="#always-on">Core &lt;b&gt;</a>'));
  assert.ok(html.includes('href="#part-a1">A &lt;b&gt; &amp; &quot;x&quot;</a>'));
  assert.ok(html.includes('Pitch &lt;i&gt;'));
  assert.ok(html.includes('<span class="pack__name">Engine</span>') && !html.includes('href="#part-eng"'));
  assert.ok(!html.includes('b2') && !html.includes('Not rec'));
  assert.ok(at('part-a1') < at('part-c3'));
  assert.equal((html.match(/class="pack__item"/g) ?? []).length, 5);
  assert.ok(html.includes('you get these 5 parts.'));
  assert.ok(html.includes('href="#choices">1 choice</a>'));
  assert.ok(!html.includes('1 choices'));
});

test('packHtml lists and counts a default-on part whose group is not a question, without a link', () => {
  const html = packHtml(mdl([
    ppart({ id: 'a1', title: 'Rec', level: 'recommended' }),
    ppart({ id: 'o5', title: 'Outside <o>', level: 'optional', default_ticked: true, group: 'outside' }),
    ppart({ id: 'o6', title: 'Outside off', level: 'optional', group: 'outside' }),
  ]));
  assert.ok(html.indexOf('>On by default<') < html.indexOf('Outside &lt;o&gt;'));
  assert.ok(html.includes('<span class="pack__name">Outside &lt;o&gt;</span>') && !html.includes('href="#part-o5"'));
  assert.ok(!html.includes('Outside off'));
  assert.ok(html.includes('you get these 2 parts.'));
});

test('packHtml says nothing in every session for a zero-cost part and keeps null as not measured', () => {
  const html = packHtml(mdl([
    ppart({ id: 'z1', level: 'recommended', tokens_always_on: 0 }),
    ppart({ id: 'n1', level: 'recommended', tokens_always_on: null }),
  ]));
  assert.ok(html.includes('nothing in every session'));
  assert.ok(!html.includes('~0 tokens'));
  assert.ok(html.includes('token cost not measured yet'));
});

test('the guide script still handles the tab roles and keys', () => {
  const src = fs.readFileSync(path.join(ROOT, 'owner/site/guide.js'), 'utf8');
  for (const word of ['role', 'aria-selected', 'ArrowRight', 'ArrowLeft', 'Home', 'End']) assert.ok(src.includes(word), word);
});

test('packHtml marks Windows-only parts and counts them apart', () => {
  const html = packHtml(mdl([
    ppart({ id: 'a1', title: 'Everywhere', level: 'recommended' }),
    ppart({ id: 'w1', title: 'Only Win', level: 'optional', default_ticked: true, needs_raw: ['windows'] }),
  ]));
  assert.ok(html.includes('Only Win</a><span class="pack__os"> (Windows only)</span>'));
  assert.ok(html.includes('you get these 1 part (2 on Windows).'));
  assert.ok(!html.includes('Everywhere</a><span class="pack__os">'));
});

test('packHtml shows the adds line, estimated tokens, the not-measured text and the total', () => {
  const html = packHtml(mdl([
    ppart({ id: 'a1', level: 'recommended', adds: 'skill <x>, 2 hooks', tokens_always_on: 1200 }),
    ppart({ id: 'b1', level: 'recommended', adds: undefined, tokens_always_on: null }),
  ]));
  assert.ok(html.includes('Adds: skill &lt;x&gt;, 2 hooks'));
  assert.ok(html.includes('~1,200 tokens per session (estimated)'));
  assert.ok(html.includes('token cost not measured yet'));
  assert.ok(html.includes('Adds: a check only, nothing written unless you agree'));
  assert.ok(html.includes('Together: about 1,200 tokens in every session (estimated).'));
});

test('packHtml leaves out the total when no part has a token value', () => {
  assert.ok(!packHtml(mdl([ppart({ level: 'recommended' })])).includes('Together:'));
});

test('addsText names skills, agents, hooks, settings and files from the catalog data', () => {
  const dir = makeRepo({
    'src/skills/one/SKILL.md': 's', 'src/skills/one/extra.md': 'e',
    'src/agents/a.md': 'a', 'src/agents/b.md': 'b', 'src/agents/c.md': 'c',
    'src/tools/t.sh': 't',
    'set/h.json': JSON.stringify({ hooks: { Stop: [{ matcher: '', hooks: [{ type: 'command', command: 'x' }] }], PreToolUse: [{ matcher: '', hooks: [{ type: 'command', command: 'y' }] }] }, env: { A: '1', B: '2' }, statusLine: { type: 'command', command: 'z' } }),
  });
  const files = [
    { src: 'src/skills/one', dest: 'skills/one' },
    { src: 'src/agents/a.md', dest: 'agents/a.md' }, { src: 'src/agents/b.md', dest: 'agents/b.md' }, { src: 'src/agents/c.md', dest: 'agents/c.md' },
    { src: 'src/tools', dest: 'claude-manners/tools' },
  ];
  assert.equal(addsText(dir, { files, settings: ['set/h.json'], always_on: 'x.md', mcp: [], plugins: [] }), 'text in your rule file, skill one, 3 agents, 2 hooks, 3 settings, 1 file');
  assert.equal(addsText(dir, { files: [{ src: 'src/agents/a.md', dest: 'agents/a.md' }, { src: 'src/agents/b.md', dest: 'agents/b.md' }], mcp: [{ name: 'm' }], plugins: [{ name: 'p' }, { name: 'q' }] }), 'agents a, b, 1 MCP server, 2 plugins');
  assert.equal(addsText(dir, { files: [], settings: [], mcp: [], plugins: [] }), 'a check only, nothing written unless you agree');
});

test('model carries the install fields and the hidden core parts', async () => {
  const dir = siteRepo();
  try {
    const m = await model(dir);
    assert.deepEqual(m.hidden.map((p) => p.id), ['sync-engine']);
    assert.ok(m.parts.every((p) => typeof p.adds === 'string' && Array.isArray(p.needs_raw) && typeof p.default_ticked === 'boolean'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('render fills the pack marker with the install set of the catalog', async () => {
  const dir = siteRepo();
  try {
    const html = await render(dir, 'details.html');
    assert.ok(html.includes('class="pack"') && html.includes('What Recommended installs'));
    assert.ok(html.includes('href="#part-orchestration">Title of orchestration</a>'));
    assert.ok(html.includes('href="#part-skill-clarify">Title of skill-clarify</a>'));
    assert.ok(html.includes('href="#always-on">Title of core</a>'));
    assert.ok(html.includes('<span class="pack__name">Title of sync-engine</span>'));
    assert.ok(!html.includes('href="#part-core"'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

const packParts = () => {
  const p = (id, group, tokens, over = {}) => cpart({ id, group, title: `T ${id}`, pitch: `P ${id}`, tokens_always_on: tokens, ...over });
  const tool = cardOf();
  tool.cost.disk = 'About 58 MB.';
  return [
    p('skill-ui-craft', 'design', 100), p('skill-ui-craft-full', 'design', 0, { parent: 'skill-ui-craft' }), p('skill-readable-pages', 'design', 20), p('skill-liteparse', 'design', 7000),
    p('skill-security', 'security', 200), p('skill-security-full', 'security', 50, { parent: 'skill-security' }),
    p('plugin-claude-security', 'security', 2300, { parent: 'skill-security' }), p('tool-skillspector', 'security', 0, { parent: 'skill-security', card: tool }),
  ];
};
const packQuestions = [{ id: 'design', title: 'Design', intro: '' }, { id: 'security', title: 'Security', intro: '' }];

test('packsHtml shows Minimum in full, and Full as one small block of names', () => {
  const html = packsHtml(mdl(packParts(), packQuestions));
  const [, ui, security] = html.split('<article class="packs__row">');
  assert.ok(ui.includes('<h3>UI/UX</h3>') && security.includes('<h3>Security</h3>'));
  const [uiMin, uiFull] = ui.split('<div class="packs__full">');
  assert.ok(uiMin.includes('<a href="details.html#part-skill-ui-craft">T skill-ui-craft</a><span>P skill-ui-craft</span>'));
  assert.ok(!uiMin.includes('skill-readable-pages'));
  assert.ok(uiFull.includes('<a href="details.html#part-skill-readable-pages">T skill-readable-pages</a>') && !uiFull.includes('P skill-readable-pages'));
  assert.ok(uiFull.includes('<a href="details.html#part-skill-ui-craft-full">P skill-ui-craft-full</a>. Also <a href='));
  assert.ok(ui.includes('Minimum 100 tokens, Full 120'));
  assert.ok(!ui.includes('its own yes') && !html.includes('skill-liteparse'));
  assert.ok(security.includes('Minimum 200 tokens, Full 250') && !security.includes('2,550'));
  const tools = security.slice(security.indexOf('its own yes'));
  assert.ok(tools.includes('T plugin-claude-security</a> (about 2,300 tokens in every session)'));
  assert.ok(tools.includes('T tool-skillspector</a> (about 58 MB)'));
  assert.equal(packsHtml(mdl([cpart()])), '');
});

test('packsHtml says when a cost is not measured', () => {
  const parts = packParts().map((p) => (p.id === 'skill-security-full' ? { ...p, tokens_always_on: null } : p));
  assert.ok(packsHtml(mdl(parts, packQuestions)).includes('Minimum 200 tokens, Full not measured yet'));
});

test('the base line names what no card shows, and the extras are one count', () => {
  const m = mdl([...packParts(), cpart({ id: 'core', group: 'core', level: 'core', title: 'Core', tokens_always_on: 1000 }), cpart({ id: 'handoff', group: 'design', level: 'recommended', title: 'Handoff', tokens_always_on: 50 })], packQuestions);
  const base = baseHtml(m);
  assert.ok(base.includes('details.html#always-on">Core</a>') && base.includes('details.html#part-handoff">Handoff</a>') && base.includes('about 1,050 tokens'));
  assert.ok(!base.includes('skill-ui-craft') && !base.includes('skill-liteparse'));
  const rest = baseHtml(m, new Set(['handoff']));
  assert.ok(!rest.includes('Handoff') && rest.includes('Core</a>') && rest.includes('about 1,050 tokens'));
  assert.ok(extrasHtml(m).includes('1 extra ') && extrasHtml(m).includes('details.html#choices'));
  assert.equal(extrasHtml(mdl(packParts().filter((p) => p.id !== 'skill-liteparse'), packQuestions)), '');
});

test('choicesHtml tags the parts of a pack with their level', () => {
  const html = choicesHtml(mdl(packParts(), packQuestions));
  const level = (id) => new RegExp(`id="pt-${id}">[^<]*</h4>(?:<span class="pb__level">(\\w+)</span>)?`).exec(html)[1];
  assert.deepEqual(['skill-security', 'skill-security-full', 'tool-skillspector', 'skill-liteparse'].map(level), ['Minimum', 'Full', 'Full', undefined]);
});

test('problems requires the packs marker in page.html', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE.replace('<!-- site:packs -->', ''));
    assert.ok((await problems(dir)).includes('page.html: missing marker <!-- site:packs -->'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('problems requires the pack marker in details.html', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:pack -->', ''));
    const p = await problems(dir);
    assert.ok(p.includes('details.html: missing marker <!-- site:pack -->'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('renderAll returns both pages, each with its own content', async () => {
  const dir = siteRepo();
  try {
    const pages = await renderAll(dir);
    assert.deepEqual(Object.keys(pages), ['index.html', 'details.html']);
    assert.equal(pages['index.html'], await render(dir));
    assert.equal(pages['details.html'], await render(dir, 'details.html'));
    assert.ok(pages['details.html'].includes('id="part-skill-clarify"') && pages['details.html'].includes('class="pack"'));
    assert.ok(!pages['index.html'].includes('id="part-skill-clarify"') && pages['index.html'].includes('vendor/gsap.min.js'));
    assert.ok(!pages['details.html'].includes('vendor/gsap.min.js'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('problems reports a cross-page dead link and accepts a good one', async () => {
  const dir = siteRepo();
  try {
    assert.deepEqual(await problems(dir), []);
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE.replace('<!-- site:js -->', '<a href="details.html#nope">x</a><!-- site:js -->'));
    assert.ok((await problems(dir)).includes('broken link details.html#nope'));
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE);
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<!-- site:js -->', '<a href="index.html#gone">x</a><!-- site:js -->'));
    assert.ok((await problems(dir)).includes('broken link index.html#gone'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the install section has a panel per system, the official commands and no screenshot', () => {
  const html = fs.readFileSync(path.join(ROOT, 'owner/site/details.html'), 'utf8');
  for (const id of ['install-windows', 'install-macos', 'install-linux']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('role="tablist"') === false && html.includes('data-tabs="Your system"'));
  assert.ok(html.includes('irm https://claude.ai/install.ps1 | iex'));
  assert.equal((html.match(/curl -fsSL https:\/\/claude\.ai\/install\.sh \| bash/g) ?? []).length, 2);
  assert.ok(html.includes('cd claude-manners &amp;&amp; claude'));
  assert.ok(!html.includes('install-summary.png') && !html.includes('class="shot"'));
  assert.ok(html.includes('Token costs are estimates (characters divided by 2.6), not exact counts.'));
});

function writeCore(dir, flags) {
  fs.mkdirSync(path.join(dir, 'payload/core'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'payload/core/core.md'), coreMd(flags));
}

test('problems reports a flag that core.md has and story.json lacks, and the reverse', async () => {
  const dir = siteRepo();
  try {
    const flags = STORY_FLAGS.map((f) => f.flag);
    writeCore(dir, flags);
    assert.deepEqual(await problems(dir), []);
    writeCore(dir, [...flags, '-new']);
    assert.deepEqual(await problems(dir), ['flag -new is in core.md but not in story.json']);
    writeCore(dir, flags.filter((f) => f !== '-w'));
    assert.deepEqual(await problems(dir), ['flag -w is in story.json but not in core.md']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('problems has no flag problem without core.md', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/story.json'), JSON.stringify({ flags: [...STORY_FLAGS, { flag: '-new', does: 'x' }] }));
    assert.deepEqual(await problems(dir), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('problems reports a dead search link', async () => {
  const dir = siteRepo();
  try {
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace('<section id="pack">', '<section>'));
    assert.ok((await problems(dir)).includes('broken link details.html#pack'));
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE);
    fs.writeFileSync(path.join(dir, 'owner/site/page.html'), PAGE_TEMPLATE.replace('<h3 id="flags">', '<h3>'));
    assert.deepEqual(await problems(dir), ['broken link #flags']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the find data lists questions, flags and every part, and sends a part without a shown group to where the page describes it', async () => {
  const dir = siteRepo();
  try {
    const data = findData(await render(dir));
    assert.deepEqual(data.map((e) => e.k), ['Question', ...STORY_FLAGS.map(() => 'Flag'), 'Always installed', 'Optional', 'Planning', 'Planning', 'Behavior', 'Always installed']);
    assert.deepEqual(data[1], { k: 'Flag', t: '-d', d: STORY_FLAGS[0].does, u: '#flags' });
    const part = (id) => data.find((e) => e.t === `Title of ${id}`);
    assert.deepEqual(part('skill-clarify'), { k: 'Planning', t: 'Title of skill-clarify', d: 'Every open choice settled first.', u: 'details.html#part-skill-clarify', x: 'Used when the person asks for it.' });
    assert.equal(part('away-mode').d, 'Does one small thing for the person.');
    for (const id of ['core', 'sync-engine']) assert.equal(part(id).u, 'details.html#pack', id);
    assert.equal(part('update-check').u, 'details.html#always-on');
    const file = path.join(dir, 'catalog/update-check.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), default_ticked: true }));
    const ticked = findData(await render(dir)).find((e) => e.t === 'Title of update-check');
    assert.deepEqual([ticked.k, ticked.u], ['On by default', 'details.html#always-on']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the find data escapes < and parses back to the text', async () => {
  const dir = siteRepo();
  try {
    const does = 'a </script><b> <!-- site:x --> c';
    fs.writeFileSync(path.join(dir, 'owner/site/story.json'), JSON.stringify({ flags: [{ flag: '-d', does }] }));
    const html = await render(dir);
    const raw = html.split('id="find-data">')[1].split('</script>')[0];
    assert.ok(!raw.includes('<') && raw.includes('\\u003c/script>'));
    assert.equal(findData(html).find((e) => e.k === 'Flag').d, does);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the find data takes the FAQ as plain text with straight quotes, and a template without a FAQ gives none', async () => {
  const dir = siteRepo();
  try {
    assert.deepEqual(findData(await render(dir))[0], { k: 'Question', t: 'Do I type -o?', d: 'No. The lead\'s own context stays "small" &amp; safe.', u: 'details.html#faq' });
    fs.writeFileSync(path.join(dir, 'owner/site/details.html'), TEMPLATE.replace(/<section id="faq">.*?<\/section>/s, ''));
    assert.ok(findData(await render(dir)).every((e) => e.k !== 'Question'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('every flag of the story is shown as code in card text', () => {
  const missing = STORY_FLAGS.map((f) => f.flag).filter((flag) => !choicesHtml(mdl([cpart({ card: cardOf({ gain: `Type ${flag} first` }) })])).includes(`Type <code>${flag}</code> first`));
  assert.deepEqual(missing, []);
});
