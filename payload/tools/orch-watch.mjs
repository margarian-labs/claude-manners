#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const MAX_WAIT_S = 100;
const TAIL_LINES = 20;
const TAIL_BYTES = 64 * 1024;
const PROC_NAMES = /^(node|npm|pnpm|npx|bash|python|pytest)/i;
const NOISE = /shell-snapshots|BASH_VERSINFO|http-server|orch-watch|npx-cli\.js|[\\/]_npx[\\/]|mcp-server|@modelcontextprotocol/i;
const AGENT_LIST_MAX = 30;

const USAGE = `usage:
  orch-watch run --log <file> [--max 100] -- <command words...>
  orch-watch wait --log <file> [--max 100]
  orch-watch status [--session <id>] [--job <dir>] [--logs <dir>]... [--minutes 10] [--gone 60] [--no-procs]
  orch-watch team [--session <id>] [--job <dir>] [--since <time>]
  orch-watch watch [--session <id>] [--minutes 10] [--job <dir>] [--logs <dir>]... [--poll 30]`;

const fwd = (p) => p.replace(/\\/g, '/');
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const configDir = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

function fail(message) {
  console.error(`orch-watch: ${message}`);
  process.exit(1);
}

function parse(argv) {
  const opts = { logs: [], words: [] };
  const names = new Set(['log', 'max', 'session', 'job', 'logs', 'minutes', 'poll', 'since', 'gone']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      opts.words = argv.slice(i + 1);
      break;
    }
    if (arg === '--no-procs') {
      opts.noProcs = true;
      continue;
    }
    const name = arg.startsWith('--') ? arg.slice(2) : '';
    if (!names.has(name)) fail(`unknown option ${arg}`);
    if (i + 1 >= argv.length) fail(`${arg} needs a value`);
    const value = argv[++i];
    if (name === 'logs') opts.logs.push(value);
    else opts[name] = value;
  }
  return opts;
}

function num(value, name, fallback) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) fail(`--${name} needs a number`);
  return n;
}

function mtime(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function readPid(file) {
  try {
    return Number(fs.readFileSync(file, 'utf8').trim());
  } catch {
    return NaN;
  }
}

function watchdogState(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  const m = /^\s*(\d+)(?:\s+(\d+(?:\.\d+)?))?/.exec(text);
  const pid = m ? Number(m[1]) : NaN;
  const poll = m && m[2] ? Number(m[2]) : 30;
  const t = mtime(file);
  const fresh = t !== null && (Date.now() - t) / 1000 < Math.max(3 * poll, 90);
  return { pid, running: alive(pid) && fresh };
}

function dirs(parent) {
  try {
    return fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(parent, e.name));
  } catch {
    return [];
  }
}

const WALK_SKIP = new Set(['node_modules', '.git', 'target']);
const WALK_MAX_DEPTH = 4;
const WALK_MAX_FILES = 20000;

function newestFiles(roots, keep) {
  const top = [];
  let seen = 0;
  const stack = roots.map((r) => ({ dir: r, depth: 0 }));
  for (let i = 0; i < stack.length && seen < WALK_MAX_FILES; i++) {
    const { dir, depth } = stack[i];
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < WALK_MAX_DEPTH && !WALK_SKIP.has(e.name)) stack.push({ dir: full, depth: depth + 1 });
      } else if (e.isFile()) {
        if (++seen > WALK_MAX_FILES) break;
        const t = mtime(full);
        if (t === null || (top.length >= keep && t <= top[top.length - 1].t)) continue;
        top.push({ file: full, t });
        top.sort((a, b) => b.t - a.t);
        if (top.length > keep) top.pop();
      }
    }
  }
  return top;
}

function tailOf(file) {
  let text = '';
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, TAIL_BYTES);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      text = buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.slice(-TAIL_LINES).join('\n');
}

