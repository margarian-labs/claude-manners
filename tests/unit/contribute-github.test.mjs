import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run, readToken, realGit, parseArgs } from '../../payload/skills/claude-manners-contribute/scripts/github.mjs';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../payload/skills/claude-manners-contribute/scripts/github.mjs');
const TOKEN = 'tok123';
const PW_KEY = 'pass' + 'word';
const credentialAnswer = (token) => `protocol=https\nhost=github.com\nusername=u\n${PW_KEY}=${token}\n`;

function fakeGit(stdout = credentialAnswer(TOKEN), extra = {}) {
  const calls = [];
  const runGit = (args, opts) => {
    calls.push({ args, opts });
    return { status: 0, stdout, ...extra };
  };
  return { runGit, calls };
}

function fakeFetch(handler) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const { status = 200, json } = handler(url, init);
    return { ok: status >= 200 && status < 300, status, statusText: 'Status', json: async () => json };
  };
  return { fetch, calls };
}

function harness({ git = fakeGit(), fetchHandler, files = {} } = {}) {
  const f = fakeFetch(fetchHandler || (() => ({ json: {} })));
  const result = { stdout: '', stderr: '' };
  const deps = {
    runGit: git.runGit,
    fetch: f.fetch,
    readFile: (p) => {
      if (!(p in files)) throw new Error('ENOENT');
      return files[p];
    },
    out: (s) => { result.stdout += s; },
    err: (s) => { result.stderr += s; },
    env: { PATH: 'x' },
  };
  return { deps, result, git, fetchCalls: f.calls };
}

const defaultHandler = (url) => {
  if (url.endsWith('/user')) return { json: { login: 'octo' } };
  if (url.endsWith('/repos/margarian-labs/claude-manners')) return { json: { permissions: { push: true } } };
  if (url.endsWith('/issues')) return { status: 201, json: { html_url: 'https://github.com/margarian-labs/claude-manners/issues/7' } };
  if (url.endsWith('/pulls')) return { status: 201, json: { html_url: 'https://github.com/margarian-labs/claude-manners/pull/8' } };
  return { status: 404, json: { message: 'Not Found' } };
};

const expectedHeaders = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'claude-manners-contribute',
  'X-GitHub-Api-Version': '2022-11-28',
};

test('readToken asks git credential fill only, with prompts disabled', () => {
  const git = fakeGit();
  assert.equal(readToken(git.runGit, { PATH: 'x' }), TOKEN);
  assert.equal(git.calls.length, 1);
  assert.deepEqual(git.calls[0].args, ['credential', 'fill']);
  assert.equal(git.calls[0].opts.input, 'protocol=https\nhost=github.com\n\n');
  const env = git.calls[0].opts.env;
  assert.equal(env.GIT_TERMINAL_PROMPT, '0');
  assert.equal(env.GCM_INTERACTIVE, 'never');
  assert.equal(env.GIT_ASKPASS, '');
  assert.equal(env.SSH_ASKPASS, '');
  assert.equal(env.PATH, 'x');
});

test('readToken handles CRLF and values containing =', () => {
  assert.equal(readToken(fakeGit(`username=u\r\n${PW_KEY}=a=b\r\n`).runGit), 'a=b');
});

test('readToken returns null for missing, empty, failed or throwing git', () => {
  assert.equal(readToken(fakeGit('username=u\n').runGit), null);
  assert.equal(readToken(fakeGit(`${PW_KEY}=\n`).runGit), null);
  assert.equal(readToken(fakeGit(credentialAnswer(TOKEN), { status: 128 }).runGit), null);
  assert.equal(readToken(fakeGit(credentialAnswer(TOKEN), { error: new Error('ETIMEDOUT'), status: null }).runGit), null);
  assert.equal(readToken(() => { throw new Error('ENOENT'); }), null);
  assert.equal(readToken(fakeGit(`${PW_KEY}=a b\n`).runGit), null);
});

test('check sends two GETs and prints login and push', async () => {
  const h = harness({ fetchHandler: defaultHandler });
  const code = await run(['check'], h.deps);
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(h.result.stdout.trim()), { login: 'octo', push: true });
  assert.equal(h.result.stdout.trim().split('\n').length, 1);
  assert.deepEqual(h.fetchCalls.map((c) => [c.init.method, c.url]), [
    ['GET', 'https://api.github.com/user'],
    ['GET', 'https://api.github.com/repos/margarian-labs/claude-manners'],
  ]);
  for (const c of h.fetchCalls) {
    assert.deepEqual(c.init.headers, expectedHeaders);
    assert.equal(c.init.redirect, 'error');
    assert.equal(c.init.body, undefined);
  }
});

