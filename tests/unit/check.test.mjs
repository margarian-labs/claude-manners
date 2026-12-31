import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeProblems, changeRowProblems, doubleShipped, modelNumberProblems, pitchProblems, readmeProblems } from '../../owner/check.mjs';
import { bannerSvg } from '../../owner/build-banner.mjs';

const part = (id, question, dests, settings = []) => ({ id, question, files: dests.map((dest) => ({ dest })), settings });
const qs = (kind) => new Map([['sessions', { id: 'sessions', kind }]]);

test('doubleShipped: parts of a one-of question may share a file and a settings fragment', () => {
  const entries = [part('a', 'sessions', ['x.md'], ['s/a.json']), part('b', 'sessions', ['x.md'], ['s/a.json'])];
  assert.deepEqual(doubleShipped(entries, qs('one-of')), []);
});

test('doubleShipped: a multi question still reports sharing', () => {
  const entries = [part('a', 'sessions', ['x.md'], ['s/a.json']), part('b', 'sessions', ['x.md'], ['s/a.json'])];
  assert.deepEqual(doubleShipped(entries, qs('multi')), [
    'file x.md is shipped by both a and b',
    'settings fragment s/a.json is shipped by both a and b',
  ]);
});

test('doubleShipped: parts of different questions are reported', () => {
  const entries = [part('a', 'sessions', ['x.md']), part('b', 'other', ['x.md'])];
  assert.deepEqual(doubleShipped(entries, qs('one-of')), ['file x.md is shipped by both a and b']);
});

test('doubleShipped: without questions the old behavior stays', () => {
  const entries = [part('a', 'sessions', ['x.md']), part('b', 'sessions', ['x.md'])];
  assert.deepEqual(doubleShipped(entries), ['file x.md is shipped by both a and b']);
});

test('doubleShipped: a third part outside the one-of question is still reported', () => {
  const entries = [part('a', 'sessions', ['x.md']), part('b', 'sessions', ['x.md']), part('c', 'other', ['x.md'])];
  assert.deepEqual(doubleShipped(entries, qs('one-of')), ['file x.md is shipped by both a and c']);
});

