import fs from 'node:fs';
import path from 'node:path';
import { assertAllowed, hashFile, readJson, removeEmptyDirs } from './fsx.mjs';
import { ENTRY_POINT, GUEST, STATE_DIR, backupsDir } from './layout.mjs';
import { FULL, beforeAfter, snapshot } from './before-after.mjs';
import { git, headCommit, isAfter, listTags, showFileAt } from './repo.mjs';
import { entryStatus, renderEntry } from './entry.mjs';
import { mergedValues, revertEntry } from './install.mjs';
import { compactRestoreLine, isCompactRestore } from './compact.mjs';
import { decidedLevel, packsLine, packsWith, recordHeld } from './packs.mjs';
import { applyRollback, catalogAt, planRollback } from './rollback.mjs';
import { findCrashedRun, installedIds, save } from './state.mjs';
import { CORE, ENGINE, ask, baseX, crashGuard, enabledPlugins, execMcpRollback, execute, fill, finalize, has, installedEngineVersion, isEngineDest, list, loadCat, merge, newRes, ok, one, pairs, planPartItem, pointerList, resLines } from './cli.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function cloneOf(b) {
  const wanted = one(b.a, 'repo') ? path.resolve(one(b.a, 'repo')) : b.state.repo.path;
  if (!wanted) return { repo: null };
  try {
    git(['rev-parse', '--git-dir'], wanted);
    return { repo: wanted };
  } catch {
    return { repo: null, warning: `The clone at ${wanted} is not there or is not a git clone.` };
  }
}

const owned = (obj, ids) => Object.fromEntries(Object.entries(obj).filter(([, v]) => ids.has(v.part)));

function checkPartial(b, ids) {
  const { state } = b;
  if (!ids.size) throw new Error('--parts needs at least one part id');
  if (has(b.a, 'delete-backups')) throw new Error('--delete-backups cannot be used with --parts');
  for (const id of [CORE, ENGINE]) if (ids.has(id)) throw new Error(`${id} cannot be removed alone; use uninstall without --parts`);
  const missing = [...ids].filter((id) => !installedIds(state).includes(id));
  if (missing.length) throw new Error(`not installed: ${missing.join(', ')}`);
  if (!b.repo) throw new Error('the clone is needed to update the rule file (pass --repo <path to the clone>)');
  const { cat } = loadCat(b, state.parts[CORE]?.at_commit ?? state.repo.commit);
  const needsOf = (id) => {
    const e = cat.get(id);
    return [...(e?.parent ? [e.parent] : []), ...(e?.needs ?? []).filter((n) => n.startsWith('part:')).map((n) => n.slice(5))];
  };
  const all = new Set(ids);
  let more;
  do {
    more = installedIds(state).filter((id) => !all.has(id) && needsOf(id).some((n) => all.has(n)));
    for (const id of more) all.add(id);
  } while (more.length);
  const extra = [...all].filter((id) => !ids.has(id));
  if (!extra.length) return;
  const needed = [...ids].filter((id) => extra.some((x) => needsOf(x).includes(id)));
  const many = extra.length > 1;
  throw new Error(`${extra.join(', ')} ${many ? 'need' : 'needs'} ${needed.join(', ')}: remove ${many ? 'them' : 'it'} too (--parts ${[...all].join(',')}) or leave ${all.size > 2 ? 'all of them' : 'both'}`);
}

function dropParts(b, ids, decided) {
  const { state } = b;
  for (const k of ['files', 'settings', 'mcp', 'mcp_kept']) for (const [key, v] of Object.entries(state[k] ?? {})) if (ids.has(v.part)) delete state[k][key];
  for (const id of ids) delete state.parts[id];
  recordHeld(state, decided);
  state.steps = state.steps.filter((s) => !ids.has(s.part));
  save(state, b.cfg);
}

function entryTailOp(op, state, cfg) {
  const { dest } = op;
  const prev = state.files[dest];
  const expect = hashFile(path.join(cfg, ...dest.split('/')));
  if (op.kind === 'write') return { kind: 'put', dest, why: 'target-content', expect, hash: op.hash, bytes: op.bytes, exec: op.exec ?? false, next: { ...prev, hash: op.hash, held: false } };
  if (op.kind === 'hold') return { kind: 'track', dest, why: op.why, expect, next: { ...prev, held: true } };
  return { kind: 'track', dest, why: op.why, expect: op.hash, next: { ...prev, hash: op.hash, held: false } };
}

