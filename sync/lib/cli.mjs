import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertAllowed, backupFile, configDir, hashFile, journal, readJson, relInside, removeFile, writeFileAtomic, writeJsonAtomic } from './fsx.mjs';
import { fetchAndUpdate, git, headCommit, listTags } from './repo.mjs';
import { PART_QUESTIONS, questionsAt, validateEntry } from './catalog.mjs';
import { check, defaultCtx, defaultRun, makeWhich } from './conditions.mjs';
import { GUEST } from './layout.mjs';
import { absOf, applyPlan, defaultMerge as merge, findCollisions, installedSkills, mergedValues, planDropped, planPart } from './install.mjs';
import { catalogAt } from './rollback.mjs';
import { riskyPointers } from './display.mjs';
import { findCrashedRun, finishRun, load, newRun, runDirOf, save } from './state.mjs';

export { merge };
export const TEST = process.env.CLAUDE_SETUP_TEST === '1';
export const ENGINE = 'sync-engine';
export const CORE = 'core';
export const ENGINE_VERSION = '3.7.0';
export const ENGINE_DEST = `${GUEST}/sync`;
export const ENGINE_SKILL = 'skills/claude-manners-sync';
export function installedEngineVersion(cfg, fallback = ENGINE_VERSION) {
  try {
    const text = fs.readFileSync(path.join(cfg, ENGINE_DEST, 'lib', 'cli.mjs'), 'utf8');
    return /^export const ENGINE_VERSION = '([^']+)'/m.exec(text)?.[1] ?? fallback;
  } catch {
    return fallback;
  }
}
export const isEngineDest = (dest) => dest.startsWith(`${ENGINE_DEST}/`) || dest.startsWith(`${ENGINE_SKILL}/`);

export const iso = () => new Date().toISOString();
export const uniq = (a) => [...new Set(a)];
export const fill = (text, values) => String(text).replace(/\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g, (m, k) => (values[k] ?? m));

export class Stop extends Error {
  constructor(result) {
    super('stop');
    this.result = result;
  }
}
export const ok = (data, lines = []) => ({ code: 0, data: { ok: true, ...data }, lines });
export const ask = (questions, lines = []) => ({ code: 2, data: { ok: false, status: 'needs-answer', questions }, lines: [...lines, 'Needs an answer:', ...questions.map((q) => `- ${q.text}`)] });
export const fail = (message) => ({ code: 1, data: { ok: false, error: message }, lines: [`Error: ${message}`] });

export function parseArgs(argv) {
  const BOOL = new Set(['json', 'plan', 'last', 'redo', 'crashed', 'no-fetch', 'update-engine', 'cards', 'all', 'delete-backups']);
  const OPTIONAL = new Set(['ask-again']);
  const a = { cmd: null, pos: [], flags: new Map() };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x.startsWith('--')) {
      const k = x.slice(2);
      if (BOOL.has(k)) a.flags.set(k, [true]);
      else if (OPTIONAL.has(k) && (i + 1 >= argv.length || argv[i + 1].startsWith('--'))) {
        if (!a.flags.has(k)) a.flags.set(k, []);
      } else {
        if (i + 1 >= argv.length) throw new Error(`--${k} needs a value`);
        if (!a.flags.has(k)) a.flags.set(k, []);
        a.flags.get(k).push(argv[++i]);
      }
    } else if (!a.cmd) a.cmd = x;
    else a.pos.push(x);
  }
  return a;
}
export const has = (a, k) => a.flags.has(k);
export const one = (a, k) => a.flags.get(k)?.at(-1);
export const list = (a, k) => (a.flags.get(k) ?? []).flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean);
export const pointerList = (a, k) => {
  const out = list(a, k);
  const bad = out.find((s) => /^[A-Za-z]:[\\/]/.test(s));
  if (bad) throw new Error(`--${k} ${bad}: Git Bash turned the settings pointer into a Windows path. Run the command again with MSYS_NO_PATHCONV=1 in front.`);
  return out;
};
export const pairs = (items, what) => Object.fromEntries(items.map((s) => {
  const i = s.indexOf('=');
  if (i < 1) throw new Error(`${what}: expected key=value, got "${s}"`);
  return [s.slice(0, i), s.slice(i + 1)];
}));