function findBash() {
  if (process.platform !== 'win32') return 'bash';
  const dir = (process.env.PATH || '').split(path.delimiter).find((d) => d && !/system32/i.test(d) && fs.existsSync(path.join(d, 'bash.exe')));
  if (dir) return path.join(dir, 'bash.exe');
  const env = process.env.CLAUDE_CODE_GIT_BASH_PATH;
  if (env && fs.existsSync(env) && fs.statSync(env).isFile()) return env;
  fail('Git Bash not found on PATH');
}

function runner(file, bash, command) {
  const fd = fs.openSync(file, 'w');
  let written = false;
  const done = (code) => {
    if (written) return;
    written = true;
    fs.writeFileSync(`${file}.exit`, String(code ?? 1));
  };
  const child = spawn(bash, ['-c', command], { stdio: ['ignore', fd, fd], windowsHide: true });
  child.on('error', () => done(1));
  child.on('close', done);
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    try {
      process.on(sig, () => {
        try {
          child.kill();
        } catch {}
        done(1);
        process.exit(1);
      });
    } catch {}
  }
}

function startRun(opts) {
  if (!opts.log) fail('run needs --log <file>');
  const command = opts.words.join(' ').trim();
  if (!command) fail('run needs a command after --');
  const file = path.resolve(opts.log);
  const bash = findBash();
  for (const ext of ['.exit', '.pid']) fs.rmSync(file + ext, { force: true });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // detached + unref + ignored stdio lets the runner outlive this call and the Bash tool's own shell
  const child = spawn(process.execPath, [SELF, '_runner', file, bash, command], { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', (err) => fail(err.message));
  child.unref();
  fs.writeFileSync(`${file}.pid`, String(child.pid));
}

async function waitFor(opts) {
  if (!opts.log) fail('wait needs --log <file>');
  const file = path.resolve(opts.log);
  const pidFile = `${file}.pid`;
  if (!fs.existsSync(pidFile)) fail(`no run found for ${opts.log}`);
  const max = Math.min(num(opts.max, 'max', MAX_WAIT_S), MAX_WAIT_S);
  const pid = readPid(pidFile);
  const began = Date.now();
  const age = () => Math.round((Date.now() - (mtime(pidFile) ?? began)) / 1000);
  let gone = false;
  for (;;) {
    let code = null;
    try {
      const text = fs.readFileSync(`${file}.exit`, 'utf8').trim();
      if (/^\d+$/.test(text)) code = Number(text);
    } catch {}
    if (code !== null) {
      console.log(`DONE exit ${code} after ${age()}s`);
      console.log(tailOf(file));
      process.exitCode = code;
      return;
    }
    if (!alive(pid)) {
      if (gone) {
        console.log(`DIED: pid ${pid} ended without an exit code`);
        console.log(tailOf(file));
        process.exitCode = 1;
        return;
      }
      gone = true;
    }
    if ((Date.now() - began) / 1000 >= max) {
      console.log(`RUNNING ${age()}s; call again: node "${fwd(SELF)}" wait --log "${fwd(file)}"`);
      console.log(tailOf(file));
      return;
    }
    await sleep(Math.max(50, Math.min(1000, max * 1000 - (Date.now() - began))));
  }
}

function sessionId(opts) {
  const id = opts.session || process.env.CLAUDE_CODE_SESSION_ID;
  if (!id) fail('no session id (set CLAUDE_CODE_SESSION_ID or pass --session)');
  return id;
}

function findSession(id) {
  const base = path.join(configDir(), 'projects');
  for (const proj of dirs(base)) {
    const folder = path.join(proj, id);
    const transcript = path.join(proj, `${id}.jsonl`);
    const hasFolder = fs.existsSync(folder) && fs.statSync(folder).isDirectory();
    if (hasFolder || fs.existsSync(transcript)) return { folder: hasFolder ? folder : null, transcript };
  }
  return null;
}

function readAgents(folder) {
  if (!folder) return [];
  const sub = path.join(folder, 'subagents');
  let names = [];
  try {
    names = fs.readdirSync(sub).filter((n) => /^agent-.+\.jsonl$/.test(n));
  } catch {}
  const now = Date.now();
  const list = names.map((n) => {
    const id = n.slice(6, -6);
    let meta = {};
    try {
      meta = JSON.parse(fs.readFileSync(path.join(sub, `agent-${id}.meta.json`), 'utf8'));
    } catch {}
    return { id, parent: meta.parentAgentId || null, name: meta.description || id, type: meta.agentType || '?', finished: meta.finished === true, own: mtime(path.join(sub, n)) ?? now };
  });
  const kids = new Map();
  for (const a of list) if (a.parent) kids.set(a.parent, [...(kids.get(a.parent) || []), a]);
  const latest = (a, seen) => {
    if (seen.has(a.id)) return 0;
    seen.add(a.id);
    return Math.max(a.own, ...(kids.get(a.id) || []).map((k) => latest(k, seen)));
  };
  return list
    .map((a) => {
      const t = latest(a, new Set());
      return { name: a.name, type: a.type, finished: a.finished, t, idleMin: (now - t) / 60000 };
    })
    .sort((a, b) => b.t - a.t);
}

function listProcesses() {
  const win = process.platform === 'win32';
  const res = win
    ? spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Where-Object { $_.Name -match \'^(node|npm|pnpm|npx|bash|python|pytest)\' } | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }'], { encoding: 'utf8', timeout: 20000, windowsHide: true })
    : spawnSync('ps', ['-eo', 'pid,args'], { encoding: 'utf8', timeout: 20000 });
  if (res.error || res.status !== 0 || typeof res.stdout !== 'string') return null;
  const out = [];
  for (const raw of res.stdout.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\S.*)$/.exec(raw);
    if (!m || Number(m[1]) === process.pid) continue;
    if (!win && !PROC_NAMES.test(path.basename(m[2].split(/\s+/)[0]))) continue;
    if (NOISE.test(m[2])) continue;
    out.push(`${m[1]} ${m[2].replace(/\s+/g, ' ').slice(0, 120)}`);
    if (out.length >= 15) break;
  }
  return out;
}