function planUninstall(b, only = null) {
  const { cfg } = b;
  const state = only ? { ...b.state, files: owned(b.state.files, only), settings: owned(b.state.settings, only), mcp: owned(b.state.mcp, only), parts: Object.fromEntries([...only].map((id) => [id, b.state.parts[id]])) } : b.state;
  const base = planRollback(state, null, { repo: null, configDir: cfg, home: b.home, merge, values: state.values });
  if (only) base.runs = [];
  const ops = base.ops.map((o) => {
    if (o.why !== 'restore-original') return o;
    const { bytesFrom, ...rest } = o;
    if (o.hash === state.files[o.dest].hash) return { ...rest, kind: o.expect === null ? 'untrack' : 'delete', why: 'same-as-part', hash: null };
    if (o.hash === o.expect) {
      delete rest.ask;
      return { ...rest, kind: 'untrack', why: 'already-restored', hash: null };
    }
    return o;
  });
  const plan = { ...base, ops: ops.filter((o) => !isEngineDest(o.dest)), asks: base.asks.filter((q) => ops.some((o) => o.dest === q.dest && o.ask)) };
  plan.settings = { mode: 'revert', entries: Object.entries(state.settings).map(([key, e]) => ({ key, entry: revertEntry(e), next: null })) };
  const tail = ops.filter((o) => isEngineDest(o.dest));
  return { plan, tail, all: [...plan.ops, ...tail], scope: state };
}

function settingsConflicts(cfg, entries) {
  if (!entries.length) return [];
  return merge.revertConflicts(readJson(path.join(cfg, 'settings.json'), {}), entries.map((e) => e.entry));
}

function installedEntries(b, warnings, only = null) {
  const ids = installedIds(b.state).filter((id) => !only || only.has(id));
  const out = new Map();
  if (!b.repo) {
    if (ids.length) warnings.push('The clone is not known or not there, so what the parts did outside the Claude folder (plugins, MCP servers, the undo text of steps) is not listed.');
    return out;
  }
  const cats = new Map();
  for (const id of ids) {
    const commit = b.state.parts[id].at_commit ?? b.state.repo.commit;
    if (!commit) continue;
    if (!cats.has(commit)) {
      try {
        cats.set(commit, catalogAt(b.repo, commit));
      } catch (e) {
        cats.set(commit, new Map());
        warnings.push(`version ${commit.slice(0, 8)} is not in the clone, so what its parts did outside the Claude folder is not listed: ${String(e.stderr || e.message).trim().split('\n')[0]}`);
      }
    }
    const e = cats.get(commit).get(id);
    if (e) out.set(id, e);
  }
  return out;
}

function outsideOf(b, entries) {
  const { state } = b;
  const enabled = enabledPlugins(b.cfg);
  const out = [];
  for (const e of entries.values()) {
    for (const p of e.plugins ?? []) {
      if (enabled.has(p.name)) out.push({ kind: 'plugin', part: e.id, text: `The Claude Code plugin "${p.name}" (marketplace ${p.marketplace}) came with this part.`, undo: `Uninstall the Claude Code plugin "${p.name}" (in Claude Code: /plugin).` });
    }
  }
  for (const s of state.steps) {
    const e = entries.get(s.part);
    const m = e?.machine_steps?.[s.index];
    if (m) {
      const values = mergedValues(e, state.values);
      out.push({ kind: 'machine', part: s.part, index: s.index, text: fill(m.ask, values), undo: fill(m.undo, values) });
    } else out.push({ kind: 'machine', part: s.part, index: s.index, text: `Step ${s.index} of ${s.part} was run on this PC.`, undo: null });
  }
  for (const e of entries.values()) {
    for (const m of e.mcp ?? []) {
      if (state.mcp[m.name]) continue;
      const got = b.run('claude', ['mcp', 'get', m.name], { timeout: 60000 });
      if (!got.error && (got.status !== 0 || /No MCP server found/i.test(`${got.stdout}${got.stderr}`))) continue;
      out.push({ kind: 'mcp', part: e.id, text: `The MCP server ${m.name} exists on this PC but claude-manners did not add it.`, undo: `claude mcp remove ${m.name} -s user` });
    }
  }
  return out;
}

function prune(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) prune(path.join(dir, e.name));
  if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
}