export function makeRunner() {
  if (!TEST) return defaultRun;
  const file = process.env.CLAUDE_SETUP_TEST_FAKE || path.join(process.env.CLAUDE_SETUP_TEST_ROOT, 'fake-claude.json');
  return (cmd, args) => {
    const f = readJson(file, {});
    (f.calls ??= []).push([cmd, ...args]);
    f.mcp ??= {};
    const r = { status: 0, stdout: '', stderr: '', error: null };
    const [a0, a1, a2] = args;
    if (cmd !== 'claude') Object.assign(r, { status: null, error: new Error(`test mode: ${cmd} is not available`) });
    else if (a0 === '--version') r.stdout = f.version ?? '2.1.100 (Claude Code)';
    else if (a0 === '-p') {
      if (f.fable === false) Object.assign(r, { status: 1, stderr: 'unrecognized_model' });
      else if (f.fable === 'unknown') Object.assign(r, { status: 1, stderr: 'network down' });
    } else if (a0 === 'mcp' && a1 === 'list') r.stdout = Object.keys(f.mcp).join('\n');
    else if (a0 === 'mcp' && a1 === 'get') {
      if (f.mcp[a2]) r.stdout = a2;
      else Object.assign(r, { status: 1, stderr: `No MCP server found with name: ${a2}` });
    } else if (a0 === 'mcp' && a1 === 'add-json') {
      if (f.mcpFail) Object.assign(r, { status: 1, stderr: 'add failed' });
      else f.mcp[a2] = JSON.parse(args[3]);
    } else if (a0 === 'mcp' && a1 === 'remove') delete f.mcp[a2];
    writeJsonAtomic(file, f);
    return r;
  };
}

export function homeDir() {
  return TEST ? process.env.CLAUDE_SETUP_TEST_HOME || path.join(process.env.CLAUDE_SETUP_TEST_ROOT, 'home') : os.homedir();
}

export function boot(a, { repo = true } = {}) {
  const cfg = configDir();
  const state = load(cfg);
  let repoPath = null;
  if (repo) {
    repoPath = one(a, 'repo') ? path.resolve(one(a, 'repo')) : state.repo.path;
    if (!repoPath) throw new Error('no clone known yet: pass --repo <path to the claude-manners clone> (or run bootstrap first)');
    try {
      git(['rev-parse', '--git-dir'], repoPath);
    } catch {
      throw new Error(`not a git clone: ${repoPath}`);
    }
  }
  return { a, cfg, state, home: homeDir(), repo: repoPath, run: makeRunner(), facts0: JSON.stringify(state.facts) };
}

export function condCtx(b, extraParts = []) {
  const c = defaultCtx({ state: b.state, configDir: b.cfg, home: b.home, run: b.run });
  for (const p of extraParts) c.installedParts.add(p);
  return c;
}

const QUESTION_OF = new Map(Object.entries(PART_QUESTIONS).flatMap(([q, ids]) => ids.map((id) => [id, q])));

export function loadCat(b, commit) {
  const warnings = [];
  const raw = catalogAt(b.repo, commit);
  const ids = new Set(raw.keys());
  const cat = new Map();
  for (const [id, e] of raw) {
    if (QUESTION_OF.has(id)) e.question = QUESTION_OF.get(id);
    const errs = validateEntry(e, ids);
    if (errs.length) warnings.push(`catalog part ${id} skipped: ${errs[0]}`);
    else cat.set(id, e);
  }
  let questions = new Map();
  try {
    questions = questionsAt(b.repo, commit);
  } catch (e) {
    warnings.push(`questions not loaded: ${e.message}`);
  }
  return { cat, questions, warnings };
}

