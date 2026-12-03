import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const API = 'https://api.github.com';
const REPO = 'margarian-labs/claude-manners';
const BASE_BRANCH = 'main';
const MAX_BODY = 65000;
const USAGE = `usage:
  node github.mjs check
  node github.mjs issue --title "<title>" --body-file <path>
  node github.mjs pr --head <branch> --title "<title>" --body-file <path>`;
const FLAGS = { check: [], issue: ['title', 'body-file'], pr: ['head', 'title', 'body-file'] };
const HEAD_RE = /^[A-Za-z0-9._/:-]+$/;

export function gitEnv(base = process.env) {
  return { ...base, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' };
}

export function realGit(args, { input, env }) {
  const r = spawnSync('git', args, { input, env, encoding: 'utf8', windowsHide: true, timeout: 20000 });
  return { status: r.status, stdout: r.stdout || '', error: r.error };
}

export function readToken(runGit = realGit, baseEnv = process.env) {
  let r;
  try {
    r = runGit(['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', env: gitEnv(baseEnv) });
  } catch {
    return null;
  }
  if (!r || r.error || r.status !== 0 || typeof r.stdout !== 'string') return null;
  const fields = {};
  for (const line of r.stdout.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) fields[line.slice(0, i)] = line.slice(i + 1).replace(/\r$/, '');
  }
  const token = (fields.password || '').trim();
  if (!token || /[\x00-\x20\x7f]/.test(token)) return null;
  return token;
}

export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  if (!Object.hasOwn(FLAGS, cmd || '')) return { error: 'unknown or missing command' };
  const allowed = FLAGS[cmd];
  const opts = {};
  for (let i = 0; i < rest.length; i += 2) {
    const flag = rest[i];
    const name = flag.startsWith('--') ? flag.slice(2) : '';
    if (!allowed.includes(name)) return { error: `unexpected argument: ${flag}` };
    if (Object.hasOwn(opts, name)) return { error: `repeated flag: ${flag}` };
    if (i + 1 >= rest.length) return { error: `missing value for ${flag}` };
    opts[name] = rest[i + 1];
  }
  for (const name of allowed) {
    if (!opts[name] || !opts[name].trim()) return { error: `missing --${name}` };
  }
  if (cmd === 'pr' && !HEAD_RE.test(opts.head)) return { error: 'invalid --head' };
  return { cmd, opts };
}

const oneLine = (s, n) => String(s).replace(/\s+/g, ' ').trim().slice(0, n);

export async function run(argv, deps = {}) {
  const {
    runGit = realGit,
    fetch: doFetch = globalThis.fetch,
    readFile = (p) => fs.readFileSync(p, 'utf8'),
    out = (s) => process.stdout.write(s),
    err = (s) => process.stderr.write(s),
    env = process.env,
  } = deps;

  const parsed = parseArgs(argv);
  if (parsed.error) {
    err(`${parsed.error}\n${USAGE}\n`);
    return 2;
  }
  const { cmd, opts } = parsed;

  let body;
  if (cmd !== 'check') {
    try {
      body = readFile(opts['body-file']);
    } catch {
      err(`cannot read body file\n${USAGE}\n`);
      return 2;
    }
    if (typeof body !== 'string' || body.length > MAX_BODY) {
      err(`body file must be at most ${MAX_BODY} characters\n${USAGE}\n`);
      return 2;
    }
  }

  const token = readToken(runGit, env);
  if (!token) {
    err('not signed in: Git has no saved GitHub sign-in\n');
    return 3;
  }
  const redact = (s) => String(s).split(token).join('***');

  const call = async (method, pathname, payload) => {
    const url = `${API}${pathname}`;
    if (!url.startsWith(`${API}/`)) throw new Error('refusing non-GitHub URL');
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'claude-manners-contribute',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const init = { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(payload);
    }
    const res = await doFetch(url, init);
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      const message = data && typeof data.message === 'string' ? data.message : res.statusText || 'request failed';
      const e = new Error(`GitHub said ${res.status}: ${oneLine(redact(message), 200)}`);
      e.github = true;
      throw e;
    }
    return data || {};
  };

  try {
    if (cmd === 'check') {
      const user = await call('GET', '/user');
      const repo = await call('GET', `/repos/${REPO}`);
      if (typeof user.login !== 'string' || !user.login) throw Object.assign(new Error('GitHub said 200: no login in answer'), { github: true });
      out(`${JSON.stringify({ login: user.login, push: repo.permissions?.push === true })}\n`);
      return 0;
    }
    const created = cmd === 'issue'
      ? await call('POST', `/repos/${REPO}/issues`, { title: opts.title, body })
      : await call('POST', `/repos/${REPO}/pulls`, { title: opts.title, body, head: opts.head, base: BASE_BRANCH });
    if (typeof created.html_url !== 'string' || !created.html_url.startsWith('https://github.com/')) {
      throw Object.assign(new Error('GitHub said 200: no link in answer'), { github: true });
    }
    out(`${created.html_url}\n`);
    return 0;
  } catch (e) {
    err(`${e.github ? e.message : `GitHub request failed: ${oneLine(redact(e.message || e), 200)}`}\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.argv.slice(2));
}