function cleanup(cfg, deleteBackups, dirs) {
  const guest = path.join(cfg, GUEST);
  const stateDir = path.join(cfg, ...STATE_DIR.split('/'));
  assertAllowed(guest);
  assertAllowed(stateDir);
  fs.rmSync(stateDir, { recursive: true, force: true });
  if (deleteBackups) {
    assertAllowed(backupsDir(cfg));
    fs.rmSync(backupsDir(cfg), { recursive: true, force: true });
  }
  if (fs.existsSync(guest)) prune(guest);
  removeEmptyDirs(cfg, dirs);
}

const ACTION = { put: 'put back the file you had before', delete: 'remove', untrack: 'forget (already gone)' };

export function cmdUninstall(b) {
  const { a, cfg, state } = b;
  crashGuard(b);
  const snap = snapshot(b.state);
  const sp = path.join(cfg, 'settings.json');
  try {
    if (!isObj(readJson(sp, {}))) throw new Error(`${sp} is not a JSON object`);
  } catch (e) {
    throw new Error(`${e.message}. Nothing was changed; fix settings.json first.`);
  }
  const warnings = [];
  const found = cloneOf(b);
  b.repo = found.repo;
  if (found.warning) warnings.push(found.warning);
  const dry = has(a, 'plan');
  const delBackups = has(a, 'delete-backups');
  const only = has(a, 'parts') ? new Set(list(a, 'parts')) : null;
  if (only) checkPartial(b, only);
  const partIds = only ? [...only] : installedIds(state);
  if (!partIds.length && !Object.keys(state.files).length && !Object.keys(state.settings).length && !Object.keys(state.mcp).length) {
    return ok({ command: 'uninstall', mode: dry ? 'plan' : 'applied', nothing_installed: true, warnings }, ['Nothing is installed: no part, file, setting or MCP server is recorded.']);
  }

  const { plan, tail, all, scope } = planUninstall(b, only);
  const entries = installedEntries(b, warnings, only);
  const parts = partIds.map((id) => ({ id, title: entries.get(id)?.title ?? id }));
  const outside = outsideOf(b, entries);
  if (!b.repo && state.steps.length) warnings.push('Recorded steps are listed from state only: their undo text needs the clone.');
  const rest = only ? restOf({ ...b, state: { ...state, parts: Object.fromEntries(installedIds(state).filter((id) => !only.has(id)).map((id) => [id, state.parts[id]])) } }, baseX(b)) : null;
  const partial = only ? { partial: true, removed_parts: partIds } : {};
  const seed = Object.entries(scope.files).filter(([d, f]) => f.mode === 'seed' && fs.existsSync(path.join(cfg, ...d.split('/')))).map(([d]) => d);
  const conflicts = settingsConflicts(cfg, plan.settings.entries);
  const accepted = new Set(pointerList(a, 'accept-settings'));
  const x = baseX(b);
  const answers = { ...Object.fromEntries(pointerList(a, 'keep').map((d) => [d, 'keep'])), ...pairs(list(a, 'answers'), '--answers') };
  const verdict = (p) => (accepted.has(p) || answers[p] === 'revert' ? 'revert' : answers[p] === 'keep' ? 'keep' : null);

  const questions = [
    ...plan.asks.filter((q) => !['keep', 'revert'].includes(answers[q.dest])).map((q) => ({
      kind: 'local-edit-remove', dest: q.dest, options: ['keep', 'revert'], flag: '--answers <dest>=keep|revert',
      text: `You changed ${q.dest}. Keep your file (it stays, sync stops managing it) or ${q.action === 'restore-original' ? 'put back the file you had before claude-manners' : 'remove it'} (yours is backed up)?`,
    })),
    ...conflicts.filter((c) => !verdict(c.pointer)).map((c) => ({
      kind: 'settings-conflict', pointer: c.pointer, current: c.actual, wanted: c.expected, options: ['keep', 'revert'], flag: '--accept-settings <pointer> | --keep <pointer>',
      text: `You changed the setting ${c.pointer} after claude-manners set it. Leave it as it is, or put back what it was before claude-manners?`,
    })),
    ...(rest ? rest.questions.filter((q) => !x.keep.includes(q.dest) && !x.overwrite.includes(q.dest)) : []),
  ];
  if (rest && (rest.plan.ops.some((o) => o.kind === 'hold') || rest.plan.held.length)) warnings.push(`${ENTRY_POINT} stays as you edited it, so it still lists ${partIds.join(', ')}.`);

  const stays = (kept) => ({ clone: state.repo.path ?? null, backups: delBackups ? null : backupsDir(cfg), files: [...seed, ...kept] });
  const files = [...all.map((o) => ({ dest: o.dest, action: o.kind, why: o.why, ask: !!o.ask })), ...(rest ? rest.files.map((f) => ({ dest: f.dest, action: f.action, why: f.why, ask: false })) : [])];
  const lines = [
    only ? `Remove ${partIds.join(', ')} (the rest of claude-manners stays).` : `Remove everything claude-manners installed (${parts.length} part(s): ${parts.map((p) => p.id).join(', ')}).`,
    ...files.map((f) => `- ${f.dest}${f.dest === ENTRY_POINT ? ' (the claude-manners rule file)' : ''}: ${ACTION[f.action] ?? (f.action === 'hold' ? 'stays as you edited it' : 'written again without the removed part(s)')}${f.ask ? ' (you edited it: keep or revert?)' : ''}`),
    ...plan.settings.entries.map((e) => (isCompactRestore(e.entry) && !conflicts.some((c) => c.pointer === e.entry.pointer) ? `- ${compactRestoreLine(e.entry)}` : `- setting ${e.entry.pointer.replace(/^(\/permissions\/.+)\/-$/, '$1')}: ${conflicts.some((c) => c.pointer === e.entry.pointer) ? 'changed by you, ask first' : e.entry.match?.item !== undefined ? `remove ${JSON.stringify(e.entry.match.item)}` : 'revert'}`)),
    ...plan.mcp.map((m) => `- MCP server ${m.name}: ${m.action}`),
    ...plan.problems.map((p) => `! ${p.dest}: ${p.reason}`),
    ...outside.map((o) => `Outside the Claude folder, not removed (offered one by one afterwards): [${o.part}] ${o.text}${o.undo ? ` To undo: ${o.undo}` : ''}`),
    `Stays: the clone ${state.repo.path ?? '(unknown)'}${delBackups ? '' : `, the backups ${backupsDir(cfg)}`}${seed.length ? `, kept files ${seed.join(', ')}` : ''}.`,
    ...(delBackups ? ['The backups folder is deleted too (--delete-backups).'] : []),
    ...warnings.map((w) => `Warning: ${w}`),
  ];
  const settings = plan.settings.entries.map((e) => ({ pointer: e.entry.pointer, action: conflicts.some((c) => c.pointer === e.entry.pointer) ? 'conflict' : 'revert', value: e.entry.value, prev: e.entry.prev }));
  if (dry) return ok({ command: 'uninstall', mode: 'plan', ...partial, parts, files, settings, mcp: plan.mcp, problems: plan.problems, outside, stays: stays([]), delete_backups: delBackups, questions, warnings }, lines);
  if (questions.length) return ask(questions, lines);

  const reverts = [];
  for (const e of plan.settings.entries) {
    const c = conflicts.find((x) => x.pointer === e.entry.pointer);
    if (!c) reverts.push(e);
    else if (verdict(c.pointer) === 'revert' && !(isObj(c.actual) && c.actual.$absent === true)) reverts.push({ ...e, entry: { ...e.entry, value: c.actual } });
  }
  plan.settings.entries = reverts;
  const entryOps = rest ? rest.plan.ops.map((o) => entryTailOp(o, state, cfg)) : [];
  const decided = only ? packsWith(only).filter((key) => decidedLevel(state, key) !== null) : [];
  const res = applyRollback(plan, { repo: null, configDir: cfg, state, home: b.home, merge }, answers, { tailOps: [...tail, ...entryOps], partial: !!only, ...(only && { kind: 'remove' }) });
  const out = newRes({ id: res.run });
  Object.assign(out, { removed: res.removed, restored: res.restored, kept: res.kept, settings_reverted: res.settings.reverted, settings_conflicts: res.settings.conflicts.map((c) => c.pointer).concat(conflicts.filter((c) => verdict(c.pointer) === 'keep').map((c) => c.pointer)) });
  execMcpRollback(b, plan, out);
  for (const p of res.problems) out.warnings.push(`${p.dest} could not be put back: ${p.reason === 'backup-missing' ? 'its backup is missing' : p.reason}. The file stays as it is now.`);
  if (only) {
    state.repo = { ...state.repo, path: b.repo };
    dropParts(b, only, decided);
  } else cleanup(cfg, delBackups, state.dirs ?? []);
  const left = stays(out.kept);
  let cat = new Map();
  try { if (only && b.repo) cat = loadCat(b, headCommit(b.repo)).cat; } catch {}
  const before_after = only ? beforeAfter(b, snap, cat) : FULL;
  return ok({ command: 'uninstall', mode: 'applied', ...partial, run: res.run, parts, removed: out.removed, restored: out.restored, kept: out.kept, settings_reverted: out.settings_reverted, settings_conflicts: out.settings_conflicts, mcp: out.mcp, outside, stays: left, warnings: [...warnings, ...out.warnings], before_after, ...(only && { packs_line: packsLine(state, cat) }) },
    [only ? `Removed ${partIds.join(', ')} (the rest of claude-manners stays).` : 'Removed everything claude-manners installed.', ...resLines(out),
      ...outside.map((o) => `Outside the Claude folder, not removed (offered one by one afterwards): [${o.part}] ${o.text}${o.undo ? ` To undo: ${o.undo}` : ''}`),
      `Stays: the clone ${left.clone ?? '(unknown)'}${left.backups ? `, the backups ${left.backups}` : ''}${left.files.length ? `, kept files ${left.files.join(', ')}` : ''}.`, ...(before_after ? before_after.split('\n') : [])]);
}

