import fs from 'node:fs';
import path from 'node:path';
import { readJson } from './fsx.mjs';
import { beforeAfter, snapshot } from './before-after.mjs';
import { headCommit, listTags, resolveVersion, showFileAt } from './repo.mjs';
import { check, runVerify } from './conditions.mjs';
import { absOf, mergedValues, retarget } from './install.mjs';
import { applyRollback, catalogAt, planRollback, planUndo } from './rollback.mjs';
import { coerceValue } from './values.mjs';
import { findCrashedRun, save } from './state.mjs';
import { ENGINE, ENGINE_DEST, ENGINE_SKILL, TEST, ask, baseX, condCtx, crashGuard, execMcpRollback, execute, fill, finalize, has, iso, list, loadCat, merge, newRes, ok, one, pairs, planPartItem, resLines, summarizePlan, tagAt, uniq } from './cli.mjs';

export function cmdBootstrap(b) {
  crashGuard(b);
  if (!one(b.a, 'repo')) throw new Error('bootstrap needs --repo <path to the clone>');
  const head = headCommit(b.repo);
  const { cat } = loadCat(b, head);
  const entry = cat.get(ENGINE);
  if (!entry) throw new Error(`this clone has no ${ENGINE} part`);
  const cctx = condCtx(b);
  const unmet = entry.needs.filter((n) => check(n, cctx) === false);
  if (unmet.length) throw new Error(`cannot set up: this PC lacks ${unmet.join(', ')}`);
  const x = baseX(b);
  const item = planPartItem(b, head, entry, x);
  const open = item.questions.filter((q) => !x.keep.includes(q.dest) && !x.overwrite.includes(q.dest));
  if (open.length) return ask(open);
  const { run, res } = execute(b, head, [item], x, {});
  finalize(b, head, run, { setCommit: false });
  const sync = path.join(b.cfg, ENGINE_DEST, 'sync.mjs');
  return ok({ command: 'bootstrap', repo: b.repo, head, engine: sync, skill: path.join(b.cfg, ENGINE_SKILL, 'SKILL.md'), run: run.id, result: res },
    ['Sync engine and skill installed. Nothing else was changed.', `Engine: ${sync}`, 'Next: start the claude-manners-sync skill for the first-run menu.', ...resLines(res)]);
}

