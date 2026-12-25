import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parse, pathProblem, parseRaw, binaryPaths, inspect, applyAndCheck, regenerateSite, catalogProblems,
  subject, commitMessage, fenced, prBody, authArgs, handleOpened, handleEdited, handleClosed,
  MARKER, DIFF_START, DIFF_END, MAX_BODY,
} from '../../owner/suggestion.mjs';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../owner/suggestion.mjs');
const EM = String.fromCharCode(0x2014);
const LOGIN = 'octocat';
const ID = 583231;
const NOREPLY = `${ID}+${LOGIN}@users.noreply.github.com`;

const dirs = [];
const tmp = (prefix) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(d);
  return d;
};
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
const write = (dir, rel, content) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), content);
};

const demo = (title) => JSON.stringify({
  id: 'demo', title, group: 'skills', files: [{ src: 'payload/skills/s', dest: 'skills/s', mode: 'managed' }], settings: [], rules: ['payload/rules/a.md'],
}, null, 2) + '\n';

function makeRepo() {
  const dir = tmp('suggestion-repo-');
  git(dir, 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.email', 't@example.com'], ['user.name', 'Test'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git(dir, 'config', k, v);
  write(dir, 'payload/rules/a.md', 'one\ntwo\nthree\n');
  write(dir, 'payload/skills/s/SKILL.md', 'skill\n');
  write(dir, 'catalog/demo.json', demo('Demo'));
  write(dir, 'owner/site/story.json', '{"moments": []}\n');
  write(dir, 'docs/index.html', '<html>old</html>\n');
  write(dir, '.github/workflows/ci.yml', 'name: ci\n');
  write(dir, 'sync/sync.mjs', 'export {};\n');
  write(dir, 'tests/unit/x.mjs', 'export {};\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

function diffOf(dir, mutate) {
  mutate(dir);
  git(dir, 'add', '-A');
  const diff = git(dir, 'diff', '--cached', '--binary', 'HEAD');
  git(dir, 'reset', '-q', '--hard');
  git(dir, 'clean', '-fdq');
  return diff;
}

const sha = (text) => execFileSync('git', ['hash-object', '--stdin'], { input: text, encoding: 'utf8' }).trim();
const bodyOf = (diff, { what = 'Adds a rule.', why = 'It helps.', nl = '\n' } = {}) =>
  [MARKER, '## What changes', what, '', '## Why', why, '', DIFF_START, '~~~~~diff', diff.replace(/\n$/, ''), '~~~~~', DIFF_END, ''].join(nl);

const treeIsClean = (dir) => git(dir, 'status', '--porcelain').trim() === '';
const head = (dir) => git(dir, 'rev-parse', 'HEAD').trim();

const STUB = (() => {
  const dir = tmp('suggestion-stub-');
  const file = path.join(dir, 'build-site.mjs');
  fs.writeFileSync(file, [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    "import { fileURLToPath } from 'node:url';",
    "const repo = process.argv[process.argv.indexOf('--repo') + 1];",
    "fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'ran.txt'), `token=${process.env.GH_TOKEN ?? 'none'}`);",
    "const titles = fs.readdirSync(path.join(repo, 'catalog')).filter((n) => n.endsWith('.json')).sort().map((n) => JSON.parse(fs.readFileSync(path.join(repo, 'catalog', n), 'utf8')).title);",
    "if (titles.includes('FAIL')) { console.error('stub build failed'); process.exit(1); }",
    "fs.writeFileSync(path.join(repo, 'docs', 'index.html'), `<html>${titles.join(',')}</html>\\n`);",
  ].join('\n'));
  return { file, ran: path.join(dir, 'ran.txt') };
})();

test('parse reads a body with LF or CRLF line ends', () => {
  const diff = 'diff --git a/payload/x b/payload/x\n+hello\n';
  for (const nl of ['\n', '\r\n']) {
    const p = parse(bodyOf(diff, { nl }));
    assert.equal(p.ok, true, p.reason);
    assert.equal(p.diff, diff);
    assert.equal(p.whatChanges, 'Adds a rule.');
    assert.equal(p.why, 'It helps.');
  }
});

test('parse keeps fences, markers and headings that appear inside the diff', () => {
  const diff = [
    'diff --git a/payload/x.md b/payload/x.md',
    '--- a/payload/x.md',
    '+++ b/payload/x.md',
    '@@ -1,3 +1,9 @@',
    ' ~~~',
    '+~~~~',
    '+```diff',
    '+## Why',
    '+<!-- claude-manners-diff:end -->',
    ' <!-- claude-manners-diff:end -->',
    '+~~~~~',
    ' last',
    '',
  ].join('\n');
  const p = parse(bodyOf(diff));
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.diff, diff);
  assert.equal(p.why, 'It helps.');
});

test('parse accepts a body that starts with a form heading and backtick fences', () => {
  const body = ['### Your suggestion', '', MARKER, '## What changes', 'A', '', '## Why', 'B', '', DIFF_START, '````diff', '+x', '````', DIFF_END, 'trailing text'].join('\n');
  const p = parse(body);
  assert.equal(p.ok, true, p.reason);
  assert.equal(p.diff, '+x\n');
});

test('parse refuses broken bodies with a clear reason', () => {
  const ok = bodyOf('+x\n');
  const cases = [
    [undefined, /empty/],
    ['', /empty/],
    [ok.replace(MARKER, 'nothing'), /marker line is missing/],
    [ok.replace(DIFF_START, ''), /start marker is missing/],
    [ok.replace(DIFF_END, ''), /end marker is missing/],
    [ok.replace('~~~~~diff', ''), /code fence/],
    [ok.replace(/\n~~~~~\n/, '\n'), /closing code fence/],
    [ok.replace('~~~~~diff\n+x', '~~~~~diff\n\n'), /empty/],
    [ok.replace('## What changes', '## Something'), /What changes/],
    [ok.replace('## Why', '## Because'), /Why/],
    [ok.replace('Adds a rule.', ''), /What changes" section is empty/],
    [ok.replace('It helps.', ''), /Why" section is empty/],
    [`${ok}${'x'.repeat(MAX_BODY)}`, /longer than 65536/],
  ];
  for (const [body, re] of cases) {
    const p = parse(body);
    assert.equal(p.ok, false, String(body).slice(0, 60));
    assert.match(p.reason, re);
  }
});

test('pathProblem allows the four paths and refuses everything else', () => {
  for (const p of ['payload/rules/a.md', 'payload/skills/x/scripts/run.js', 'catalog/demo.json', 'owner/site/story.json']) assert.equal(pathProblem(p), null, p);
  const refused = [
    '.github/workflows/x.yml', 'sync/sync.mjs', 'tests/unit/x.mjs', 'owner/check.mjs', 'README.md', 'docs/index.html', 'docs/details.html', 'catalog/sync-engine.json',
    'catalog/sub/x.json', 'catalog/x.md', 'proposals/x.md', 'owner/site/other.json',
    '../x', 'payload/../../x', 'payload/../x', 'payload/./x', 'payload//x', '/etc/passwd', 'C:/x', 'payload\\x', 'payload/a:b',
    'payload/.git/config', 'payload/x/.gitattributes', 'payload/.GITMODULES', 'payload/x.', 'payload/a b', 'payload/ab~1', '', 'payload/x\n',
  ];
  for (const p of refused) assert.ok(pathProblem(p), JSON.stringify(p));
  assert.match(pathProblem('docs/index.html'), /rebuilds the guide pages/);
  assert.match(pathProblem('docs/details.html'), /rebuilds the guide pages/);
});

test('parseRaw, binaryPaths and inspect read git output', () => {
  const raw = [':100644 100644 a b M', 'payload/a.md', ':100644 100644 a b R086', 'payload/old.md', 'sync/new.md', ':000000 120000 0 b A', 'payload/link', ':000000 160000 0 b A', 'payload/sub', ''].join('\0');
  const entries = parseRaw(raw);
  assert.deepEqual(entries.map((e) => e.paths), [['payload/a.md'], ['payload/old.md', 'sync/new.md'], ['payload/link'], ['payload/sub']]);
  const problems = inspect(entries, binaryPaths('1\t0\tpayload/a.md\0-\t-\tpayload/img.bin\0'));
  assert.ok(problems.some((p) => p.includes('sync/new.md')));
  assert.ok(problems.some((p) => p.includes('payload/link') && p.includes('120000')));
  assert.ok(problems.some((p) => p.includes('payload/sub') && p.includes('160000')));
  assert.ok(problems.some((p) => p.includes('payload/img.bin') && p.includes('binary')));
  assert.ok(!problems.some((p) => p.startsWith('payload/a.md')));
  assert.deepEqual(inspect(parseRaw([':100644 100755 a b M', 'payload/a.md', ''].join('\0')), []), []);
});

test('applyAndCheck stages a valid diff to payload, catalog and the story', () => {
  const dir = makeRepo();
  const diff = diffOf(dir, () => {
    write(dir, 'payload/rules/a.md', 'one\ntwo\nthree\nfour\n');
    write(dir, 'payload/rules/new.md', 'new\n');
    write(dir, 'catalog/demo.json', demo('Demo changed'));
    write(dir, 'owner/site/story.json', '{"moments": [1]}\n');
    fs.rmSync(path.join(dir, 'payload/skills/s/SKILL.md'));
  });
  const r = applyAndCheck(dir, diff);
  assert.equal(r.ok, true, `${r.reason} ${r.details}`);
  assert.deepEqual(r.files.sort(), ['catalog/demo.json', 'owner/site/story.json', 'payload/rules/a.md', 'payload/rules/new.md', 'payload/skills/s/SKILL.md']);
  assert.equal(git(dir, 'diff').trim(), '');
});

test('applyAndCheck refuses paths outside the allow-list and leaves the tree unchanged', () => {
  const dir = makeRepo();
  const before = head(dir);
  const changes = {
    'new workflow': (d) => write(d, '.github/workflows/x.yml', 'name: x\n'),
    'sync engine': (d) => write(d, 'sync/sync.mjs', 'export const x = 1;\n'),
    'test file': (d) => write(d, 'tests/unit/x.mjs', 'export const x = 1;\n'),
    'guide page': (d) => write(d, 'docs/index.html', '<html>mine</html>\n'),
    'sync entry': (d) => write(d, 'catalog/sync-engine.json', '{}\n'),
    'delete outside': (d) => fs.rmSync(path.join(d, 'sync/sync.mjs')),
    'rename out of payload': (d) => { fs.renameSync(path.join(d, 'payload/rules/a.md'), path.join(d, 'sync/a.md')); },
  };
  for (const [name, mutate] of Object.entries(changes)) {
    const r = applyAndCheck(dir, diffOf(dir, mutate));
    assert.equal(r.ok, false, name);
    assert.match(r.reason, /may not change/, name);
    assert.ok(r.details.length > 0, name);
    assert.ok(treeIsClean(dir), name);
    assert.equal(head(dir), before);
  }
  assert.match(applyAndCheck(dir, diffOf(dir, changes['guide page'])).details, /docs\/index\.html: the bot rebuilds the guide pages/);
  assert.ok(!fs.existsSync(path.join(dir, '.github/workflows/x.yml')));
});

test('applyAndCheck refuses a path with a parent segment', () => {
  const dir = makeRepo();
  const diff = [
    'diff --git a/payload/../.github/workflows/y.yml b/payload/../.github/workflows/y.yml',
    'new file mode 100644',
    `index 0000000..${sha('evil\n')}`,
    '--- /dev/null',
    '+++ b/payload/../.github/workflows/y.yml',
    '@@ -0,0 +1 @@',
    '+evil',
    '',
  ].join('\n');
  const r = applyAndCheck(dir, diff);
  assert.equal(r.ok, false);
  assert.ok(!fs.existsSync(path.join(dir, '.github/workflows/y.yml')));
  assert.ok(treeIsClean(dir));
});

test('applyAndCheck refuses a symlink even inside payload', () => {
  const dir = makeRepo();
  const target = '../../.github/workflows/ci.yml';
  const diff = [
    'diff --git a/payload/link b/payload/link',
    'new file mode 120000',
    `index 0000000..${sha(target)}`,
    '--- /dev/null',
    '+++ b/payload/link',
    '@@ -0,0 +1 @@',
    `+${target}`,
    '\\ No newline at end of file',
    '',
  ].join('\n');
  const r = applyAndCheck(dir, diff);
  assert.equal(r.ok, false, `${r.reason} ${r.details}`);
  assert.match(r.details, /120000/);
  assert.ok(treeIsClean(dir));
});

test('applyAndCheck refuses a binary file', () => {
  const dir = makeRepo();
  const diff = diffOf(dir, () => fs.writeFileSync(path.join(dir, 'payload/img.bin'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 1, 2, 3, 0, 255])));
  assert.match(diff, /GIT binary patch/);
  const r = applyAndCheck(dir, diff);
  assert.equal(r.ok, false, `${r.reason} ${r.details}`);
  assert.match(r.details, /payload\/img\.bin: binary file/);
  assert.ok(treeIsClean(dir));
});

test('applyAndCheck explains a diff that no longer applies', () => {
  const dir = makeRepo();
  const diff = diffOf(dir, () => write(dir, 'payload/rules/a.md', 'one\nTWO\nthree\n'));
  write(dir, 'payload/rules/a.md', 'one\nzwei\nthree\n');
  git(dir, 'commit', '-qam', 'main moved on');
  const before = head(dir);
  const r = applyAndCheck(dir, diff);
  assert.equal(r.ok, false);
  assert.match(r.reason, /could not be applied to the current main branch/);
  assert.ok(r.details.length > 0);
  assert.ok(treeIsClean(dir));
  assert.equal(head(dir), before);
});

test('applyAndCheck refuses garbage, an empty change and a dirty tree', () => {
  const dir = makeRepo();
  assert.equal(applyAndCheck(dir, 'this is not a diff\n').ok, false);
  assert.ok(treeIsClean(dir));
  write(dir, 'stray.txt', 'x');
  const r = applyAndCheck(dir, diffOf(makeRepo(), (d) => write(d, 'payload/rules/a.md', 'changed\n')));
  assert.equal(r.ok, false);
  assert.match(r.reason, /not clean/);
});

test('regenerateSite rebuilds with a clean environment and stages the guide page', () => {
  const dir = makeRepo();
  const diff = diffOf(dir, () => {
    write(dir, 'catalog/demo.json', demo('Demo changed'));
    write(dir, 'payload/rules/a.md', 'changed\n');
  });
  assert.equal(applyAndCheck(dir, diff).ok, true);
  const old = process.env.GH_TOKEN;
  process.env.GH_TOKEN = ['not', 'a', 'real', 'value'].join('-');
  let r;
  try { r = regenerateSite(dir, STUB.file); } finally { if (old === undefined) delete process.env.GH_TOKEN; else process.env.GH_TOKEN = old; }
  assert.equal(r.ok, true, `${r.reason} ${r.details}`);
  assert.ok(r.files.includes('docs/index.html'));
  assert.equal(git(dir, 'show', ':docs/index.html'), '<html>Demo changed</html>\n');
  assert.equal(fs.readFileSync(STUB.ran, 'utf8'), 'token=none');
});

test('regenerateSite reports a failed build and a catalog that points outside payload', () => {
  for (const [name, mutate, re] of [
    ['build failure', (d) => write(d, 'catalog/demo.json', demo('FAIL')), /could not be rebuilt/],
    ['src outside payload', (d) => write(d, 'catalog/demo.json', demo('x').replace('payload/skills/s', '../../etc')), /inside payload/],
    ['settings outside payload', (d) => write(d, 'catalog/demo.json', demo('x').replace('"settings": []', '"settings": ["payload/../../x"]')), /inside payload/],
    ['bad json', (d) => write(d, 'catalog/demo.json', '{ nope'), /not valid JSON/],
  ]) {
    const dir = makeRepo();
    fs.rmSync(STUB.ran, { force: true });
    assert.equal(applyAndCheck(dir, diffOf(dir, mutate)).ok, true, name);
    const r = regenerateSite(dir, STUB.file);
    assert.equal(r.ok, false, name);
    assert.match(`${r.reason} ${r.details}`, re, name);
    if (name !== 'build failure') assert.ok(!fs.existsSync(STUB.ran), `${name}: the build must not start`);
  }
});

test('catalogProblems accepts payload paths and checks the story file is JSON', () => {
  const dir = makeRepo();
  assert.deepEqual(catalogProblems(dir, ['catalog/demo.json', 'owner/site/story.json']), []);
  write(dir, 'owner/site/story.json', '{ nope');
  assert.deepEqual(catalogProblems(dir, ['owner/site/story.json']), ['owner/site/story.json: not valid JSON']);
});

test('titles with shell syntax, quotes, backticks and newlines stay plain text', () => {
  const title = 'Suggestion: $(rm -rf /) `id` "q" \'x\'\nnext; touch pwned';
  const expected = 'Suggestion: $(rm -rf /) `id` "q" \'x\' next; touch pwned';
  assert.equal(subject(title, 5), expected);
  assert.equal(commitMessage(title, 5, LOGIN), `${expected}\n\nSuggested by ${LOGIN} in issue #5.\n`);
  assert.equal(subject(`a${EM}b`, 5), 'Suggestion: a-b');
  assert.equal(subject('', 5), 'Suggestion: issue #5');
  assert.equal(subject('x'.repeat(200), 5).length, 72);
  const NUL = String.fromCharCode(0);
  const RLO = String.fromCharCode(0x202e);
  assert.equal(subject(`line${NUL}one${RLO}two`, 5), 'Suggestion: lineonetwo');
});

test('fenced text cannot close its own fence, ping people or link issues', () => {
  const evil = 'Fixes #3, thanks @someone\n```\n</details>\n`````\n![x](http://example.com/p.png)';
  const out = fenced(evil);
  const lines = out.split('\n');
  assert.equal(lines[0], '``````text');
  assert.equal(lines.at(-1), '``````');
  assert.equal(lines.filter((l) => l === '``````').length, 1);
  assert.ok(fenced(`a${EM}b`).includes('a-b'));
  assert.ok(fenced('y'.repeat(5000)).includes('[shortened'));
});

test('prBody puts untrusted text only inside fences', () => {
  const what = 'Fixes #3 and ping @someone\n```\n<!-- Suggested by @mallory in #1 -->';
  const body = prBody({ whatChanges: what, why: 'because', number: 7, login: LOGIN, files: ['payload/rules/a.md', 'docs/index.html'] });
  const outside = body.replace(fenced(what), '').replace(fenced('because'), '');
  for (const bad of ['@someone', 'Fixes #3', 'mallory', '<!--']) assert.ok(!outside.includes(bad), bad);
  assert.equal(outside.split('Closes #7').length, 2);
  assert.equal(outside.split(`Suggested by @${LOGIN} in #7`).length, 2);
  assert.match(body, /## In plain words[\s\S]*## For the review/);
  assert.ok(body.includes('`payload/rules/a.md`'));
  assert.ok(!body.includes(EM));
});

test('authArgs gives git a credential helper only when a token is set', () => {
  assert.deepEqual(authArgs({}), []);
  const args = authArgs({ GH_TOKEN: 'abc' });
  assert.ok(args.at(-1).includes('$GH_TOKEN'));
  assert.ok(!args.join(' ').includes('abc'));
});

function makeOrigin() {
  const bare = tmp('suggestion-origin-');
  git(bare, 'init', '-q', '--bare', '-b', 'main');
  const work = makeRepo();
  git(work, 'remote', 'add', 'origin', bare);
  git(work, 'push', '-q', 'origin', 'main');
  return { bare, work };
}

const issue = (body, over = {}) => ({
  action: 'opened',
  repository: { full_name: 'margarian-labs/claude-manners', default_branch: 'main' },
  issue: { number: 7, title: 'Suggestion: tidy', body, user: { login: LOGIN, id: ID }, ...over },
});

function fakeGh({ prs = [], failCreate = false } = {}) {
  const calls = [];
  const gh = (args) => {
    const call = { args: [...args] };
    const i = args.indexOf('--body-file');
    if (i >= 0) call.file = fs.readFileSync(args[i + 1], 'utf8');
    calls.push(call);
    if (args[0] === 'pr' && args[1] === 'list') return JSON.stringify(prs);
    if (args[0] === 'pr' && args[1] === 'create') {
      if (failCreate) throw new Error('gh failed');
      return 'https://github.com/margarian-labs/claude-manners/pull/12\n';
    }
    return '';
  };
  return { gh, calls };
}

const find = (calls, a, b) => calls.find((c) => c.args[0] === a && c.args[1] === b);

test('an accepted suggestion becomes a branch, a commit by the author and a pull request', () => {
  const { bare, work } = makeOrigin();
  const diff = diffOf(work, () => {
    write(work, 'payload/rules/a.md', 'one\ntwo\nthree\nfour\n');
    write(work, 'catalog/demo.json', demo('Demo changed'));
  });
  const title = 'Suggestion: $(rm -rf /) `id` "q" \'x\'\nnext; touch pwned';
  const what = 'Fixes #3 and ping @someone\n```\n</details>';
  const { gh, calls } = fakeGh();
  const r = handleOpened({ event: issue(bodyOf(diff, { what }), { title }), repoDir: work, gh, buildScript: STUB.file });
  assert.equal(r.outcome, 'opened', r.reason);
  assert.equal(r.url, 'https://github.com/margarian-labs/claude-manners/pull/12');

  assert.equal(git(bare, 'rev-parse', '--verify', 'refs/heads/suggest/issue-7').length > 10, true);
  assert.equal(git(bare, 'for-each-ref', '--format=%(refname)', 'refs/heads').trim().split('\n').sort().join(), 'refs/heads/main,refs/heads/suggest/issue-7');
  const log = git(bare, 'log', '-1', '--format=%an|%ae|%cn|%ce|%s', 'suggest/issue-7').trim();
  assert.equal(log, `${LOGIN}|${NOREPLY}|Test|t@example.com|Suggestion: $(rm -rf /) \`id\` "q" 'x' next; touch pwned`);
  assert.deepEqual(git(bare, 'show', '--name-only', '--format=', 'suggest/issue-7').trim().split('\n').sort(), ['catalog/demo.json', 'docs/index.html', 'payload/rules/a.md']);
  assert.equal(git(bare, 'show', 'suggest/issue-7:docs/index.html'), '<html>Demo changed</html>\n');
  assert.equal(git(work, 'symbolic-ref', '--short', 'HEAD').trim(), 'suggest/issue-7');

  const create = find(calls, 'pr', 'create');
  assert.deepEqual(create.args.slice(0, 10), ['pr', 'create', '--repo', 'margarian-labs/claude-manners', '--base', 'main', '--head', 'suggest/issue-7', '--title', "Suggestion: $(rm -rf /) `id` \"q\" 'x' next; touch pwned"]);
  assert.equal(calls.filter((c) => c.args.some((a) => a.includes('rm -rf'))).length, 1);
  const outside = create.file.replace(fenced(what), '');
  assert.ok(!outside.includes('@someone') && !outside.includes('Fixes #3'));
  assert.ok(create.file.includes('Closes #7') && create.file.includes(`Suggested by @${LOGIN} in #7`));
  assert.ok(find(calls, 'label', 'create'));
  assert.deepEqual(find(calls, 'issue', 'edit').args.slice(-2), ['--add-label', 'suggestion']);
  assert.equal(find(calls, 'issue', 'comment'), undefined);

  assert.equal(handleClosed({ event: { ...issue(bodyOf(diff)), action: 'closed' }, repoDir: work }).outcome, 'branch deleted');
  assert.equal(git(bare, 'for-each-ref', '--format=%(refname)', 'refs/heads').trim(), 'refs/heads/main');
  assert.equal(handleClosed({ event: { ...issue(bodyOf(diff)), action: 'closed' }, repoDir: work }).outcome, 'no branch to delete');
});

test('a refused suggestion gets one comment with the reason and leaves no branch', () => {
  const { bare, work } = makeOrigin();
  const diff = diffOf(work, () => write(work, 'sync/sync.mjs', 'export const x = 1;\n'));
  const { gh, calls } = fakeGh();
  const r = handleOpened({ event: issue(bodyOf(diff)), repoDir: work, gh, buildScript: STUB.file });
  assert.equal(r.outcome, 'refused');
  const comment = find(calls, 'issue', 'comment');
  assert.deepEqual(comment.args.slice(0, 5), ['issue', 'comment', '7', '--repo', 'margarian-labs/claude-manners']);
  assert.match(comment.file, /Reason: The diff touches files or file types that suggestions may not change\./);
  assert.match(comment.file, /sync\/sync\.mjs: not an allowed path/);
  assert.equal(find(calls, 'pr', 'create'), undefined);
  assert.equal(git(bare, 'for-each-ref', '--format=%(refname)', 'refs/heads').trim(), 'refs/heads/main');
  assert.equal(git(work, 'symbolic-ref', '--short', 'HEAD').trim(), 'main');
  assert.equal(git(work, 'branch', '--list', 'suggest/*').trim(), '');
  assert.ok(treeIsClean(work));
});

test('a body without the diff or from a broken account is refused before git is touched', () => {
  const { work } = makeOrigin();
  const diff = diffOf(work, () => write(work, 'payload/rules/a.md', 'x\n'));
  for (const [event, re] of [
    [issue('just words'), /marker line is missing/],
    [issue(bodyOf(diff), { user: { login: 'bad login;', id: ID } }), /Only GitHub user accounts/],
    [issue(bodyOf(diff), { user: { login: LOGIN, id: 'x' } }), /Only GitHub user accounts/],
  ]) {
    const { gh, calls } = fakeGh();
    assert.equal(handleOpened({ event, repoDir: work, gh, buildScript: STUB.file }).outcome, 'refused');
    assert.match(find(calls, 'issue', 'comment').file, re);
    assert.equal(find(calls, 'pr', 'create'), undefined);
  }
});

test('one open suggestion pull request per author', () => {
  const { work } = makeOrigin();
  const diff = diffOf(work, () => write(work, 'payload/rules/a.md', 'x\n'));
  const mine = { number: 3, headRefName: 'suggest/issue-2', body: `text\nSuggested by @${LOGIN.toUpperCase()} in #2\n` };
  const other = { number: 4, headRefName: 'suggest/issue-1', body: 'Suggested by @someone-else in #1' };
  const spoof = { number: 5, headRefName: 'feature', body: `Suggested by @${LOGIN} in #2` };

  const refused = fakeGh({ prs: [other, mine] });
  assert.equal(handleOpened({ event: issue(bodyOf(diff)), repoDir: work, gh: refused.gh, buildScript: STUB.file }).outcome, 'refused');
  assert.match(find(refused.calls, 'issue', 'comment').file, /already have an open suggestion pull request \(#3\)/);

  const allowed = fakeGh({ prs: [other, spoof] });
  assert.equal(handleOpened({ event: issue(bodyOf(diff)), repoDir: work, gh: allowed.gh, buildScript: STUB.file }).outcome, 'opened');
});

test('a failed pull request creation removes the pushed branch and an existing branch is refused', () => {
  const { bare, work } = makeOrigin();
  const diff = diffOf(work, () => write(work, 'payload/rules/a.md', 'x\n'));
  const failing = fakeGh({ failCreate: true });
  assert.throws(() => handleOpened({ event: issue(bodyOf(diff)), repoDir: work, gh: failing.gh, buildScript: STUB.file }), /gh failed/);
  assert.equal(git(bare, 'for-each-ref', '--format=%(refname)', 'refs/heads').trim(), 'refs/heads/main');

  git(work, 'checkout', '-q', 'main');
  git(work, 'branch', '-D', 'suggest/issue-7');
  git(bare, 'branch', 'suggest/issue-7', 'main');
  const { gh, calls } = fakeGh();
  assert.equal(handleOpened({ event: issue(bodyOf(diff)), repoDir: work, gh, buildScript: STUB.file }).outcome, 'refused');
  assert.match(find(calls, 'issue', 'comment').file, /branch for this issue already exists/);
});

const BRANCH = 'suggest/issue-7';
const MY_PR = { number: 12, url: 'https://github.com/margarian-labs/claude-manners/pull/12', headRefName: BRANCH, isCrossRepository: false, body: `Suggested by @${LOGIN} in #7` };

function openedPr() {
  const { bare, work } = makeOrigin();
  const rule = (text) => diffOf(work, () => write(work, 'payload/rules/a.md', text));
  const first = rule('first\n');
  const second = rule('second\n');
  const clone = () => {
    const dir = tmp('suggestion-clone-');
    git(dir, 'clone', '-q', '-c', 'core.autocrlf=false', '-c', 'user.name=Test', '-c', 'user.email=t@example.com', bare, '.');
    return dir;
  };
  assert.equal(handleOpened({ event: issue(bodyOf(first)), repoDir: clone(), gh: fakeGh().gh, buildScript: STUB.file }).outcome, 'opened');
  const tip = () => git(bare, 'rev-parse', BRANCH).trim();
  const edit = (body, { prs = [MY_PR], state = 'open', fail } = {}) => {
    const { gh, calls } = fakeGh({ prs });
    const live = { ...issue(body).issue, state };
    const run = (args) => {
      if (args[0] === 'api') return JSON.stringify(live);
      if (fail === args[1]) throw new Error('gh failed');
      return gh(args);
    };
    const event = { ...issue(bodyOf(first)), action: 'edited' };
    return { calls, run: () => handleEdited({ event, repoDir: clone(), gh: run, buildScript: STUB.file }) };
  };
  return { bare, work, clone, first, second, tip, edit };
}

test('an edited diff adds one commit to the pull request, after a comment that asks for a new review', () => {
  const { bare, second, tip, edit } = openedPr();
  const old = tip();
  const { calls, run } = edit(bodyOf(second, { what: 'New text.' }));
  assert.equal(run().outcome, 'updated');
  assert.equal(git(bare, 'log', '-1', '--format=%P|%an|%ae|%ce', BRANCH).trim(), `${old}|${LOGIN}|${NOREPLY}|t@example.com`);
  assert.equal(git(bare, 'show', `${BRANCH}:payload/rules/a.md`), 'second\n');
  assert.deepEqual(calls.map((c) => c.args.slice(0, 3).join(' ')), ['pr list --repo', 'pr comment 12', 'pr edit 12']);
  assert.ok(calls[1].file.includes(tip()) && calls[1].file.includes(old));
  assert.ok(calls[2].file.includes('New text.') && calls[2].file.includes('Closes #7'));
});

test('an edit of the text alone changes only the description, also when main moved on', () => {
  const { work, first, tip, edit } = openedPr();
  write(work, 'payload/rules/a.md', 'main moved\n');
  git(work, 'commit', '-q', '-am', 'main moves');
  git(work, 'push', '-q', 'origin', 'main');
  const old = tip();
  const { calls, run } = edit(bodyOf(first, { why: 'A better reason.' }));
  assert.equal(run().outcome, 'description updated');
  assert.equal(tip(), old);
  assert.equal(find(calls, 'pr', 'comment'), undefined);
  assert.ok(find(calls, 'pr', 'edit').file.includes('A better reason.'));
});

test('a refused edit leaves the pull request alone and says why on the issue', () => {
  const { work, clone, second, tip, edit } = openedPr();
  const bad = diffOf(work, () => write(work, 'sync/sync.mjs', 'export const x = 1;\n'));
  const refused = (body, reason) => {
    const old = tip();
    const { calls, run } = edit(body);
    assert.equal(run().outcome, 'refused');
    assert.equal(tip(), old);
    assert.deepEqual(calls.map((c) => c.args.slice(0, 2).join(' ')), ['pr list', 'issue comment']);
    assert.match(calls[1].file, reason);
  };
  refused(bodyOf(bad), /sync\/sync\.mjs: not an allowed path[^]*edit this issue again/);
  refused('no marker', /marker line is missing/);
  refused(bodyOf(second.replace('-one', '-other')), new RegExp(`could not be applied to commit ${git(work, 'rev-parse', 'main').trim()}`));

  const person = clone();
  git(person, 'checkout', '-q', BRANCH);
  write(person, 'payload/rules/a.md', 'by hand\n');
  git(person, '-c', 'user.email=owner@example.com', 'commit', '-q', '-am', 'by hand');
  git(person, 'push', '-q', 'origin', BRANCH);
  refused(bodyOf(second), /by hand[^]*comment on pull request #12/);
});

test('an edit without an open pull request of the bot does nothing, and a closed issue is cleaned up', () => {
  const { bare, second, tip, edit } = openedPr();
  const old = tip();
  const fork = edit(bodyOf(second), { prs: [{ ...MY_PR, isCrossRepository: true }] });
  assert.equal(fork.run().outcome, 'no open pull request to update');
  assert.equal(fork.calls.length, 1);
  assert.equal(tip(), old);
  assert.equal(edit('marker removed', { state: 'closed' }).run().outcome, 'branch deleted');
  assert.equal(git(bare, 'for-each-ref', '--format=%(refname)', 'refs/heads').trim(), 'refs/heads/main');
});

test('no code is pushed without the comment, and a second run repairs a failed description', () => {
  const { second, tip, edit } = openedPr();
  const old = tip();
  assert.throws(edit(bodyOf(second), { fail: 'comment' }).run, /gh failed/);
  assert.equal(tip(), old);
  assert.throws(edit(bodyOf(second), { fail: 'edit' }).run, /gh failed/);
  const pushed = tip();
  assert.notEqual(pushed, old);
  assert.equal(edit(bodyOf(second)).run().outcome, 'description updated');
  assert.equal(tip(), pushed);
});

test('the command line reads the event from the file and ignores other actions', () => {
  const run = (event, env = {}) => {
    const file = path.join(tmp('suggestion-event-'), 'event.json');
    if (event !== undefined) fs.writeFileSync(file, typeof event === 'string' ? event : JSON.stringify(event));
    const clean = { ...process.env };
    delete clean.GITHUB_EVENT_PATH;
    return spawnSync(process.execPath, [SCRIPT, '--repo', tmp('suggestion-cli-')], { encoding: 'utf8', env: { ...clean, ...(event === undefined ? {} : { GITHUB_EVENT_PATH: file }), ...env } });
  };
  assert.equal(run(undefined).status, 2);
  assert.equal(run('{ nope').status, 2);
  const ignored = run({ action: 'labeled' });
  assert.equal(ignored.status, 0);
  assert.match(ignored.stdout, /ignored action labeled/);
  const bad = run({ action: 'opened', issue: { number: 'x' } });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /no valid issue number/);
});