function updateInfo(b) {
  const out = { installed_tag: b.state.repo.tag, latest_tag: null, available: false };
  if (!b.repo) return out;
  try {
    const latest = listTags(b.repo)[0];
    if (!latest) return out;
    out.latest_tag = latest.tag;
    const at = b.state.repo.commit;
    out.available = !!at && latest.sha !== at && isAfter(b.repo, latest.sha, at);
  } catch { /* clone unreadable: no latest tag */ }
  return out;
}

export function entryItem(b, x, never = b.state.never_ask) {
  const { state } = b;
  const head = state.parts[CORE]?.at_commit ?? state.repo.commit;
  if (state.parts[CORE]?.installed !== true || !head) throw new Error('claude-manners core is not installed, so there is no rule file to put back');
  if (!b.repo) throw new Error('the clone is not there: it is needed to put the rule file back (pass --repo <path to the clone>)');
  const { cat } = loadCat(b, head);
  const core = cat.get(CORE);
  if (!core) throw new Error(`core is not in the catalog at ${head.slice(0, 8)}`);
  const chosen = new Set(installedIds(state).filter((id) => cat.has(id)));
  const values = Object.assign({}, ...[...chosen].map((id) => mergedValues(cat.get(id), x.values)));
  const readText = (e) => { try { return showFileAt(b.repo, head, e.always_on).toString('utf8'); } catch { return null; } };
  const bytes = Buffer.from(renderEntry({ cat, chosen, values, readText, never }), 'utf8');
  const item = planPartItem(b, head, core, x, undefined, { chosen, synthetic: [{ dest: ENTRY_POINT, bytes }] });
  const plan = { ...item.plan, ops: item.plan.ops.filter((o) => o.dest === ENTRY_POINT), conflicts: item.plan.conflicts.filter((c) => c.dest === ENTRY_POINT), settings: [], settingsConflicts: [], mcp: [], plugins: [], user_steps: [], machine_steps: [] };
  return { head, cat, item: { ...item, plan, entry: { ...core, user_steps: [], machine_steps: [] }, questions: item.questions.filter((q) => q.dest === ENTRY_POINT), files: item.files.filter((f) => f.dest === ENTRY_POINT) } };
}

