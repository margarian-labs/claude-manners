import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadCatalog, loadPitches, loadQuestions, validateCatalog, validateEntry, validatePitches, missingParts, PART_IDS, PART_QUESTIONS } from '../../sync/lib/catalog.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fragment = (s) => JSON.parse(fs.readFileSync(path.join(repo, s), 'utf8'));

test('the real catalog holds exactly the 49 part ids and validates', () => {
  const cat = loadCatalog(repo);
  assert.equal(PART_IDS.size, 49);
  assert.deepEqual([...cat.keys()].sort(), [...PART_IDS].sort());
  assert.deepEqual(missingParts(cat), []);
  assert.deepEqual(validateCatalog(cat, loadQuestions(repo)), []);
});

test('the real pitch lines cover every part and validate', () => {
  assert.deepEqual(validatePitches(loadPitches(repo), [...PART_IDS]), []);
});

test('the recommended parts are the base and the Minimum of each pack', () => {
  const rec = [...loadCatalog(repo).values()].filter((e) => e.level === 'recommended').map((e) => e.id).sort();
  assert.deepEqual(rec, ['away-mode', 'compact-recovery', 'compact-summary', 'habit-plan-mode', 'handoff', 'inbound-sessions', 'jq', 'orchestration', 'skill-clarify', 'skill-code', 'skill-security', 'skill-systematic-debugging', 'skill-ui-craft', 'status-line', 'style-short', 'tidy']);
});

test('compact-window is core and jq is a recommended child of the status line', () => {
  const cat = loadCatalog(repo);
  const cw = cat.get('compact-window');
  assert.equal(cw.question, 'core');
  assert.equal(cw.level, 'core');
  assert.deepEqual(validateEntry(cw, PART_IDS), []);
  const jq = cat.get('jq');
  assert.deepEqual(validateEntry(jq, PART_IDS), []);
  assert.equal(jq.parent, 'status-line');
  assert.equal(jq.level, 'recommended');
  assert.equal(jq.question, 'terminal-look');
  assert.equal(jq.default_ticked, false);
  assert.equal(jq.machine_steps.length, 1);
  assert.equal(jq.machine_steps[0].skip_if, 'cmd:jq');
  assert.deepEqual(Object.keys(jq.machine_steps[0]), ['run', 'undo', 'ask', 'skip_if']);
  assert.equal(PART_QUESTIONS['terminal-look'].indexOf('jq'), PART_QUESTIONS['terminal-look'].indexOf('status-line') + 1);
});

test('the session-names root value lists the folders to detect', () => {
  const v = loadCatalog(repo).get('session-names').values.find((x) => x.key === 'PROJECTS_ROOT');
  assert.equal(v.type, 'string');
  assert.equal(v.default, '');
  assert.equal(v.ask, 'Sessions are named after their project folder. Which folders hold your projects?');
  assert.deepEqual(v.detect_dirs, ['Desktop/Projects', 'Desktop/code', 'OneDrive/Desktop/Projects', 'Projects', 'code', 'source/repos', 'repos', 'Documents/GitHub']);
});

test('setting-utf8 is ticked by default and only for Windows', () => {
  const e = loadCatalog(repo).get('setting-utf8');
  assert.equal(e.default_ticked, true);
  assert.ok(e.needs.includes('windows'));
});

test('every file, settings fragment and always-on file named in an entry exists', () => {
  for (const [id, e] of loadCatalog(repo)) {
    for (const f of e.files) assert.ok(fs.existsSync(path.join(repo, f.src)), `${id}: ${f.src}`);
    for (const s of e.settings) {
      assert.ok(fs.existsSync(path.join(repo, s)), `${id}: ${s}`);
      assert.doesNotThrow(() => fragment(s), `${id}: ${s} is not JSON`);
    }
    if (e.always_on !== null) assert.ok(fs.existsSync(path.join(repo, e.always_on)), `${id}: ${e.always_on}`);
  }
});

test('no two parts install the same destination', () => {
  const owners = new Map();
  for (const [id, e] of loadCatalog(repo)) {
    for (const f of e.files) owners.set(f.dest, [...(owners.get(f.dest) || []), id]);
  }
  const dup = [...owners].filter(([, ids]) => ids.length > 1).map(([dest, ids]) => `${dest}: ${ids.join(', ')}`);
  assert.deepEqual(dup, []);
});

test('verify commands check the installed copies, not payload files', () => {
  for (const [id, e] of loadCatalog(repo)) {
    for (const v of e.verify) {
      const rest = v.replace(/\$\{?CLAUDE_SETUP_REPO\}?\/payload\/[^\s"']+/g, '');
      assert.doesNotMatch(rest, /payload\//, `${id}: ${v}`);
      assert.doesNotMatch(v, /~\/\.claude/, `${id}: ${v}`);
      assert.doesNotMatch(v.replaceAll('${CLAUDE_CONFIG_DIR:-$HOME/.claude}', ''), /\$HOME\/\.claude/, `${id}: ${v}`);
    }
  }
});

test('a part that ships or registers a hook is checked by running one', () => {
  for (const [id, e] of loadCatalog(repo)) {
    const registers = e.settings.some((s) => fragment(s).hooks);
    const ships = e.files.some((f) => f.dest.startsWith('claude-manners/hooks/'));
    if (!registers && !ships) continue;
    assert.ok(e.verify.some((c) => !c.startsWith('node --check ')), `${id} has hooks but no verify command that runs one`);
  }
});

test('status-line verify leaves no temp folder behind', { skip: spawnSync('bash', ['-c', 'exit 0']).status !== 0 }, () => {
  const e = loadCatalog(repo).get('status-line');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-sl-'));
  try {
    const cfgDir = path.join(tmp, 'cfg');
    const tdir = path.join(tmp, 't');
    fs.mkdirSync(path.join(cfgDir, 'claude-manners', 'tools'), { recursive: true });
    fs.mkdirSync(tdir);
    fs.copyFileSync(path.join(repo, 'payload', 'settings', 'statusline.sh'), path.join(cfgDir, 'claude-manners', 'tools', 'statusline.sh'));
    const r = spawnSync('bash', ['-c', e.verify[0]], { cwd: cfgDir, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: cfgDir, CLAUDE_SETUP_REPO: repo, TMPDIR: tdir } });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.deepEqual(fs.readdirSync(tdir), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('orchestration verify runs the reviewer hook on the installed copies', { skip: spawnSync('bash', ['-c', 'exit 0']).status !== 0 }, () => {
  const e = loadCatalog(repo).get('orchestration');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-orch-'));
  try {
    const cfgDir = path.join(tmp, '.claude');
    for (const f of e.files) {
      fs.mkdirSync(path.dirname(path.join(cfgDir, f.dest)), { recursive: true });
      fs.cpSync(path.join(repo, f.src), path.join(cfgDir, f.dest), { recursive: true });
    }
    const env = { ...process.env, HOME: tmp.replace(/\\/g, '/'), USERPROFILE: tmp, CLAUDE_CONFIG_DIR: cfgDir, CLAUDE_SETUP_REPO: repo };
    for (const v of e.verify) {
      const r = spawnSync('bash', ['-c', v], { cwd: cfgDir, encoding: 'utf8', env });
      assert.equal(r.status, 0, `${v}\n${r.stdout}${r.stderr}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