test('pitchProblems: a broken pitches file gives one clear message, a missing file the missing parts', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    assert.deepEqual(await pitchProblems(dir, ['a', 'b']), ['pitches: missing pitch for a', 'pitches: missing pitch for b']);
    fs.mkdirSync(path.join(dir, 'catalog', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'pitches.json'), '{ nope');
    assert.deepEqual(await pitchProblems(dir, ['a', 'b']), ['pitches: catalog/cards/pitches.json is not valid JSON']);
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'pitches.json'), JSON.stringify({ a: 'One.' }));
    assert.deepEqual(await pitchProblems(dir, ['a', 'b']), ['pitches: missing pitch for b']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('beforeProblems: a missing file and a broken before file each give one clear message', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    assert.deepEqual(await beforeProblems(dir, ['a', 'b']), ['before: catalog/cards/before.json is missing']);
    fs.mkdirSync(path.join(dir, 'catalog', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'before.json'), '{ nope');
    assert.deepEqual(await beforeProblems(dir, ['a', 'b']), ['before: catalog/cards/before.json is not valid JSON']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('changeRowProblems: a missing file is accepted and a broken changes file gives one clear message', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    assert.deepEqual(await changeRowProblems(dir), []);
    fs.mkdirSync(path.join(dir, 'catalog', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'changes.json'), '{ nope');
    assert.deepEqual(await changeRowProblems(dir), ['changes: catalog/cards/changes.json is not valid JSON']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const join = (...pieces) => pieces.join('');
const withFiles = (files, fn) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    }
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('modelNumberProblems: a model name with a number is reported with its line', () => {
  const samples = [
    [join('Opus ', '9.9'), join('Opus ', '9')],
    [join('claude-opus-', '9-9'), join('opus-', '9')],
    [join('opus-', '9'), join('opus-', '9')],
    [join('SONNET_', '9'), join('SONNET_', '9')],
    [join('opus', '9'), join('opus', '9')],
    [join('Claude ', '9.9', ' Sonnet'), join('Claude ', '9.9', ' Sonnet')],
    [join('claude-', '9-haiku'), join('claude-', '9-haiku')],
    [join('Claude ', '9 models'), join('Claude ', '9')],
    [join('claude-', '9.5'), join('claude-', '9')],
    [join('Claude  v', '9'), join('Claude  v', '9')],
    [join('9.5 ', 'Sonnet'), join('9.5 ', 'Sonnet')],
    [join('Opus (', '9.x)'), join('Opus (', '9')],
    [join('Sonnet version ', '9'), join('Sonnet version ', '9')],
    [join('Sonnet v.', '9'), join('Sonnet v.', '9')],
    [join('Opus **', '9**'), join('Opus **', '9')],
    [join('`opus` ', '9'), join('opus` ', '9')],
    [join('Opus&nbsp;', '9'), join('Opus&nbsp;', '9')],
    [join('Claude version ', '9'), join('Claude version ', '9')],
    [join('Claude **', '9**'), join('Claude **', '9')],
    [join('Sonnet v. ', '9'), join('Sonnet v. ', '9')],
  ];
  withFiles({ 'a.md': ['intro', ...samples.map(([line]) => line)].join('\n') }, (dir) => {
    assert.deepEqual(modelNumberProblems(dir, ['a.md']), samples.map(([, match], i) => `a.md:${i + 2}: model name with a number (${match}), use the name only`));
  });
});

test('modelNumberProblems: names without a version number pass', () => {
  const lines = ['Opus', 'claude-opus', 'opus high 1', 'Opus (1M context)', 'Haiku about $0.04', 'claude>=2.1.339', 'octopus 3', 'command -v claude 2>/dev/null', 'claude 2>&1', 'Sonnet 1M context', '$0.04 Haiku', '$0.04-0.50 Haiku', '$1,000.50 Opus', 'Opus (3 agents)'];
  withFiles({ 'a.md': lines.join('\n') }, (dir) => {
    assert.deepEqual(modelNumberProblems(dir, ['a.md']), []);
  });
});

test('modelNumberProblems: the vendor and brand folders are skipped', () => {
  const bad = join('Opus ', '9.9');
  const files = { 'docs/vendor/x.js': bad, 'payload/skills/design-md/brands/x.md': bad };
  withFiles(files, (dir) => {
    assert.deepEqual(modelNumberProblems(dir, Object.keys(files)), []);
  });
});

test('modelNumberProblems: the repo is clean', () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  assert.deepEqual(modelNumberProblems(project), []);
});

const GUIDE = 'https://margarian-labs.github.io/claude-manners/';
const withGuide = async (files, fn) => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  const all = {
    'catalog/.keep': '',
    'owner/site/page.html': '<section id="film"></section>',
    'owner/site/details.html': '<section id="faq"></section>',
    ...files,
  };
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    for (const [rel, text] of Object.entries(all)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    }
    await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test('readmeProblems: a dead anchor is reported, also one that only the other page has', async () => {
  const readme = `[a](${GUIDE}#film) [b](${GUIDE}#faq)\n<a href="${GUIDE}details.html#nope">c</a>`;
  await withGuide({ 'README.md': readme }, async (dir) => {
    assert.deepEqual(await readmeProblems(dir), [
      `README.md: no such place in the guide: ${GUIDE}#faq`,
      `README.md: no such place in the guide: ${GUIDE}details.html#nope`,
    ]);
  });
});

test('readmeProblems: a page the guide does not build is reported', async () => {
  const readme = `[a](${GUIDE}gone.html) <a href="${GUIDE}old.html#film">b</a>`;
  await withGuide({ 'README.md': readme }, async (dir) => {
    assert.deepEqual(await readmeProblems(dir), [
      `README.md: no such place in the guide: ${GUIDE}gone.html`,
      `README.md: no such place in the guide: ${GUIDE}old.html#film`,
    ]);
  });
});

test('readmeProblems: a missing relative file is reported for href, src, srcset and markdown links', async () => {
  const readme = '<a href="NOPE.md#top"><picture><source srcset="docs/no-dark.svg"><img src="docs/no.svg"></picture></a>\n[l](LICENSE) [g](docs/gone.md)';
  await withGuide({ 'README.md': readme, LICENSE: 'MIT' }, async (dir) => {
    assert.deepEqual(await readmeProblems(dir), [
      'README.md: missing file NOPE.md',
      'README.md: missing file docs/gone.md',
      'README.md: missing file docs/no-dark.svg',
      'README.md: missing file docs/no.svg',
    ]);
  });
});

test('readmeProblems: a clean README passes', async () => {
  const readme = [
    `[a](${GUIDE}) [b](${GUIDE}#film) [c](${GUIDE}index.html#film) [d](${GUIDE}details.html#faq)`,
    '<a href="LICENSE"><img src="docs/a.svg"></a> <img src="https://example.com/badge.svg">',
    '[e](https://example.com/x) [f](#install)',
  ].join('\n');
  await withGuide({ 'README.md': readme, LICENSE: 'MIT', 'docs/a.svg': '<svg/>' }, async (dir) => {
    assert.deepEqual(await readmeProblems(dir), []);
  });
});

test('readmeProblems: no README or no guide page sources means nothing to check', async () => {
  await withGuide({}, async (dir) => {
    assert.deepEqual(await readmeProblems(dir), []);
    fs.writeFileSync(path.join(dir, 'README.md'), '[a](gone.md)');
    fs.rmSync(path.join(dir, 'owner', 'site', 'page.html'));
    assert.deepEqual(await readmeProblems(dir), []);
  });
});

test('bannerSvg: the committed banners match', () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  for (const theme of ['light', 'dark']) {
    const committed = fs.readFileSync(path.join(project, 'docs', `banner-${theme}.svg`), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(committed, bannerSvg(theme), `docs/banner-${theme}.svg is out of date (run: node owner/build-banner.mjs)`);
  }
});

test('readmeProblems: the repo README is clean', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  assert.deepEqual(await readmeProblems(project), []);
});
