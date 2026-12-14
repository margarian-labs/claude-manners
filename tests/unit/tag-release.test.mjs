import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nextTag, release, versionTags, previousTag } from '../../owner/tag-release.mjs';
import { doubleShipped, missingSrc, changesProblems } from '../../owner/check.mjs';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../owner/tag-release.mjs');
const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();

function makeRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tag-release-'));
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 't@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'tag.gpgsign', 'false');
  return dir;
}

function commit(dir, files, msg = 'c') {
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', msg);
}

const changes = (...tags) => '# Changes\n\n' + tags.map((t) => `## ${t} - 2026-12-09\n\n- Change in ${t}\n- Another in ${t}\n- Settings:\n  - hooks: added\n`).join('\n');

test('first tag of the day is .1 and uses the UTC date', () => {
  const dir = makeRepo();
  commit(dir, { 'a.txt': '1' });
  assert.equal(nextTag(dir), `v${today}.1`);
  assert.equal(nextTag(dir, new Date('2030-01-02T23:59:00Z')), 'v2030.01.02.1');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('release tags HEAD with the CHANGES.md entry of the new tag', () => {
  const dir = makeRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.1`) });
  const dry = release(dir, { dryRun: true });
  assert.equal(dry.tag, `v${today}.1`);
  assert.equal(dry.created, false);
  assert.equal(git(dir, 'tag', '--list'), '');
  const r = release(dir);
  assert.equal(r.created, true);
  assert.equal(git(dir, 'tag', '--list'), `v${today}.1`);
  const msg = git(dir, 'tag', '-l', '--format=%(contents)', r.tag);
  assert.equal(msg, [`- Change in v${today}.1`, `- Another in v${today}.1`, '- Settings:', '  - hooks: added'].join('\n'));
  assert.equal(git(dir, 'cat-file', '-t', r.tag), 'tag');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('second tag uses its own entry; a missing entry is an error, also in a dry run', () => {
  const dir = makeRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.1`) });
  release(dir);
  commit(dir, { 'a.txt': '1' });
  assert.throws(() => release(dir, { dryRun: true }), new RegExp(`CHANGES.md has no entry for v${today}\\.2`));
  assert.throws(() => release(dir), /CHANGES.md has no entry for/);
  assert.equal(git(dir, 'tag', '--list'), `v${today}.1`);
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`) });
  const r = release(dir);
  assert.equal(r.tag, `v${today}.2`);
  assert.match(r.message, new RegExp(`Change in v${today}\\.2`));
  assert.doesNotMatch(r.message, new RegExp(`Change in v${today}\\.1`));
  assert.deepEqual(versionTags(dir), [`v${today}.1`, `v${today}.2`]);
  assert.equal(previousTag(dir), `v${today}.2`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('no CHANGES.md at all is the same error', () => {
  const dir = makeRepo();
  commit(dir, { 'a.txt': '1' });
  assert.throws(() => release(dir, { dryRun: true }), /CHANGES.md has no entry for/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('HEAD that already has a v* tag gets no new tag', () => {
  const dir = makeRepo();
  commit(dir, { 'a.txt': '1' });
  git(dir, 'tag', '-a', 'v2026.01.01.1', '-m', 'old');
  const r = release(dir);
  assert.equal(r.created, false);
  assert.equal(r.tag, 'v2026.01.01.1');
  assert.equal(git(dir, 'tag', '--list'), 'v2026.01.01.1');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('CLI --dry-run prints the tag and creates nothing', () => {
  const dir = makeRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.1`) });
  const r = spawnSync(process.execPath, [SCRIPT, '--repo', dir, '--dry-run'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`Would create tag v${today}\\.1`));
  assert.match(r.stdout, /- Change in v/);
  assert.equal(git(dir, 'tag', '--list'), '');
  const r2 = spawnSync(process.execPath, [SCRIPT, '--repo', dir], { encoding: 'utf8' });
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(git(dir, 'tag', '--list'), `v${today}.1`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('double ship: a file dest or settings fragment shipped by two parts is reported', () => {
  const part = (id, dests, settings) => ({ id, files: dests.map((dest) => ({ src: `payload/${dest}`, dest })), settings });
  assert.deepEqual(doubleShipped([part('a', ['x.md'], ['s/a.json']), part('b', ['y.md'], ['s/b.json'])]), []);
  assert.deepEqual(doubleShipped([part('a', ['x.md'], []), part('b', ['x.md'], [])]), ['file x.md is shipped by both a and b']);
  assert.deepEqual(doubleShipped([part('a', [], ['s/a.json']), part('b', [], ['s/a.json'])]), ['settings fragment s/a.json is shipped by both a and b']);
});

test('catalog src check covers files, settings and always_on', () => {
  const dir = makeRepo();
  commit(dir, { 'payload/a.json': '{}', 'payload/always-on/x.md': 'x' });
  const e = { id: 'x', files: [{ src: 'payload/gone', dest: 'claude-manners/g' }], settings: ['payload/a.json', 'payload/b.json'], always_on: 'payload/always-on/x.md' };
  assert.deepEqual(missingSrc([e], dir), ['x: missing payload/gone', 'x: missing payload/b.json']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('CHANGES.md check: missing, empty, no lines, older than the latest tag', () => {
  const dir = makeRepo();
  commit(dir, { 'a.txt': '1' });
  assert.deepEqual(changesProblems(dir), ['CHANGES.md not found']);
  fs.writeFileSync(path.join(dir, 'CHANGES.md'), '# Changes\n');
  assert.deepEqual(changesProblems(dir), ['CHANGES.md has no entries']);
  fs.writeFileSync(path.join(dir, 'CHANGES.md'), '## v2026.12.09.1 - 2026-12-09\n\n## v2026.12.03.1 - 2026-12-03\n\n- ok\n');
  assert.deepEqual(changesProblems(dir), ['v2026.12.09.1: no lines']);
  fs.writeFileSync(path.join(dir, 'CHANGES.md'), '## v2026.12.03.1 - 2026-12-03\n\n- ok\n');
  assert.deepEqual(changesProblems(dir), []);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'c');
  git(dir, 'tag', '-a', 'v2026.12.09.1', '-m', 'one');
  assert.deepEqual(changesProblems(dir), ['newest entry v2026.12.03.1 is older than the latest tag v2026.12.09.1']);
  fs.rmSync(dir, { recursive: true, force: true });
});

const part = (over = {}) => JSON.stringify({ id: 'x', card: 'a', files: [{ src: 'payload/x', dest: 'claude-manners/x' }], always_on: null, ...over });
const rowsFile = (tag, rows) => JSON.stringify({ [tag]: rows });
const missingRows = (tag) => new RegExp(`changes\\.json has no before/after for v${today}\\.${tag}: x \\(`);

function releasedRepo() {
  const dir = makeRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.1`), 'catalog/x.json': part(), 'payload/x/a.md': 'a' });
  git(dir, 'tag', '-a', `v${today}.1`, '-m', 'one');
  return dir;
}

test('a changed part file needs a changes.json row for the new tag', () => {
  const dir = releasedRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`), 'payload/x/a.md': 'b' });
  assert.throws(() => release(dir, { dryRun: true }), missingRows(2));
  commit(dir, { 'catalog/cards/changes.json': rowsFile(`v${today}.2`, { x: 'no visible change' }) });
  assert.equal(release(dir, { dryRun: true }).tag, `v${today}.2`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a changed part file with its changes.json row passes', () => {
  const dir = releasedRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`), 'payload/x/a.md': 'b', 'catalog/cards/changes.json': rowsFile(`v${today}.2`, { x: 'no visible change' }) });
  assert.equal(release(dir, { dryRun: true }).tag, `v${today}.2`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a change to the card text alone is not counted', () => {
  const dir = releasedRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`), 'catalog/x.json': part({ card: 'b' }) });
  assert.equal(release(dir, { dryRun: true }).tag, `v${today}.2`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a change to always_on is counted', () => {
  const dir = releasedRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`), 'catalog/x.json': part({ always_on: 'payload/x/a.md' }) });
  assert.throws(() => release(dir, { dryRun: true }), missingRows(2));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a changed always_on file or settings fragment is counted, a look-alike path is not', () => {
  const dir = makeRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.1`), 'catalog/x.json': part({ files: [], always_on: 'payload/always-on/x.md', settings: ['payload/settings/x.json'] }), 'payload/always-on/x.md': 'a', 'payload/settings/x.json': '{}', 'payload/always-on/x.md.bak': 'a' });
  git(dir, 'tag', '-a', `v${today}.1`, '-m', 'one');
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`), 'payload/always-on/x.md.bak': 'b' });
  assert.equal(release(dir, { dryRun: true }).tag, `v${today}.2`);
  commit(dir, { 'payload/always-on/x.md': 'b' });
  assert.throws(() => release(dir, { dryRun: true }), missingRows(2));
  commit(dir, { 'payload/always-on/x.md': 'a', 'payload/settings/x.json': '{"a":1}' });
  assert.throws(() => release(dir, { dryRun: true }), missingRows(2));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a part added since the previous tag needs no row', () => {
  const dir = releasedRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.2`, `v${today}.1`), 'catalog/y.json': part({ id: 'y', files: [{ src: 'payload/y', dest: 'claude-manners/y' }] }), 'payload/y/b.md': 'b' });
  assert.equal(release(dir, { dryRun: true }).tag, `v${today}.2`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('no previous tag needs no row', () => {
  const dir = makeRepo();
  commit(dir, { 'CHANGES.md': changes(`v${today}.1`), 'catalog/x.json': part(), 'payload/x/a.md': 'a' });
  assert.equal(release(dir, { dryRun: true }).tag, `v${today}.1`);
  fs.rmSync(dir, { recursive: true, force: true });
});