function conditionItems(b, x, head) {
  const { state } = b;
  const cats = new Map([[head, loadCat(b, head).cat]]);
  const chosen = new Set(installedIds(state).filter((id) => cats.get(head).has(id)));
  const out = [];
  for (const id of chosen) {
    if (id === ENGINE) continue;
    const commit = state.parts[id].at_commit ?? head;
    if (!cats.has(commit)) cats.set(commit, loadCat(b, commit).cat);
    const entry = cats.get(commit).get(id);
    if (!entry) continue;
    const item = planPartItem(b, commit, entry, x, undefined, { chosen });
    const changed = new Set([
      ...item.plan.ops.filter((o) => o.kind === 'write' && o.why !== 'restore-missing' && state.files[o.dest] && o.hash !== state.files[o.dest].hash).map((o) => o.dest),
      ...item.plan.conflicts.filter((c) => c.incoming !== c.installed).map((c) => c.dest),
    ]);
    const mine = (o) => changed.has(o.dest);
    out.push({ plan: { ops: item.plan.ops.filter(mine), held: item.plan.held.filter((d) => changed.has(d)) }, questions: item.questions.filter(mine), files: item.files.filter(mine) });
  }
  return out;
}

function restOf(b, x) {
  const { head, item } = entryItem(b, x);
  const items = [{ plan: item.plan, questions: item.questions, files: item.files }, ...conditionItems(b, x, head)];
  return { plan: { ops: items.flatMap((i) => i.plan.ops), held: items.flatMap((i) => i.plan.held) }, questions: items.flatMap((i) => i.questions), files: items.flatMap((i) => i.files) };
}

