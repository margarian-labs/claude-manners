import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runVerify } from '../../sync/lib/conditions.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fwd = (p) => p.replace(/\\/g, '/');

const gitBashDir = () => (process.env.PATH || '').split(path.delimiter).find((d) => d && !/system32/i.test(d) && fs.existsSync(path.join(d, 'bash.exe')));
const SKIP = process.platform !== 'win32' || !gitBashDir() ? 'needs Windows and Git Bash' : false;

const DROPPED = new Set(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_VOICE', 'HOOK_BG', 'CLAUDE_TITLE_GEN', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'HOME', 'USERPROFILE']);

function setEnv(env, key, value) {
  for (const k of Object.keys(env)) if (k.toUpperCase() === key.toUpperCase()) delete env[k];
  if (value !== undefined) env[key] = value;
}

function cleanEnv(homeDir, extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    const u = k.toUpperCase();
    if (DROPPED.has(u) || u.startsWith('SESSION_NAMER_')) continue;
    env[k] = v;
  }
  env.HOME = fwd(homeDir);
  env.USERPROFILE = homeDir;
  for (const [k, v] of Object.entries(extra)) setEnv(env, k, v);
  return env;
}

const run = (cmd, args, opts) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 60000, ...opts });

const linkOrCopy = (src, dst) => {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
};

const catalogDir = path.join(REPO, 'catalog');
const catalog = () => fs.readdirSync(catalogDir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(catalogDir, f), 'utf8')));

let root;
let stub;
let sample;
let counter = 0;

function mergeInto(dst, src) {
  for (const [k, v] of Object.entries(src)) {
    if (Array.isArray(v)) dst[k] = [...(dst[k] || []), ...v];
    else if (v && typeof v === 'object') mergeInto((dst[k] ||= {}), v);
    else if (dst[k] === undefined) dst[k] = v;
  }
}

function makeHome(name, { skills = false } = {}) {
  const home = path.join(root, `${name}-${counter++}`);
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  const settings = {};
  for (const entry of catalog()) {
    for (const s of entry.settings || []) {
      const file = path.join(REPO, s);
      if (fs.existsSync(file)) mergeInto(settings, JSON.parse(fs.readFileSync(file, 'utf8')));
    }
    for (const f of entry.files || []) {
      if ((f.dest.startsWith('skills/') && !skills) || f.dest.includes('{memory_dir}')) continue;
      const src = path.join(REPO, f.src);
      if (!fs.existsSync(src)) continue;
      const dst = path.join(home, '.claude', f.dest);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.cpSync(src, dst, { recursive: true });
    }
    for (const rule of entry.rules || []) {
      const src = path.join(REPO, rule);
      if (!fs.existsSync(src)) continue;
      fs.mkdirSync(path.join(home, '.claude', 'rules'), { recursive: true });
      fs.copyFileSync(src, path.join(home, '.claude', 'rules', path.basename(rule)));
    }
  }
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(settings, null, 2));
  return home;
}

const newDir = (prefix) => fs.mkdtempSync(path.join(root, prefix));

before(() => {
  if (SKIP) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-hooks-'));
  sample = path.join(root, 'sample-transcript.jsonl');
  fs.copyFileSync(path.join(REPO, 'tests', 'fixtures', 'handoff-transcript.jsonl'), sample);
  stub = path.join(root, 'stub-claude.js');
  fs.writeFileSync(stub, 'process.stdout.write(JSON.stringify({ structured_output: { name: "Orders page CSV export", currentStillFits: false }, total_cost_usd: 0 }));\n');
  fs.mkdirSync(path.join(root, 'bin'));
  fs.writeFileSync(path.join(root, 'bin', 'curl'), '#!/usr/bin/env bash\necho "curl $*" >> "$CURL_LOG"\ncat > /dev/null\n', { mode: 0o755 });
});

