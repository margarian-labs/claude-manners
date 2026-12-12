import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual as deepEqual } from 'node:util';
import { resolveConditions } from './conditional.mjs';
import { assertAllowed, backupFile, configDir, hashBuffer, hashFile, journal, readJson, relInside, writeFileAtomic } from './fsx.mjs';
import { ENTRY_POINT, destAllowed, isEngineOwned } from './layout.mjs';
import { lsTree, showFileAt } from './repo.mjs';
import { installedIds, save } from './state.mjs';
import { fillText, fillTyped, mergedValues, settingValueFragments, valueText } from './values.mjs';

export const defaultMerge = await import('./settings-merge.mjs').catch((e) => {
  if (e.code === 'ERR_MODULE_NOT_FOUND' && /settings-merge/.test(e.message)) return null;
  throw e;
});

export const BUILTIN_SKILLS = ['fewer-permission-prompts', 'plugin-authoring', 'init', 'security-review', 'simplify', 'schedule', 'keybindings-help'];

export { mergedValues };

export function retarget(v, cfg, home) {
  const main = path.join(home, '.claude');
  if (path.relative(main, cfg) === '') return v;
  const rel = path.relative(home, cfg);
  const under = rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  const dir = (under ? `~/${rel}` : cfg).replace(/\\/g, '/').replace(/\/+$/, '');
  const walk = (x) => (typeof x === 'string' ? x.replaceAll('~/.claude/', `${dir}/`) : Array.isArray(x) ? x.map(walk) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)])) : x);
  return walk(v);
}

export function destKey(dest) {
  const d = path.posix.normalize(String(dest).replace(/\\/g, '/')).replace(/\/+$/, '');
  const bad = !d || d === '.' || d === '..' || d.startsWith('../') || path.posix.isAbsolute(d) || /^[A-Za-z]:/.test(d);
  const reserved = d === 'settings.json' || d === '.claude.json' || isEngineOwned(d);
  if (bad || reserved) throw new Error(`bad or reserved dest: ${dest}`);
  return d;
}

export function absOf(cfg, key) {
  const parts = String(key).split('/');
  if (!key || parts.includes('..') || path.isAbsolute(key) || /^[A-Za-z]:/.test(key)) throw new Error(`bad path key: ${key}`);
  return path.join(cfg, ...parts);
}

export const render = fillText;

export function setFrontmatter(text, key, value) {
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---)/.exec(text);
  if (!m) throw new Error('no frontmatter found');
  const re = new RegExp(`^${key}:[^\\r\\n]*`, 'm');
  const body = re.test(m[2]) ? m[2].replace(re, () => `${key}: ${value}`) : `${m[2]}\n${key}: ${value}`;
  return m[1] + body + m[3] + text.slice(m[0].length);
}

