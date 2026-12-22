import { ENTRY_POINT } from './layout.mjs';
import { entryStatus } from './entry.mjs';
import { entryItem } from './cmd-remove.mjs';
import { ask, baseX, crashGuard, execute, finalize, has, list, loadCat, ok, resLines } from './cli.mjs';
import { PACKS } from './catalog.mjs';
import { packsAfterAskAgain, packsAfterNever } from './packs.mjs';
import { headCommit } from './repo.mjs';
import { save } from './state.mjs';

const sortedUniq = (ids) => [...new Set(ids)].sort();
const titles = (cat, ids) => ids.map((id) => cat.get(id)?.title ?? id).join(', ');

export function cmdOffers(b) {
  const a = b.a;
  if (has(a, 'never') === has(a, 'ask-again')) throw new Error('offers needs exactly one of --never <ids> or --ask-again [ids]');
  const ids = list(a, has(a, 'never') ? 'never' : 'ask-again');
  if (has(a, 'never') && !ids.length) throw new Error('--never needs at least one part id');
  const before = sortedUniq(b.state.never_ask);
  const x = baseX(b);
  const { cat } = entryItem(b, x);
  let newest = new Map();
  let unreadable = false;
  try {
    if (b.repo) newest = loadCat(b, headCommit(b.repo)).cat;
  } catch {
    unreadable = true;
  }
  const known = new Map([...newest, ...cat]);
  const unknown = ids.filter((id) => !known.has(id) && !(has(a, 'ask-again') && before.includes(id)));
  if (unknown.length) throw new Error(unreadable ? `the newest catalog could not be read, so these part(s) could not be checked: ${unknown.join(', ')}` : `unknown part(s): ${unknown.join(', ')}`);
  let after;
  if (has(a, 'never')) {
    const bad = ids.filter((id) => b.state.parts[id]?.installed === true || known.get(id).level === 'core');
    if (bad.length) throw new Error(`cannot mark installed or core part(s) as never suggest: ${bad.join(', ')}`);
    after = sortedUniq([...before, ...ids]);
  } else after = ids.length ? before.filter((id) => !ids.includes(id)) : [];
  const data = { command: 'offers', never_ask_before: before, never_ask_after: after };
  const packs = has(a, 'never') ? packsAfterNever(b.state, after) : packsAfterAskAgain(b.state, known, ids);
  const reopened = Object.keys(packs).filter((key) => packs[key] === 'ask' && b.state.packs?.[key] !== 'ask');
  data.packs_asked_again = reopened;
  const packLine = reopened.length ? [`Asked about again at the next sync: ${reopened.map((key) => PACKS[key].header).join(', ')}.`] : [];
  if (before.join() === after.join()) {
    if (JSON.stringify(packs) !== JSON.stringify(b.state.packs ?? {}) && !has(a, 'plan')) {
      b.state.packs = packs;
      save(b.state, b.cfg);
    }
    return ok({ ...data, mode: has(a, 'plan') ? 'plan' : 'applied', files: [] }, reopened.length ? packLine : ['Nothing to change.']);
  }
  const { head, item } = entryItem(b, x, after);
  const marked = after.filter((id) => !before.includes(id));
  const cleared = before.filter((id) => !after.includes(id));
  const lines = [
    ...(marked.length ? [`Never suggest: ${titles(known, marked)}.`] : []),
    ...(cleared.length ? [`Ask about again: ${titles(known, cleared)}.`] : []),
    ...packLine,
    `The index in ${ENTRY_POINT} is updated.`,
  ];
  if (has(a, 'plan')) return ok({ ...data, mode: 'plan', files: item.files }, lines);
  const open = item.questions.filter((q) => !x.keep.includes(q.dest) && !x.overwrite.includes(q.dest));
  if (open.length) return ask(open, lines);
  crashGuard(b);
  const { run, res } = execute(b, head, [item], x, { kind: 'offers', onRun: (state) => { state.never_ask = after; state.packs = packs; } });
  finalize(b, head, run, { setCommit: false });
  const kept = res.held?.includes(ENTRY_POINT) ? [`${ENTRY_POINT} has your own edit and was kept, so its index shows the marks after you let it be replaced.`] : [];
  return ok({ ...data, mode: 'applied', files: item.files, entry: entryStatus(b.cfg, b.state), run: run.id, result: res }, [...lines.filter((l) => !kept.length || !l.startsWith('The index')), ...kept, ...resLines(res)]);
}
