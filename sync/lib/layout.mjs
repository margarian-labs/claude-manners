import fs from 'node:fs';
import path from 'node:path';
import { assertAllowed, writeFileAtomic } from './fsx.mjs';

export const GUEST = 'claude-manners';
export const GUEST_DIRS = ['sync', 'hooks', 'tools', 'scripts', 'state', 'backups'];
export const STATE_DIR = `${GUEST}/state`;
export const STATE_FILE = `${STATE_DIR}/state.json`;
export const PARTS_FILE = `${STATE_DIR}/parts.json`;
export const BACKUPS_DIR = `${GUEST}/backups`;
export const ENTRY_POINT = 'rules/claude-manners.md';

const abs = (cfg, rel) => path.join(cfg, ...rel.split('/'));
const clean = (dest) => path.posix.normalize(String(dest).replace(/\\/g, '/')).replace(/\/+$/, '');
const under = (d, dir) => d === dir || d.startsWith(`${dir}/`);

export const stateFile = (cfg) => abs(cfg, STATE_FILE);
export const partsFile = (cfg) => abs(cfg, PARTS_FILE);
export const backupsDir = (cfg) => abs(cfg, BACKUPS_DIR);
export const entryPointFile = (cfg) => abs(cfg, ENTRY_POINT);

export function isEngineOwned(dest) {
  const d = clean(dest).toLowerCase();
  return d === ENTRY_POINT || under(d, STATE_DIR) || under(d, BACKUPS_DIR);
}

export function destAllowed(dest) {
  const raw = String(dest).replace(/\\/g, '/');
  if (raw.split('/').includes('..') || path.posix.isAbsolute(raw) || /^[A-Za-z]:/.test(raw)) return false;
  const d = clean(raw);
  if (isEngineOwned(d)) return false;
  return d.startsWith(`${GUEST}/`) || /^skills\/[^/]+(\/|$)/.test(d) || /^agents\/[^/]+$/.test(d);
}

export function writePartsJson(cfg, ids) {
  const file = partsFile(cfg);
  assertAllowed(file);
  const text = JSON.stringify({ parts: [...new Set(ids)].sort() }, null, 2) + '\n';
  try {
    if (fs.readFileSync(file, 'utf8') === text) return file;
  } catch {}
  writeFileAtomic(file, text);
  return file;
}
