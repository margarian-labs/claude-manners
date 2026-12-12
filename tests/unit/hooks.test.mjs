import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fwd = (p) => p.replace(/\\/g, '/');

const gitBashDir = () => (process.env.PATH || '').split(path.delimiter).find((d) => d && !/system32/i.test(d) && fs.existsSync(path.join(d, 'bash.exe')));
const bashFound = () => (process.platform === 'win32' ? !!gitBashDir() : spawnSync('bash', ['--version'], { stdio: 'ignore' }).status === 0);
const SKIP = bashFound() ? false : 'needs bash';
const HOOK_SHELL = process.platform === 'win32' ? 'bash' : 'sh';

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

function copyFiles(srcDir, dstDir, keep = () => true) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (e.isFile() && keep(e.name)) fs.copyFileSync(path.join(srcDir, e.name), path.join(dstDir, e.name));
  }
}

function makeHome(name) {
  const home = path.join(root, `${name}-${counter++}`);
  const base = path.join(home, '.claude');
  const guest = path.join(base, 'claude-manners');
  const payload = path.join(REPO, 'payload');
  copyFiles(path.join(payload, 'hooks'), path.join(guest, 'hooks'));
  copyFiles(path.join(payload, 'tools'), path.join(guest, 'tools'));
  copyFiles(path.join(payload, 'scripts'), path.join(guest, 'scripts'));
  copyFiles(path.join(payload, 'settings'), path.join(guest, 'tools'), (n) => n === 'statusline.sh');
  fs.mkdirSync(path.join(guest, 'state'), { recursive: true });
  const settings = {};
  const fragDir = path.join(payload, 'settings', 'fragments');
  for (const f of fs.readdirSync(fragDir).sort()) mergeInto(settings, JSON.parse(fs.readFileSync(path.join(fragDir, f), 'utf8')));
  fs.writeFileSync(path.join(base, 'settings.json'), JSON.stringify(settings, null, 2));
  return home;
}

const setParts = (home, ...ids) => fs.writeFileSync(path.join(home, '.claude', 'claude-manners', 'state', 'parts.json'), JSON.stringify({ parts: ids }));
const guestHook = (home, name) => fwd(path.join(home, '.claude', 'claude-manners', 'hooks', name));

const newDir = (prefix) => fs.mkdtempSync(path.join(root, prefix));