export function cmdRollback(b) {
  const a = b.a;
  const snap = snapshot(b.state);
  const rctx = { repo: b.repo, configDir: b.cfg, state: b.state, home: b.home, merge };
  let plan;
  if (has(a, 'to')) {
    let sha;
    try { sha = resolveVersion(b.repo, one(a, 'to')); } catch { throw new Error(`unknown version: ${one(a, 'to')}`); }
    plan = planRollback(b.state, sha, rctx);
  } else if (has(a, 'crashed')) {
    const c = findCrashedRun(b.state);
    if (!c) throw new Error('no crashed run found');
    const active = b.state.runs.filter((r) => r.status !== 'rolled-back');
    plan = planUndo(b.state, rctx, { runs: active.length - active.indexOf(c) });
  } else if (has(a, 'runs')) plan = planUndo(b.state, rctx, { runs: Number(one(a, 'runs')) });
  else if (has(a, 'last') || has(a, 'redo')) {
    const active = b.state.runs.filter((r) => r.status !== 'rolled-back');
    const i = has(a, 'redo') ? active.length - 1 : active.findLastIndex((r) => r.kind !== 'rollback');
    if (has(a, 'redo') && active[i]?.kind !== 'rollback') throw new Error('nothing to redo: the last run is not a rollback');
    if (i < 0) throw new Error('no run to roll back');
    plan = planUndo(b.state, rctx, { runs: active.length - i });
  } else throw new Error('rollback needs --last, --redo, --runs N, --to <tag|sha> or --crashed');

  const sum = summarizePlan(plan, b);
  const lines = [
    plan.kind === 'undo' ? `Undo ${plan.runs.length} run(s): ${plan.runs.join(', ') || 'none'}` : `Go back to ${sum.target_tag ?? plan.target ?? 'before the first sync'}`,
    ...sum.files.map((f) => `- ${f.dest}: ${f.action}${f.ask ? ' (you edited it: keep or revert?)' : ''}`),
    ...sum.settings.pointers.map((p) => `- setting ${p.replace(/^(\/permissions\/.+)\/-$/, '$1')}: revert`),
    ...plan.mcp.map((m) => `- MCP server ${m.name}: ${m.action}`),
    ...plan.problems.map((p) => `! ${p.dest}: ${p.reason}`),
  ];
  if (!lines.length) lines.push('Nothing to change.');
  if (has(a, 'plan')) return ok({ command: 'rollback', mode: 'plan', plan: sum }, lines);

  const answers = pairs(list(a, 'answers'), '--answers');
  const open = plan.asks.filter((q) => !q.options.includes(answers[q.dest]));
  if (open.length) {
    return ask(open.map((q) => ({ kind: 'rollback-ask', dest: q.dest, reason: q.reason, options: q.options, flag: '--answers <dest>=<option>', text: `${q.dest}: ${q.reason === 'local-edit' ? 'you edited it' : 'it changed since the run'}. Choose ${q.options.join(' or ')}.` })), lines);
  }
  const res = applyRollback(plan, rctx, answers);
  const out = newRes({ id: res.run });
  Object.assign(out, { written: res.written, removed: res.removed, restored: res.restored, kept: res.kept, settings_reverted: res.settings.reverted, settings_conflicts: res.settings.conflicts.map((c) => c.pointer) });
  const cfgOf = (m) => {
    const snap = plan.snapshot?.repo?.commit;
    return snap ? catalogAt(b.repo, snap).get(m.part)?.mcp?.find((x) => x.name === m.name)?.config : null;
  };
  execMcpRollback(b, plan, out, cfgOf);
  for (const p of res.problems) out.warnings.push(`${p.dest}: ${p.reason}`);
  let cat = new Map();
  try { if (b.repo) cat = loadCat(b, headCommit(b.repo)).cat; } catch {}
  const before_after = beforeAfter(b, snap, cat);
  return ok({ command: 'rollback', mode: 'applied', run: res.run, result: out, plan: sum, tag: b.state.repo.tag, commit: b.state.repo.commit, before_after },
    ['Rolled back.', ...resLines(out), ...(before_after ? before_after.split('\n') : [])]);
}

export function cmdVersions(b) {
  const tags = listTags(b.repo).map((t) => ({ ...t, current: t.sha === b.state.repo.commit }));
  const runs = b.state.runs.map((r) => ({ id: r.id, kind: r.kind, at: r.at, status: r.status, from_tag: tagAt(b, r.from), to_tag: tagAt(b, r.to) }));
  return ok({ command: 'versions', current: { commit: b.state.repo.commit, tag: b.state.repo.tag }, tags, runs },
    [...tags.map((t) => `${t.current ? '*' : ' '} ${t.tag}  ${t.message}`), 'Your runs:', ...runs.map((r) => `  ${r.id} ${r.kind} ${r.status}${r.to_tag ? ` -> ${r.to_tag}` : ''}`)]);
}

export function cmdValues(b) {
  const head = headCommit(b.repo);
  const { cat } = loadCat(b, head);
  const defs = new Map();
  const raw = new Map();
  for (const e of cat.values()) for (const v of e.values) {
    if (!defs.has(v.key)) {
      defs.set(v.key, { key: v.key, ask: v.ask, type: v.type, default: v.default, parts: [], current: b.state.values[v.key] ?? null });
      raw.set(v.key, []);
    }
    defs.get(v.key).parts.push(e.id);
    raw.get(v.key).push(v);
  }
  if (b.a.pos[0] === 'set') {
    const kv = pairs(b.a.pos.slice(1), 'values set');
    if (!Object.keys(kv).length) throw new Error('values set needs key=value');
    const bad = Object.keys(kv).filter((k) => !defs.has(k));
    if (bad.length) throw new Error(`unknown value key(s): ${bad.join(', ')}`);
    const set = {};
    for (const [k, v] of Object.entries(kv)) {
      for (const def of raw.get(k)) set[k] = coerceValue(def, v);
    }
    Object.assign(b.state.values, set);
    save(b.state, b.cfg);
    const users = uniq(Object.keys(set).flatMap((k) => defs.get(k).parts)).filter((p) => b.state.parts[p]?.installed);
    return ok({ command: 'values', set, apply_with: users }, [`Stored: ${Object.keys(set).join(', ')}.`, users.length ? `Takes effect when these parts are next updated: ${users.join(', ')}` : 'No installed part uses them yet.']);
  }
  const all = [...defs.values()];
  return ok({ command: 'values', values: all }, all.map((v) => `${v.key} = ${v.current ?? `(default: ${v.default})`}  [${v.parts.join(', ')}]  ${v.ask}`));
}