after(() => {
  if (!root) return;
  try {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {}
});

const t = (name, ...rest) => {
  const fn = rest.pop();
  test(name, { skip: SKIP, timeout: 600000, ...rest[0] }, fn);
};

const HOOK_EXPECTATIONS = [
  { match: /session-id\.sh/, stdout: 'Session ID: t1' },
  { match: /auto-approve-shell\.sh/, stdout: '"behavior":"allow"' },
  { match: /compact-recovery\.sh/, stdout: 'Context was just compacted' },
  { match: /compact-instructions\.md/, nonEmpty: true },
  { match: /session-namer\.sh/, env: () => ({ SESSION_NAMER_SYNC: '1', SESSION_NAMER_CLAUDE_CMD: stub }) },
];

t('every registered hook command runs', () => {
  const home = makeHome('hooks');
  const dropped = new Set(fs.readdirSync(path.join(REPO, 'catalog')).filter((n) => n.endsWith('.json')).flatMap((n) => JSON.parse(fs.readFileSync(path.join(REPO, 'catalog', n), 'utf8')).drop_settings ?? []).map((p) => path.basename(p)));
  const fragments = fs.readdirSync(path.join(REPO, 'payload', 'settings', 'fragments')).filter((f) => /^hooks-.*\.json$/.test(f) && !dropped.has(f)).sort();
  assert.ok(fragments.length > 0);
  const covered = new Set();
  const failures = [];
  let ran = 0;
  for (const frag of fragments) {
    const settings = JSON.parse(fs.readFileSync(path.join(REPO, 'payload', 'settings', 'fragments', frag), 'utf8'));
    for (const [event, groups] of Object.entries(settings.hooks || {})) {
      for (const group of groups) {
        for (const hook of group.hooks) {
          covered.add(frag);
          const command = hook.command;
          if (command.includes('telegram-')) continue;
          const exp = HOOK_EXPECTATIONS.find((e) => e.match.test(command)) || {};
          const extra = typeof exp.env === 'function' ? exp.env() : exp.env || {};
          const input = {
            session_id: 't1', hook_event_name: event, cwd: home, transcript_path: fwd(sample), scratchpad_dir: fwd(newDir('sp-')),
            prompt: 'hello', tool_name: 'Read', tool_input: { command: 'ls' },
          };
          const r = run('bash', ['-c', command], { env: cleanEnv(home, extra), cwd: home, input: JSON.stringify(input) });
          ran++;
          const label = `${frag} ${event}: ${command}`;
          const problems = [];
          if (r.status !== 0) problems.push(`exit ${r.status} ${r.error ? r.error.message : ''}`);
          if (/No such file|Cannot find module/.test(r.stderr)) problems.push('stderr reports a missing file');
          if (exp.stdout && !r.stdout.includes(exp.stdout)) problems.push(`stdout lacks ${exp.stdout}`);
          if (exp.nonEmpty && !r.stdout.trim()) problems.push('stdout is empty');
          if (problems.length) failures.push(`${label}\n  ${problems.join('; ')}\n  stdout: ${r.stdout.slice(0, 300)}\n  stderr: ${r.stderr.slice(0, 500)}`);
        }
      }
    }
  }
  assert.deepEqual([...covered].sort(), fragments, 'every hooks fragment was visited');
  assert.ok(ran > 0);
  assert.deepEqual(failures, [], failures.join('\n'));
});

const SKIPPED_VERIFY = {
  'plugin-playwright': 'needs the claude CLI',
  'disk-watchdog': 'sweeps the real PC',
  'sync-engine': 'needs a sync state',
};

const verifyEnv = (home, id) => cleanEnv(home, id === 'session-names' ? { SESSION_NAMER_CLAUDE_CMD: stub } : {});

t('every catalog verify command passes on a fresh copy', () => {
  const home = makeHome('verify', { skills: true });
  const cfg = fwd(path.join(home, '.claude'));
  assert.ok(fs.existsSync(path.join(home, '.claude', 'tools', 'sync-second-profile.mjs')), 'two-accounts file is copied under tools/');
  assert.ok(fs.existsSync(path.join(home, '.claude', 'statusline.sh')), 'statusline.sh is copied');
  const failures = [];
  let ran = 0;
  for (const entry of catalog()) {
    if (!entry.verify || !entry.verify.length || SKIPPED_VERIFY[entry.id]) continue;
    for (const cmd of entry.verify) {
      const r = runVerify(cmd, { cfg, repo: fwd(REPO), env: verifyEnv(home, entry.id) });
      ran++;
      if (r.status !== 0) failures.push(`${entry.id}: ${cmd}\n  exit ${r.status} ${r.error ? r.error.message : ''}\n  stdout: ${r.stdout.slice(0, 500)}\n  stderr: ${r.stderr.slice(0, 800)}`);
    }
  }
  assert.ok(ran > 0);
  assert.deepEqual(failures, [], failures.join('\n'));
});

const DEAD_HOOKS = {
  'session-names': ['session-id.js', 'session-namer.js'],
  'bypass-mode': ['auto-approve-shell.js'],
  'compaction': ['compact-recovery.js'],
  'notifications-telegram': ['telegram-process.js'],
  'update-check': ['update-check.js'],
};

t('a dead hook makes its verify fail', () => {
  const byId = Object.fromEntries(catalog().map((e) => [e.id, e]));
  for (const [id, scripts] of Object.entries(DEAD_HOOKS)) {
    for (const script of scripts) {
      const home = makeHome('dead-' + id + '-' + script);
      const cfg = fwd(path.join(home, '.claude'));
      const file = path.join(home, '.claude', 'hooks', script);
      assert.ok(fs.existsSync(file), `${script} exists`);
      fs.writeFileSync(file, 'process.exit(0)\n');
      const results = byId[id].verify.map((cmd) => runVerify(cmd, { cfg, repo: fwd(REPO), env: verifyEnv(home, id) }));
      assert.ok(results.some((r) => r.status !== 0), `${id}: a verify command must fail once ${script} is dead`);
    }
  }
});

function namerCheck(home, { pathValue, cwd, extra = {} }) {
  const env = cleanEnv(home, { PATH: pathValue, ...extra });
  return run(process.execPath, [path.join(home, '.claude', 'hooks', 'session-namer.js'), '--check'], { env, cwd });
}

t('the namer finds an npm-installed claude and never one in the project folder', { skip: process.platform !== 'win32' ? 'win32 only' : SKIP }, () => {
  const home = makeHome('namer-path');
  const emptyDir = newDir('empty-');

  const npmDir = newDir('npm-');
  fs.writeFileSync(path.join(npmDir, 'claude.cmd'), '@echo off\r\n');
  const npmExe = path.join(npmDir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
  linkOrCopy(process.execPath, npmExe);
  const a = namerCheck(home, { pathValue: npmDir, cwd: home });
  assert.equal(a.status, 1, a.stdout + a.stderr);
  assert.ok(a.stdout.includes(`fail ${npmExe}:`), `npm install is found: ${a.stdout}`);

  const project = newDir('project-');
  linkOrCopy(process.execPath, path.join(project, 'claude.exe'));
  fs.writeFileSync(path.join(project, 'claude.cmd'), '@echo off\r\n');
  const b = namerCheck(home, { pathValue: '.' + path.delimiter + emptyDir, cwd: project });
  assert.ok(b.stdout.startsWith('fail claude:'), `project folder is not searched: ${b.stdout}`);
  assert.ok(!b.stdout.includes(project), b.stdout);

  const plainDir = newDir('plain-');
  const plainExe = path.join(plainDir, 'claude.exe');
  linkOrCopy(process.execPath, plainExe);
  const c = namerCheck(home, { pathValue: plainDir, cwd: home });
  assert.ok(c.stdout.includes(plainExe), `plain claude.exe on PATH is found: ${c.stdout}`);

  const execDir = newDir('execpath-');
  const execExe = path.join(execDir, 'claude.exe');
  linkOrCopy(process.execPath, execExe);
  const d = namerCheck(home, { pathValue: emptyDir, cwd: home, extra: { CLAUDE_CODE_EXECPATH: execExe } });
  assert.ok(!d.stdout.includes(execExe), `--check ignores CLAUDE_CODE_EXECPATH: ${d.stdout}`);
});

const hookPrompt = (home, sid, prompt, extra) => run('bash', [fwd(path.join(home, '.claude', 'hooks', 'session-namer.sh'))], {
  env: cleanEnv(home, { SESSION_NAMER_SYNC: '1', ...extra }),
  cwd: home,
  input: JSON.stringify({ session_id: sid, hook_event_name: 'UserPromptSubmit', cwd: home, prompt }),
});

t('the namer names a session end to end', () => {
  const home = makeHome('namer-e2e');
  const first = hookPrompt(home, 'n1', 'Add a CSV export to the orders page', { SESSION_NAMER_CLAUDE_CMD: stub });
  assert.equal(first.status, 0, first.stderr);
  const second = hookPrompt(home, 'n1', 'also add a date filter', { SESSION_NAMER_CLAUDE_CMD: stub });
  assert.equal(second.status, 0, second.stderr);
  const out = JSON.parse(second.stdout);
  assert.ok(out.hookSpecificOutput.sessionTitle.includes('Orders page CSV export'), second.stdout);

  const missing = path.join(root, 'no-such-dir', 'claude-missing.exe');
  const n2 = hookPrompt(home, 'n2', 'Add a CSV export to the orders page', { SESSION_NAMER_CLAUDE_CMD: missing });
  assert.equal(n2.status, 0, n2.stderr);
  const lines = fs.readFileSync(path.join(home, '.claude', 'state', 'session-namer', 'namer.log'), 'utf8').trim().split('\n');
  const cols = lines[lines.length - 1].split('\t');
  assert.equal(cols[2], 'done');
  assert.equal(cols[8], 'fail');
  assert.equal(cols[cols.length - 1], 'spawn ENOENT');
});

const namerModule = () => createRequire(import.meta.url)(path.join(REPO, 'payload', 'hooks', 'session-namer.js'));
const namerState = (home) => path.join(home, '.claude', 'state', 'session-namer');
const writeMarker = (home, job, sid, title, key = 'GEN') => {
  const file = path.join(home, '.claude', 'orchestration', job, 'main-session');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${sid}\n${title}\n${key}\n`);
  return file;
};
const namerTitle = (r) => {
  assert.equal(r.status, 0, r.stderr);
  const text = r.stdout.trim();
  return text ? JSON.parse(text).hookSpecificOutput?.sessionTitle : undefined;
};
const hookWithTitle = (home, sid, prompt, sessionTitle) => run('bash', [fwd(path.join(home, '.claude', 'hooks', 'session-namer.sh'))], {
  env: cleanEnv(home, { SESSION_NAMER_SYNC: '1', SESSION_NAMER_CLAUDE_CMD: stub }),
  cwd: home,
  input: JSON.stringify({ session_id: sid, hook_event_name: 'UserPromptSubmit', cwd: home, prompt, session_title: sessionTitle }),
});

t('the namer does not count cross-session notices and interrupts as user messages', () => {
  const { counts } = namerModule();
  assert.equal(counts('[Cross-session idle notice] "x" is idle now'), false);
  assert.equal(counts('[Request interrupted by user]'), false);
  assert.equal(counts('fix the build'), true);
});

t('the namer gives the main orchestrator session its fixed name and starts no worker', () => {
  const home = makeHome('namer-orch');
  const state = namerState(home);
  const forced = 'GEN MO Billing rework';
  writeMarker(home, 'billing', 'o1', 'Billing rework');

  const a = hookPrompt(home, 'o1', 'start the job', { SESSION_NAMER_CLAUDE_CMD: stub });
  assert.equal(namerTitle(a), forced, a.stdout);
  assert.ok(!fs.existsSync(path.join(state, 'o1.lock')));

  const b = hookWithTitle(home, 'o1', 'next step', 'My own name');
  assert.equal(namerTitle(b), forced, b.stdout);

  const c = hookWithTitle(home, 'o1', 'one more step', forced);
  assert.equal(namerTitle(c), undefined, c.stdout);
  assert.ok(!fs.existsSync(path.join(state, 'o1.lock')));

  writeMarker(home, 'other', 'o2', 'Report export');
  const d = hookPrompt(home, 'o2', 'Another Claude session sent a message: hi', { SESSION_NAMER_CLAUDE_CMD: stub });
  assert.equal(namerTitle(d), 'GEN MO Report export', d.stdout);

  writeMarker(home, 'job-old', 'o3', 'Older job');
  const newer = writeMarker(home, 'job-new', 'o3', 'Newer job');
  const later = new Date(Date.now() + 60000);
  fs.utimesSync(newer, later, later);
  const e = hookPrompt(home, 'o3', 'start', { SESSION_NAMER_CLAUDE_CMD: stub });
  assert.equal(namerTitle(e), 'GEN MO Newer job', e.stdout);

  for (const prompt of ['Add a CSV export to the orders page', 'also add a date filter']) {
    const r = hookPrompt(home, 'n9', prompt, { SESSION_NAMER_CLAUDE_CMD: stub });
    const title = namerTitle(r);
    assert.ok(!title || !/^\S+ MO\b/.test(title), r.stdout);
  }
});

t('the namer reads session markers in UTF-16LE and UTF-8 with a BOM', () => {
  const { readMarker } = namerModule();
  const dir = newDir('marker-');
  const utf16 = path.join(dir, 'utf16');
  fs.writeFileSync(utf16, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('x1\r\nTitle\r\nGEN\r\n', 'utf16le')]));
  assert.deepEqual(readMarker(utf16).slice(0, 3), ['x1', 'Title', 'GEN']);
  const utf8 = path.join(dir, 'utf8');
  fs.writeFileSync(utf8, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('x1\r\nTitle\r\nGEN\r\n', 'utf8')]));
  assert.deepEqual(readMarker(utf8).slice(0, 3), ['x1', 'Title', 'GEN']);
});

t('the namer cuts a main orchestrator name to 6 words and 48 characters', () => {
  const { orchName } = namerModule();
  const long = orchName('a very long job title that keeps going on', 'gen');
  assert.equal(long, 'GEN MO a very long job');
  assert.ok(long.split(' ').length <= 6 && long.length <= 48);
  assert.equal(orchName('GEN Orchestrator Billing', 'GEN'), 'GEN MO Billing');
  assert.equal(orchName('GEN MO Billing', 'GEN'), 'GEN MO Billing');
});

t('the namer drops the role word only right after the key, never from title words', () => {
  const { orchName } = namerModule();
  assert.equal(orchName('Fix MO report', 'GEN'), 'GEN MO Fix MO report');
  assert.equal(orchName('Orchestrator audit', 'GEN'), 'GEN MO Orchestrator audit');
  assert.equal(orchName('GEN MO Fix MO report', 'GEN'), 'GEN MO Fix MO report');
  assert.equal(orchName('GEN Orchestrator audit of Orchestrator', 'GEN'), 'GEN MO audit of Orchestrator');
});

t('the namer leaves an Orchestrator-named session alone', () => {
  const home = makeHome('namer-orch-name');
  const lock = path.join(namerState(home), 'l1.lock');
  for (const prompt of ['add tests', 'run them', 'fix the lint', 'commit it']) {
    const r = hookWithTitle(home, 'l1', prompt, 'GEN Orchestrator Calc functions');
    assert.equal(namerTitle(r), undefined, r.stdout);
    assert.ok(!fs.existsSync(lock), `no worker after "${prompt}"`);
  }
});

t('the namer leaves a MO-named session alone', () => {
  const home = makeHome('namer-mo-name');
  const lock = path.join(namerState(home), 'l1.lock');
  for (const prompt of ['add tests', 'run them', 'fix the lint', 'commit it']) {
    const r = hookWithTitle(home, 'l1', prompt, 'GEN MO Calc functions');
    assert.equal(namerTitle(r), undefined, r.stdout);
    assert.ok(!fs.existsSync(lock), `no worker after "${prompt}"`);
  }
});

t('the namer reads plan titles from ExitPlanMode calls', () => {
  const { readTranscript } = namerModule();
  const plan = (id, title) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'ExitPlanMode', input: { plan: `# ${title}\n\nbody` } }] } });
  const file = path.join(newDir('plans-'), 'transcript.jsonl');
  const rows = [plan('x1', 'First plan'), plan('x2', 'Second plan'), { type: 'attachment', attachment: { type: 'plan_mode_exit', planFilePath: path.join(root, 'no-such-dir', 'plan.md') } }];
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  assert.deepEqual(readTranscript(file).planTitles, ['First plan', 'Second plan']);
});

t('the namer prompt asks for the overall job', () => {
  const { SYSTEM_PROMPT } = namerModule();
  assert.ok(SYSTEM_PROMPT.includes('overall job'));
  assert.ok(!SYSTEM_PROMPT.includes('most recent main topic'));
});

t('the Telegram stop hook creates its folder and sends once', () => {
  const home = makeHome('telegram');
  assert.ok(!fs.existsSync(path.join(home, '.claude', 'session')));
  fs.writeFileSync(path.join(home, '.claude', 'telegram.conf'), 'TELEGRAM_BOT_TOKEN=123:abc\nTELEGRAM_CHAT_ID=1\nMACHINE_NAME=T\n');
  const curlLog = path.join(root, 'curl.log');
  const env = cleanEnv(home, { HOOK_BG: '1', CURL_LOG: fwd(curlLog), PATH: path.join(root, 'bin') + path.delimiter + process.env.PATH });
  const input = JSON.stringify({ session_id: 's1', cwd: fwd(home), last_assistant_message: 'hello' });
  const script = fwd(path.join(home, '.claude', 'hooks', 'telegram-stop.sh'));
  for (let i = 0; i < 2; i++) {
    const r = run('bash', [script], { env, cwd: home, input });
    assert.equal(r.status, 0, r.stderr);
  }
  assert.ok(fs.existsSync(path.join(home, '.claude', 'session', 'last_stop_s1')));
  const sent = fs.readFileSync(curlLog, 'utf8').split('\n').filter(Boolean);
  assert.equal(sent.length, 1, sent.join('\n'));
});

t('usage tools print local time', () => {
  const home = newDir('usage-home-');
  const proj = path.join(home, '.claude', 'projects', 'p');
  fs.mkdirSync(proj, { recursive: true });
  const record = {
    type: 'assistant', timestamp: '2026-11-20T10:00:00.000Z', requestId: 'r1', uuid: 'u1',
    message: { id: 'm1', model: 'claude-sonnet-5', usage: { input_tokens: 100, output_tokens: 50 } },
  };
  fs.writeFileSync(path.join(proj, '0a1b2c3d-0000-4000-8000-000000000001.jsonl'), JSON.stringify(record) + '\n');
  const script = path.join(makeHome('usage'), '.claude', 'tools', 'usage-audit.mjs');
  const audit = (tz) => {
    const r = run(process.execPath, [script, '--start', '2026-11-20T00:00:00Z', '--end', '2026-11-21T00:00:00Z'], { env: { ...cleanEnv(home), TZ: tz } });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const tokyo = audit('Asia/Tokyo');
  assert.deepEqual(Object.keys(tokyo.personal.byHourLocal), ['11-20 19:00']);
  assert.equal(tokyo.personal.sessions[0].from, '11-20 19:00');
  const utc = audit('UTC');
  assert.deepEqual(Object.keys(utc.personal.byHourLocal), ['11-20 10:00']);
  assert.equal(utc.personal.sessions[0].from, '11-20 10:00');
});

const GIT_ID = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];

t('the update notice tells once a day and stays silent otherwise', () => {
  const git = (cwd, ...args) => {
    const r = run('git', [...GIT_ID, ...args], { cwd });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const work = newDir('uc-work-');
  const origin = newDir('uc-origin-');
  const clone = path.join(newDir('uc-clone-'), 'repo');
  git(origin, 'init', '--bare');
  git(work, 'init');
  git(work, 'remote', 'add', 'origin', fwd(origin));
  fs.writeFileSync(path.join(work, 'a.txt'), 'a');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'A');
  git(work, 'tag', '-a', 'v2026.12.01.1', '-m', 'one');
  const commitA = git(work, 'rev-parse', 'HEAD');
  git(work, 'push', 'origin', 'HEAD', '--tags');
  git(root, 'clone', fwd(origin), fwd(clone));
  fs.writeFileSync(path.join(work, 'b.txt'), 'b');
  git(work, 'add', '.');
  git(work, 'commit', '-m', 'B');
  git(work, 'tag', '-a', 'v2026.12.05.1', '-m', 'two');
  const commitB = git(work, 'rev-parse', 'HEAD');
  git(work, 'push', 'origin', 'HEAD', '--tags');

  const home = makeHome('update-check');
  const stateDir = path.join(home, '.claude', 'state', 'claude-manners');
  const note = path.join(stateDir, 'update-check.json');
  fs.mkdirSync(stateDir, { recursive: true });
  const setState = (commit, tag) => fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify({ repo: { path: clone, commit, tag } }));
  const hook = (h, extra = {}) => run('bash', [fwd(path.join(h, '.claude', 'hooks', 'update-check.sh'))], { env: cleanEnv(h, { UPDATE_CHECK_SYNC: '1', ...extra }), cwd: h });
  const silent = (r, why) => {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', why);
  };

  setState(commitA, 'v2026.12.01.1');
  silent(hook(home, { CLAUDE_VOICE: '1' }), 'voice session');
  assert.ok(!fs.existsSync(note), 'voice session writes no note');

  const first = hook(home);
  assert.equal(first.status, 0, first.stderr);
  const out = JSON.parse(first.stdout);
  assert.ok(out.systemMessage.includes('v2026.12.05.1') && out.systemMessage.includes('v2026.12.01.1'), out.systemMessage);
  assert.ok(out.hookSpecificOutput.additionalContext.includes('sync my setup'));
  silent(hook(home), 'second run the same day');

  fs.rmSync(note);
  setState(commitB, 'v2026.12.05.1');
  silent(hook(home), 'already on the latest');

  fs.rmSync(note);
  git(clone, 'pull', '--ff-only');
  fs.writeFileSync(path.join(clone, 'c.txt'), 'c');
  git(clone, 'add', '.');
  git(clone, 'commit', '-m', 'C');
  setState(git(clone, 'rev-parse', 'HEAD'), 'v2026.12.05.1');
  silent(hook(home), 'ahead of the latest tag');

  fs.rmSync(note);
  setState(commitA, 'v2026.12.01.1');
  git(clone, 'remote', 'set-url', 'origin', fwd(path.join(root, 'no-such-origin')));
  silent(hook(home), 'offline');

  const bare = makeHome('update-check-bare');
  silent(hook(bare), 'no sync state');
  assert.ok(!fs.existsSync(path.join(bare, '.claude', 'state')), 'no state folder is created');
});

