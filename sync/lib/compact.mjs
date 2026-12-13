import fs from 'node:fs';
import path from 'node:path';
import { assertAllowed, backupFile, hashFile, journal, relInside } from './fsx.mjs';
import { defaultMerge as merge, recordSetting, settingKey } from './install.mjs';
import { runDirOf, save } from './state.mjs';

export const COMPACT = 'compact-window';
export const AUTO_TOKENS = 400000;
const TOP = '/autoCompactWindow';
const UNITS = { '': 1, k: 1e3, m: 1e6 };

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const esc = (s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1');
export const isLarge = (v) => typeof v === 'number' && Number.isFinite(v) && v > AUTO_TOKENS;
const big = isLarge;

function docAt(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return isObj(v) ? v : {};
  } catch {
    return {};
  }
}

export const managedFile = (platform = process.platform) => (platform === 'win32' ? 'C:/Program Files/ClaudeCode/managed-settings.json' : platform === 'darwin' ? '/Library/Application Support/' + 'ClaudeCode/managed-settings.json' : '/etc/claude-code/managed-settings.json');

export function parseWindow(raw) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*$/.exec(String(raw));
  return m ? Math.round(Number(m[1]) * UNITS[m[2].toLowerCase()]) : null;
}

export function windowsIn(doc) {
  const out = [];
  if (!isObj(doc)) return out;
  if (big(doc.autoCompactWindow)) out.push({ pointer: TOP, value: doc.autoCompactWindow });
  if (isObj(doc.modelSettings)) {
    for (const [model, s] of Object.entries(doc.modelSettings)) {
      if (isObj(s) && big(s.autoCompactWindow)) out.push({ pointer: `/modelSettings/${esc(model)}/autoCompactWindow`, value: s.autoCompactWindow });
    }
  }
  return out;
}

export function compactCheck(cfg, state, { env = process.env, cwd = process.cwd(), managedPath = managedFile() } = {}) {
  const user = docAt(path.join(cfg, 'settings.json'));
  const large = windowsIn(user);
  const reported = [];
  const fromEnv = (raw, source) => {
    const tokens = parseWindow(raw);
    if (tokens !== null && tokens > AUTO_TOKENS) reported.push({ source, value: String(raw).trim(), tokens });
  };
  fromEnv(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, 'the CLAUDE_CODE_AUTO_COMPACT_WINDOW environment variable');
  fromEnv(isObj(user.env) ? user.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW : undefined, 'the env section of your settings.json');
  const userFile = path.resolve(cfg, 'settings.json');
  const sameFile = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() === userFile.toLowerCase() : path.resolve(p) === userFile);
  for (const [file, source] of [[path.join(cwd, '.claude', 'settings.json'), 'the .claude/settings.json of this project'], [managedPath, 'the managed settings file']]) {
    if (sameFile(file)) continue;
    const doc = docAt(file);
    for (const w of windowsIn(doc)) reported.push({ source, value: w.value, tokens: w.value });
    fromEnv(isObj(doc.env) ? doc.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW : undefined, source);
  }
  const kept = state?.values?.[COMPACT]?.KEPT;
  const answered = large.length > 0 && isObj(kept) && large.every((w) => kept[w.pointer] === w.value);
  return { large, reported, answered };
}

export function compactForPlan(b, inSet) {
  if (!inSet) return null;
  const c = compactCheck(b.cfg, b.state);
  return c.large.length && !c.answered ? { large: c.large, reported: c.reported } : null;
}

export function legacyWindow(b) {
  const rec = b.state.settings?.[TOP];
  if (rec?.part !== COMPACT || rec.value !== AUTO_TOKENS) return null;
  return docAt(path.join(b.cfg, 'settings.json')).autoCompactWindow === AUTO_TOKENS ? rec : null;
}

export const sizeText = (n) => (n >= 1e6 && n % 1e6 === 0 ? `${n / 1e6}M` : `${Math.round(n / 1000)}K`);

export const isCompactRestore = (entry) => entry.pointer.endsWith('/autoCompactWindow') && (entry.value === 'auto' || entry.value?.$absent === true);

export function applyCompactChoice(b, run, mode, large, res) {
  const { cfg, state } = b;
  if (mode === 'keep') {
    state.values[COMPACT] = { KEPT: Object.fromEntries(large.map((w) => [w.pointer, w.value])) };
    return;
  }
  if (!merge) throw new Error('settings-merge.mjs is not available');
  const sp = path.join(cfg, 'settings.json');
  assertAllowed(sp);
  const runDir = runDirOf(run, cfg);
  const backupAbs = fs.existsSync(sp) ? backupFile(runDir, sp, cfg) : null;
  journal(runDir, { ev: 'settings-begin', part: COMPACT, src: 'compact-check', existed: !!backupAbs, backup: backupAbs ? relInside(cfg, backupAbs) : null, hashBefore: hashFile(sp) });
  const out = merge.applyEdits(sp, large.map((w) => ({ pointer: w.pointer, value: w.pointer === TOP ? undefined : 'auto' })));
  for (const w of out.written) {
    recordSetting(state, w, COMPACT, run.id);
    state.settings[settingKey(w)].prev = w.prev;
  }
  journal(runDir, { ev: 'settings-end', part: COMPACT, hashAfter: hashFile(sp), written: out.written.map(settingKey) });
  res.settings_written.push(...out.written.map((w) => w.pointer));
  save(state, cfg);
}

export const compactRestoreLine = (entry) => `Compaction window: back to ${entry.prev?.$absent === true ? "Claude Code's auto" : `your earlier ${typeof entry.prev === 'number' ? sizeText(entry.prev) : JSON.stringify(entry.prev)}`} (setting ${entry.pointer})`;