test('check reports push false when permissions are absent', async () => {
  const h = harness({
    fetchHandler: (url) => (url.endsWith('/user') ? { json: { login: 'octo' } } : { json: {} }),
  });
  assert.equal(await run(['check'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.result.stdout.trim()), { login: 'octo', push: false });
});

test('issue posts title and body', async () => {
  const h = harness({ fetchHandler: defaultHandler, files: { 'b.md': 'Line one\nLine two' } });
  const code = await run(['issue', '--title', 'Bug: x', '--body-file', 'b.md'], h.deps);
  assert.equal(code, 0);
  assert.equal(h.result.stdout, 'https://github.com/margarian-labs/claude-manners/issues/7\n');
  assert.equal(h.fetchCalls.length, 1);
  const c = h.fetchCalls[0];
  assert.equal(c.init.method, 'POST');
  assert.equal(c.url, 'https://api.github.com/repos/margarian-labs/claude-manners/issues');
  assert.deepEqual(c.init.headers, { ...expectedHeaders, 'Content-Type': 'application/json' });
  assert.equal(c.init.redirect, 'error');
  assert.deepEqual(JSON.parse(c.init.body), { title: 'Bug: x', body: 'Line one\nLine two' });
});

test('pr posts head, base main, title and body', async () => {
  const h = harness({ fetchHandler: defaultHandler, files: { 'b.md': 'Body' } });
  const code = await run(['pr', '--head', 'feature/x', '--title', 'T', '--body-file', 'b.md'], h.deps);
  assert.equal(code, 0);
  assert.equal(h.result.stdout, 'https://github.com/margarian-labs/claude-manners/pull/8\n');
  const c = h.fetchCalls[0];
  assert.equal(c.init.method, 'POST');
  assert.equal(c.url, 'https://api.github.com/repos/margarian-labs/claude-manners/pulls');
  assert.deepEqual(c.init.headers, { ...expectedHeaders, 'Content-Type': 'application/json' });
  assert.deepEqual(JSON.parse(c.init.body), { title: 'T', body: 'Body', head: 'feature/x', base: 'main' });
});

test('every request goes to api.github.com and only runs git credential fill', async () => {
  const h = harness({ fetchHandler: defaultHandler, files: { 'b.md': 'x' } });
  await run(['check'], h.deps);
  await run(['issue', '--title', 't', '--body-file', 'b.md'], h.deps);
  await run(['pr', '--head', 'h', '--title', 't', '--body-file', 'b.md'], h.deps);
  assert.ok(h.fetchCalls.length >= 4);
  for (const c of h.fetchCalls) assert.ok(c.url.startsWith('https://api.github.com/'));
  for (const c of h.git.calls) assert.deepEqual(c.args, ['credential', 'fill']);
});

test('repo, host and base cannot be changed by flags or env', async () => {
  for (const argv of [
    ['issue', '--repo', 'a/b', '--title', 't', '--body-file', 'b.md'],
    ['pr', '--base', 'dev', '--head', 'h', '--title', 't', '--body-file', 'b.md'],
    ['check', '--host', 'evil.example'],
  ]) {
    const h = harness({ fetchHandler: defaultHandler, files: { 'b.md': 'x' } });
    assert.equal(await run(argv, h.deps), 2);
    assert.equal(h.fetchCalls.length, 0);
    assert.equal(h.git.calls.length, 0);
  }
  const h = harness({ fetchHandler: defaultHandler });
  h.deps.env = { GITHUB_API_URL: 'https://evil.example', GH_HOST: 'evil.example', GITHUB_REPOSITORY: 'a/b' };
  await run(['check'], h.deps);
  for (const c of h.fetchCalls) assert.ok(c.url.startsWith('https://api.github.com/'));
});

test('token never appears in stdout or stderr, also on errors', async () => {
  const cases = [
    { argv: ['check'], fetchHandler: defaultHandler },
    { argv: ['check'], fetchHandler: () => ({ status: 401, json: { message: `Bad credentials ${TOKEN}` } }) },
    { argv: ['issue', '--title', 't', '--body-file', 'b.md'], fetchHandler: defaultHandler },
  ];
  for (const { argv, fetchHandler } of cases) {
    const h = harness({ fetchHandler, files: { 'b.md': 'x' } });
    await run(argv, h.deps);
    assert.ok(!h.result.stdout.includes(TOKEN));
    assert.ok(!h.result.stderr.includes(TOKEN));
  }
  const h = harness({ fetchHandler: () => { throw new Error(`socket ${TOKEN} reset`); } });
  assert.equal(await run(['check'], h.deps), 1);
  assert.ok(!h.result.stderr.includes(TOKEN));
  assert.ok(!h.result.stdout.includes(TOKEN));
});

test('no sign-in gives exit 3 and the exact message', async () => {
  for (const git of [fakeGit(''), fakeGit('username=u\n'), fakeGit(credentialAnswer(TOKEN), { status: 128 }), fakeGit(credentialAnswer(TOKEN), { error: new Error('ETIMEDOUT'), status: null })]) {
    const h = harness({ git, fetchHandler: defaultHandler });
    assert.equal(await run(['check'], h.deps), 3);
    assert.equal(h.result.stderr, 'not signed in: Git has no saved GitHub sign-in\n');
    assert.equal(h.result.stdout, '');
    assert.equal(h.fetchCalls.length, 0);
  }
});

test('GitHub 404 gives exit 1 with status and message', async () => {
  const h = harness({
    fetchHandler: () => ({ status: 404, json: { message: 'Not Found' } }),
    files: { 'b.md': 'x' },
  });
  assert.equal(await run(['issue', '--title', 't', '--body-file', 'b.md'], h.deps), 1);
  assert.equal(h.result.stderr, 'GitHub said 404: Not Found\n');
  assert.equal(h.result.stdout, '');
});

test('GitHub error message is cut to 200 characters', async () => {
  const h = harness({ fetchHandler: () => ({ status: 422, json: { message: 'x'.repeat(500) } }) });
  assert.equal(await run(['check'], h.deps), 1);
  assert.equal(h.result.stderr, `GitHub said 422: ${'x'.repeat(200)}\n`);
});

test('network failure gives exit 1', async () => {
  const h = harness({ fetchHandler: () => { throw new TypeError('fetch failed'); } });
  assert.equal(await run(['check'], h.deps), 1);
  assert.match(h.result.stderr, /^GitHub request failed: fetch failed\n$/);
});

test('a success answer without a GitHub link is an error', async () => {
  const h = harness({
    fetchHandler: () => ({ status: 201, json: { html_url: 'https://evil.example/x' } }),
    files: { 'b.md': 'x' },
  });
  assert.equal(await run(['issue', '--title', 't', '--body-file', 'b.md'], h.deps), 1);
  assert.equal(h.result.stdout, '');
});

test('bad arguments give exit 2 with usage and touch neither git nor network', async () => {
  const big = 'x'.repeat(65001);
  const cases = [
    [[], {}],
    [['bogus'], {}],
    [['check', 'extra'], {}],
    [['issue'], {}],
    [['issue', '--title', 't'], {}],
    [['issue', '--body-file', 'b.md'], { 'b.md': 'x' }],
    [['issue', '--title', '', '--body-file', 'b.md'], { 'b.md': 'x' }],
    [['issue', '--title', 't', '--body-file'], {}],
    [['issue', '--title', 't', '--title', 'u', '--body-file', 'b.md'], { 'b.md': 'x' }],
    [['issue', '--title', 't', '--body-file', 'missing.md'], {}],
    [['issue', '--title', 't', '--body-file', 'big.md'], { 'big.md': big }],
    [['pr', '--title', 't', '--body-file', 'b.md'], { 'b.md': 'x' }],
    [['pr', '--head', 'a b', '--title', 't', '--body-file', 'b.md'], { 'b.md': 'x' }],
    [['pr', '--head', 'h', '--title', 't', '--body-file', 'b.md', '--force'], { 'b.md': 'x' }],
  ];
  for (const [argv, files] of cases) {
    const h = harness({ fetchHandler: defaultHandler, files });
    assert.equal(await run(argv, h.deps), 2, JSON.stringify(argv));
    assert.match(h.result.stderr, /usage:/);
    assert.equal(h.fetchCalls.length, 0);
    assert.equal(h.git.calls.length, 0);
  }
});

test('body of exactly 65000 characters is accepted', async () => {
  const h = harness({ fetchHandler: defaultHandler, files: { 'b.md': 'x'.repeat(65000) } });
  assert.equal(await run(['issue', '--title', 't', '--body-file', 'b.md'], h.deps), 0);
});

test('parseArgs accepts the documented forms', () => {
  assert.deepEqual(parseArgs(['check']), { cmd: 'check', opts: {} });
  assert.deepEqual(parseArgs(['pr', '--head', 'a', '--title', 'b', '--body-file', 'c']).opts, { head: 'a', title: 'b', 'body-file': 'c' });
});

test('source has no hard-coded absolute path', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.ok(!/(?<![A-Za-z])[A-Za-z]:[\\/]/.test(src));
});

