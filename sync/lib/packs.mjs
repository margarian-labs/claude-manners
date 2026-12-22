import { PACKS, packChoices } from './catalog.mjs';

export const PACK_KEYS = Object.keys(PACKS);
const LEVELS = ['none', 'minimum', 'full'];
const NAMES = { none: 'None', minimum: 'Minimum', full: 'Full' };
const FLAGS = [...LEVELS, 'decline'];
const CHANGE = 'Say "change my packs" any time.';

const uniq = (ids) => [...new Set(ids)];
const isIn = (state, id) => state.parts[id]?.installed === true;
const levelParts = (key) => [...PACKS[key].minimum, ...PACKS[key].full];
const higher = (a, b) => (LEVELS.indexOf(a) > LEVELS.indexOf(b) ? a : b);
const recordedLevel = (state, key) => (LEVELS.includes(state.packs?.[key]) ? state.packs[key] : 'none');
export const packParts = (key) => packChoices(PACKS[key]).full;
export const packOf = (id) => PACK_KEYS.find((key) => packParts(key).includes(id)) ?? null;
export const livePacks = (cat) => PACK_KEYS.filter((key) => levelParts(key).every((id) => cat.has(id)));

export function heldLevel(state, key) {
  const all = (ids) => ids.every((id) => isIn(state, id));
  if (!all(PACKS[key].minimum)) return 'none';
  return all(PACKS[key].full) ? 'full' : 'minimum';
}

export function decidedLevel(state, key) {
  const recorded = state.packs?.[key];
  if (recorded === 'ask') return null;
  const held = heldLevel(state, key);
  if (LEVELS.includes(recorded)) return higher(recorded, held);
  if (held !== 'none') return held;
  return levelParts(key).filter((id) => !isIn(state, id)).every((id) => state.never_ask.includes(id)) ? 'none' : null;
}

export function packFlags(get) {
  const flags = {};
  for (const key of PACK_KEYS) {
    const v = get(key);
    if (v === undefined) continue;
    if (!FLAGS.includes(v)) throw new Error(`--${key} needs none, minimum, full or decline`);
    flags[key] = v;
  }
  return flags;
}

export const flagParts = (flags, cat) => uniq(Object.entries(flags).flatMap(([key, v]) => (v === 'decline' ? [] : packChoices(PACKS[key])[v]))).filter((id) => cat.has(id));

export function recordPacks(state, cat, flags) {
  const packs = { ...state.packs };
  for (const key of livePacks(cat)) {
    const v = flags[key];
    const now = higher(recordedLevel(state, key), heldLevel(state, key));
    if (v === 'decline') packs[key] = now;
    else if (v === 'minimum' || v === 'full') packs[key] = higher(v, now);
    else if (packs[key] === undefined && heldLevel(state, key) !== 'none') packs[key] = heldLevel(state, key);
  }
  const changed = PACK_KEYS.some((key) => packs[key] !== state.packs?.[key]);
  state.packs = packs;
  return changed;
}

export function recordHeld(state, keys) {
  state.packs = { ...state.packs, ...Object.fromEntries(keys.map((key) => [key, heldLevel(state, key)])) };
}

export function recordPicked(state, keys) {
  state.packs = { ...state.packs, ...Object.fromEntries(keys.map((key) => [key, higher(recordedLevel(state, key), heldLevel(state, key))])) };
}

export const packsWith = (ids) => uniq([...ids].map(packOf).filter(Boolean));

export function forgetPacks(state, ids) {
  const gone = packsWith(ids);
  state.packs = Object.fromEntries(Object.entries(state.packs ?? {}).flatMap(([key, v]) => {
    if (!gone.includes(key)) return [[key, v]];
    return heldLevel(state, key) === 'none' ? [] : [[key, 'ask']];
  }));
}

export function packsAfterAskAgain(state, cat, ids) {
  const keys = ids.length ? packsWith(ids) : PACK_KEYS.filter((key) => heldLevel(state, key) !== 'full');
  const packs = { ...state.packs };
  for (const key of keys) if (livePacks(cat).includes(key) && decidedLevel(state, key) !== null) packs[key] = 'ask';
  return packs;
}

export function packsAfterNever(state, never) {
  const settled = (key) => levelParts(key).filter((id) => !isIn(state, id)).every((id) => never.includes(id));
  return Object.fromEntries(Object.entries(state.packs ?? {}).filter(([key, v]) => v !== 'ask' || !settled(key)));
}

export function hiddenParts(state, cat, flags) {
  const after = { ...state, packs: { ...state.packs } };
  recordPacks(after, cat, flags);
  return new Set(livePacks(cat).flatMap((key) => {
    const level = decidedLevel(after, key);
    const shown = level === null ? [] : packChoices(PACKS[key])[level];
    return packParts(key).filter((id) => !shown.includes(id));
  }));
}

export function packsLine(state, cat) {
  const live = livePacks(cat);
  if (!live.length) return null;
  const level = (key) => NAMES[decidedLevel(state, key)] ?? 'not chosen yet';
  return `Packs: ${live.map((key) => `${PACKS[key].header} ${level(key)}`).join(', ')}. Say "sync my setup, change my packs" to change them.`;
}

export function tokensOf(cat, ids) {
  return ids.reduce((sum, id) => sum + (cat.get(id).card.cost.tokens_always_on?.value ?? 0), 0);
}
export const num = (n) => n.toLocaleString('en-US');

function dependents(state, cat, ids) {
  const out = new Set(ids);
  for (let more = true; more;) {
    more = false;
    for (const [id, e] of cat) {
      if (out.has(id) || !isIn(state, id)) continue;
      const needs = [e.parent, ...e.needs.filter((n) => n.startsWith('part:')).map((n) => n.slice(5))];
      if (needs.some((n) => out.has(n))) {
        out.add(id);
        more = true;
      }
    }
  }
  return [...out];
}