const tagMemo = new Map();
export const tagAt = (b, sha) => {
  if (!sha) return null;
  if (!tagMemo.has(b.repo)) tagMemo.set(b.repo, listTags(b.repo));
  return tagMemo.get(b.repo).find((t) => t.sha === sha)?.tag ?? null;
};

export function crashGuard(b) {
  const c = findCrashedRun(b.state);
  if (!c) return;
  if (one(b.a, 'crash') === 'finish') {
    finishRun(b.state, c, 'done');
    save(b.state, b.cfg);
    return;
  }
  throw new Stop(ask([{ kind: 'crash', run: c.id, run_kind: c.kind, at: c.at, options: ['finish', 'undo'], text: `Run ${c.id} (${c.kind}, ${c.at}) did not finish. Finish it by running this command again with --crash finish, or undo it with: rollback --crashed`, flag: '--crash finish' }]));
}

export function pluginSkills(cfg) {
  const out = new Set();
  const enabled = Object.entries(readJson(path.join(cfg, 'settings.json'), {}).enabledPlugins || {}).filter(([, v]) => v).map(([k]) => k.split('@'));
  for (const [name, market] of enabled) {
    const base = path.join(cfg, 'plugins', 'cache', market ?? '', name);
    try {
      for (const ver of fs.readdirSync(base)) {
        for (const e of fs.readdirSync(path.join(base, ver, 'skills'), { withFileTypes: true })) if (e.isDirectory()) out.add(e.name);
      }
    } catch { /* plugin cache not there */ }
  }
  return out;
}

export const enabledPlugins = (cfg) => new Set(Object.entries(readJson(path.join(cfg, 'settings.json'), {}).enabledPlugins || {}).filter(([, v]) => v).map(([k]) => k.split('@')[0]));

export function baseX(b) {
  const a = b.a;
  const skills = installedSkills(b.cfg, b.state);
  for (const n of pluginSkills(b.cfg)) skills.add(n);
  return {
    values: { ...b.state.values, ...pairs(a.flags.get('values') ?? [], '--values') },
    skills,
    keep: pointerList(a, 'keep'),
    overwrite: list(a, 'overwrite'),
    accept: new Set(pointerList(a, 'accept-settings')),
    confirm: new Set(list(a, 'confirm-risky')),
    questions: [],
  };
}

export function withEntries(b, x, entries) {
  for (const e of entries) {
    for (const f of e.files) {
      const m = /^skills\/([^/]+)/.exec(f.dest);
      if (m) x.skills.add(m[1]);
    }
  }
  return x;
}

export function order(entries) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const out = [];
  const seen = new Set();
  const visit = (e) => {
    if (seen.has(e.id)) return;
    seen.add(e.id);
    for (const n of e.needs) if (n.startsWith('part:') && byId.has(n.slice(5))) visit(byId.get(n.slice(5)));
    if (e.id !== 'skill-overrides') out.push(e);
  };
  for (const e of entries) visit(e);
  if (byId.has('skill-overrides')) out.push(byId.get('skill-overrides'));
  return out;
}

const CODE_RE = /\.(js|mjs|cjs|sh|bash|ps1|vbs|py|cmd|bat)$/i;
const MAX_NEW_TEXT = 8;

export function displayPlan(plan, installed) {
  const ops = [];
  let shown = 0;
  let omitted = 0;
  for (const o of plan.ops) {
    if (o.kind !== 'write') continue;
    if (!(o.dest in installed) && !CODE_RE.test(o.dest) && ++shown > MAX_NEW_TEXT) omitted++;
    else ops.push({ kind: 'file', dest: o.dest, bytes: o.bytes });
  }
  if (omitted) ops.push({ kind: 'note', text: `${omitted} more new text files are not shown here (every file is listed under "files")` });
  for (const s of plan.settings) for (const o of s.ops) ops.push({ kind: 'settings', op: o.op, pointer: o.pointer, value: o.value, prev: o.prev });
  for (const m of plan.mcp) if (m.action === 'add') ops.push({ kind: 'mcp', name: m.name });
  for (const p of plan.plugins) ops.push({ kind: 'plugin', name: p.name });
  return { ops };
}

