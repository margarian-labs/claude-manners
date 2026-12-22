import fs from 'node:fs';
import path from 'node:path';
import { PACKS, PART_IDS, PART_QUESTIONS, pitchesAt } from './catalog.mjs';
import { beforeAfter, snapshot } from './before-after.mjs';
import { changesSummary, entriesBetween } from './changes.mjs';
import { check } from './conditions.mjs';
import { cardBlock, cardList, previewCard, tokenText, unifiedDiff } from './display.mjs';
import { AUTO_TOKENS, COMPACT, applyCompactChoice, compactForPlan, isLarge, legacyWindow, sizeText } from './compact.mjs';
import { renderEntry } from './entry.mjs';
import { findCollisions, revertEntry } from './install.mjs';
import { ENTRY_POINT, GUEST } from './layout.mjs';
import { PACK_KEYS, flagParts, heldLevel, hiddenParts, livePacks, num, packFlags, packOf, packQuestion, packsLine, packsWith, recordPacks, recordPicked, tokensOf } from './packs.mjs';
import { headCommit, showFileAt } from './repo.mjs';
import { catalogAt } from './rollback.mjs';
import { installedIds, runDirOf, save } from './state.mjs';
import { mergedValues } from './values.mjs';
import { CORE, ENGINE, ask, baseX, condCtx, crashGuard, engineItem, execute, fetchHead, finalize, has, list, loadCat, ok, one, order, pairs, planPartItem, resLines, revertSettings, riskQuestion, stepsOf, tagAt, uniq, updateEngine, withEntries } from './cli.mjs';

const CHOICES = ['recommended', 'packs', 'pick', 'core-only'];
const OLD_CHOICES = { 'core-recommended': 'recommended' };
const ALWAYS = [CORE, ENGINE, COMPACT];
const CORE_ONLY = ['update-check'];
const UNDO_LINE = 'To remove everything: say "remove claude-manners". Anything it replaced is restored from backup.';
const TRY_LINE = 'Try it first: ask Claude to explain a change before it is made (-d), to plan before editing (-p), or to ask you questions first (-q).';
const TRY_LINE_ORCH = 'Try it first: ask Claude to explain a change before it is made (-d), to plan before editing (-p), or to orchestrate a big task (-o).';

const isIn = (b, id) => b.state.parts[id]?.installed === true;
const ASK_ALONE = ['bypass-mode', 'skill-real-design', 'skill-design-md'];
const flagsOf = (a) => packFlags((key) => one(a, key));
const pitchOf = (cat, pitches, id) => {
  const given = pitches[id];
  return (typeof given === 'string' && given.trim()) || cat.get(id).card?.what || cat.get(id).title;
};
const needText = (needs) => needs.map((n) => n.replace(/^(cmd|part):/, '')).join(', ');
const packCtx = (b, cat, pitches, unmet) => ({
  state: b.state,
  cat,
  pitchOf: (id) => pitchOf(cat, pitches, id),
  blockedBy: (ids) => {
    const out = new Map(collide(b, cat, new Map(ids.map((id) => [id]))).map((s) => [s.part, s.reason === 'needs-skipped-part' ? `needs ${cat.get(s.dest).title}` : `you already have your own ${s.dest}`]));
    for (const id of ids) if (unmet(id).length) out.set(id, `needs ${needText(unmet(id))}`);
    return out;
  },
});
const packQuestions = (ctx, mode, skip = []) => PACK_KEYS.filter((key) => !skip.includes(key)).map((key) => packQuestion(ctx, key, mode)).filter(Boolean);
const inLivePack = (cat) => {
  const live = new Set(livePacks(cat));
  return (id) => live.has(packOf(id));
};
const LEVEL_NAMES = { none: 'single parts', minimum: 'Minimum', full: 'Full' };
function costLine(cat, ids, lead = 'Cost: about') {
  const plugins = ids.filter((id) => cat.get(id).plugins.length && tokensOf(cat, [id]));
  const sum = tokensOf(cat, ids.filter((id) => !plugins.includes(id)));
  const open = ids.filter((id) => cat.get(id).card.cost.tokens_always_on?.value == null).length;
  const known = sum ? `${lead} ${num(sum)} tokens in every session (estimated).` : open < ids.length ? 'Cost: nothing in every session.' : 'Cost:';
  return `${known}${open ? ` Not measured for ${plural(open, 'part')}.` : ''}${plugins.map((id) => ` Plus about ${num(tokensOf(cat, [id]))} if you say yes to ${cat.get(id).title}.`).join('')}`;
}
const missingLine = (cat, rows) => (rows.length ? [`Not available on this PC: ${rows.map((u) => `${cat.get(u.id).title} (needs ${needText(u.unmet)})`).join(', ')}`] : []);
function extrasLine(b, cat, unmet) {
  const packed = inLivePack(cat);
  const n = [...cat.values()].filter((e) => e.level !== 'core' && !isIn(b, e.id) && (e.parent === null || isIn(b, e.parent)) && !packed(e.id) && !b.state.never_ask.includes(e.id) && !unmet(e.id).length).length;
  return n ? `${n} more ${n === 1 ? 'part is' : 'parts are'} not installed. Say "sync my setup, show extras" to see ${n === 1 ? 'it' : 'them'}.` : null;
}
const askSeparately = (qs, e) => ASK_ALONE.includes(e.id) || e.condition != null || [...qs.values()].some((q) => q.kind === 'one-of' && (PART_QUESTIONS[q.id] ?? []).includes(e.id));
const dotted = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
const offerLine = (e, pitches, recommended) => {
  const given = pitches[e.id];
  const pitch = typeof given === 'string' && given.trim() ? given : e.card.what;
  const tokens = tokenText(e.card.cost.tokens_always_on, 'session cost', 'in every session');
  return `- ${e.title}: ${dotted(pitch.replace(/\s+/g, ' ').trim())}${recommended ? ' Recommended.' : ''} ${tokens[0].toUpperCase()}${tokens.slice(1)}.`;
};
const recommendedFirst = (rows) => [...rows.filter((r) => r.recommended), ...rows.filter((r) => !r.recommended)];
const recommendedIds = (cat) => [...cat.values()].filter((e) => e.level === 'recommended').map((e) => e.id);
const recommendedAtInstall = (b) => {
  try {
    return [...catalogAt(b.repo, b.state.repo.commit).values()].filter((e) => e.level === 'recommended').map((e) => e.id);
  } catch {
    return [];
  }
};
const compactModeOf = (a) => {
  const mode = one(a, 'compact');
  if (mode !== undefined && mode !== 'auto' && mode !== 'keep') throw new Error('--compact needs auto or keep');
  return mode;
};
const compactQuestion = (c) => ({ kind: 'compact', flag: '--compact', options: ['auto', 'keep'], large: c.large, reported: c.reported, text: `Compaction window: a saved setting compacts later than ${sizeText(AUTO_TOKENS)} tokens (${c.large.map((w) => `${w.pointer} = ${w.value}`).join(', ')}). Answer with --compact auto or --compact keep.` });
const reqs = (e) => [...(e.parent ? [e.parent] : []), ...e.needs.filter((n) => n.startsWith('part:')).map((n) => n.slice(5))];
const sorted = (ids) => [...PART_IDS].filter((id) => ids.has(id));
const readAt = (b, head, file) => {
  try {
    return showFileAt(b.repo, head, file).toString('utf8');
  } catch {
    return null;
  }
};