function realGitEnv(configText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-github-'));
  const cfg = path.join(dir, 'gitconfig');
  fs.writeFileSync(cfg, configText);
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: cfg,
    HOME: dir,
    USERPROFILE: dir,
  };
  return { dir, env };
}

test('real git: a credential helper answer yields the token', () => {
  const helper = `!f() { echo username=u; echo ${PW_KEY}=${TOKEN}; }; f`;
  const { dir, env } = realGitEnv(`[credential]\n\thelper =\n\thelper = "${helper}"\n`);
  try {
    assert.equal(readToken(realGit, env), TOKEN);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real git: no helper returns null quickly without hanging', () => {
  const { dir, env } = realGitEnv('[credential]\n\thelper =\n');
  try {
    const t0 = Date.now();
    assert.equal(readToken(realGit, env), null);
    assert.ok(Date.now() - t0 < 25000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real script: no sign-in exits 3 with the message and empty stdout', () => {
  const { dir, env } = realGitEnv('[credential]\n\thelper =\n');
  try {
    const r = spawnSync(process.execPath, [SCRIPT, 'check'], { env, encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 3);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr, 'not signed in: Git has no saved GitHub sign-in\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('real script: bad arguments exit 2', () => {
  const r = spawnSync(process.execPath, [SCRIPT, 'issue'], { encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /usage:/);
});