function cardsText(cat, key, pitchOf) {
  const pack = PACKS[key];
  const rows = (title, ids) => {
    const here = ids.filter((id) => cat.has(id));
    return here.length ? [`  ${title}`, ...here.map((id) => `    ${cat.get(id).title}: ${pitchOf(id)}`)] : [];
  };
  return [pack.header, ...rows('Minimum', pack.minimum), ...rows('Full adds', pack.full), ...rows('Outside tools in Full, each after its own yes', pack.tools)].join('\n');
}

const HOW = (key) => `Ask all the pack questions of this answer together, in one AskUserQuestion call. Pick one option (while the person is away, take none and ask nothing). Then run this command again with --${key} <choice> added, first with --plan and then without it, and keep the flag on every later run of this task. For the choice never, do not pass --${key}: run offers --never with the parts of that option instead.`;

// ctx: { state, cat, pitchOf(id), blockedBy(ids) -> Map of id to reason }; mode: first | update | change
export function packQuestion(ctx, key, mode) {
  const { state, cat } = ctx;
  if (!livePacks(cat).includes(key)) return null;
  const level = decidedLevel(state, key);
  if (mode !== 'change' && level !== null) return null;
  const pack = PACKS[key];
  const choices = packChoices(pack);
  const all = choices.full.filter((id) => cat.has(id));
  const missing = all.filter((id) => !isIn(state, id));
  const installed = all.filter((id) => isIn(state, id));
  const blocked = ctx.blockedBy(missing);
  const titles = (ids) => ids.map((id) => cat.get(id).title).join(', ');
  const isTool = (id) => pack.tools.includes(id);
  const marked = (ids) => ids.filter((id) => state.never_ask.includes(id));

  const addTexts = (ids, wanted) => {
    const plain = ids.filter((id) => !isTool(id));
    const tools = ids.filter(isTool);
    const no = wanted.filter((id) => blocked.has(id)).map((id) => `${cat.get(id).title} (${blocked.get(id)})`);
    return [
      plain.length ? `Adds ${titles(plain)}.` : null,
      tools.length ? `Outside tools, each after its own yes: ${tools.map((id) => `${cat.get(id).title}${tokensOf(cat, [id]) ? ` (about ${num(tokensOf(cat, [id]))} tokens more)` : ''}`).join(', ')}.` : null,
      marked(ids).length ? `Removes your never mark on ${titles(marked(ids))}.` : null,
      no.length ? `Not available here: ${no.join(', ')}.` : null,
    ];
  };
  const cost = (added, removed) => {
    const n = tokensOf(cat, added.filter((id) => !isTool(id))) - tokensOf(cat, removed);
    if (n === 0) return null;
    if (n < 0) return `Saves about ${num(-n)} tokens in every session (estimated).`;
    return `About ${num(n)} ${removed.length || installed.length ? 'more ' : ''}tokens in every session (estimated).`;
  };
  const text = (parts) => parts.filter(Boolean).join(' ');
  const addable = (name) => choices[name].filter((id) => missing.includes(id) && !blocked.has(id));
  const wantedIn = (name) => choices[name].filter((id) => missing.includes(id));
  const never = () => {
    const parts = missing.filter((id) => !state.never_ask.includes(id));
    return { choice: 'never', label: 'Never suggest', description: 'Nothing is added, and Claude never suggests these parts.', parts, remove: [] };
  };

  const options = [];
  if (mode === 'change') {
    const held = heldLevel(state, key);
    const exact = installed.filter((id) => !isTool(id)).length === choices[held].filter((id) => !isTool(id)).length;
    options.push({ choice: level === null ? 'decline' : 'keep', label: exact ? `${NAMES[held]} (now)` : 'Keep what I have', description: installed.length ? `You have: ${titles(installed)}.` : 'Nothing from this pack is installed.', parts: [], remove: [] });
    for (const name of LEVELS) {
      const parts = addable(name);
      const outside = installed.filter((id) => !choices[name].includes(id));
      const remove = outside.length ? dependents(state, cat, outside) : [];
      if (!remove.length && !parts.some((id) => !isTool(id))) continue;
      options.push({ choice: name, label: NAMES[name], description: text([...addTexts(parts, wantedIn(name)), remove.length ? `Removes ${titles(remove)}.` : null, cost(parts, remove)]), parts, remove });
    }
    if (options.length < 4 && never().parts.length) options.push(never());
  } else {
    options.push(installed.length
      ? { choice: 'decline', label: 'Keep what I have', description: `You keep: ${titles(installed)}. Nothing is added.`, parts: [], remove: [] }
      : { choice: 'decline', label: 'None', description: `Nothing is added. ${CHANGE}`, parts: [], remove: [] });
    if (addable('minimum').length) options.push({ choice: 'minimum', label: 'Minimum', description: text(['Recommended.', ...addTexts(addable('minimum'), wantedIn('minimum')), cost(addable('minimum'), [])]), parts: addable('minimum'), remove: [] });
    const full = addable('full');
    options.push({ choice: 'full', label: 'Full', description: text([full.length ? null : missing.length ? 'Nothing can be added on this PC.' : 'You already have all of it.', ...addTexts(full, wantedIn('full')), cost(full, [])]), parts: full, remove: [] });
    if (mode === 'update' && never().parts.length) options.push(never());
  }
  if (options.length < 2) return null;
  return { kind: key, flag: `--${key}`, header: pack.header, current: heldLevel(state, key), text: pack.text, how: HOW(key), cards: cardsText(cat, key, ctx.pitchOf), options };
}