function wanted(choice, cat, parts, flags = {}) {
  const w = new Map();
  if (choice === 'core-only') {
    for (const id of CORE_ONLY) if (cat.has(id)) w.set(id, 'default');
  } else if (choice === 'recommended' || choice === 'packs') {
    const packed = inLivePack(cat);
    for (const e of cat.values()) {
      if (e.level === 'core') continue;
      if (packed(e.id) && (choice === 'packs' || flags[packOf(e.id)] !== undefined)) continue;
      if (e.level === 'recommended') w.set(e.id, 'recommended');
      else if (e.default_ticked) w.set(e.id, 'default');
    }
  }
  for (const id of parts) w.set(id, 'picked');
  return w;
}

function resolve(b, cat, base, want, without = new Set()) {
  const cctx = condCtx(b);
  const memo = new Map();
  const warnings = [];
  const unmet = (id, stack = []) => {
    if (memo.has(id)) return memo.get(id);
    const e = cat.get(id);
    const out = [];
    if (!e || stack.includes(id)) return out;
    for (const n of e.needs) {
      if (n.startsWith('part:')) continue;
      const r = check(n, cctx);
      if (r === false) out.push(n);
      else if (r === 'unknown') warnings.push(`${id}: could not check ${n}`);
    }
    for (const r of reqs(e)) {
      if (isIn(b, r)) continue;
      if (without.has(r)) out.push(`part:${r} (left out)`);
      else if (!cat.has(r) || unmet(r, [...stack, id]).length) out.push(`part:${r}`);
    }
    memo.set(id, out);
    return out;
  };
  const ids = new Map(base.filter(([id]) => cat.has(id)));
  const unavailable = [];
  for (const [id, why] of want) {
    if (ids.has(id) || without.has(id)) continue;
    const u = unmet(id);
    if (u.length) unavailable.push({ id, unmet: u });
    else ids.set(id, why);
  }
  const added = new Map();
  for (const id of ids.keys()) {
    for (const r of reqs(cat.get(id))) {
      if (ids.has(r) || isIn(b, r)) continue;
      ids.set(r, `needed by ${id}`);
      added.set(r, [...(added.get(r) ?? []), id]);
    }
  }
  return { ids, added: [...added].map(([id, needed_by]) => ({ id, needed_by })), unavailable, unmet, warnings };
}

function collide(b, cat, ids, gone = new Set()) {
  const skipped = [];
  for (let more = true; more;) {
    more = false;
    for (const id of ids.keys()) {
      if (ALWAYS.includes(id) || isIn(b, id)) continue;
      const e = cat.get(id);
      const hit = findCollisions(e, b.cfg, b.state)[0];
      const dep = reqs(e).find((r) => gone.has(r));
      if (!hit && !dep) continue;
      skipped.push(hit ? { part: id, reason: hit.reason, dest: hit.dest } : { part: id, reason: 'needs-skipped-part', dest: dep });
      gone.add(id);
      ids.delete(id);
      more = true;
    }
  }
  return skipped;
}

const kept = (b, cat) => ALWAYS.filter((id) => cat.has(id)).flatMap((id) => findCollisions(cat.get(id), b.cfg, b.state).map((hit) => ({ part: id, reason: hit.reason, dest: hit.dest, kept: true })));

function oneOfGuard(questions, chosen) {
  for (const q of questions.values()) {
    if (q.kind !== 'one-of') continue;
    const ids = (PART_QUESTIONS[q.id] ?? []).filter((id) => chosen.has(id));
    if (ids.length >= 2) throw new Error(`these parts exclude each other: ${ids.join(', ')} (question "${q.title}"). Remove one first: sync.mjs uninstall --parts <id>`);
  }
}

const detected = (home, dirs) => {
  const found = dirs.filter((d) => {
    try {
      return fs.statSync(path.join(home, ...d.split('/'))).isDirectory();
    } catch {
      return false;
    }
  });
  return found.length ? found.slice(0, 4) : ['Desktop/Projects'];
};

function valueQuestions(entries, x, home) {
  const out = [];
  const seen = new Set();
  for (const e of entries) {
    for (const d of e.values) {
      if (d.silent || d.key in x.values || seen.has(d.key) || !(d.default === undefined || d.default === null || d.default === '' || (Array.isArray(d.default) && !d.default.length))) continue;
      seen.add(d.key);
      out.push({ kind: 'value', part: e.id, key: d.key, ask: d.ask, type: d.type, ...(d.options && { options: d.options }), ...(d.detect_dirs && { options: detected(home, d.detect_dirs) }), text: `${e.title}: ${d.ask} (pass it with --values ${d.key}=<answer>)` });
    }
  }
  return out;
}