export function cmdVerify(b) {
  const head = headCommit(b.repo);
  const { cat } = loadCat(b, head);
  const results = [];
  const notes = [];
  const hooks = readJson(path.join(b.cfg, 'settings.json'), {}).hooks ?? {};
  const registered = new Set(Object.values(hooks).flat().flatMap((g) => g?.hooks ?? []).map((h) => h?.command));
  for (const id of Object.keys(b.state.parts).filter((p) => b.state.parts[p].installed)) {
    const e = cat.get(id);
    const files = Object.keys(b.state.files).filter((d) => b.state.files[d].part === id && b.state.files[d].mode !== 'seed');
    if (files.length) {
      const missing = files.filter((d) => !fs.existsSync(absOf(b.cfg, d)));
      results.push({ part: id, cmd: 'installed files exist', pass: !missing.length, output: missing.length ? `missing: ${missing.join(', ')}` : '' });
    }
    for (const src of e?.settings ?? []) {
      const frag = retarget(JSON.parse(showFileAt(b.repo, head, src).toString('utf8')), b.cfg, b.home);
      for (const [event, groups] of Object.entries(frag.hooks ?? {})) {
        for (const h of groups.flatMap((g) => g.hooks ?? [])) {
          const command = fill(h.command, mergedValues(e, b.state.values));
          if (!registered.has(command)) notes.push(`[${id}] the ${event} hook is not in settings.json: ${command}. Add it with: update --parts ${id}. Ignore this if you removed it yourself.`);
        }
      }
    }
    for (const cmd of e?.verify ?? []) {
      if (TEST && /\bclaude\b/.test(cmd)) { results.push({ part: id, cmd, pass: true, skipped: true }); continue; }
      const r = runVerify(cmd, { cfg: b.cfg, repo: b.repo });
      const pass = !r.error && r.status === 0;
      results.push({ part: id, cmd, pass, status: r.status, error: r.error?.message ?? null, output: `${r.stdout || ''}${r.stderr || ''}`.trim().split('\n').slice(-5).join('\n') });
    }
  }
  const failed = results.filter((r) => !r.pass);
  return { code: failed.length ? 1 : 0, data: { ok: !failed.length, command: 'verify', results, notes }, lines: [`${results.length - failed.length}/${results.length} checks passed.`, ...notes.map((n) => `Note ${n}`), ...failed.map((r) => `FAIL [${r.part}] ${r.cmd}${r.error ? `: ${r.error}` : ''}${r.output ? `\n${r.output}` : ''}`)] };
}

export function cmdSteps(b) {
  const done = list(b.a, 'done');
  if (!done.length) throw new Error('steps needs --done part:index,part:index');
  const items = done.map((s) => {
    const m = /^([a-z0-9-]+):(\d+)$/.exec(s);
    if (!m) throw new Error(`--done: expected part:index, got "${s}"`);
    return { part: m[1], index: Number(m[2]) };
  });
  const recorded = [];
  for (const it of items) {
    if (b.state.steps.some((s) => s.part === it.part && s.index === it.index) || recorded.some((s) => s.part === it.part && s.index === it.index)) continue;
    recorded.push({ ...it, at: iso() });
  }
  b.state.steps.push(...recorded);
  if (recorded.length) save(b.state, b.cfg);
  return ok({ command: 'steps', recorded }, recorded.length ? [`Recorded: ${recorded.map((s) => `${s.part}:${s.index}`).join(', ')}.`] : ['Nothing new to record.']);
}