const watchPidFile = (id) => path.join(configDir(), 'claude-manners', 'state', `orch-watch-${id}.pid`);

function firstLine(file) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/)[0].trim();
  } catch {
    return null;
  }
}

function jobFolder(id, opts) {
  if (opts.job) return opts.job;
  const newest = dirs(path.join(configDir(), 'orchestration'))
    .filter((d) => firstLine(path.join(d, 'main-session')) === id)
    .map((d) => ({ d, t: mtime(d) ?? 0 }))
    .sort((a, b) => b.t - a.t)[0];
  return newest ? newest.d : null;
}

function extraRoots(id, opts) {
  return [jobFolder(id, opts), ...opts.logs].filter(Boolean);
}

const goneMinutes = (opts, minutes) => Math.max(num(opts.gone, 'gone', 60), 2 * minutes);
const isQuiet = (a, minutes, gone) => !a.finished && a.idleMin > minutes && a.idleMin <= gone;

function status(opts) {
  const id = sessionId(opts);
  const found = findSession(id);
  if (!found) fail(`no session folder for ${id}`);
  const minutes = num(opts.minutes, 'minutes', 10);
  const gone = goneMinutes(opts, minutes);
  const agents = readAgents(found.folder);
  const quiet = agents.filter((a) => isQuiet(a, minutes, gone));
  console.log('agents:');
  if (!agents.length) console.log('  (none)');
  for (const a of agents.slice(0, AGENT_LIST_MAX)) {
    const state = a.finished ? 'finished' : quiet.includes(a) ? 'QUIET' : a.idleMin > gone ? 'gone (never finished, likely stopped)' : 'active';
    console.log(`  ${a.name}  ${a.type}  ${Math.floor(a.idleMin)} min ago  ${state}`);
  }
  if (agents.length > AGENT_LIST_MAX) console.log(`  ... ${agents.length - AGENT_LIST_MAX} more`);
  if (!opts.noProcs) {
    console.log('processes:');
    const procs = listProcesses();
    if (!procs) console.log('  (could not list)');
    else for (const p of procs) console.log(`  ${p}`);
  }
  const wd = watchdogState(watchPidFile(id));
  console.log(wd && wd.running ? `watchdog: running pid ${wd.pid}` : wd ? 'watchdog: none (stale pid file)' : 'watchdog: none');
  const files = newestFiles(extraRoots(id, opts), 5);
  if (files.length) {
    console.log('newest files:');
    for (const f of files) console.log(`  ${Math.floor((Date.now() - f.t) / 60000)} min ago  ${f.file}`);
  }
  if (!quiet.length) console.log('all active');
  else console.log(`STALLED: ${quiet.map((a) => a.name).join(', ')}, quiet ${Math.floor(Math.min(...quiet.map((a) => a.idleMin)))} min`);
}