function undrop(it) {
  if (!it.drop) return it;
  const own = (o) => o.dest === ENTRY_POINT;
  const ops = it.drop.ops.filter((o) => !own(o));
  it.questions = it.questions.filter((q) => !(q.kind === 'local-edit-remove' && own(q)));
  it.files = it.files.filter((f) => !(own(f) && (f.action === 'delete' || f.action === 'untrack')));
  it.dplan.ops = it.dplan.ops.filter((o) => !(o.kind === 'file' && own(o) && o.action === 'remove'));
  if (ops.length) it.drop = { ops, asks: it.drop.asks.filter((q) => !own(q)) };
  else delete it.drop;
  it.noop = !it.drop && !it.plan.ops.some((o) => o.kind === 'write' || o.kind === 'hold') && !it.plan.settings.some((f) => f.ops.some((o) => o.op === 'add' || o.op === 'conflict')) && !it.plan.mcp.some((m) => m.action === 'add');
  return it;
}

function buildItems(b, head, cat, chosen, x) {
  const entries = order(sorted(chosen).map((id) => cat.get(id)));
  withEntries(b, x, entries);
  const values = Object.assign({}, ...entries.map((e) => mergedValues(e, x.values)));
  const bytes = Buffer.from(renderEntry({ cat, chosen, values, readText: (e) => readAt(b, head, e.always_on), never: b.state.never_ask }), 'utf8');
  const items = entries.map((e) => undrop(planPartItem(b, head, e, x, cat, { chosen, ...(e.id === CORE && { synthetic: [{ dest: ENTRY_POINT, bytes }] }) })));
  for (const it of items) for (const c of it.plan.settingsConflicts) for (const p of [...x.accept]) if (c.pointer.startsWith(`${p}/`)) x.accept.add(c.pointer);
  return items;
}

function declined(b, items, x) {
  const out = [];
  for (const it of items) {
    if (isIn(b, it.entry.id)) continue;
    const ops = it.plan.settings.flatMap((s) => s.ops).filter((o) => o.op !== 'keep');
    const hit = ops.find((o) => o.op === 'conflict' && !x.accept.has(o.pointer));
    if (hit && !ops.some((o) => o.op === 'add' || o.op === 'update')) out.push({ id: it.entry.id, title: it.entry.title, group: hit.pointer.split('/')[1] });
  }
  return out;
}

function undeclined(b, head, cat, chosen, set, skipped, x, items) {
  for (let hit = declined(b, items, x); hit.length; hit = declined(b, items, x)) {
    for (const d of hit) {
      skipped.push({ part: d.id, reason: 'settings-declined', dest: `/${d.group}` });
      chosen.delete(d.id);
      set.ids.delete(d.id);
    }
    const dep = collide(b, cat, set.ids, new Set(hit.map((d) => d.id)));
    for (const s of dep) chosen.delete(s.part);
    skipped.push(...dep);
    items = buildItems(b, head, cat, chosen, x);
  }
  return items;
}

function openQuestions(items, x, answers) {
  const out = [];
  for (const it of items) {
    out.push(...it.questions.filter((q) => !(q.kind === 'local-edit-remove' && answers[q.dest])));
    const rq = riskQuestion(it.entry.id, it, false);
    if (rq && !x.confirm.has(it.entry.id)) out.push(rq);
  }
  return out;
}

const filesOf = (items) => items.flatMap((it) => it.files.map((f) => ({ part: it.entry.id, dest: f.dest, action: f.action, why: f.why })));
const mcpOf = (items) => items.flatMap((it) => it.plan.mcp.filter((m) => m.action === 'add').map((m) => ({ part: m.part, name: m.name })));
const settingsOf = (items, x) => items.flatMap((it) => it.plan.settings.flatMap((s) => s.ops.filter((o) => o.op !== 'keep').map((o) => ({
  part: it.entry.id, pointer: o.pointer, op: o.op, value: o.value, prev: o.prev?.$absent ? null : o.prev, conflict: o.op === 'conflict', accepted: o.op === 'conflict' && x.accept.has(o.pointer), item: o.match?.item !== undefined,
}))));

const recorded = (b, s) => s.kind === 'machine' && b.state.steps.some((r) => r.part === s.part && r.index === s.index);
const stepsFor = (b, items, x, fresh) => items.flatMap((it) => stepsOf(b, it.entry, it.plan, x.values)).filter((s) => !recorded(b, s) && !(fresh && s.kind === 'user' && !fresh.has(s.part)));

const json = (v) => JSON.stringify(v);
const hookCommands = (v) => (Array.isArray(v?.hooks) ? v.hooks : [v]).map((h) => h?.command).filter(Boolean);

function settingLines(settings) {
  const out = [];
  const groups = new Map();
  for (const s of settings) {
    const k = s.pointer.split('/')[1];
    if (s.conflict) groups.set(k, [...(groups.get(k) ?? []), s]);
    else if (k === 'hooks') out.push(...hookCommands(s.value).map((c) => `Hook: ${s.pointer.split('/')[2]} runs ${c}.`));
    else if (s.item) out.push(`Setting: adds ${json(s.value)} to ${s.pointer.slice(0, -2)}.`);
    else out.push(`Setting: ${s.pointer} = ${json(s.value)}${s.op === 'update' ? ` (changed from ${json(s.prev)})` : ''}.`);
  }
  for (const [k, hit] of groups) {
    const name = k === 'statusLine' ? 'a status line' : `a value at /${k}`;
    if (hit.every((s) => s.accepted)) out.push(`Settings: you already have ${name}: yours is backed up and put back when you remove claude-manners.`);
    else out.push(`Settings: you already have ${name}: left as it is.`);
  }
  return out;
}

const confirmLines = (items) => items.filter((it) => it.risky.length).map((it) => `Confirm step: ${it.entry.title} changes sensitive settings (${it.risky.join(', ')}). You must type "confirm" before it is applied.`);
const declinedLines = (b, items, x) => declined(b, items, x).map((d) => `If you keep your own ${d.group}, ${d.title} is not installed.`);

function skippedLines(skipped, cat) {
  return skipped.map((s) => {
    const title = cat.get(s.part).title;
    if (s.kept) return `Left alone: ${s.dest} already exists and is not managed by claude-manners; yours is not touched. ${title} is installed without it.`;
    if (s.reason === 'needs-skipped-part') return `Skipped ${title}: it needs ${s.dest}, which was skipped.`;
    if (s.reason === 'settings-declined') return `Skipped ${title}: you already have ${s.dest} and kept it, so this part is not installed.`;
    return `Skipped ${title}: ${s.dest} already exists and is not managed by claude-manners; yours is not touched.`;
  });
}

