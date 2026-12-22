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

const DROPPED = new Set(['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_VOICE', 'HOOK_BG', 'CLAUDE_TITLE_GEN', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_AUTO_COMPACT_WINDOW', 'HOME', 'USERPROFILE', 'CLAUDE_CODE_ENTRYPOINT']);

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

function workflowGuard(home, tool_input, extra = {}, cwd = home) {
  const r = run('bash', [guestHook(home, 'workflow-guard.sh')], {
    env: cleanEnv(home, { CLAUDE_CODE_SUBAGENT_MODEL: undefined, ...extra }), cwd: home,
    input: JSON.stringify({ session_id: 'w1', hook_event_name: 'PreToolUse', tool_name: 'Workflow', cwd, tool_input }),
  });
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : {};
  return { decision: out.permissionDecision ?? null, reason: out.permissionDecisionReason ?? '', message: r.stdout.trim() ? JSON.parse(r.stdout).systemMessage : undefined };
}
const BOTH = "{ model: 'haiku', effort: 'low' }";

t('workflow-guard denies a script that leaves out a model or an effort', () => {
  const home = makeHome('wf-deny');
  const cases = {
    'no options': ["await agent('a, b (c')", 'line 1 (model and effort)'],
    'no effort': ["agent('x', { model: 'haiku', schema: { effort: 1 } })", 'line 1 (effort)'],
    'no model with agentType': ["\nagent('x', { agentType: 'reviewer', effort: 'low' })", 'line 2 (model)'],
    'inherit': ["agent('x', { model: 'inherit', effort: 'low' })", 'line 1 (model)'],
    'one map row without effort': ["const L = { a: { model: 'haiku' }, b: { model: 'sonnet', effort: 'low' } }\nagent(p, L[i.level] ?? L.b)", 'line 2 (effort)'],
    'level that may be missing': [`const L = { a: ${BOTH} }\nagent(p, { ...L[i.level] })`, 'line 2 (model and effort)'],
    'fixed key without a row': [`const L = { a: ${BOTH} }\nagent(p, { ...L.easy })`, 'line 2 (model and effort)'],
    'wrapper': ['const ask = (p, o) => agent(p, { ...o })', 'line 1 (model and effort)'],
    'alias': ["const a = agent\na('x')", 'line 1 (model and effort)'],
    'alias beside a good call': [`agent('l', ${BOTH})\nconst a = agent; a('x')`, 'line 2 (model and effort)'],
    'passed on': [`agent('l', ${BOTH})\nawait pipeline(items, agent)`, 'line 2 (model and effort)'],
    'undefined in a ternary': ["agent('x', { model: a ? 'sonnet' : undefined, effort: 'low' })", 'line 1 (model)'],
    'inherit in a ternary': ["agent('x', { model: a ? 'sonnet' : 'inherit', effort: 'low' })", 'line 1 (model)'],
    'value from outside': ["agent('x', { model: args.model, effort: 'low' })", 'line 1 (model)'],
    'one of two same names': [`const f = () => { const o = ${BOTH}; return agent('a', o) }\nconst g = () => { const o = { label: 'b' }; return agent('b', o) }`, 'line 1 (model and effort)'],
    'set only under a condition': ["let effort\nif (args.deep) effort = 'high'\nagent('x', { model: 'haiku', effort })", 'line 3 (effort)'],
    'options set only under a condition': [`let o\nif (args.deep) o = ${BOTH}\nagent('x', o)`, 'line 3 (model and effort)'],
    'quote inside a regex before the call': ["if (ok) /'/.test(s)\nawait agent('x')", 'line 2 (model and effort)'],
    'changed later': [`const o = ${BOTH}\no.model = undefined\nagent('x', o)`, 'line 3 (model and effort)'],
    'key deleted later': [`const o = ${BOTH}\ndelete o.effort\nagent('x', o)`, 'line 3 (model and effort)'],
    'replaced later': [`let o = ${BOTH}\no = { label: 'y' }\nagent('x', o)`, 'line 3 (model and effort)'],
    'overridden by a spread': [`const o = ${BOTH}, p = { model: undefined }\nagent('x', { ...o, ...p })`, 'line 2 (model)'],
    'default of a parameter': [`const ask = (p, o = ${BOTH}) => agent(p, o)\nask('x', { label: 'y' })`, 'line 1 (model and effort)'],
    'parameter with the name of a map': [`const o = ${BOTH}\nconst ask = (p, o) => agent(p, o)`, 'line 2 (model and effort)'],
    'whole map instead of a row': [`const L = { a: ${BOTH} }\nagent('x', L)`, 'line 2 (model and effort)'],
    'bad branch of a choice': [`const A = ${BOTH}, B = { model: 'sonnet' }\nagent('x', r ? A : B)`, 'line 2 (effort)'],
    'map row by name': ["const CHEAP = { model: 'haiku' }\nconst L = { a: CHEAP, b: { model: 'sonnet', effort: 'low' } }\nagent(p, L[x] ?? L.b)", 'line 3 (effort)'],
  };
  for (const [name, [script, part]] of Object.entries(cases)) {
    const r = workflowGuard(home, { script });
    assert.equal(r.decision, 'deny', name);
    assert.ok(r.reason.includes(part), `${name}: ${r.reason}`);
  }
});

t('workflow-guard asks for a script that names both, and lists them', () => {
  const home = makeHome('wf-ask');
  const cases = {
    'literal': `agent('x', ${BOTH})`,
    'quoted keys': "agent('x', { 'model': 'haiku', \"effort\": 'low' })",
    'nested brackets and templates': `agent(\`a \${x ? \`b \${y}\` : '}'} { c\`, ${BOTH})`,
    'map row': `const L = { a: ${BOTH}, b: { model: 'sonnet', effort: 'high' } }\nagent(p, { ...(L[i.level] ?? L.b), label: 'x' })`,
    'quoted row by fixed key': `const L = { 'a b': ${BOTH}, /* c */ 'd': { model: 'sonnet' } }\nagent(p, L['a b'])`,
    'map row by name': `const CHEAP = ${BOTH}; const L = { a: CHEAP, b: { model: 'sonnet', effort: 'high' } }; agent(p, L[x] || L.b)`,
    'ternary as the map key': `const L = { a: ${BOTH}, b: { model: 'sonnet', effort: 'high' } }; agent(p, { ...L[r ? 'b' : 'a'] })`,
    'or inside the condition': `const L = { a: ${BOTH}, b: { model: 'sonnet', effort: 'high' } }; agent(p, { ...(i.risky || i.big ? L.b : L.a) })`,
    'map checked in an if and a loop': `const L = { a: ${BOTH}, b: { model: 'sonnet', effort: 'high' } }\nfor (const k in L) { log(k) }\nif (!L[i.level]) { log('?') }\nagent(p, { ...(L[i.level] ?? L.b) })`,
    'schema added later': `const o = ${BOTH}\no.schema = S\nagent(p, o)`,
    'fallback for a fixed key': `const L = { hard: ${BOTH} }; agent(p, L.easy ?? L.hard)`,
    'declared after a comma': `const A = ${BOTH}, B = { model: 'sonnet', effort: 'high' }; agent(p, r ? A : B)`,
    'map row with a fallback': `const L = { a: ${BOTH}, b: { model: 'sonnet', effort: 'high' } }; agent(p, { ...(L[x] ?? L.a), label: 'y' })`,
    'helper with extra options': `const ask = (p, more = {}) => agent(p, { model: 'haiku', effort: 'low', ...more })`,
    'choice over several lines': "const e = r\n  ? 'low'\n  : 'high'\nconst z = 1\nawait agent(p, { model: 'haiku', effort: e })",
    'comment that ends in a question mark': "const e = 'low' // why?\nconst z = 1\nawait agent(p, { model: /* cheap: */ 'haiku', effort: e })",
    'long chain of names': `const v0 = ${BOTH};\n${Array.from({ length: 60 }, (_, i) => `const v${i + 1} = r ? v${i} : { ...v${i} };`).join('\n')}\nagent(p, v60)`,
    'default from outside': "agent(p, { model: args.model || 'haiku', effort: 'low' })",
    'chosen per item': "const M = 'haiku'; agent(p, { model: M, effort: r === 'easy' ? 'low' : 'high' })",
    'base and own key': "const B = { model: 'haiku' }; agent(p, { ...B, effort: 'low' })",
    'comments, strings, regexes, divisions': `// agent('x')\nconst s = "agent('x')", r = /agent\\('"/, d = 4 / 2; agent('x', ${BOTH}); x.agent('y')`,
  };
  for (const [name, script] of Object.entries(cases)) {
    const r = workflowGuard(home, { script });
    assert.equal(r.decision, 'ask', `${name}: ${r.reason}`);
    assert.match(r.reason, /Models:[^.]*\bhaiku\b/, name);
    assert.match(r.reason, /Efforts:[^.]*\blow\b/, name);
  }
});

t('workflow-guard accepts the example of the orchestration skill', () => {
  const md = fs.readFileSync(path.join(REPO, 'payload', 'skills', 'orchestration', 'references', 'workflows.md'), 'utf8').replace(/\r\n/g, '\n');
  const script = /```js\n([\s\S]+?)\n```/.exec(md)[1];
  const r = workflowGuard(makeHome('wf-example'), { script });
  assert.equal(r.decision, 'ask', r.reason);
  assert.match(r.reason, /has 3 agent\(\) call/);
  assert.doesNotMatch(r.reason, /not readable/);
  assert.equal(r.message, r.reason);
});

t('workflow-guard says when a script starts another workflow', () => {
  assert.match(workflowGuard(makeHome('wf-child'), { script: "return await workflow({ scriptPath: 'x.js' })" }).reason, /another workflow, whose agents were not checked/);
});

t('workflow-guard reads a script file and only warns where it cannot tell', () => {
  const home = makeHome('wf-path');
  fs.writeFileSync(path.join(home, 'bad.js'), "agent('x')");
  fs.writeFileSync(path.join(home, 'wrap.js'), 'const ask = (p, o) => agent(p, { ...o })');
  assert.equal(workflowGuard(home, { scriptPath: 'bad.js' }).decision, 'deny');
  const resumed = workflowGuard(home, { scriptPath: 'bad.js', resumeFromRunId: 'r1' });
  assert.equal(resumed.decision, 'ask');
  assert.match(resumed.reason, /not readable: line 1/);
  const wrapped = workflowGuard(home, { scriptPath: 'wrap.js' });
  assert.equal(wrapped.decision, 'ask');
  assert.match(wrapped.reason, /not readable: line 1.*To stop it/);
  assert.match(workflowGuard(home, { scriptPath: 'gone.js' }).reason, /could not be checked/);
});

t('workflow-guard asks for a named workflow with the fallback model and weekly usage', () => {
  const home = makeHome('wf-name');
  fs.writeFileSync(path.join(home, '.claude', 'claude-manners', 'state', 'usage-weekly.txt'), `45 ${Math.floor(Date.now() / 1000) + 9999} 0\n`);
  assert.match(workflowGuard(home, { name: 'deep-research' }).reason, /"deep-research".*this session's model.*Weekly usage now: 45%/);
  assert.match(workflowGuard(home, { name: 'x' }, { CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet' }).reason, /run on sonnet/);
});

t('workflow-guard reads a saved workflow that is started by name', () => {
  const home = makeHome('wf-saved');
  const save = (dir, file, script) => { fs.mkdirSync(path.join(dir, '.claude', 'workflows'), { recursive: true }); fs.writeFileSync(path.join(dir, '.claude', 'workflows', file), script); };
  const repo = path.join(home, 'repo');
  const deep = path.join(repo, 'packages', 'app');
  fs.mkdirSync(deep, { recursive: true });
  fs.mkdirSync(path.join(repo, '.git'));
  const named = (name, script) => `export const meta = { name: '${name}', description: 'x' }\n${script}`;
  save(home, 'audit.js', named('audit', `agent('x', ${BOTH})`));
  save(home, 'other-file.js', named('by-meta', "agent('x', { model: 'sonnet' })"));
  const from = (name, cwd) => workflowGuard(home, { name }, {}, cwd).reason;
  assert.match(from('audit', deep), /^Workflow check: "audit" has 1 agent\(\) call.*Models: haiku/);
  assert.match(from('by-meta', deep), /line 2 \(effort\)/);
  assert.equal(workflowGuard(home, { name: 'by-meta' }, {}, deep).decision, 'deny');
  save(repo, 'audit.js', named('audit', "\nagent('x')"));
  assert.match(from('audit', deep), /line 3 \(model and effort\)/);
  assert.match(from('other-file', deep), /could not be checked/);
  assert.match(from('deep-research', deep), /could not be checked/);
  assert.match(from('../settings', deep), /could not be checked/);
  const unasked = workflowGuard(home, { name: 'audit' }, { CLAUDE_VOICE: '1' }, deep);
  assert.equal(unasked.decision, 'deny');
  assert.match(unasked.reason, /line 3 \(model and effort\)/);
});

t('workflow-guard never lets a script through because it could not read it', () => {
  const home = makeHome('wf-deep');
  const names = Array.from({ length: 20000 }, (_, i) => `const v${i + 1} = v${i};`).join('\n');
  const deny = workflowGuard(home, { script: `const v0 = ${BOTH};\n${names}\nagent('x', v20000)` });
  assert.equal(deny.decision, 'deny');
});

t('workflow-guard takes an own allow rule as a standing yes, but still checks the script', () => {
  const home = makeHome('wf-allow');
  const local = path.join(home, '.claude', 'settings.local.json');
  fs.writeFileSync(local, JSON.stringify({ permissions: { allow: ['Workflow(scan)'] } }));
  assert.equal(workflowGuard(home, { name: 'scan' }).decision, null);
  assert.equal(workflowGuard(home, { name: 'other' }).decision, 'ask');
  fs.writeFileSync(local, JSON.stringify({ permissions: { allow: ['Workflow'] } }));
  assert.equal(workflowGuard(home, { script: `agent('x', ${BOTH})` }).decision, null);
  assert.equal(workflowGuard(home, { script: "agent('x')" }).decision, 'deny');
});

t('workflow-guard never asks where nobody can answer', () => {
  const home = makeHome('wf-quiet');
  for (const extra of [{ CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }, { CLAUDE_VOICE: '1' }]) {
    assert.equal(workflowGuard(home, { name: 'x' }, extra).decision, null);
    assert.equal(workflowGuard(home, { script: "agent('x')" }, extra).decision, 'deny');
    assert.equal(workflowGuard(home, { script: "agent('x')", resumeFromRunId: 'r1' }, extra).decision, 'deny');
  }
});

t('workflow-guard starts nothing in away mode without a yes from the questions before the user left', () => {
  const home = makeHome('wf-away');
  const log = path.join(home, 'session.jsonl');
  const start = (script) => {
    const r = run('bash', [guestHook(home, 'workflow-guard.sh')], { env: cleanEnv(home), cwd: home, input: JSON.stringify({ session_id: 'w1', tool_name: 'Workflow', cwd: home, transcript_path: log, tool_input: { script } }) });
    return r.stdout.trim() ? JSON.parse(r.stdout).hookSpecificOutput : null;
  };
  const answered = (header, answer, minutes) => fs.writeFileSync(log, ['{"type":"user","message":{"content":"x"}}', '{broken "header":"Workflow" "toolUseResult"', JSON.stringify({
    type: 'user', timestamp: new Date(Date.now() + minutes * 60000).toISOString(),
    toolUseResult: { questions: [{ question: 'Which tests?', header: 'Tests' }, { question: 'Run it?', header }], answers: { 'Which tests?': 'Run all', 'Run it?': answer } },
  })].join('\n'));
  const good = `agent('x', ${BOTH})`;
  assert.equal(run('bash', [guestHook(home, 'away-mode.sh')], { env: cleanEnv(home), cwd: home, input: JSON.stringify({ session_id: 'w1', prompt: '-away use a workflow to audit the routes' }) }).status, 0);
  assert.match(start(good).permissionDecisionReason, /^Away mode/);
  for (const [header, answer, minutes] of [['Workflow', 'No workflow', 1], ['Workflow', 'Run the workflow', -60], ['Other', 'Run the workflow', 1]]) {
    answered(header, answer, minutes);
    assert.match(start(good)?.permissionDecisionReason ?? '', /^Away mode/, `${header}: ${answer}`);
  }
  answered('Workflow', 'Run the workflow (Recommended)', 1);
  assert.equal(start(good), null);
  assert.equal(start("agent('x')").permissionDecision, 'deny');
});

t('workflow-guard stays silent on broken input and other tools', () => {
  const home = makeHome('wf-broken');
  for (const input of ['{x', '{}', JSON.stringify({ tool_name: 'Read', tool_input: {} }), JSON.stringify({ tool_name: 'Workflow', tool_input: {} })]) {
    const r = run('bash', [guestHook(home, 'workflow-guard.sh')], { env: cleanEnv(home), cwd: home, input });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
  }
});

const planHook = (home, input, extra = {}) => run('bash', [guestHook(home, 'plan-guard.sh')], { env: cleanEnv(home, extra), cwd: home, input });
const denied = (out) => out.includes('"permissionDecision":"deny"');
const reasonOf = (out) => JSON.parse(out).hookSpecificOutput.permissionDecisionReason;

function planSession(name, ...parts) {
  const home = makeHome(name);
  if (parts.length) setParts(home, ...parts);
  const send = (body) => {
    const r = planHook(home, JSON.stringify({ session_id: 's1', cwd: home, ...body }));
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const tool = (tool_name, tool_input, extra = {}) => send({ hook_event_name: 'PreToolUse', tool_name, tool_input, permission_mode: 'default', ...extra });
  const agent = (subagent_type, description = 'x') => tool('Agent', { subagent_type, description });
  const stop = (agent_type) => send({ hook_event_name: 'SubagentStop', agent_id: 'a1', agent_type });
  return {
    home,
    tool,
    log: path.join(home, '.claude', 'claude-manners', 'state', 'plan', 's1.jsonl'),
    prompt: (text, permission_mode = 'default') => send({ hook_event_name: 'UserPromptSubmit', prompt: text, permission_mode }),
    edit: (file, extra = {}) => tool('Edit', { file_path: path.resolve('/plan-guard-test', file) }, extra),
    agent,
    enter: () => tool('EnterPlanMode', {}),
    exit: () => tool('ExitPlanMode', {}, { permission_mode: 'plan' }),
    stop,
    plan: () => { agent('planner'); stop('planner'); },
  };
}

t('plan-guard denies a 3rd file edit until a plan exists', () => {
  const s = planSession('plan-basic');
  s.prompt('fix it');
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  assert.ok(denied(s.edit('c.js')), 'c.js');
  assert.ok(denied(s.edit('c.js')), 'c.js again');
  assert.equal(denied(s.edit('a.js')), false, 'a.js again');
  assert.ok(denied(s.edit('d.js')), 'd.js');
});

t('plan-guard never counts scratch, plans, orchestration, handoffs or projects edits', () => {
  const s = planSession('plan-skip');
  const scratch = path.join(s.home, 'scratchpad');
  s.prompt('fix it');
  for (const name of ['n1.md', 'n2.md', 'n3.md']) assert.equal(denied(s.edit(path.join(scratch, name), { scratchpad_dir: scratch })), false, `scratchpad/${name}`);
  for (const dir of ['plans', 'orchestration', 'handoffs', 'projects']) {
    for (const name of ['n1.md', 'n2.md', 'n3.md']) assert.equal(denied(s.edit(path.join(s.home, '.claude', dir, name))), false, `${dir}/${name}`);
  }
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  assert.ok(denied(s.edit('c.js')), 'c.js');
});

t('plan-guard does not count sub-agent edits', () => {
  const s = planSession('plan-sub');
  s.prompt('fix it');
  for (let i = 1; i <= 5; i++) assert.equal(denied(s.edit(`sub${i}.js`, { agent_id: 'a9' })), false, `sub${i}.js`);
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  assert.ok(denied(s.edit('c.js')), 'c.js');
});

t('plan-guard counts a plan only when the planner stops', () => {
  for (const type of ['planner', 'Plan']) {
    const s = planSession(`plan-stop-${type}`);
    s.prompt('fix it');
    s.edit('a.js');
    s.edit('b.js');
    assert.ok(denied(s.edit('c.js')), `${type}: c.js`);
    s.stop('Explore');
    assert.ok(denied(s.edit('c.js')), `${type}: after Explore stops`);
    s.agent(type);
    assert.ok(denied(s.edit('c.js')), `${type}: after start`);
    s.stop(type);
    assert.equal(denied(s.edit('c.js')), false, `${type}: c.js after stop`);
    assert.equal(denied(s.edit('d.js')), false, `${type}: d.js after stop`);
  }
});

t('plan-guard lets the 3rd file through after three planner starts', () => {
  const s = planSession('plan-starts');
  s.prompt('fix it');
  s.agent('planner');
  s.agent('planner');
  s.agent('planner');
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  assert.equal(denied(s.edit('c.js')), false, 'c.js');
});

t('plan-guard asks for a repeat of the call after a new prompt', () => {
  const s = planSession('plan-repeat');
  s.prompt('fix it');
  s.plan();
  s.prompt('now do the next thing');
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  const out = s.edit('c.js');
  assert.ok(denied(out) && out.includes('repeat this exact call'), out);
  assert.equal(denied(s.edit('c.js')), false, 'c.js again');
  assert.equal(denied(s.edit('d.js')), false, 'd.js');
});

t('plan-guard does not count notices as a new task', () => {
  const s = planSession('plan-notice');
  s.prompt('fix it');
  s.plan();
  s.prompt('continue');
  s.prompt('<task-notification>\nx');
  s.prompt('[Cross-session idle notice] "x" is idle now');
  s.prompt('<app from="x">hi</app>');
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js', 'e.js']) assert.equal(denied(s.edit(f)), false, f);
});

t('plan-guard holds a sub-orchestrator until the planner stops', () => {
  const s = planSession('plan-so');
  s.prompt('fix it');
  assert.ok(denied(s.agent('sub-orchestrator', 'SO1 x')), 'before the planner');
  s.plan();
  assert.equal(denied(s.agent('sub-orchestrator', 'SO1 x')), false, 'after the planner');
});

t('plan-guard denies plan mode unless the user typed -p', () => {
  for (const text of ['do X', 'run mkdir -p foo now', 'the script must use mkdir -p', 'test it with claude -p', 'do X -pa']) {
    const s = planSession('plan-enter-no');
    s.prompt(text);
    assert.ok(denied(s.enter()), text);
  }
  for (const text of ['-p do X', 'do X -p', '-p, -away do X', '-away 85 -p do X', 'do X -rc -p', 'fix the install -p']) {
    const s = planSession('plan-enter-yes');
    s.prompt(text);
    assert.equal(denied(s.enter()), false, text);
  }
  const none = planSession('plan-enter-none');
  assert.equal(denied(none.enter()), false, 'no prompt');
});

t('plan-guard keeps plan mode open for an answer', () => {
  const s = planSession('plan-answer');
  s.prompt('-p do X');
  s.prompt('the second option');
  assert.equal(denied(s.enter()), false, 'answer');
  const again = planSession('plan-after-exit');
  again.prompt('-p do X');
  again.exit();
  again.prompt('a new task');
  assert.ok(denied(again.enter()), 'new task');
});

t('plan-guard drops the plan mode request after a -away prompt', () => {
  const s = planSession('plan-away');
  s.prompt('-p do X');
  s.prompt('keep going -away');
  assert.ok(denied(s.enter()), 'enter');
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  const out = s.edit('c.js');
  assert.ok(denied(out), out);
  assert.equal(out.includes('EnterPlanMode'), false, out);
});

t('plan-guard holds -p edits until plan mode is entered', () => {
  const s = planSession('plan-p-edit');
  s.prompt('-p do X');
  s.edit('a.js');
  s.edit('b.js');
  const out = s.edit('c.js');
  assert.ok(denied(out) && out.includes('EnterPlanMode'), out);
  s.plan();
  assert.ok(denied(s.edit('c.js')), 'after the planner stops');
  s.exit();
  assert.equal(denied(s.edit('c.js')), false, 'after exit');
});

t('plan-guard does not block edits made in plan mode', () => {
  const s = planSession('plan-mode');
  const files = ['a.js', 'b.js', 'c.js', 'd.js'];
  s.prompt('plan it', 'plan');
  for (const f of files) assert.equal(denied(s.edit(f, { permission_mode: 'plan' })), false, `plan: ${f}`);
  s.exit();
  for (const f of files) assert.equal(denied(s.edit(f)), false, `after exit: ${f}`);
  s.prompt('a totally new task');
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  assert.ok(denied(s.edit('c.js')), 'c.js');
});

t('plan-guard asks for a repeat after the user leaves plan mode by hand', () => {
  const s = planSession('plan-leave');
  s.prompt('plan it', 'plan');
  s.prompt('go', 'default');
  s.edit('a.js');
  s.edit('b.js');
  assert.ok(s.edit('c.js').includes('repeat this exact call'), 'c.js');
  assert.equal(denied(s.edit('c.js')), false, 'c.js again');
  const p = planSession('plan-leave-p');
  p.prompt('-p do X');
  p.enter();
  p.prompt('just do it');
  assert.ok(denied(p.enter()), 'the request is over');
});

t('plan-guard switches off only for a clear no plan', () => {
  for (const text of ['no plan, just do it', 'rename it everywhere. No plan.', 'skip the planner: rename it', '"no plan"', 'ok no plan', 'no plan please', 'rename it\n- no plan']) {
    const s = planSession('plan-no');
    s.prompt(text);
    for (const f of ['a.js', 'b.js', 'c.js', 'd.js']) assert.equal(denied(s.edit(f)), false, `${text}: ${f}`);
  }
  for (const text of ['never skip the planner', 'do not start without a plan', 'there is no plan yet, make one', 'no plan mode, use the planner']) {
    const s = planSession('plan-no-no');
    s.prompt(text);
    s.edit('a.js');
    s.edit('b.js');
    assert.ok(denied(s.edit('c.js')), text);
  }
});

t('plan-guard names the planner type from the parts', () => {
  const reasonFor = (...parts) => {
    const s = planSession('plan-type', ...parts);
    s.prompt('fix it');
    s.edit('a.js');
    s.edit('b.js');
    return reasonOf(s.edit('c.js'));
  };
  const withOrch = reasonFor('orchestration');
  assert.ok(withOrch.includes('subagent_type "planner"'), withOrch);
  assert.equal(withOrch.includes('subagent_type "Plan"'), false, withOrch);
  const without = reasonFor();
  assert.ok(without.includes('subagent_type "Plan"'), without);
  assert.equal(without.includes('subagent_type "planner"'), false, without);
});

t('plan-guard ignores broken input and a broken state file', () => {
  const s = planSession('plan-broken');
  const broken = planHook(s.home, 'not json');
  assert.equal(broken.status, 0, broken.stderr);
  assert.equal(broken.stdout, '');
  const dir = path.join(s.home, '.claude', 'claude-manners', 'state', 'plan');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 's1.jsonl'), 'garbage\n');
  s.prompt('fix it');
  assert.equal(denied(s.edit('a.js')), false, 'a.js');
  assert.equal(denied(s.edit('b.js')), false, 'b.js');
  assert.ok(denied(s.edit('c.js')), 'c.js');
});

t('plan-guard and away mode never block each other over plan mode', () => {
  for (const texts of [['-away do X', '-p do Y'], ['-p do X', '-away. Do the rest'], ['-p do X', 'finish the install -away']]) {
    const s = planSession('plan-away-pair');
    const away = (text) => run(process.execPath, [path.join(s.home, '.claude', 'claude-manners', 'hooks', 'away-mode.js')], { env: cleanEnv(s.home), cwd: s.home, input: JSON.stringify({ session_id: 's1', prompt: text, cwd: s.home }) });
    for (const text of texts) { away(text); s.prompt(text); }
    s.edit('a.js');
    s.edit('b.js');
    const out = s.edit('c.js');
    assert.ok(denied(out), texts.join(' / '));
    assert.equal(out.includes('EnterPlanMode'), false, texts.join(' / '));
    s.plan();
    assert.equal(denied(s.edit('c.js')), false, texts.join(' / '));
  }
});

t('plan-guard keeps a pending -p against planner starts and a stuck planner', () => {
  const s = planSession('plan-p-valve');
  s.prompt('-p do X');
  for (let n = 0; n < 4; n++) s.agent('planner');
  s.edit('a.js');
  s.edit('b.js');
  assert.ok(denied(s.edit('c.js')), 'starts');
  const left = planSession('plan-p-left');
  left.prompt('look around', 'plan');
  left.prompt('-p do Y');
  left.edit('a.js');
  left.edit('b.js');
  assert.ok(left.edit('c.js').includes('EnterPlanMode'), 'left');
});

t('plan-guard lets a planner that never finishes go after 20 minutes', () => {
  for (const [minutes, blocked] of [[19, true], [21, false]]) {
    const s = planSession('plan-stuck');
    s.prompt('fix it');
    fs.appendFileSync(s.log, JSON.stringify({ type: 'start', at: Date.now() - minutes * 60000 }) + '\n');
    s.edit('a.js');
    s.edit('b.js');
    assert.equal(denied(s.edit('c.js')), blocked, String(minutes));
  }
});

t('plan-guard ends no plan, -p and the file count with the task', () => {
  const s = planSession('plan-ends');
  s.prompt('no plan, rename x');
  for (const f of ['a.js', 'b.js', 'c.js']) s.edit(f);
  s.prompt('build the billing module');
  assert.equal(denied(s.edit('d.js')), false, 'd.js');
  assert.equal(denied(s.edit('e.js')), false, 'e.js');
  const out = s.edit('f.js');
  assert.ok(denied(out) && !out.includes('earlier plan'), out);
  assert.ok(denied(s.edit('f.js')), 'f.js again');
  for (const second of ['no plan', 'now something else']) {
    const p = planSession('plan-p-ends');
    p.prompt('-p do X');
    if (second !== 'no plan') p.edit('a.js');
    p.prompt(second);
    assert.ok(denied(p.enter()), second);
  }
});

t('plan-guard wants the same call again, not another edit of the file', () => {
  const s = planSession('plan-same-call');
  s.prompt('fix it');
  s.plan();
  s.prompt('next');
  s.edit('a.js');
  s.edit('b.js');
  const c = (new_string) => s.tool('Edit', { file_path: path.resolve('/plan-guard-test/c.js'), old_string: 'x', new_string });
  assert.ok(denied(c('1')), 'first');
  assert.ok(denied(c('2')), 'another edit');
  assert.equal(denied(c('1')), false, 'the same edit');
});

t('plan-guard does not count a planner of an older task', () => {
  const s = planSession('plan-old');
  s.prompt('task A');
  s.agent('planner');
  s.prompt('task B');
  s.stop('planner');
  s.edit('a.js');
  s.edit('b.js');
  assert.ok(s.edit('c.js').includes('repeat this exact call'));
  const two = planSession('plan-old-two');
  two.prompt('task A');
  two.agent('planner');
  two.prompt('task B');
  two.agent('planner');
  two.stop('planner');
  two.edit('a.js');
  two.edit('b.js');
  assert.ok(denied(two.edit('c.js')), 'the old planner');
  two.stop('planner');
  assert.equal(denied(two.edit('c.js')), false, 'the new planner');
});

t('plan-guard does not bring an old -p back after -back', () => {
  for (const texts of [['-away do X', '-p do Y', '-back'], ['-p do X', '-away. Do the rest', '-back']]) {
    const s = planSession('plan-back');
    const away = (text) => run(process.execPath, [path.join(s.home, '.claude', 'claude-manners', 'hooks', 'away-mode.js')], { env: cleanEnv(s.home), cwd: s.home, input: JSON.stringify({ session_id: 's1', prompt: text, cwd: s.home }) });
    for (const text of texts) { away(text); s.prompt(text); }
    assert.ok(denied(s.enter()), texts.join(' / '));
  }
});

t('plan-guard takes an approved plan and a handoff as plans', () => {
  const s = planSession('plan-approved');
  s.prompt('Implement the following plan:\n1. x');
  for (const f of ['a.js', 'b.js', 'c.js']) assert.equal(denied(s.edit(f)), false, f);
  const h = planSession('plan-handoff');
  h.prompt('Read /x/HANDOFF.md and go on');
  h.edit('a.js');
  h.edit('b.js');
  assert.ok(h.edit('c.js').includes('repeat this exact call'));
});

t('plan-guard never denies plan mode inside plan mode', () => {
  const s = planSession('plan-inside');
  s.prompt('plan it', 'plan');
  assert.equal(denied(s.tool('EnterPlanMode', {}, { permission_mode: 'plan' })), false);
});

t('plan-guard counts Write and NotebookEdit, and one file in two spellings once', () => {
  const s = planSession('plan-tools');
  s.prompt('fix it');
  s.tool('Write', { file_path: path.resolve('/plan-guard-test/a.js') });
  s.tool('NotebookEdit', { notebook_path: path.resolve('/plan-guard-test/b.ipynb') });
  assert.equal(denied(s.edit('sub/../a.js')), false, 'a.js again');
  if (process.platform === 'win32') assert.equal(denied(s.edit('A.JS')), false, 'A.JS');
  assert.ok(denied(s.tool('Write', { file_path: path.resolve('/plan-guard-test/c.js') })), 'Write');
  assert.ok(denied(s.tool('NotebookEdit', { notebook_path: path.resolve('/plan-guard-test/c.ipynb') })), 'NotebookEdit');
});

t('plan-guard leaves each free folder out of the count', () => {
  const home = makeHome('plan-free');
  const far = path.resolve('/plan-guard-home');
  const script = path.join(home, '.claude', 'claude-manners', 'hooks', 'plan-guard.js');
  const free = ['plans', 'orchestration', 'handoffs', 'projects', 'claude-manners/state'].map((d) => path.join(far, '.claude', d));
  for (const [n, dir] of [...free, path.join(far, 'scratch'), path.join(far, 'cfg', 'plans'), os.tmpdir(), path.join(far, 'repo')].entries()) {
    const env = { ...cleanEnv(home), HOME: far, USERPROFILE: far, CLAUDE_CONFIG_DIR: path.join(far, 'cfg') };
    const edit = (f) => run(process.execPath, [script], { env, cwd: home, input: JSON.stringify({ session_id: `f${n}`, hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(dir, f) }, permission_mode: 'default', cwd: home, scratchpad_dir: path.join(far, 'scratch') }) }).stdout;
    edit('a');
    edit('b');
    assert.equal(denied(edit('c')), dir.endsWith('repo'), dir);
  }
});

t('plan-guard is registered for every event and tool it handles', () => {
  const { hooks } = JSON.parse(fs.readFileSync(path.join(REPO, 'payload', 'settings', 'fragments', 'hooks-plan-guard.json'), 'utf8'));
  assert.deepEqual(Object.keys(hooks).sort(), ['PreToolUse', 'SubagentStop', 'UserPromptSubmit']);
  assert.deepEqual(hooks.PreToolUse[0].matcher.split('|').sort(), ['Agent', 'Edit', 'EnterPlanMode', 'ExitPlanMode', 'NotebookEdit', 'Write']);
  assert.deepEqual(hooks.SubagentStop[0].matcher.split('|').sort(), ['Plan', 'planner']);
});

t('plan-guard stays fast on a long pasted prompt', () => {
  const s = planSession('plan-long');
  s.prompt('-lfoo '.repeat(20000) + '\n'.repeat(20000) + 'x');
  s.edit('a.js');
  s.edit('b.js');
  assert.ok(denied(s.edit('c.js')), 'the prompt was recorded');
});

t('plan-guard stays silent in sdk sessions', () => {
  const home = makeHome('plan-sdk');
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js', 'e.js']) {
    const body = { session_id: 's1', cwd: home, hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: path.resolve('/plan-guard-test', f) }, permission_mode: 'default' };
    const r = planHook(home, JSON.stringify(body), { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', f);
  }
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

t('the hook wrappers run the script next to them and use the state beside it', () => {
  const guest = path.join(newDir('elsewhere-'), 'other config', 'claude-manners');
  const hooks = path.join(guest, 'hooks');
  const src = path.join(REPO, 'payload', 'hooks');
  const names = fs.readdirSync(src).filter((f) => f.endsWith('.sh')).map((f) => f.slice(0, -3));
  fs.mkdirSync(hooks, { recursive: true });
  for (const name of names) {
    fs.copyFileSync(path.join(src, `${name}.sh`), path.join(hooks, `${name}.sh`));
    fs.writeFileSync(path.join(hooks, `${name}.js`), `console.log('${name}');\n`);
  }
  const home = newDir('home-');
  const out = (name) => {
    const r = run('bash', [fwd(path.join(hooks, `${name}.sh`))], { env: cleanEnv(home), cwd: home, input: '{}' });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    return r.stdout.trim();
  };
  assert.equal(out('away-guard'), '');
  fs.mkdirSync(path.join(guest, 'state', 'away'), { recursive: true });
  fs.writeFileSync(path.join(guest, 'state', 'away', 'x.json'), '{}');
  assert.deepEqual(names.map(out), names);
  fs.mkdirSync(path.join(guest, 'state', 'session-namer'), { recursive: true });
  fs.writeFileSync(path.join(guest, 'state', 'session-namer', 'off'), '');
  assert.equal(out('session-namer'), '');
});

t('the hooks stay silent in voice sessions', () => {
  const home = makeHome('voice');
  const state = path.join(home, '.claude', 'claude-manners', 'state');
  fs.mkdirSync(path.join(state, 'away'), { recursive: true });
  fs.writeFileSync(path.join(state, 'away', 'x.json'), '{}');
  for (const name of ['auto-approve-shell', 'away-guard', 'away-mode', 'away-stop', 'plan-guard', 'session-id', 'session-namer']) {
    fs.rmSync(path.join(home, '.claude', 'claude-manners', 'hooks', `${name}.js`));
    const r = run('bash', [guestHook(home, `${name}.sh`)], { env: cleanEnv(home, { CLAUDE_VOICE: '1' }), cwd: home, input: '{}' });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    assert.equal(r.stdout, '', name);
  }
});