const ROLES = ['planner', 'second-opinion', 'plan-critic', 'sub-orchestrator', 'haiku-worker', 'sonnet-worker', 'mcp-worker', 'reviewer'];
const shortModel = (m) => (/opus/i.test(m) ? 'opus' : /sonnet/i.test(m) ? 'sonnet' : /haiku/i.test(m) ? 'haiku' : /fable/i.test(m) ? 'fable' : m || '?');

const tally = (kinds) => [...kinds].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${k} ${c}`).join(', ');

function usedByReplies(file) {
  const seen = { model: new Set(), effort: new Set() };
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!l.includes('"type":"assistant"')) continue;
    try {
      const j = JSON.parse(l);
      if (j.type !== 'assistant' || !/^claude-/.test(j.message?.model)) continue;
      seen.model.add(shortModel(j.message.model));
      if (j.effort) seen.effort.add(j.effort);
    } catch {}
  }
  return { model: [...seen.model].join('+'), effort: [...seen.effort].join('+') };
}

function workflowRuns(sub, since) {
  const runs = [];
  for (const dir of dirs(path.join(sub, 'workflows'))) {
    const types = new Map();
    let total = 0;
    for (const n of fs.readdirSync(dir).filter((x) => /^agent-.+\.jsonl$/.test(x))) {
      const file = path.join(dir, n);
      const start = startedAt(file);
      if (since !== null && start !== null && start < since) continue;
      let meta = {};
      try {
        meta = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
      } catch {}
      const { model, effort } = usedByReplies(file);
      const kind = model ? `${model} ${effort || 'effort not recorded'}` : 'no reply';
      const type = meta.agentType || '?';
      if (!types.has(type)) types.set(type, new Map());
      types.get(type).set(kind, (types.get(type).get(kind) || 0) + 1);
      total++;
    }
    if (total) runs.push({ id: path.basename(dir), total, types });
  }
  return runs;
}

function startedAt(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const m = /"timestamp":"([^"]+)"/.exec(buf.toString('utf8', 0, n));
    const ms = m ? Date.parse(m[1]) : NaN;
    return Number.isFinite(ms) ? ms : mtime(file);
  } catch {
    return null;
  }
}

function team(opts) {
  const id = sessionId(opts);
  const found = findSession(id);
  if (!found) fail(`no session folder for ${id}`);
  let since = null;
  if (opts.since) {
    since = Date.parse(opts.since);
    if (!Number.isFinite(since)) fail(`--since needs a date and time, got ${opts.since}`);
  } else {
    const job = jobFolder(id, opts);
    if (job) {
      const st = fs.statSync(job);
      since = st.birthtimeMs || st.ctimeMs;
    }
  }
  const sub = found.folder ? path.join(found.folder, 'subagents') : null;
  let names = [];
  try {
    names = fs.readdirSync(sub).filter((n) => /^agent-.+\.meta\.json$/.test(n));
  } catch {}
  const roles = new Map(ROLES.map((r) => [r, new Map()]));
  let total = 0;
  for (const n of names) {
    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(path.join(sub, n), 'utf8'));
    } catch {
      continue;
    }
    const start = startedAt(path.join(sub, n.replace(/\.meta\.json$/, '.jsonl')));
    if (since !== null && start !== null && start < since) continue;
    const role = meta.agentType || '?';
    if (!roles.has(role)) roles.set(role, new Map());
    const key = [shortModel(meta.model), meta.effort].filter(Boolean).join(' ');
    roles.get(role).set(key, (roles.get(role).get(key) || 0) + 1);
    total++;
  }
  console.log(`team: ${total} agents${since !== null ? ` since ${stamp(new Date(since))}` : ' in this session'}`);
  for (const [role, kinds] of roles) {
    const count = [...kinds.values()].reduce((a, b) => a + b, 0);
    const detail = tally(kinds);
    console.log(`  ${role}: ${count}${detail ? ` (${detail})` : ''}`);
  }
  for (const run of sub ? workflowRuns(sub, since) : []) {
    console.log(`workflow ${run.id}: ${run.total} agents`);
    for (const [type, kinds] of run.types) console.log(`  ${type}: ${tally(kinds)}`);
  }
}

function newestChange(id, opts, found) {
  const files = [];
  const add = (file) => {
    const t = mtime(file);
    if (t !== null) files.push({ file, t });
  };
  if (found) {
    add(found.transcript);
    if (found.folder) {
      const sub = path.join(found.folder, 'subagents');
      try {
        for (const n of fs.readdirSync(sub)) if (n.endsWith('.jsonl')) add(path.join(sub, n));
        for (const run of dirs(path.join(sub, 'workflows'))) for (const n of fs.readdirSync(run)) if (n.endsWith('.jsonl')) add(path.join(run, n));
      } catch {}
    }
  }
  const tasksRoot = path.join(os.tmpdir(), 'claude');
  for (const hash of dirs(tasksRoot)) {
    const tasks = path.join(hash, id, 'tasks');
    try {
      for (const n of fs.readdirSync(tasks)) if (n.endsWith('.output')) add(path.join(tasks, n));
    } catch {}
  }
  for (const f of newestFiles(extraRoots(id, opts), 1)) files.push(f);
  return files.sort((a, b) => b.t - a.t)[0] || null;
}

function cleanupPid(file) {
  const w = watchdogState(file);
  if (w && w.pid === process.pid) fs.rmSync(file, { force: true });
}

async function watch(opts) {
  const id = sessionId(opts);
  const minutes = num(opts.minutes, 'minutes', 10);
  const poll = num(opts.poll, 'poll', 30);
  const pidFile = watchPidFile(id);
  const other = watchdogState(pidFile);
  if (other && other.running && other.pid !== process.pid) {
    console.log(`watchdog already running (pid ${other.pid})`);
    return;
  }
  fs.mkdirSync(path.dirname(pidFile), { recursive: true });
  fs.writeFileSync(pidFile, `${process.pid} ${poll}`);
  process.on('exit', () => cleanupPid(pidFile));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
  const started = Date.now();
  for (;;) {
    try {
      const now = new Date();
      fs.utimesSync(pidFile, now, now);
    } catch {}
    const found = findSession(id);
    const newest = newestChange(id, opts, found);
    const last = newest ? newest.t : started;
    if ((Date.now() - last) / 60000 > minutes) {
      const gone = goneMinutes(opts, minutes);
      const names = found && found.folder ? readAgents(found.folder).filter((a) => isQuiet(a, minutes, gone)).map((a) => a.name) : [];
      console.log(`STALL: nothing changed for ${Math.floor((Date.now() - last) / 60000)} min; quiet unfinished agents: ${names.length ? names.join(', ') : 'none'}; newest ${newest ? newest.file : '(none)'} at ${stamp(new Date(last))}`);
      return;
    }
    await sleep(Math.max(50, poll * 1000));
  }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === '_runner') return runner(rest[0], rest[1], rest[2]);
  if (cmd === 'run') {
    const opts = parse(rest);
    startRun(opts);
    return waitFor(opts);
  }
  if (cmd === 'wait') return waitFor(parse(rest));
  if (cmd === 'status') return status(parse(rest));
  if (cmd === 'watch') return watch(parse(rest));
  if (cmd === 'team') return team(parse(rest));
  console.error(USAGE);
  process.exit(1);
}

main().catch((err) => fail(err.message));