export function planPartItem(b, head, entry, x, cat, extra = {}) {
  const exclude = [...(extra.exclude || []), ...(entry.id === CORE || entry.id === ENGINE ? findCollisions(entry, b.cfg, b.state).map((c) => c.dest) : [])];
  const plan = planPart(entry, { repo: b.repo, commit: head, state: b.state, configDir: b.cfg, home: b.home, merge, values: x.values, installedSkills: x.skills, keep: x.keep, overwrite: x.overwrite, catalog: cat, ...extra, exclude });
  const drop = cat && entry.id !== ENGINE && b.state.parts[entry.id]?.installed === true ? planDropped(entry, { repo: b.repo, commit: head, state: b.state, configDir: b.cfg, home: b.home, merge, values: x.values, catalog: cat, exclude }) : null;
  const hasDrop = !!drop && drop.ops.length > 0;
  const installed = {};
  for (const o of plan.ops) {
    if (o.kind !== 'write') continue;
    try { installed[o.dest] = fs.readFileSync(absOf(b.cfg, o.dest)); } catch { /* new file */ }
  }
  const dplan = displayPlan(plan, installed);
  const questions = plan.conflicts.map((c) => ({
    kind: 'local-edit', dest: c.dest, part: entry.id, options: ['keep', 'overwrite'], flag: '--keep <dest> | --overwrite <dest>',
    text: `You changed ${c.dest} after sync wrote it. Keep your version (sync leaves it alone) or overwrite it with the new one (yours is backed up)?`,
  }));
  const settingsConflicts = plan.settingsConflicts.map((c) => ({ pointer: c.pointer, current: c.current, wanted: c.wanted, accepted: x.accept.has(c.pointer) }));
  const risky = riskyPointers(dplan, entry.id);
  if (hasDrop) {
    for (const o of drop.ops) {
      if (o.kind !== 'delete') continue;
      dplan.ops.push({ kind: 'file', dest: o.dest, action: 'remove' });
      try { installed[o.dest] = fs.readFileSync(absOf(b.cfg, o.dest)); } catch { /* gone */ }
    }
    questions.push(...drop.asks.map((q) => ({
      kind: 'local-edit-remove', dest: q.dest, part: entry.id, options: ['keep', 'revert'], flag: '--answers <dest>=keep|revert',
      text: `You changed ${q.dest}. Keep your file (it stays, sync stops managing it) or remove it (yours is backed up)?`,
    })));
  }
  const noop = b.state.parts[entry.id]?.installed === true
    && !hasDrop
    && !plan.ops.some((o) => o.kind === 'write' || o.kind === 'hold')
    && !plan.settings.some((f) => f.ops.some((o) => o.op === 'add' || o.op === 'update' || o.op === 'conflict'))
    && !plan.mcp.some((m) => m.action === 'add');
  const files = [...plan.ops, ...(hasDrop ? drop.ops : [])].map((o) => ({ dest: o.dest, action: o.kind, why: o.why }));
  return { entry, plan, dplan, installed, risky, questions, settingsConflicts, noop, files, ...(hasDrop && { drop }) };
}

export function riskQuestion(id, item, askAlone, riskText = '') {
  if (!item.risky.length && !askAlone) return null;
  return {
    kind: 'risky', id, pointers: item.risky, ask_alone: !!askAlone, risk: riskText, flag: '--confirm-risky <id>',
    text: `${id} changes sensitive settings (${item.risky.join(', ') || 'bypass-class'}).${riskText ? ` ${riskText}` : ''} The person must type "confirm" before it is applied.`,
  };
}