function restoreEntry(b, data) {
  const x = baseX(b);
  const { head, item } = entryItem(b, x);
  const lines = [`Put back ${ENTRY_POINT}.`];
  const files = item.files;
  if (has(b.a, 'plan')) return ok({ ...data, mode: 'plan', entry_action: 'restore', files }, lines);
  const open = item.questions.filter((q) => !x.keep.includes(q.dest) && !x.overwrite.includes(q.dest));
  if (open.length) return ask(open, lines);
  if (!item.plan.ops.length) return ok({ ...data, mode: 'applied', entry_action: 'restore', files: [] }, [`${ENTRY_POINT} is already in place.`]);
  crashGuard(b);
  const { run, res } = execute(b, head, [item], x, {});
  finalize(b, head, run, { setCommit: false });
  return ok({ ...data, mode: 'applied', entry_action: 'restore', entry: entryStatus(b.cfg, b.state), run: run.id, result: res }, [`${ENTRY_POINT} is back.`, ...resLines(res)]);
}

export function cmdStatus(b) {
  const { a, cfg, state } = b;
  const found = cloneOf(b);
  b.repo = found.repo;
  const mode = one(a, 'entry');
  if (mode && !['restore', 'remove'].includes(mode)) throw new Error('--entry must be restore or remove');
  if (mode === 'remove') return cmdUninstall(b);
  const entry = entryStatus(cfg, state);
  const crashed = findCrashedRun(state);
  const held = Object.entries(state.files).filter(([, f]) => f.held).map(([d]) => d);
  const problems = [];
  if (entry.state === 'not-a-file') problems.push({ kind: 'entry-not-a-file', text: `${ENTRY_POINT} is a folder or a link, not a file. Run status --entry restore to put a real file back.` });
  if (found.warning) problems.push({ kind: 'clone-missing', text: found.warning });
  const data = {
    command: 'status', installed: installedIds(state), repo: { path: state.repo.path ?? null, commit: state.repo.commit ?? null, tag: state.repo.tag ?? null }, tag: state.repo.tag, engine: state.engine && { ...state.engine, version: installedEngineVersion(b.cfg, state.engine.version) }, entry,
    crashed_run: crashed ? { run: crashed.id, kind: crashed.kind, at: crashed.at } : null, held, update: updateInfo(b), problems,
  };
  if (mode === 'restore') return restoreEntry(b, data);
  const lines = [
    data.installed.length ? `Installed: ${data.installed.length} part(s): ${data.installed.join(', ')}` : 'Nothing is installed.',
    `Version: ${state.repo.tag ?? state.repo.commit ?? 'none applied yet'}`,
    state.repo.path ? `Clone: ${state.repo.path}` : 'No clone known.',
    `Rule file ${ENTRY_POINT}: ${entry.state}`,
    `Held files (your edits kept): ${held.length}${held.length ? ` (${held.join(', ')})` : ''}`,
    ...(data.update.available ? [`A newer version is in the clone: ${data.update.latest_tag} (you have ${data.update.installed_tag ?? 'an untagged version'}).`] : []),
    ...(crashed ? [`A previous run did not finish: ${crashed.id}. Finish it (run the command again with --crash finish) or undo it (rollback --crashed).`] : []),
    ...problems.map((p) => `Problem: ${p.text}`),
  ];
  if (entry.state === 'missing') {
    return ask([{ kind: 'entry-missing', options: ['restore', 'remove'], flag: '--entry restore|remove', text: 'The claude-manners rule file is gone. Put it back, or remove the rest of claude-manners too?' }], lines);
  }
  return ok(data, lines);
}
