import fs from 'node:fs';
import { hashFile } from './fsx.mjs';
import { ENTRY_POINT, entryPointFile } from './layout.mjs';
import { PART_IDS } from './catalog.mjs';
import { renderAlwaysOn } from './values.mjs';

export const entryDest = ENTRY_POINT;

export const ENTRY_MARK = '<!-- claude-manners entry point: managed by claude-manners, do not edit; "remove claude-manners" takes it all off, "sync my setup" changes it -->';

const HEADER = 'This is the rule file of the claude-manners guest setup. claude-manners writes it and keeps it up to date; it lists what is installed and when each part helps. To take it all off, say "remove claude-manners". To change what is installed, say "sync my setup". If you edit this file by hand, claude-manners asks before it replaces your edit.';

const INDEX_EXPLAINER = [
  'The index below lists every part of my setup, installed or not. For an installed part the line says when to use it.',
  'When my task clearly matches a part marked not installed, mention it once, in one line with what it gives me, and say I can add it with `sync my setup, add <part>`. Never mention a part marked never suggest.',
  'Once per task at most; if I say no, do not bring it up again in that task.',
  'Never install anything without my yes.',
];

const clean = (s) => s.replace(/\r\n/g, '\n').trim();

export function renderEntry({ cat, chosen, values, readText, never = [] }) {
  const no = new Set(never);
  const out = [ENTRY_MARK, HEADER];
  const ids = ['core', ...[...PART_IDS].filter((id) => id !== 'core')];
  for (const id of ids) {
    const e = cat.get(id);
    if (!e || !chosen.has(id) || !e.always_on) continue;
    const text = readText(e);
    if (text === null || text === undefined) continue;
    const body = clean(renderAlwaysOn(e, text, values, chosen));
    if (body) out.push(body);
  }
  const lines = [];
  for (const id of PART_IDS) {
    const e = cat.get(id);
    if (!e || e.level === 'core' || !e.use_when) continue;
    lines.push(`- ${e.title}: ${e.use_when} ${chosen.has(id) ? '(installed)' : `(not installed, ${no.has(id) ? 'never suggest; add it' : 'add it'} with: sync my setup, add ${id})`}`);
  }
  if (lines.length) out.push(['## Setup index', ...INDEX_EXPLAINER, ...lines].join('\n'));
  return `${out.join('\n\n')}\n`;
}

export function entryStatus(cfg, state) {
  const file = entryPointFile(cfg);
  const expected = state.files?.[ENTRY_POINT]?.hash ?? null;
  const res = (s, actual = null) => ({ state: s, path: file, expected_hash: expected, actual_hash: actual });
  let st;
  try {
    st = fs.lstatSync(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return res(expected || state.parts?.core?.installed ? 'missing' : 'absent');
  }
  if (!st.isFile()) return res('not-a-file');
  const actual = hashFile(file);
  return res(actual === expected ? 'ok' : 'edited', actual);
}