export function stepsOf(b, entry, plan, values) {
  const merged = mergedValues(entry, values);
  const enabled = enabledPlugins(b.cfg);
  const out = [];
  entry.user_steps.forEach((t, index) => out.push({ part: entry.id, index, kind: 'user', text: fill(t, merged) }));
  const ctx = entry.machine_steps.some((s) => s.skip_if) ? { which: makeWhich() } : null;
  entry.machine_steps.forEach((s, index) => { if (!(s.skip_if && check(s.skip_if, ctx))) out.push({ part: entry.id, index, kind: 'machine', ask: fill(s.ask, merged), run: fill(s.run, merged) }); });
  for (const p of plan.plugins) if (!enabled.has(p.name)) out.push({ part: entry.id, kind: 'plugin', name: p.name, marketplace: p.marketplace, text: `Install the Claude Code plugin "${p.name}" from the marketplace ${p.marketplace}.` });
  return out;
}

export function newRes(run) {
  return { run: run.id, written: [], adopted: [], tracked: [], held: [], removed: [], restored: [], kept: [], settings_written: [], settings_skipped: [], settings_reverted: [], settings_conflicts: [], mcp: [], steps: [], warnings: [] };
}

export function execMcp(b, plan, res) {
  const existed = [];
  for (const m of plan.mcp) {
    if (m.action !== 'add') continue;
    const cmd = `claude mcp add-json ${m.name} '${JSON.stringify(m.config)}' -s user`;
    const got = b.run('claude', ['mcp', 'get', m.name], { timeout: 60000 });
    if (got.error) {
      res.steps.push({ part: m.part, kind: 'user', text: `Could not run claude (${got.error.message}). Run yourself: ${cmd}` });
      continue;
    }
    if (got.status === 0 && !/No MCP server found/i.test(`${got.stdout}${got.stderr}`)) {
      res.warnings.push(`MCP server ${m.name} already exists; left as it is (its old settings cannot be restored, so sync does not touch it).`);
      existed.push(m.name);
      (b.state.mcp_kept ??= {})[m.name] = { part: m.part };
      save(b.state, b.cfg);
      continue;
    }
    b.state.mcp[m.name] = { part: m.part, prev: { $absent: true } };
    const add = b.run('claude', ['mcp', 'add-json', m.name, JSON.stringify(m.config), '-s', 'user'], { timeout: 60000 });
    if (add.error || add.status !== 0) {
      delete b.state.mcp[m.name];
      res.warnings.push(`Could not add MCP server ${m.name}: ${add.error?.message || add.stderr.trim() || `exit ${add.status}`}. Run yourself: ${cmd}`);
      continue;
    }
    delete b.state.mcp_kept?.[m.name];
    res.mcp.push({ name: m.name, action: 'added' });
    save(b.state, b.cfg);
  }
  return existed;
}

export function execMcpRollback(b, plan, res, config) {
  for (const m of plan.mcp || []) {
    if (m.action === 'remove') {
      const r = b.run('claude', ['mcp', 'remove', m.name, '-s', 'user'], { timeout: 60000 });
      if (r.error || r.status !== 0) {
        res.warnings.push(`Could not remove MCP server ${m.name}: ${r.error?.message || r.stderr.trim() || `exit ${r.status}`}. Run yourself: claude mcp remove ${m.name} -s user`);
        continue;
      }
      delete b.state.mcp[m.name];
      res.mcp.push({ name: m.name, action: 'removed' });
    } else if (m.action === 'add') {
      const cfgJson = config?.(m);
      if (!cfgJson) {
        res.warnings.push(`MCP server ${m.name} was removed by the undone run; add it again by hand if you want it.`);
        continue;
      }
      const r = b.run('claude', ['mcp', 'add-json', m.name, JSON.stringify(cfgJson), '-s', 'user'], { timeout: 60000 });
      if (r.error || r.status !== 0) {
        res.warnings.push(`Could not add MCP server ${m.name} back: ${r.error?.message || r.stderr.trim() || `exit ${r.status}`}.`);
        continue;
      }
      b.state.mcp[m.name] = { part: m.part, prev: { $absent: true } };
      res.mcp.push({ name: m.name, action: 'added' });
    } else res.warnings.push(`MCP server ${m.name}: its earlier settings cannot be restored automatically.`);
  }
  save(b.state, b.cfg);
}