function jsLiteral(v) {
  if (typeof v !== 'string') return JSON.stringify(v);
  const t = v.trim();
  if (/^[[{]/.test(t)) return JSON.stringify(JSON.parse(t));
  return JSON.stringify(v);
}

export function setConstLine(text, key, value, where) {
  const re = new RegExp(`^const ${key} = [^\\r\\n]*;(?=[ \\t]*\\r?$)`, 'm');
  if (!re.test(text)) throw new Error(`${where}: line "const ${key} = ...;" not found`);
  if (value === '' || value === undefined || value === null) return text;
  return text.replace(re, () => `const ${key} = ${jsLiteral(value)};`);
}

const isMd = (dest) => dest.endsWith('.md');

export function renderBytes(entry, item, raw, values, warnings = [], chosen = new Set()) {
  if (raw.includes(0)) return raw;
  let text = raw.toString('utf8');
  if (isMd(item.dest)) text = resolveConditions(text, chosen, item.dest);
  for (const def of entry.values || []) {
    const target = def.target;
    if (typeof target?.file !== 'string' || destKey(target.file) !== item.dest) continue;
    const val = values[def.key];
    if (target.frontmatter) {
      if (valueText(val) !== '') text = setFrontmatter(text, target.frontmatter, valueText(val));
    } else if (item.dest.endsWith('.js')) {
      text = setConstLine(text, def.key, val, item.dest);
    } else if (!text.includes(`{{${def.key}}}`)) {
      warnings.push(`value ${def.key} has no {{${def.key}}} placeholder in ${item.dest}; it has no effect`);
    }
  }
  return Buffer.from(fillText(text, values), 'utf8');
}

export function expandFiles(entry, repo, commit, { lenient = false } = {}) {
  const out = [];
  const add = (srcRaw, base, mode) => {
    const src = srcRaw.replace(/\/+$/, '');
    const tree = lsTree(repo, commit, src);
    if (!tree.length) {
      if (lenient) return;
      throw new Error(`${entry.id}: ${srcRaw} does not exist at ${commit}`);
    }
    if (tree.length === 1 && tree[0].path === src) out.push({ src, dest: base, mode, exec: tree[0].mode === '100755' });
    else for (const t of tree) out.push({ src: t.path, dest: `${base}/${t.path.slice(src.length + 1)}`, mode, exec: t.mode === '100755' });
  };
  for (const f of entry.files || []) add(f.src, destKey(f.dest), f.mode);
  return out;
}

export function bytesFor(entry, item, repo, commit, values, warnings, chosen = new Set()) {
  const raw = showFileAt(repo, commit, item.src);
  if (item.mode === 'rendered') return renderBytes(entry, item, raw, values, warnings, chosen);
  if (item.mode !== 'managed' || !isMd(item.dest) || raw.includes(0)) return raw;
  const text = raw.toString('utf8');
  const out = resolveConditions(text, chosen, item.dest);
  return out === text ? raw : Buffer.from(out, 'utf8');
}

export function installedSkills(cfg, state) {
  const s = new Set();
  try {
    for (const e of fs.readdirSync(path.join(cfg, 'skills'), { withFileTypes: true })) s.add(e.name);
  } catch {}
  for (const k of Object.keys(state.files || {})) {
    const m = /^skills\/([^/]+)\//.exec(k);
    if (m) s.add(m[1]);
  }
  return s;
}

export const settingKey = (w) => (w.match ? `${w.pointer}#${w.match.command ?? JSON.stringify(w.match)}` : w.pointer);

export function revertEntry(e) {
  return { pointer: e.pointer, value: e.value, prev: e.prev, ...(e.match && { match: e.match }), ...(e.created && { created: e.created }) };
}

const isExcluded = (ctx, dest) => (ctx.exclude || []).some((e) => dest === e || dest.startsWith(`${e}/`));

function markOwned(state, ops) {
  return ops.map((o) => {
    const rec = o.op === 'conflict' ? state.settings[settingKey(o)] : null;
    return rec && deepEqual(rec.value, o.prev) ? { ...o, op: 'update' } : o;
  });
}

export function recordSetting(state, w, part, run) {
  const key = settingKey(w);
  const old = state.settings[key];
  const entry = { part, pointer: w.pointer, value: w.value, prev: old ? old.prev : w.prev, run };
  if (w.match) entry.match = w.match;
  const created = old?.created ?? w.created;
  if (created) entry.created = created;
  if (old) entry.history = [...(old.history || []), { run: old.run, value: old.value }];
  delete state.settings[key];
  state.settings[key] = entry;
}

function stat(p, fn = fs.statSync) {
  try {
    return fn(p);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

export function findCollisions(entry, cfg, state) {
  const owned = Object.keys(state.files || {});
  const out = [];
  const seen = new Set();
  for (const f of entry.files || []) {
    const d = destKey(f.dest);
    const skill = /^skills\/([^/]+)(\/|$)/.exec(d);
    const dest = skill ? `skills/${skill[1]}` : /^agents\/[^/]+$/.test(d) ? d : null;
    if (!dest || seen.has(dest)) continue;
    seen.add(dest);
    if (!stat(absOf(cfg, dest), fs.lstatSync) || owned.some((k) => k === dest || k.startsWith(`${dest}/`))) continue;
    out.push({ dest, reason: skill ? 'skill-exists' : 'agent-exists' });
  }
  return out;
}

export function planPart(entry, ctx) {
  const { repo, commit, state } = ctx;
  const cfg = ctx.configDir ?? configDir();
  const values = mergedValues(entry, ctx.values ?? state.values);
  const chosen = ctx.chosen ?? new Set([...installedIds(state), entry.id]);
  const overwrite = new Set(ctx.overwrite || []);
  const keep = new Set(ctx.keep || []);
  const plan = {
    part: entry.id, commit, ops: [], conflicts: [], held: [], unchanged: 0, settings: [], settingsConflicts: [],
    mcp: [], plugins: [], user_steps: entry.user_steps || [], machine_steps: entry.machine_steps || [], warnings: [],
  };
  const mk = (kind, item, extra = {}, bytes = null) => {
    const op = { kind, dest: item.dest, part: entry.id, mode: item.mode, src: item.src, ...extra };
    if (bytes) Object.defineProperty(op, 'bytes', { value: bytes, enumerable: false });
    plan.ops.push(op);
  };

  const planFile = (item, bytes) => {
    const abs = absOf(cfg, item.dest);
    const hash = hashBuffer(bytes);
    const tracked = state.files[item.dest];
    const base = { hash, exec: item.exec };
    const lst = item.synthetic ? stat(abs, fs.lstatSync) : null;
    if (lst && (lst.isSymbolicLink() || lst.isDirectory())) return mk('write', item, { ...base, why: 'replaces-user-file', replace: true }, bytes);
    const st = stat(abs);
    if (st?.isDirectory()) throw new Error(`${abs} is a directory, expected a file`);
    if (item.mode === 'seed') {
      if (!tracked && !st) mk('write', item, { ...base, why: 'seed' }, bytes);
      else plan.unchanged++;
      return;
    }
    const cur = st ? hashFile(abs) : null;
    if (cur === hash) {
      if (process.platform !== 'win32' && item.exec && !tracked && (st.mode & 0o111) === 0 && !stat(abs, fs.lstatSync)?.isSymbolicLink()) return mk('write', item, { ...base, why: 'fix-mode' }, bytes);
      if (!tracked) mk('adopt', item, { ...base, why: 'same-as-existing' });
      else if (tracked.hash !== hash || tracked.held) mk('track', item, { ...base, why: 'matches-incoming' });
      else if (tracked.part !== entry.id) mk('track', item, { ...base, why: 'owner-moved' });
      else plan.unchanged++;
      return;
    }
    if (tracked && st && cur !== tracked.hash) {
      if (overwrite.has(item.dest)) mk('write', item, { ...base, why: 'overwrite-local-edit', overwrite: true }, bytes);
      else if (keep.has(item.dest) && !tracked.held) mk('hold', item, { why: 'keep-local-edit' });
      else if (keep.has(item.dest) || tracked.held) plan.held.push(item.dest);
      else plan.conflicts.push({ dest: item.dest, part: entry.id, reason: 'local-edit', current: cur, installed: tracked.hash, incoming: hash });
      return;
    }
    const why = tracked ? (st ? 'update' : 'restore-missing') : st ? 'replaces-user-file' : 'new';
    mk('write', item, { ...base, why }, bytes);
  };

  for (const item of expandFiles(entry, repo, commit)) if (!isExcluded(ctx, item.dest)) planFile(item, bytesFor(entry, item, repo, commit, values, plan.warnings, chosen));
  for (const s of ctx.synthetic || []) {
    if (s.dest !== ENTRY_POINT && !destAllowed(s.dest)) throw new Error(`synthetic dest not allowed: ${s.dest}`);
    planFile({ src: null, dest: s.dest, mode: 'rendered', exec: false, synthetic: true }, Buffer.isBuffer(s.bytes) ? s.bytes : Buffer.from(s.bytes, 'utf8'));
  }

  const frags = (entry.settings || []).map((src) => ({ src, fragment: retarget(fillTyped(JSON.parse(showFileAt(repo, commit, src).toString('utf8')), values), cfg, ctx.home ?? os.homedir()) }));
  for (const f of settingValueFragments(entry, values)) frags.push({ src: `value:${f.key}`, fragment: f.fragment });
  if (frags.length) {
    const merge = ctx.merge ?? defaultMerge;
    if (!merge) throw new Error('settings-merge.mjs is not available');
    const cur = readJson(path.join(cfg, 'settings.json'), {});
    const have = new Set([...(ctx.installedSkills ?? installedSkills(cfg, state)), ...BUILTIN_SKILLS]);
    for (const op of plan.ops) {
      const m = /^skills\/([^/]+)(\/|$)/.exec(op.dest);
      if (m) have.add(m[1]);
    }
    for (const { src, fragment } of frags) {
      const frag = merge.pruneSkillOverrides(fragment, have);
      const ops = markOwned(state, merge.planMerge(cur, frag));
      plan.settings.push({ src, fragment: frag, ops });
      for (const o of ops) if (o.op === 'conflict') plan.settingsConflicts.push({ src, pointer: o.pointer, current: o.prev, wanted: o.value });
    }
  }

  for (const m of entry.mcp || []) plan.mcp.push({ name: m.name, config: m.config, part: entry.id, action: state.mcp[m.name] || (state.mcp_kept?.[m.name]?.part === entry.id && state.parts?.[entry.id]?.installed === true) ? 'keep' : 'add' });
  for (const p of entry.plugins || []) plan.plugins.push({ ...p, part: entry.id });
  return plan;
}

export function planDropped(entry, ctx) {
  const { repo, commit, state } = ctx;
  const cfg = ctx.configDir ?? configDir();
  const out = { ops: [], asks: [] };
  const now = new Set(expandFiles(entry, repo, commit).map((i) => i.dest));
  const gone = Object.entries(state.files).filter(([dest, f]) => f.part === entry.id && f.mode !== 'seed' && !now.has(dest) && !isExcluded(ctx, dest));
  if (gone.length) {
    const others = new Set();
    for (const o of ctx.catalog.values()) if (o.id !== entry.id) for (const i of expandFiles(o, repo, commit, { lenient: true })) others.add(i.dest);
    for (const [dest, tr] of gone) {
      if (others.has(dest)) continue;
      const cur = hashFile(absOf(cfg, dest));
      if (cur === null) {
        out.ops.push({ kind: 'untrack', dest, expect: null, why: 'dropped' });
        continue;
      }
      const ask = cur !== tr.hash || !!tr.held;
      out.ops.push({ kind: 'delete', dest, expect: cur, ...(ask && { ask: true }), why: 'dropped' });
      if (ask) out.asks.push({ dest, reason: 'local-edit', action: 'dropped', current: cur, installed: tr.hash, options: ['keep', 'revert'] });
    }
  }
  return out;
}

function backupDir(runDir, abs, cfg) {
  const dest = path.join(runDir, 'files', ...relInside(cfg, abs).split('/'));
  if (!fs.existsSync(dest)) fs.cpSync(abs, dest, { recursive: true, dereference: true });
  return dest;
}

function applyFileOp(op, ctx, runDir, result) {
  const { state, commit } = ctx;
  const cfg = ctx.configDir ?? configDir();
  const abs = absOf(cfg, op.dest);
  const prev = state.files[op.dest] ?? null;
  const exists = fs.existsSync(abs);
  const curHash = exists ? hashFile(abs) : null;

  if (op.kind === 'hold') {
    journal(runDir, { ev: 'file', action: 'hold', dest: op.dest, existed: exists, backup: null, hashBefore: curHash, hashAfter: curHash });
    state.files[op.dest] = { ...prev, part: op.part, held: true };
    result.held.push(op.dest);
    return save(state, cfg);
  }
  if (op.kind === 'write') {
    if (prev && exists && curHash !== prev.hash && curHash !== op.hash && !op.overwrite && !op.replace) throw new Error(`${op.dest} changed after the plan was made; plan again`);
  } else if (curHash !== op.hash) {
    throw new Error(`${op.dest} changed after the plan was made; plan again`);
  }

  const made = [];
  if (op.kind === 'write') for (let d = path.dirname(abs); d !== cfg && !fs.existsSync(d); d = path.dirname(d)) made.unshift(relInside(cfg, d));
  const backupAbs = exists ? (fs.statSync(abs).isDirectory() ? backupDir(runDir, abs, cfg) : backupFile(runDir, abs, cfg)) : null;
  const backupRel = backupAbs ? relInside(cfg, backupAbs) : null;
  journal(runDir, { ev: 'file', action: op.kind, dest: op.dest, existed: exists, backup: backupRel, hashBefore: curHash, hashAfter: op.hash });
  if (op.kind === 'write') {
    if (op.replace) {
      assertAllowed(abs);
      fs.rmSync(abs, { recursive: true, force: true });
    }
    writeFileAtomic(abs, op.bytes, { exec: op.exec });
    if (hashFile(abs) !== op.hash) throw new Error(`${op.dest}: written file does not match the expected hash`);
    if (made.length) state.dirs = [...new Set([...(state.dirs || []), ...made])];
  }
  state.files[op.dest] = {
    hash: op.hash,
    commit,
    part: op.part,
    mode: op.mode,
    existed_before: prev ? prev.existed_before : exists,
    backup: prev ? prev.backup : backupRel,
    held: false,
  };
  (op.kind === 'write' ? result.written : op.kind === 'adopt' ? result.adopted : result.tracked).push(op.dest);
  save(state, cfg);
}

export function applyPlan(plan, ctx) {
  const { state, commit } = ctx;
  const cfg = ctx.configDir ?? configDir();
  assertAllowed(cfg);
  if (plan.conflicts.length) throw new Error(`${plan.part}: unresolved local edits: ${plan.conflicts.map((c) => c.dest).join(', ')}`);
  const runDir = ctx.runDir;
  const runId = path.basename(runDir);
  const result = {
    part: plan.part, written: [], adopted: [], tracked: [], held: [], settings: { written: [], skipped: [] },
    mcp: plan.mcp, plugins: plan.plugins, user_steps: plan.user_steps, machine_steps: plan.machine_steps, warnings: plan.warnings,
  };
  for (const op of plan.ops) applyFileOp(op, ctx, runDir, result);

  if (plan.settings.length) {
    const merge = ctx.merge ?? defaultMerge;
    if (!merge) throw new Error('settings-merge.mjs is not available');
    const sp = path.join(cfg, 'settings.json');
    assertAllowed(sp);
    const accept = new Set(ctx.acceptSettings || []);
    for (const f of plan.settings) {
      const ops = markOwned(state, merge.planMerge(readJson(sp, {}), f.fragment));
      if (!ops.some((o) => o.op === 'add' || o.op === 'update' || (o.op === 'conflict' && accept.has(o.pointer)))) {
        result.settings.skipped.push(...ops.filter((o) => o.op === 'conflict').map((o) => o.pointer));
        continue;
      }
      const existed = fs.existsSync(sp);
      const backupAbs = existed ? backupFile(runDir, sp, cfg) : null;
      journal(runDir, { ev: 'settings-begin', part: plan.part, src: f.src, existed, backup: backupAbs ? relInside(cfg, backupAbs) : null, hashBefore: hashFile(sp) });
      const res = merge.applyOps(sp, ops.map((o) => (o.op === 'update' ? { ...o, op: 'conflict' } : o)), { accept: [...accept, ...ops.filter((o) => o.op === 'update').map((o) => o.pointer)] });
      for (const w of res.written) recordSetting(state, w, plan.part, runId);
      journal(runDir, { ev: 'settings-end', part: plan.part, hashAfter: hashFile(sp), written: res.written.map(settingKey) });
      result.settings.written.push(...res.written.map((w) => w.pointer));
      result.settings.skipped.push(...res.skipped);
      save(state, cfg);
    }
  }

  state.parts[plan.part] = { installed: true, at_commit: commit };
  save(state, cfg);
  return result;
}
