import { PART_QUESTIONS, pitchesAt } from './catalog.mjs';
import { compareTags } from './changes.mjs';
import { headCommit, showFileAt } from './repo.mjs';
import { installedIds } from './state.mjs';

const BEFORE_FILE = 'catalog/cards/before.json';
const CHANGES_FILE = 'catalog/cards/changes.json';
const FULL = 'Everything is back to how it was before claude-manners.';
const NO_CHANGE = 'no visible change';
const EM = String.fromCharCode(0x2014);
const EN = String.fromCharCode(0x2013);
const FOOT_AFTER = "After is Claude Code's default unless a row names your own setting.";
const FOOT_BEFORE = "Before is Claude Code's default unless a row names your own setting; your own rules may already cover some of it.";
const ORDER = Object.values(PART_QUESTIONS).flat();

export const snapshot = (state) => ({ ids: installedIds(state), tag: state.repo?.tag ?? null, settings: structuredClone(state.settings ?? {}) });

const readCard = (repo, commit, file) => {
  try { return JSON.parse(showFileAt(repo, commit, file).toString('utf8')); } catch { return {}; }
};

function texts(repo) {
  try {
    if (!repo) throw new Error('no clone');
    const head = headCommit(repo);
    return { before: readCard(repo, head, BEFORE_FILE), after: pitchesAt(repo, head), changes: readCard(repo, head, CHANGES_FILE) };
  } catch {
    return { before: {}, after: {}, changes: {} };
  }
}

const short = (v) => (typeof v === 'string' ? v : typeof v?.command === 'string' ? v.command : JSON.stringify(v));

const own = (settings, id) => {
  const r = Object.values(settings).find((s) => s.part === id && s.prev != null && !s.prev.$absent && JSON.stringify(s.prev) !== JSON.stringify(s.value));
  return r ? `Your setting ${r.pointer.split('/')[1]}: ${short(r.prev)}` : null;
};

const cell = (s) => {
  const t = String(s ?? '').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').replaceAll(EM, '-').replaceAll(EN, '-').trim();
  return t.length > 70 ? `${t.slice(0, 67)}...` : t;
};

const rank = (id) => {
  const i = ORDER.indexOf(id);
  return i < 0 ? ORDER.length : i;
};

function spanOf(snap, now, changes) {
  if (!snap.tag || !now.tag || snap.tag === now.tag) return null;
  const d = compareTags(now.tag, snap.tag);
  if (!d) return null;
  const fwd = d > 0;
  const tags = Object.keys(changes).filter((t) => (fwd ? compareTags(t, snap.tag) > 0 && compareTags(t, now.tag) <= 0 : compareTags(t, now.tag) > 0 && compareTags(t, snap.tag) <= 0)).sort(compareTags);
  return { fwd, tags };
}

export function buildTable({ snap, now, cat, before, after, changes }) {
  if (snap.ids.length && !now.ids.length) return FULL;
  const first = snap.tag == null && !snap.ids.some((id) => id !== 'sync-engine');
  const added = first ? now.ids : now.ids.filter((id) => !snap.ids.includes(id));
  const removed = snap.ids.filter((id) => !now.ids.includes(id));
  const kept = now.ids.filter((id) => snap.ids.includes(id));
  const title = (id) => cat.get(id)?.title ?? id;
  const row = (id, group, from, to) => ({ id, group, cells: [title(id), from, to] });
  const out = added.map((id) => row(id, 0, own(now.settings, id) ?? before[id] ?? '', after[id] ?? ''));
  const span = first ? null : spanOf(snap, now, changes);
  if (span) {
    for (const id of kept) {
      const list = span.tags.flatMap((t) => (changes[t]?.[id] && typeof changes[t][id] === 'object' ? [changes[t][id]] : []));
      if (!list.length) continue;
      const f = list[0];
      const l = list.at(-1);
      out.push(row(id, 0, span.fwd ? f.before : l.after, span.fwd ? l.after : f.before));
    }
  }
  for (const id of removed) out.push(row(id, 1, after[id] ?? '', own(snap.settings, id) ?? before[id] ?? ''));
  if (!out.length) return null;
  out.sort((x, y) => x.group - y.group || rank(x.id) - rank(y.id) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const footer = out.every((r) => r.group === 1) ? FOOT_AFTER : FOOT_BEFORE;
  return ['| Part | Before | After |', '|---|---|---|', ...out.map((r) => `| ${r.cells.map(cell).join(' | ')} |`), '', footer].join('\n');
}

export function beforeAfter(b, snap, cat) {
  const { before, after, changes } = texts(b.repo);
  return buildTable({ snap, now: snapshot(b.state), cat, before, after, changes });
}