export function removeFiles(b, ops, runDir, answers, res) {
  const { cfg, state } = b;
  for (const op of ops) {
    const abs = absOf(cfg, op.dest);
    const stateOnly = op.kind === 'untrack';
    const cur = stateOnly ? op.expect : hashFile(abs);
    if (cur !== op.expect) throw new Error(`${op.dest} changed after the plan was made; plan again`);
    if (op.ask && answers[op.dest] !== 'revert') {
      journal(runDir, { ev: 'file', action: 'keep', dest: op.dest, existed: cur !== null, backup: null, hashBefore: cur, hashAfter: cur });
      delete state.files[op.dest];
      res.kept.push(op.dest);
      save(state, cfg);
      continue;
    }
    if (!stateOnly) {
      const backupAbs = cur !== null ? backupFile(runDir, abs, cfg) : null;
      const backup = backupAbs ? relInside(cfg, backupAbs) : null;
      if (op.kind === 'put') {
        journal(runDir, { ev: 'file', action: 'put', dest: op.dest, existed: cur !== null, backup, hashBefore: cur, hashAfter: op.hash });
        writeFileAtomic(abs, op.bytes ?? fs.readFileSync(op.bytesFrom), { exec: op.exec });
        if (hashFile(abs) !== op.hash) throw new Error(`${op.dest}: written file does not match the expected hash`);
        res.restored.push(op.dest);
      } else {
        journal(runDir, { ev: 'file', action: 'delete', dest: op.dest, existed: true, backup, hashBefore: cur, hashAfter: null });
        removeFile(abs, cfg);
        res.removed.push(op.dest);
      }
    }
    delete state.files[op.dest];
    save(state, cfg);
  }
}

export function revertSettings(b, entries, runDir, res) {
  const { cfg, state } = b;
  const sp = path.join(cfg, 'settings.json');
  assertAllowed(sp);
  const backupAbs = fs.existsSync(sp) ? backupFile(runDir, sp, cfg) : null;
  journal(runDir, { ev: 'settings-begin', existed: !!backupAbs, backup: backupAbs ? relInside(cfg, backupAbs) : null, hashBefore: hashFile(sp) });
  const out = merge.revert(sp, entries.map((e) => e.entry));
  const bad = new Set(out.conflicts.map((c) => c.pointer));
  for (const e of entries) if (!bad.has(e.entry.pointer)) delete state.settings[e.key];
  res.settings_reverted.push(...out.reverted);
  res.settings_conflicts.push(...out.conflicts.map((c) => c.pointer));
  journal(runDir, { ev: 'settings-end', hashAfter: hashFile(sp), reverted: out.reverted });
  return out;
}

export function applyDropped(b, item, runDir, answers, res) {
  removeFiles(b, item.drop.ops, runDir, answers, res);
}

export function execute(b, head, items, x, { kind = 'apply', answers = {}, onRun } = {}) {
  const { state, cfg } = b;
  state.values = x.values;
  const run = newRun(state, kind, state.repo.commit, head, cfg);
  onRun?.(state);
  save(state, cfg);
  const runDir = runDirOf(run, cfg);
  const res = newRes(run);
  for (const it of items) {
    if (it.drop) applyDropped(b, it, runDir, answers, res);
    const r = applyPlan(it.plan, { state, commit: head, configDir: cfg, runDir, merge, acceptSettings: [...x.accept] });
    res.written.push(...r.written);
    res.adopted.push(...r.adopted);
    res.tracked.push(...r.tracked);
    res.held.push(...r.held);
    res.settings_written.push(...r.settings.written);
    res.settings_skipped.push(...r.settings.skipped);
    res.warnings.push(...r.warnings);
    const existed = execMcp(b, it.plan, res);
    const adds = it.plan.mcp.filter((m) => m.action === 'add');
    const allExisted = adds.length > 0 && adds.every((m) => existed.includes(m.name));
    res.steps.push(...stepsOf(b, it.entry, it.plan, x.values).filter((s) => !(allExisted && s.kind === 'user')));
    if (it.entry.id === ENGINE) {
      state.engine = { version: installedEngineVersion(cfg), sha256: hashFile(path.join(cfg, ENGINE_DEST)) };
      save(state, cfg);
    }
  }
  return { run, res };
}