t('the status line shows the account only with the Two accounts part', () => {
  const home = makeHome('statusline-account');
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }));
  const script = fwd(path.join(home, '.claude', 'statusline.sh'));
  const input = fs.readFileSync(path.join(REPO, 'payload', 'settings', 'sample-statusline-input.json'), 'utf8');
  const statusline = () => {
    const r = run('bash', [script], { env: cleanEnv(home), cwd: home, input });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const accounts = path.join(home, '.claude', 'tools', 'two-accounts', 'accounts.sh');
  fs.rmSync(accounts, { force: true });
  const without = statusline();
  assert.ok(without.includes('Opus'), without);
  assert.ok(!without.includes('me@example.com') && !without.includes('Work'), without);
  fs.writeFileSync(accounts, "ACCT1_MATCH='me@example.com'\nACCT1_LABEL='Work'\nACCT2_MATCH=''\nACCT2_LABEL='Personal'\n");
  assert.ok(statusline().includes('Work'));
  fs.writeFileSync(accounts, "ACCT1_MATCH='other@example.com'\nACCT1_LABEL='Work'\nACCT2_MATCH=''\nACCT2_LABEL='Personal'\n");
  const other = statusline();
  assert.ok(other.includes('me@example.com') && !other.includes('Work'), other);
});

t('the status line shows the auto-compact point instead of the window when it is smaller', () => {
  const home = makeHome('statusline-compact');
  const script = fwd(path.join(home, '.claude', 'statusline.sh'));
  const input = fs.readFileSync(path.join(REPO, 'payload', 'settings', 'sample-statusline-input.json'), 'utf8');
  const limit = (settings) => {
    const file = path.join(home, '.claude', 'settings.json');
    if (settings) fs.writeFileSync(file, JSON.stringify(settings, null, 2));
    else fs.rmSync(file, { force: true });
    const r = run('bash', [script], { env: cleanEnv(home), cwd: home, input });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.replace(/\x1b\[[0-9;]*m/g, '').match(/[0-9.]+[kM]? \/ ([0-9.]+[kM]?)/)[1];
  };
  assert.equal(limit(null), '1.0M');
  assert.equal(limit({ autoCompactEnabled: true, autoCompactWindow: 600000 }), '600.0k');
  assert.equal(limit({ autoCompactWindow: 600000 }), '600.0k');
  assert.equal(limit({ autoCompactEnabled: false, autoCompactWindow: 600000 }), '1.0M');
  assert.equal(limit({ autoCompactWindow: 2000000 }), '1.0M');
});
