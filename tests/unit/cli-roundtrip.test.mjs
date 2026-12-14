import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const ENTRY = 'rules/claude-manners.md';
const TOOL = 'claude-manners/tools/p-file.sh';
const SKILL = 'skills/skill-research/SKILL.md';
const STATUS = 'claude-manners/tools/statusline.sh';
const MINE = 'rules/mine.md';
const NEW = { type: 'command', command: 'new.sh', padding: 0 };
const OLD = { type: 'command', command: 'my.sh', padding: 2 };
const PICK = ['install', '--choice', 'pick', '--parts', 'skill-research,status-line,update-check'];
const ORIGINAL = {
  statusLine: OLD,
  hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'mine.sh' }] }] },
  theme: 'dark',
};

let env;
let clone;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const asked = (r) => {
  assert.equal(r.status, 2, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.status, 'needs-answer');
  return r.json.questions;
};
const cli = (args) => runCli(env, [...args, '--repo', clone, '--no-fetch']);
const settings = () => JSON.parse(env.read('settings.json'));
const snap = () => {
  const out = {};
  const rec = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out[r] = crypto.createHash('sha256').update(fs.readFileSync(path.join(d, e.name))).digest('hex');
    }
  };
  rec(env.cfg, '');
  return out;
};
const backups = (s) => Object.keys(s).filter((k) => k.startsWith('claude-manners/backups/'));
const seed = () => {
  fs.writeFileSync(path.join(env.cfg, 'settings.json'), `${JSON.stringify(ORIGINAL, null, 2)}\n`);
  fs.mkdirSync(path.join(env.cfg, 'rules'), { recursive: true });
  fs.writeFileSync(path.join(env.cfg, MINE), 'my own rule\n');
  return snap();
};
const assertRestored = (before, except = []) => {
  const now = snap();
  for (const [k, h] of Object.entries(before)) assert.equal(now[k], h, `${k} differs`);
  const extra = Object.keys(now).filter((k) => !(k in before) && !k.startsWith('claude-manners/backups/') && !except.includes(k));
  assert.deepEqual(extra, []);
};

before(() => {
  env = createEnv();
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  env.putPart(entryV2('skill-research', {
    files: [{ src: 'payload/tools/p-file.sh', dest: TOOL, mode: 'managed' }, { src: 'payload/skills/research/SKILL.md', dest: SKILL, mode: 'managed' }],
  }), { 'payload/tools/p-file.sh': 'echo file\n', 'payload/skills/research/SKILL.md': '# Research\n' });
  env.putPart(entryV2('status-line', {
    files: [{ src: 'payload/tools/statusline.sh', dest: STATUS, mode: 'managed' }],
    settings: ['payload/settings/fragments/status-line.json'],
  }), { 'payload/tools/statusline.sh': 'echo line\n', 'payload/settings/fragments/status-line.json': JSON.stringify({ statusLine: NEW }) });
  env.putPart(entryV2('update-check', { settings: ['payload/settings/fragments/hooks.json'] }), {
    'payload/settings/fragments/hooks.json': JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'part.sh' }] }] } }),
  });
  clone = env.cloneAt(env.release('fixture catalog', 'v2026.12.09.1'));
});

beforeEach(() => {
  fs.rmSync(env.cfg, { recursive: true, force: true });
  fs.mkdirSync(env.cfg, { recursive: true });
});

after(() => {
  try {
    env.cleanup();
  } catch {}
});

test('round trip with everything accepted restores the original exactly', () => {
  const before = seed();
  const plan = ok(cli([...PICK, '--plan']));
  assert.equal(plan.mode, 'plan');
  assert.deepEqual(snap(), before);
  assert.ok(plan.settings.some((s) => s.pointer === '/statusLine/command' && s.conflict === true));
  ok(cli([...PICK, '--accept-settings', '/statusLine']));
  assert.deepEqual(settings().statusLine, NEW);
  const hooks = settings().hooks.SessionStart.flatMap((e) => e.hooks.map((h) => h.command));
  assert.deepEqual(hooks.sort(), ['mine.sh', 'part.sh']);
  assert.equal(env.exists(ENTRY), true);
  assert.deepEqual(Object.keys(env.stateOf().parts).sort(), ['compact-window', 'core', 'skill-research', 'status-line', 'sync-engine', 'update-check']);
  ok(cli(['status']));
  const afterInstall = snap();
  ok(cli(['uninstall', '--plan']));
  assert.deepEqual(snap(), afterInstall);
  ok(cli(['uninstall']));
  assert.deepEqual(settings(), ORIGINAL);
  assertRestored(before);
  const left = fs.existsSync(path.join(env.cfg, 'claude-manners')) ? Object.keys(snap()).filter((k) => k.startsWith('claude-manners/')) : [];
  assert.deepEqual(left.filter((k) => !k.startsWith('claude-manners/backups/')), []);
  assert.equal(fs.readFileSync(path.join(env.cfg, MINE), 'utf8'), 'my own rule\n');
});

test('status reports repo.path, repo.tag and repo.commit', () => {
  seed();
  ok(cli([...PICK, '--accept-settings', '/statusLine']));
  const st = ok(cli(['status']));
  for (const k of ['path', 'tag', 'commit']) assert.ok(k in st.repo, `repo.${k}`);
  assert.equal(st.repo.path, clone);
});

test('a settings conflict that is not accepted leaves the user statusLine alone', () => {
  const before = seed();
  const plan = ok(cli([...PICK, '--plan']));
  const c = plan.settings.filter((s) => s.conflict);
  assert.ok(c.length > 0);
  assert.ok(c.every((s) => s.accepted === false));
  const r = ok(cli(PICK));
  assert.equal(r.mode, 'applied');
  assert.deepEqual(settings().statusLine, OLD);
  ok(cli(['uninstall']));
  assert.deepEqual(settings(), ORIGINAL);
  assertRestored(before);
});

test('installing twice changes nothing and uninstall still restores the original', () => {
  const before = seed();
  ok(cli([...PICK, '--accept-settings', '/statusLine']));
  const files = () => Object.fromEntries(Object.entries(snap()).filter(([k]) => !k.startsWith('claude-manners/state/') && !k.startsWith('claude-manners/backups/')));
  const once = files();
  const again = ok(cli([...PICK, '--accept-settings', '/statusLine']));
  assert.equal(again.mode, 'applied');
  assert.deepEqual(files(), once);
  ok(cli(['uninstall']));
  assert.deepEqual(settings(), ORIGINAL);
  assertRestored(before);
});

test('a local edit makes uninstall ask, and --keep leaves just that file', () => {
  const before = seed();
  ok(cli([...PICK, '--accept-settings', '/statusLine']));
  fs.writeFileSync(path.join(env.cfg, TOOL), 'echo edited\n');
  const q = asked(cli(['uninstall']));
  assert.equal(q[0].kind, 'local-edit-remove');
  assert.equal(q[0].dest, TOOL);
  const r = ok(cli(['uninstall', '--keep', TOOL]));
  assert.deepEqual(r.kept, [TOOL]);
  assert.equal(fs.readFileSync(path.join(env.cfg, TOOL), 'utf8'), 'echo edited\n');
  assert.deepEqual(settings(), ORIGINAL);
  assertRestored(before, [TOOL]);
});