export function finalize(b, head, run, { setCommit = true } = {}) {
  const { state, cfg } = b;
  state.repo = setCommit ? { path: b.repo, commit: head, tag: tagAt(b, head) } : { ...state.repo, path: b.repo };
  finishRun(state, run, 'done');
  save(state, cfg);
}

export function resLines(res) {
  const l = [];
  const n = (label, arr) => { if (arr.length) l.push(`${label}: ${arr.length}${arr.length <= 8 ? ` (${arr.join(', ')})` : ''}`); };
  n('Files written', res.written);
  n('Files taken over (already matched)', res.adopted);
  n('Files re-tracked', res.tracked);
  n('Files held (your edits kept)', res.held);
  n('Files restored', res.restored);
  n('Files removed', res.removed);
  n('Your edits kept', res.kept);
  n('Settings written', res.settings_written);
  n('Settings skipped (yours differ; ask to accept)', res.settings_skipped);
  n('Settings reverted', res.settings_reverted);
  n('Settings that could not be reverted (you changed them)', res.settings_conflicts);
  for (const m of res.mcp) l.push(`MCP server ${m.name}: ${m.action}`);
  for (const w of res.warnings) l.push(`Warning: ${w}`);
  if (res.steps.length) {
    l.push('Steps for you or your agent (do them only after the person says yes):');
    for (const s of res.steps) l.push(`- [${s.part}] ${s.text ?? s.ask}`);
  }
  return l;
}

export function fetchHead(b) {
  if (has(b.a, 'no-fetch')) return { from: headCommit(b.repo), to: headCommit(b.repo), fetched: false };
  try {
    return { ...fetchAndUpdate(b.repo), fetched: true };
  } catch (e) {
    throw new Error(`could not update the clone (${String(e.stderr || e.message).trim().split('\n')[0]}). Check the network, or use --no-fetch to work with the clone as it is.`);
  }
}

export function engineItem(b, head, cat, x) {
  const e = cat.get(ENGINE);
  if (!e || !b.state.parts[ENGINE]?.installed) return null;
  const item = planPartItem(b, head, e, x);
  const files = item.plan.ops.filter((o) => o.kind === 'write').map((o) => o.dest);
  return files.length || item.plan.conflicts.length ? { item, files } : null;
}

export function updateEngine(b, head, x, eng) {
  if (!eng) return ok({ command: 'update', mode: 'engine', updated: false, repo: { head } }, ['The sync tool is already up to date.']);
  const open = eng.item.questions.filter((q) => !x.keep.includes(q.dest) && !x.overwrite.includes(q.dest));
  if (open.length) return ask(open);
  const { run, res } = execute(b, head, [eng.item], x);
  finishRun(b.state, run, 'done');
  save(b.state, b.cfg);
  return ok({ command: 'update', mode: 'engine', updated: true, run: run.id, result: res, next: 'Run update again: the new sync tool handles the rest.' }, ['The sync tool was updated. Run update again: the new tool handles the rest.', ...resLines(res)]);
}

export function summarizePlan(plan, b) {
  return {
    kind: plan.kind, from: plan.from, target: plan.target, target_tag: tagAt(b, plan.target),
    files: plan.ops.map((o) => ({ dest: o.dest, action: o.kind, why: o.why, ask: !!o.ask })),
    asks: plan.asks, problems: plan.problems,
    settings: { mode: plan.settings?.mode ?? null, pointers: (plan.settings?.entries ?? []).map((e) => e.entry.pointer) },
    mcp: plan.mcp, undone_runs: plan.runs, parts_removed: plan.parts.remove,
  };
}