before(() => {
  if (SKIP) return;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-hooks-'));
  sample = path.join(root, 'sample-transcript.jsonl');
  fs.copyFileSync(path.join(REPO, 'tests', 'fixtures', 'handoff-transcript.jsonl'), sample);
  stub = path.join(root, 'stub-claude.js');
  fs.writeFileSync(stub, 'process.stdout.write(JSON.stringify({ structured_output: { name: "Orders page CSV export", currentStillFits: false }, total_cost_usd: 0 }));\n');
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
  const fragments = fs.readdirSync(path.join(REPO, 'payload', 'settings', 'fragments')).filter((f) => /^hooks-.*\.json$/.test(f)).sort();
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
          const exp = HOOK_EXPECTATIONS.find((e) => e.match.test(command)) || {};
          const extra = typeof exp.env === 'function' ? exp.env() : exp.env || {};
          const input = {
            session_id: 't1', hook_event_name: event, cwd: home, transcript_path: fwd(sample), scratchpad_dir: fwd(newDir('sp-')),
            prompt: 'hello', tool_name: 'Read', tool_input: { command: 'ls' },
          };
          const r = run(HOOK_SHELL, ['-c', command], { env: cleanEnv(home, extra), cwd: home, input: JSON.stringify(input) });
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

function namerCheck(home, { pathValue, cwd, extra = {} }) {
  const env = cleanEnv(home, { PATH: pathValue, ...extra });
  return run(process.execPath, [path.join(home, '.claude', 'claude-manners', 'hooks', 'session-namer.js'), '--check'], { env, cwd });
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

const hookPrompt = (home, sid, prompt, extra) => run('bash', [guestHook(home, 'session-namer.sh')], {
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
  const lines = fs.readFileSync(path.join(home, '.claude', 'claude-manners', 'state', 'session-namer', 'namer.log'), 'utf8').trim().split('\n');
  const cols = lines[lines.length - 1].split('\t');
  assert.equal(cols[2], 'done');
  assert.equal(cols[8], 'fail');
  assert.equal(cols[cols.length - 1], 'spawn ENOENT');
});

const namerModule = () => createRequire(import.meta.url)(path.join(REPO, 'payload', 'hooks', 'session-namer.js'));
const namerState = (home) => path.join(home, '.claude', 'claude-manners', 'state', 'session-namer');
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
const hookWithTitle = (home, sid, prompt, sessionTitle) => run('bash', [guestHook(home, 'session-namer.sh')], {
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
  setParts(home, 'orchestration');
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

t('the namer gives no MO title unless the orchestration part is installed', () => {
  const asked = (home) => namerTitle(hookPrompt(home, 'o1', 'start the job', { SESSION_NAMER_CLAUDE_CMD: stub }));
  const without = makeHome('namer-no-orch');
  writeMarker(without, 'billing', 'o1', 'Billing rework');
  setParts(without, 'session-names');
  const title = asked(without);
  assert.ok(!title || !/^\S+ MO\b/.test(title), String(title));
  const missing = makeHome('namer-no-parts');
  writeMarker(missing, 'billing', 'o1', 'Billing rework');
  const none = asked(missing);
  assert.ok(!none || !/^\S+ MO\b/.test(none), String(none));
  const withPart = makeHome('namer-orch-part');
  writeMarker(withPart, 'billing', 'o1', 'Billing rework');
  setParts(withPart, 'session-names', 'orchestration');
  assert.equal(asked(withPart), 'GEN MO Billing rework');
});

t('away-guard denies EnterPlanMode with or without the habit-plan-mode part', () => {
  const home = makeHome('guard-plan');
  const awayState = path.join(home, '.claude', 'claude-manners', 'state', 'away');
  fs.mkdirSync(awayState, { recursive: true });
  fs.writeFileSync(path.join(awayState, 'g1.json'), JSON.stringify({ since: new Date().toISOString(), cwd: '', cap: null, plan: false }));
  const guard = () => run('bash', [guestHook(home, 'away-guard.sh')], { env: cleanEnv(home), cwd: home, input: JSON.stringify({ session_id: 'g1', tool_name: 'EnterPlanMode', tool_input: {} }) });
  const denies = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout.includes('"permissionDecision":"deny"'); };
  assert.equal(denies(guard()), true, 'no parts.json');
  setParts(home, 'away-mode');
  assert.equal(denies(guard()), true, 'without the part');
  setParts(home, 'away-mode', 'habit-plan-mode');
  assert.equal(denies(guard()), true, 'with the part');
});

t('-away 85 sets no stop point without the status-line part', () => {
  const home = makeHome('away-cap');
  const prompt = (sid) => run(process.execPath, [path.join(home, '.claude', 'claude-manners', 'hooks', 'away-mode.js')], { env: cleanEnv(home), cwd: home, input: JSON.stringify({ session_id: sid, prompt: '-away 85 do X', cwd: home }) });
  const capOf = (sid) => JSON.parse(fs.readFileSync(path.join(home, '.claude', 'claude-manners', 'state', 'away', sid + '.json'), 'utf8')).cap;
  setParts(home, 'away-mode');
  const a = prompt('c1');
  assert.ok(a.stdout.includes('status line is not installed'), a.stdout);
  assert.equal(capOf('c1'), null);
  setParts(home, 'away-mode', 'status-line');
  const b = prompt('c2');
  assert.ok(b.stdout.includes('Weekly stop point: 85%'), b.stdout);
  assert.equal(capOf('c2'), 85);
});

t('the away hook test script passes', () => {
  const r = run(process.execPath, [path.join(REPO, 'payload', 'hooks', 'tests', 'away-hook-test.js')], { timeout: 300000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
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

t('the status line shows the account only with the Two accounts part', () => {
  const home = makeHome('statusline-account');
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'me@example.com' } }));
  const script = fwd(path.join(home, '.claude', 'claude-manners', 'tools', 'statusline.sh'));
  const input = fs.readFileSync(path.join(REPO, 'payload', 'settings', 'sample-statusline-input.json'), 'utf8');
  const statusline = () => {
    const r = run('bash', [script], { env: cleanEnv(home), cwd: home, input });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const accounts = path.join(home, '.claude', 'claude-manners', 'tools', 'two-accounts', 'accounts.sh');
  fs.mkdirSync(path.dirname(accounts), { recursive: true });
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
  const script = fwd(path.join(home, '.claude', 'claude-manners', 'tools', 'statusline.sh'));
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

const reviewerHook = () => createRequire(import.meta.url)(path.join(REPO, 'payload', 'hooks', 'reviewer-readonly.js'));

const REVIEWER_ALLOW = [
  'git diff main...HEAD -U0', 'git -C /repo log --oneline -20', 'git show HEAD~1 --stat', 'git ls-files src',
  'git rev-parse HEAD', 'git blame -L 10,40 src/app.js', 'git grep -n "useAuth" -- src',
  'git grep -n useAuth', 'git cat-file -p HEAD:package.json', 'git cat-file -t HEAD', 'git merge-base main HEAD',
  'git branch', 'git branch -a', 'git branch -r', 'git branch --list', 'git branch --show-current',
  'git log --oneline -1 2>/dev/null', 'git diff --stat 2>&1', 'od -c file.txt', 'wc -l a.js b.js',
  'file src/logo.png', 'tail -n 20 notes.md', 'ls -la src', 'head -5 a.js', 'cat src/app.js', 'cat "docs/ünï.md"', 'head -5 файл.txt', 'git show HEAD:src/日本.md',
];

const REVIEWER_DENY = [
  'git stash list', 'git checkout main', 'git commit -m x', 'git push', 'git config --get user.name',
  'git branch new-feature', 'git branch -D old', 'git branch -a -D', 'git branch --edit-description', 'git branch --contains HEAD',
  'git -c core.pager=less log', 'git --work-tree log push', 'git --git-dir log init', 'git --no-pager log', 'git -C', 'git -C a -C b log',
  'git diff --output=out.txt', 'git diff --out=out.txt', "git diff '--output=out.txt'", 'git diff "--output=out.txt"',
  'git log --ext-diff -p', 'git grep -Ovi foo', 'git grep -nOvi foo', 'git grep --open=vi foo',
  'git cat-file --filters HEAD:a', 'git cat-file -p --filters', 'git cat-file --batch', 'git cat-file -p', 'git show --textconv HEAD:a',
  'git log --show-signature -1', 'git log --format=%GS',
  'sort in.txt', 'uniq a', 'grep -rn TODO src', 'cd /repo', 'pwd',
  'file -C -m magic', 'file -z x.bz2', 'file -Z x', 'file --uncompress x', 'tail -f app.log', 'tail -F a', 'tail +1f notes.md', 'tail --follow a',
  'cat a > b', 'cat <<EOF', 'cat $(ls)', 'cat `ls`', 'cat ${x@P}', "cat $'a'", 'cat $HOME', 'cat a & rm b', 'cat a; rm b',
  'cat a | xargs rm', 'cat a && rm b', 'cat a || rm b', 'cat a\nrm b', 'cat a\rrm b', 'cat a\tb', 'cat a\x0bb', 'cat a' + String.fromCharCode(0xa0) + 'b', 'cat a\\b',
  'cat a 2>/dev/nullx', 'cat a 2>&1 2>&1', 'cat a 2>&1 b', 'cat a 2>&1\n',
  'git diff {--output=x,HEAD}', 'git diff {--src-prefix={},--output=x}', 'git rev-parse @{u}', 'uniq x@{1..2}',
  'git diff *', 'git diff ?', 'ls [ab].txt', 'ls () (rm b); ls', 'wc --output=o; git diff $_',
  'cat "a', "cat 'a", "cat 'a'", 'cat a"b"', 'cat "a b"', '"" cat a', "git branch \"'-x\"", "cat a #'\nrm -rf src #'",
  'FOO=1 cat a', 'rm -rf src', 'node build.js', 'cat //host/share/x', 'cat --x=//host/x',
  'git diff "--src-prefix=a;cat" --output=src/app.js',
  'git log --format=%+GS -1', 'git log --help', 'git -C x status --help', 'file -m//evilhost/s/m x', 'git grep -f//evilhost/s/p x', 'git ls-files -X//evilhost/s/x', 'git log --remerge-diff', 'git log --diff-merges=remerge', 'cat ~user/x',
  'git status --porcelain', 'git -C /repo status', 'cat a' + String.fromCharCode(0x202e) + 'b', 'cat a' + String.fromCharCode(0x200b) + 'b', 'cat a' + String.fromCharCode(0xff1b) + ' rm b',
];

test('the reviewer hook allows only read-only commands', () => {
  const { check } = reviewerHook();
  for (const c of REVIEWER_ALLOW) assert.equal(check(c), null, c);
  for (const c of REVIEWER_DENY) assert.notEqual(check(c), null, c);
});

t('the reviewer agent hook command denies, allows and blocks when its script is missing', () => {
  const home = makeHome('reviewer');
  const command = /command:\s*'([^']+)'/.exec(fs.readFileSync(path.join(REPO, 'payload', 'agents', 'reviewer.md'), 'utf8'))[1];
  const hook = (cmd) => run(HOOK_SHELL, ['-c', command], { env: cleanEnv(home), cwd: home, input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: cmd } }) });
  const deny = hook('git stash list');
  assert.equal(deny.status, 0, deny.stderr);
  assert.ok(deny.stdout.includes('"permissionDecision":"deny"'), deny.stdout);
  const allow = hook('git log --oneline -1');
  assert.equal(allow.status, 0, allow.stderr);
  assert.equal(allow.stdout.trim(), '');
  const send = (input) => run(HOOK_SHELL, ['-c', command], { env: cleanEnv(home), cwd: home, input });
  const noCommand = send('{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{}}');
  assert.equal(noCommand.status, 0, noCommand.stderr);
  assert.ok(noCommand.stdout.includes('"permissionDecision":"deny"'), noCommand.stdout);
  const other = send('{"hook_event_name":"PreToolUse","tool_name":"Read","tool_input":{"file_path":"a"}}');
  assert.equal(other.status, 0, other.stderr);
  assert.equal(other.stdout.trim(), '');
  fs.rmSync(path.join(home, '.claude', 'claude-manners', 'hooks', 'reviewer-readonly.js'));
  assert.equal(hook('git log --oneline -1').status, 2);
});

t('the hooks stay silent in voice sessions', () => {
  const home = makeHome('voice');
  const state = path.join(home, '.claude', 'claude-manners', 'state');
  fs.mkdirSync(path.join(state, 'away'), { recursive: true });
  fs.writeFileSync(path.join(state, 'away', 'x.json'), '{}');
  for (const name of ['auto-approve-shell', 'away-guard', 'away-mode', 'away-stop', 'session-id', 'session-namer']) {
    fs.rmSync(path.join(home, '.claude', 'claude-manners', 'hooks', `${name}.js`));
    const r = run('bash', [guestHook(home, `${name}.sh`)], { env: cleanEnv(home, { CLAUDE_VOICE: '1' }), cwd: home, input: '{}' });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    assert.equal(r.stdout, '', name);
  }
});