const skillBits = (e, dests, skills, own) => {
  const owned = skills.filter((s) => e.files.some((f) => f.dest === `skills/${s}` || f.dest === `skills/${s}/SKILL.md`));
  const guests = skills.filter((s) => !owned.includes(s)).map((s) => `${plural(dests.filter((d) => d.startsWith(`skills/${s}/`)).length, 'file')} for skill ${s}`);
  return [...(owned.length ? [own(owned)] : []), ...guests];
};

function writesOf(it) {
  const dests = it.plan.ops.filter((o) => o.dest !== ENTRY_POINT).map((o) => o.dest);
  const guest = dests.filter((d) => d.startsWith(`${GUEST}/`)).length;
  const skills = uniq(dests.map((d) => /^skills\/([^/]+)/.exec(d)?.[1]).filter(Boolean));
  const agents = dests.filter((d) => /^agents\/[^/]+$/.test(d)).map((d) => d.slice(7));
  const pointers = uniq(it.plan.settings.flatMap((s) => s.ops).filter((o) => o.op !== 'keep').map((o) => (o.pointer.startsWith('/hooks/') ? '/hooks' : o.match?.item !== undefined ? o.pointer.slice(0, -2) : o.pointer)));
  const bits = [];
  if (it.entry.always_on) bits.push('rule text added to the entry point');
  if (guest) bits.push(`${guest} file${guest === 1 ? '' : 's'} in ${GUEST}/`);
  bits.push(...skillBits(it.entry, dests, skills, (s) => `skill ${s.join(', ')}`));
  if (agents.length) bits.push(`agent ${agents.join(', ')}`);
  if (pointers.length) bits.push(`settings ${pointers.join(', ')}`);
  const mcp = it.plan.mcp.filter((m) => m.action === 'add').map((m) => m.name);
  if (mcp.length) bits.push(`MCP server ${mcp.join(', ')}`);
  return bits.join(', ') || 'nothing to write';
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const commandCount = (v) => (Array.isArray(v) ? v.reduce((n, x) => n + commandCount(x), 0) : v && typeof v === 'object' ? (typeof v.command === 'string' ? 1 : Object.values(v).reduce((n, x) => n + commandCount(x), 0)) : 0);
const leafCount = (v) => (Array.isArray(v) ? v.reduce((n, x) => n + leafCount(x), 0) : v && typeof v === 'object' ? (typeof v.command === 'string' ? 1 : Object.values(v).reduce((n, x) => n + leafCount(x), 0)) : 1);

function addsOf(e, read) {
  if (!e.always_on && !e.files.length && !e.settings.length && !e.values.length && !e.mcp.length && !e.plugins.length) return 'a check only, nothing written unless you agree';
  const dests = e.files.map((f) => f.dest);
  const skills = uniq(dests.map((d) => /^skills\/([^/]+)/.exec(d)?.[1]).filter(Boolean));
  const agents = dests.filter((d) => /^agents\/[^/]+$/.test(d)).map((d) => d.slice(7).replace(/\.md$/, ''));
  const guest = dests.filter((d) => d.startsWith(`${GUEST}/`)).length;
  let hooks = 0;
  let settings = uniq(e.values.map((v) => v.target?.setting).filter((p) => typeof p === 'string')).length;
  for (const src of e.settings) {
    let frag = null;
    try {
      frag = JSON.parse(read(src));
    } catch {
      continue;
    }
    for (const [k, v] of Object.entries(frag ?? {})) {
      if (k === 'hooks') hooks += commandCount(v);
      else settings += leafCount(v);
    }
  }
  const bits = [];
  bits.push(...skillBits(e, dests, skills, (own) => (own.length > 2 ? `${own.length} skills` : own.map((s) => `skill ${s}`).join(', '))));
  if (agents.length) bits.push(agents.length === 1 ? `agent ${agents[0]}` : `${agents.length} agents`);
  if (hooks) bits.push(plural(hooks, 'hook'));
  if (settings) bits.push(plural(settings, 'setting'));
  if (guest) bits.push(plural(guest, 'file'));
  const mcp = e.mcp.map((m) => m.name);
  if (mcp.length) bits.push(`MCP server ${mcp.join(', ')}`);
  if (e.plugins.length) bits.push(`plugin ${e.plugins.map((p) => p.name).join(', ')}, after its own yes`);
  return bits.join(', ') || 'rule text in the rule file';
}

const stepLine = (s) => (s.kind === 'machine' ? `- [${s.part}] ${s.ask} (needs your yes)` : s.kind === 'plugin' ? `- [${s.part}] ${s.text} (needs your yes)` : `- [${s.part}] You do this yourself: ${s.text}`);

const freshLine = (b, items) => {
  const fresh = items.filter((it) => !isIn(b, it.entry.id)).length;
  return fresh ? `claude-manners will install ${fresh} new part${fresh === 1 ? '' : 's'}.` : 'No new parts to install.';
};

const addedLines = (set, cat) => [
  ...set.added.map((a) => `Also added because another part needs it: ${a.id} (needed by ${a.needed_by.join(', ')}).`),
  ...set.unavailable.map((u) => `Not available on this PC: ${cat.get(u.id).title} (needs ${u.unmet.join(', ')}).`),
];

function stepsLines(steps) {
  const out = [];
  const needYes = steps.filter((s) => s.kind !== 'user');
  if (needYes.length) out.push('Steps that need a separate yes:', ...needYes.map(stepLine));
  const own = steps.filter((s) => s.kind === 'user');
  if (own.length) out.push('Steps for you:', ...own.map(stepLine));
  return out;
}

function installSummary({ b, items, set, skipped, settings, steps, cat, x }) {
  const lines = [freshLine(b, items)];
  for (const it of items) if (!isIn(b, it.entry.id) || writesOf(it) !== 'nothing to write') lines.push(`- ${it.entry.title}: ${writesOf(it)}`);
  lines.push(`The rule file ${ENTRY_POINT} is written: it holds the rules of the chosen parts and a short index of what else you can add.`);
  lines.push(...settingLines(settings), ...declinedLines(b, items, x), ...confirmLines(items));
  const outside = uniq(items.flatMap((it) => it.plan.ops.map((o) => /^(skills\/[^/]+|agents\/[^/]+)/.exec(o.dest)?.[1]).filter(Boolean)));
  if (outside.length) lines.push(`Folders outside ${GUEST}/: ${outside.join(', ')}.`);
  lines.push(...addedLines(set, cat), ...skippedLines(skipped, cat), ...stepsLines(steps));
  lines.push(UNDO_LINE, items.some((it) => it.entry.id === 'orchestration') ? TRY_LINE_ORCH : TRY_LINE);
  return lines;
}

function shortSummary({ b, head, items, set, skipped, steps, cat, pitches }) {
  const lines = [freshLine(b, items)];
  const read = (p) => readAt(b, head, p);
  const blocks = [];
  for (const it of items) {
    if (isIn(b, it.entry.id) && writesOf(it) === 'nothing to write') continue;
    const given = pitches[it.entry.id];
    const pitch = typeof given === 'string' && given.trim() ? given : null;
    blocks.push(cardBlock({ title: it.entry.title, pitch, card: it.entry.card, adds: addsOf(it.entry, read) }));
  }
  if (blocks.length) lines.push('', ...blocks.join('\n\n').split('\n'), '');
  lines.push(...confirmLines(items), ...addedLines(set, cat), ...skippedLines(skipped, cat), ...stepsLines(steps));
  lines.push('Every file, hook and setting is listed under "Show every file and setting".', UNDO_LINE);
  return lines;
}

const CHOICE_LABELS = { recommended: 'Recommended', packs: 'Your packs', 'core-only': 'Core only', pick: 'Your pick' };

function grouped(cat, ids) {
  const packed = inLivePack(cat);
  const base = ids.filter((id) => !packed(id) && (cat.get(id).level !== 'optional' || cat.get(id).default_ticked));
  const packs = livePacks(cat).map((key) => ({ key, ids: ids.filter((id) => packOf(id) === key) })).filter((g) => g.ids.length);
  return { base, packs, other: ids.filter((id) => !packed(id) && !base.includes(id)) };
}

function confirmList({ b, choice, set, skipped, cat }) {
  const gone = new Set(skipped.filter((s) => !s.kept).map((s) => s.part));
  const ids = new Set([...set.ids.keys()].filter((id) => !gone.has(id)));
  const order = [...ALWAYS.filter((id) => ids.has(id)), ...sorted(ids).filter((id) => !ALWAYS.includes(id))];
  const { base, packs, other } = grouped(cat, order);
  const titles = (list) => list.map((id) => cat.get(id).title).join(', ');
  const after = { parts: { ...b.state.parts, ...Object.fromEntries(order.map((id) => [id, { installed: true }])) } };
  return [
    `${CHOICE_LABELS[choice]} installs ${order.length === 1 ? 'this 1 part' : `these ${order.length} parts`}:`,
    ...(base.length ? [`Base: ${titles(base)}`] : []),
    ...packs.map((g) => `${PACKS[g.key].header} (${LEVEL_NAMES[heldLevel(after, g.key)]}): ${titles(g.ids)}`),
    ...(other.length ? [`Other: ${titles(other)}`] : []),
    ...missingLine(cat, set.unavailable),
    costLine(cat, order),
    'Nothing is written until you choose Install.',
  ];
}

export function cmdInstall(b) {
  const a = b.a;
  crashGuard(b);
  const snap = snapshot(b.state);
  const given = one(a, 'choice');
  const choice = OLD_CHOICES[given] ?? given;
  if (!CHOICES.includes(choice)) throw new Error(`install needs --choice ${CHOICES.join('|')}`);
  const { to: head } = fetchHead(b);
  const { cat, questions: qs, warnings } = loadCat(b, head);
  for (const id of ALWAYS) if (!cat.has(id)) throw new Error(`this clone has no ${id} part`);
  const flags = flagsOf(a);
  if (choice === 'packs' && livePacks(cat).some((key) => flags[key] === undefined)) throw new Error(`--choice packs needs ${PACK_KEYS.map((key) => `--${key}`).join(', ')}`);
  const parts = uniq([...list(a, 'parts'), ...flagParts(flags, cat)]);
  const without = new Set(list(a, 'without'));
  const unknown = [...parts, ...without].filter((id) => !cat.has(id));
  if (unknown.length) throw new Error(`unknown part(s): ${unknown.join(', ')}`);
  const fixed = ALWAYS.filter((id) => without.has(id));
  if (fixed.length) throw new Error(`${fixed.join(', ')} cannot be left out`);
  const set = resolve(b, cat, ALWAYS.map((id) => [id, 'always']), wanted(choice, cat, parts, flags), without);
  for (const id of ALWAYS) {
    const u = set.unmet(id);
    if (u.length) throw new Error(`cannot install: ${id} needs ${u.join(', ')}`);
  }
  const skipped = [...collide(b, cat, set.ids), ...kept(b, cat)];
  const chosen = new Set([...set.ids.keys(), ...installedIds(b.state).filter((id) => cat.has(id))]);
  oneOfGuard(qs, chosen);
  const x = baseX(b);
  const compactAnswer = compactModeOf(a);
  const compact = compactForPlan(b, true);
  const asks = valueQuestions(sorted(set.ids).map((id) => cat.get(id)), x, b.home);
  if (asks.length) return ask(asks);
  let items = buildItems(b, head, cat, chosen, x);
  if (!has(a, 'plan')) items = undeclined(b, head, cat, chosen, set, skipped, x, items);
  const answers = pairs(list(a, 'answers'), '--answers');
  const questions = openQuestions(items, x, answers);
  const tag = tagAt(b, head);
  const base = { command: 'install', head, tag, choice, added_needed: set.added, unavailable: set.unavailable, skipped };
  const warns = [...warnings, ...set.warnings, ...items.flatMap((it) => it.plan.warnings)];
  const rows = sorted(set.ids).map((id) => cat.get(id));
  if (has(a, 'plan')) {
    const settings = settingsOf(items, x);
    const steps = stepsFor(b, items, x);
    const summary = installSummary({ b, items, set, skipped, settings, steps, cat, x });
    const pitches = pitchesAt(b.repo, head);
    const shadowSet = { ...set, ids: new Map(set.ids) };
    const shadowSkipped = [];
    undeclined(b, head, cat, new Set(chosen), shadowSet, shadowSkipped, x, items);
    const short_summary = shortSummary({ b, head, items, set, skipped, steps, cat, pitches });
    return ok({ ...base, mode: 'plan', parts: rows.map((e) => ({ id: e.id, title: e.title, question: e.question, level: e.level, reason: set.ids.get(e.id) })), summary, short_summary, confirm: confirmList({ b, choice, set: shadowSet, skipped: [...skipped, ...shadowSkipped], cat }), ...(compact && { compact_check: compact }), files: filesOf(items), settings, mcp: mcpOf(items), steps, questions, warnings: warns }, summary);
  }
  if (compact && !compactAnswer) questions.push(compactQuestion(compact));
  if (questions.length) return ask(questions);
  const { run, res } = execute(b, head, items, x, { answers });
  if (compact && compactAnswer) applyCompactChoice(b, run, compactAnswer, compact.large, res);
  b.state.seen = [...cat.keys()];
  b.state.seen_recommended = recommendedIds(cat);
  b.state.never_ask = b.state.never_ask.filter((id) => !isIn(b, id));
  if (choice === 'pick') recordPicked(b.state, livePacks(cat));
  recordPacks(b.state, cat, choice === 'recommended' ? { ...Object.fromEntries(PACK_KEYS.map((key) => [key, 'minimum'])), ...flags } : flags);
  finalize(b, head, run);
  res.steps = res.steps.filter((s) => !recorded(b, s));
  const before_after = beforeAfter(b, snap, cat);
  return ok({ ...base, mode: 'applied', run: run.id, parts: rows.map((e) => e.id), steps: res.steps, result: res, warnings: warns, before_after, packs_line: packsLine(b.state, cat), extras_line: extrasLine(b, cat, set.unmet) },
    [`Installed ${rows.length} part${rows.length === 1 ? '' : 's'}: ${rows.map((e) => e.id).join(', ')}.`, ...skippedLines(skipped, cat), ...resLines(res), ...(before_after ? before_after.split('\n') : [])]);
}

function cardOf(p, adds, recommended) {
  if (!p.available) return cardBlock({ title: p.title, pitch: `Not available here: ${p.unmet_needs.join(', ')}`, card: p.card, adds: '', recommended });
  return cardBlock({ title: p.title, pitch: p.pitch, card: p.card, adds, recommended });
}

function partRow(b, e, unmet, pitches) {
  const u = unmet(e.id);
  const given = pitches[e.id];
  const pitch = typeof given === 'string' && given.trim() ? given : null;
  return {
    id: e.id, title: e.title, question: e.question, level: e.level, default_ticked: e.default_ticked, parent: e.parent, condition: e.condition ?? null, card: e.card, use_when: e.use_when,
    installed: isIn(b, e.id), available: !u.length, unmet_needs: u, needs_parts: e.needs.filter((n) => n.startsWith('part:')).map((n) => n.slice(5)),
    values: e.values.map((v) => Object.fromEntries(['key', 'ask', 'type', 'default', 'options', 'min', 'max', 'whole'].filter((k) => k in v).map((k) => [k, v[k]]))),
    pitch,
    preview: previewCard({ title: e.title, pitch, level: e.level, card: e.card }),
  };
}

export function cmdCatalog(b) {
  const head = headCommit(b.repo);
  const { cat, questions, warnings } = loadCat(b, head);
  const pitches = pitchesAt(b.repo, head);
  const base = ALWAYS.map((id) => [id, 'always']);
  const { unmet, warnings: more } = resolve(b, cat, [], new Map());
  const rows = (ids) => ids.filter((id) => cat.has(id)).map((id) => partRow(b, cat.get(id), unmet, pitches));
  const idsFor = (c) => sorted(resolve(b, cat, base, wanted(c, cat, [])).ids);
  const choices = { recommended: idsFor('recommended'), base: sorted(resolve(b, cat, base, wanted('packs', cat, [])).ids), 'core-only': idsFor('core-only') };
  const qs = [...questions.values()].map((q) => ({ id: q.id, title: q.title, order: q.order, kind: q.kind, intro: q.intro, parts: rows(PART_QUESTIONS[q.id] ?? []) }));
  const read = (p) => readAt(b, head, p);
  for (const q of qs) q.cards = cardList(q.title, q.parts.map((p) => cardOf(p, addsOf(cat.get(p.id), read), p.level === 'recommended')), '');
  const first_run = !installedIds(b.state).some((id) => id !== ENGINE);
  const unavailable = sorted(cat).map((id) => ({ id, unmet: unmet(id) })).filter((u) => u.unmet.length);
  const main = grouped(cat, choices.recommended);
  const listed = (title, ids) => (ids.length ? ['', title, ...ids.map((id) => `  ${cat.get(id).title}: ${pitchOf(cat, pitches, id)}`)] : []);
  const install_cards = [
    `Recommended installs these ${choices.recommended.length} parts`,
    ...listed('Base, for everyone', main.base),
    ...main.packs.flatMap((g) => listed(`${PACKS[g.key].header}, Minimum`, g.ids)),
    '', ...missingLine(cat, unavailable.filter((u) => cat.get(u.id).level === 'recommended')), costLine(cat, choices.recommended),
  ].join('\n');
  const packNames = livePacks(cat).map((key) => PACKS[key].header);
  const install_options = [
    { label: 'Recommended', description: `The list above: the base and the Minimum of ${packNames.length === 4 ? 'all four packs' : 'each pack'}. One confirm.` },
    { label: 'Choose my packs', description: `The base, then None, Minimum or Full for ${packNames.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` },
    { label: 'Pick every part', description: `${qs.length} short questions, one part at a time. Recommended parts come ticked.` },
    { label: 'Show details', description: 'What each part does, when it helps and what it costs.' },
  ];
  const pack_questions = packQuestions(packCtx(b, cat, pitches, unmet), first_run ? 'first' : 'change');
  const mark = (p) => (p.installed ? 'installed' : !p.available ? 'n/a' : p.level === 'recommended' || p.default_ticked ? 'x' : ' ');
  const lines = qs.flatMap((q) => [`${q.title}:`, ...q.parts.map((p) => `  [${mark(p)}] ${p.id} - ${p.title}`)]);
  const outside = rows(PART_QUESTIONS.outside);
  if (outside.length) lines.push('Outside the questions:', ...outside.map((p) => `  [${mark(p)}] ${p.id} - ${p.title}`));
  return ok({
    command: 'catalog', head, tag: tagAt(b, head), first_run, core: ALWAYS.filter((id) => cat.has(id)), outside, choices, install_cards, install_options, pack_questions, packs_line: packsLine(b.state, cat), extras_line: extrasLine(b, cat, unmet), questions: qs, unavailable, warnings: [...warnings, ...more],
  }, lines);
}

function diffsOf(items, want) {
  const out = {};
  for (const it of items) {
    for (const o of it.plan.ops) {
      if (o.kind !== 'write' || !o.bytes || !(want.includes('all') || want.includes(o.dest))) continue;
      const old = it.installed[o.dest];
      out[o.dest] = o.bytes.includes(0) ? '(binary file)' : unifiedDiff(old ? old.toString('utf8') : '', o.bytes.toString('utf8'), o.dest, { oldMissing: !old }).text;
    }
  }
  return out;
}

export function cmdUpdate(b) {
  const a = b.a;
  crashGuard(b);
  const snap = snapshot(b.state);
  const dry = has(a, 'plan');
  const head = fetchHead(b).to;
  const { cat, questions: qs, warnings } = loadCat(b, head);
  const x = baseX(b);
  const tag = tagAt(b, head);
  const pitches = pitchesAt(b.repo, head);
  const eng = engineItem(b, head, cat, x);
  if (eng) {
    if (!dry) return updateEngine(b, head, x, eng);
    const summary = ['The sync tool itself has an update. It is installed alone first; then run update again for the rest.', ...eng.files.map((f) => `- ${f}`)];
    return ok({ command: 'update', mode: 'plan', head, tag, engine_update: true, engine_files: eng.files, summary, questions: eng.item.questions, warnings }, summary);
  }
  if (!isIn(b, CORE)) throw new Error('claude-manners is not installed yet: run install first');
  if (!cat.has(CORE)) throw new Error(`this clone has no ${CORE} part`);
  const live = installedIds(b.state).filter((id) => cat.has(id));
  const retired = installedIds(b.state).filter((id) => !cat.has(id));
  const flags = flagsOf(a);
  const picked = uniq([...list(a, 'parts'), ...flagParts(flags, cat)]);
  const only = list(a, 'only');
  const unknown = picked.filter((id) => !cat.has(id));
  if (unknown.length) throw new Error(`unknown part(s): ${unknown.join(', ')}`);
  const set = resolve(b, cat, live.map((id) => [id, 'installed']), new Map(picked.filter((id) => !isIn(b, id)).map((id) => [id, 'picked'])));
  const packAsks = packQuestions(packCtx(b, cat, pitches, set.unmet), 'update', [...Object.keys(flags), ...packsWith(picked)]);
  const packHide = hiddenParts(b.state, cat, flags);
  const skipped = [...collide(b, cat, set.ids), ...kept(b, cat)];
  const fresh = new Set([...set.ids.keys()].filter((id) => !isIn(b, id) && (!only.length || only.includes(id))));
  const chosen = new Set([...set.ids.keys()].filter((id) => isIn(b, id) || fresh.has(id)));
  oneOfGuard(qs, chosen);
  const compactAnswer = compactModeOf(a);
  const inOnly = !only.length || only.includes(COMPACT);
  const compact = inOnly ? compactForPlan(b, true) : null;
  const legacy = inOnly ? legacyWindow(b) : null;
  const badOnly = only.filter((id) => !set.ids.has(id));
  if (badOnly.length) throw new Error(`--only names part(s) that are not in this update: ${badOnly.join(', ')}`);
  const asks = valueQuestions([...fresh].map((id) => cat.get(id)), x, b.home);
  if (asks.length) return ask(asks);
  let items = buildItems(b, head, cat, chosen, x);
  if (!dry) {
    items = undeclined(b, head, cat, chosen, set, skipped, x, items);
    for (const id of fresh) if (!chosen.has(id)) fresh.delete(id);
  }
  const answers = pairs(list(a, 'answers'), '--answers');
  const targets = items.filter((it) => it.entry.id === CORE || !only.length || only.includes(it.entry.id));

  const text = readAt(b, head, 'CHANGES.md');
  const changes = tag ? entriesBetween(text ?? '', b.state.repo.tag, tag) : [];
  const files = filesOf(items);
  const rules = files.filter((f) => f.action === 'write' && f.dest.endsWith('.md') && (f.dest === ENTRY_POINT || /^(skills|agents)\//.test(f.dest))).map((f) => f.dest);
  const settings = settingsOf(items, x);
  const seen = new Set(b.state.seen);
  const offered = new Set(b.state.seen_recommended);
  if (!offered.size && b.state.seen.length) for (const id of recommendedAtInstall(b)) offered.add(id);
  const open = (id) => !isIn(b, id) && !set.unmet(id).length && !skipped.some((s) => s.part === id);
  const never = new Set(b.state.never_ask);
  const nowRec = sorted(cat).filter((id) => cat.get(id).level === 'recommended' && !offered.has(id) && !never.has(id) && open(id));
  const parentIn = (e) => e.parent === null || isIn(b, e.parent) || fresh.has(e.parent);
  const newParts = sorted(cat).filter((id) => open(id) && !packHide.has(id) && !never.has(id) && cat.get(id).level !== 'core' && parentIn(cat.get(id)) && (!seen.has(id) || nowRec.includes(id))).map((id) => ({ ...partRow(b, cat.get(id), set.unmet, pitches), selected: fresh.has(id), now_recommended: nowRec.includes(id) }));
  const newIds = new Set(newParts.map((p) => p.id));
  const withAsk = (row) => ({ ...row, ask_separately: askSeparately(qs, cat.get(row.id)) });
  for (const p of newParts) p.ask_separately = askSeparately(qs, cat.get(p.id));
  const notAdded = sorted(cat).filter((id) => open(id) && !packHide.has(id) && seen.has(id) && !never.has(id) && !newIds.has(id) && !fresh.has(id) && cat.get(id).level !== 'core' && parentIn(cat.get(id))).map((id) => withAsk(partRow(b, cat.get(id), set.unmet, pitches)));
  const listOf = (rows) => recommendedFirst(rows.map((r) => ({ ...r, recommended: r.level === 'recommended' || !!r.now_recommended }))).map((r) => offerLine(cat.get(r.id), pitches, r.recommended));
  const addLine = (id) => `- ${cat.get(id).title}: ${pitches[id]?.trim?.() || cat.get(id).card.what}`;
  const idle = items.every((it) => it.noop) && b.state.repo.commit === head && !fresh.size && !legacy && !(compact && (compactAnswer || dry));
  const steps = stepsFor(b, items, x, new Set(fresh));
  const warns = [...warnings, ...set.warnings, ...items.flatMap((it) => it.plan.warnings)];
  const confirm = [
    ...(changes.length ? ['What is new in this release:', ...changesSummary(changes)] : []),
    ...(fresh.size ? [`Adds ${plural(fresh.size, 'part')}:`, ...sorted(fresh).map(addLine), costLine(cat, sorted(fresh), 'Adds about')] : []),
    ...settingLines(settings), ...confirmLines(items), 'Nothing is written until you choose Update.',
  ];
  const common = {
    command: 'update', head, tag, from_tag: b.state.repo.tag, engine_update: false, changes, new_parts: newParts, retired, skipped, unavailable: set.unavailable, added_needed: set.added,
    ask_separately: newParts.filter((p) => p.ask_separately).map((p) => p.id), install_all: newParts.filter((p) => !p.ask_separately).map((p) => p.id), new_list: listOf(newParts),
    not_added: notAdded, not_added_list: listOf(notAdded), never_ask: [...b.state.never_ask], pack_questions: packAsks, extras_line: extrasLine(b, cat, set.unmet), confirm,
  };

  const lines = [];
  if (changes.length) lines.push('What is new in this release:', ...changesSummary(changes));
  else if (!tag) lines.push('This version has no release tag, so there is no change list.');
  if (legacy) lines.push(isLarge(legacy.prev) ? `Compaction window: back to Claude Code's auto (400K today); removing claude-manners puts your earlier ${sizeText(legacy.prev)} back.` : "Compaction window: back to Claude Code's auto (400K today).");
  lines.push(...settingLines(settings), ...declinedLines(b, items, x), ...confirmLines(items));
  if (rules.length) lines.push(`Rule and skill text that changes: ${rules.join(', ')}.`);
  if (files.length) lines.push(`${files.length} file change${files.length === 1 ? '' : 's'} in total.`);
  const plainParts = newParts.filter((p) => !p.now_recommended);
  if (plainParts.length) lines.push('New parts you can add (pass --parts <id>):', ...plainParts.map((p) => `- ${p.title} (${p.id}): ${p.use_when}`));
  if (newParts.some((p) => p.now_recommended)) lines.push('Now recommended and not installed (pass --parts <id> to add):', ...newParts.filter((p) => p.now_recommended).map((p) => `- ${p.title} (${p.id}): ${p.pitch ?? p.card.what}`));
  if (retired.length) lines.push(`No longer in the catalog, left as they are: ${retired.join(', ')}.`);
  lines.push(...skippedLines(skipped, cat));
  if (idle) lines.push('Everything is up to date.');

  if (dry) {
    const rest = { ...common, mode: 'plan', nothing_to_do: idle, parts: items.map((it) => ({ id: it.entry.id, title: it.entry.title, noop: it.noop, new: fresh.has(it.entry.id) })), rules_changed: rules, settings, files, mcp: mcpOf(items), steps, questions: openQuestions(items, x, answers), ...(compact && { compact_check: compact }), summary: lines, warnings: warns };
    if (has(a, 'diff')) rest.diffs = diffsOf(items, list(a, 'diff'));
    return ok(rest, lines);
  }
  if (compact && !compactAnswer) return ask([...openQuestions(targets, x, answers), compactQuestion(compact)], lines);
  if (idle) {
    if (recordPacks(b.state, cat, flags)) save(b.state, b.cfg);
    return ok({ ...common, mode: 'applied', nothing_to_do: true, run: null, applied: [], steps, warnings: warns, packs_line: packsLine(b.state, cat) }, lines);
  }
  if (packAsks.length && !only.length) return ask(packAsks, lines);
  const questions = openQuestions(targets, x, answers);
  if (questions.length) return ask(questions, lines);
  const { run, res } = execute(b, head, targets, x, { answers });
  if (legacy && isLarge(legacy.prev)) {
    applyCompactChoice(b, run, 'auto', [{ pointer: '/autoCompactWindow', value: AUTO_TOKENS }], res);
    b.state.settings['/autoCompactWindow'].prev = legacy.prev;
  } else if (legacy) revertSettings(b, [{ key: '/autoCompactWindow', entry: revertEntry(legacy) }], runDirOf(run, b.cfg), res);
  if (compact && compactAnswer) applyCompactChoice(b, run, compactAnswer, compact.large, res);
  const pending = live.filter((id) => b.state.parts[id]?.at_commit !== head);
  const advance = !pending.length && !res.held.length;
  if (advance) {
    b.state.seen = [...cat.keys()];
    b.state.seen_recommended = recommendedIds(cat);
  }
  b.state.never_ask = b.state.never_ask.filter((id) => !isIn(b, id));
  recordPacks(b.state, cat, flags);
  finalize(b, head, run, { setCommit: advance });
  res.steps = res.steps.filter((s) => !recorded(b, s) && !(s.kind === 'user' && !fresh.has(s.part)));
  const done = targets.map((it) => it.entry.id);
  const before_after = beforeAfter(b, snap, cat);
  return ok({ ...common, never_ask: [...b.state.never_ask], mode: 'applied', nothing_to_do: false, run: run.id, repo_advanced: advance, applied: done, pending, steps: res.steps, result: res, warnings: warns, before_after, packs_line: packsLine(b.state, cat), extras_line: extrasLine(b, cat, set.unmet) },
    [`Updated ${done.length} part${done.length === 1 ? '' : 's'}: ${done.join(', ')}.`, advance ? `claude-manners is now at ${tag ?? head.slice(0, 8)}.` : `${pending.length ? `Still to apply: ${pending.join(', ')}.` : 'A kept file of yours was left as it is.'} The recorded version stays the same until everything is applied.`, ...resLines(res), ...(before_after ? before_after.split('\n') : [])]);
}
