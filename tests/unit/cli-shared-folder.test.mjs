import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const VBC = 'skills/verification-before-completion';
const PARENT = 'skill-ui-craft';
const CHILD = 'skill-readable-pages';
const FOLDER = 'skills/ui-craft';
const SKILL = 'skills/ui-craft/SKILL.md';
const TOKENS = 'skills/ui-craft/references/tokens.md';
const A = 'skills/ui-craft/references/a.md';
const B = 'skills/ui-craft/references/b.md';
const C = 'skills/ui-craft/references/c.md';
const OWN = 'skills/ui-craft/own.md';

let env;
let clone;
let c1;
let c2;
let c3;
let c4;
let n = 0;

const ok = (r) => {
  assert.equal(r.status, 0, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.ok, true);
  return r.json;
};
const cli = (dir, args) => runCli(env, [...args, '--repo', clone, '--no-fetch'], { dir });
const fresh = () => {
  const dir = path.join(env.root, `cfg-${++n}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
const has = (dir, rel) => fs.existsSync(path.join(dir, rel));
const snap = (dir) => {
  const out = {};
  const rec = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) rec(path.join(d, e.name), r);
      else out[r] = fs.readFileSync(path.join(d, e.name)).toString('base64');
    }
  };
  rec(dir, '');
  return out;
};
const skillSnap = (dir) => Object.fromEntries(Object.entries(snap(dir)).filter(([k]) => k.startsWith('skills/') || k.startsWith('rules/')));
const ids = (dir) => Object.keys(env.stateOf(dir).parts);

before(() => {
  env = createEnv();
  env.putPart(entryV2('core', {
    always_on: 'payload/core/core.md',
    files: [
      { src: 'payload/skills/verification-before-completion', dest: VBC, mode: 'managed' },
      { src: 'payload/tools/core.sh', dest: 'claude-manners/tools/core.sh', mode: 'managed' },
    ],
  }), {
    'payload/core/core.md': 'Core rule line.\n',
    'payload/skills/verification-before-completion/SKILL.md': '# Ours\n',
    'payload/skills/verification-before-completion/ref.md': 'ours ref\n',
    'payload/tools/core.sh': 'echo core\n',
  });
  const parentEntry = entryV2(PARENT, { files: [{ src: 'payload/skills/ui-craft', dest: FOLDER, mode: 'managed' }] });
  const childEntry = entryV2(CHILD, {
    parent: PARENT,
    files: [
      { src: 'payload/skills/ui-craft-full/a.md', dest: A, mode: 'managed' },
      { src: 'payload/skills/ui-craft-full/b.md', dest: B, mode: 'managed' },
      { src: 'payload/skills/ui-craft-full/c.md', dest: C, mode: 'managed' },
    ],
  });
  const childEntryTrimmed = entryV2(CHILD, {
    parent: PARENT,
    files: [
      { src: 'payload/skills/ui-craft-full/a.md', dest: A, mode: 'managed' },
      { src: 'payload/skills/ui-craft-full/b.md', dest: B, mode: 'managed' },
    ],
  });
  env.putPart(parentEntry, {
    'payload/skills/ui-craft/SKILL.md': 'Base\nEnd\n',
    'payload/skills/ui-craft/references/tokens.md': 'tokens one\n',
  });
  c1 = env.release('base', 'v2026.12.15.1');
  env.putPart(childEntry, {
    'payload/skills/ui-craft-full/a.md': '# A\n',
    'payload/skills/ui-craft-full/b.md': '# B\n',
    'payload/skills/ui-craft-full/c.md': '# C\n',
  });
  env.putPart(parentEntry, {
    'payload/skills/ui-craft/SKILL.md': 'Base\n<!-- if part:skill-readable-pages -->\nChild block.\n<!-- endif -->\nEnd\n',
    'payload/skills/ui-craft/references/tokens.md': 'tokens two\n',
  });
  c2 = env.release('child added', 'v2026.12.15.2');
  env.putPart(childEntryTrimmed);
  c3 = env.release('child drops c', 'v2026.12.15.3');
  env.putPart(parentEntry, {
    'payload/skills/ui-craft/SKILL.md': 'Base two\n<!-- if part:skill-readable-pages -->\nChild block.\n<!-- endif -->\nEnd two\n',
    'payload/skills/ui-craft/references/tokens.md': 'tokens three\n',
  });
  c4 = env.release('parent changed', 'v2026.12.15.4');
  env.cloneAt(c1);
  clone = env.user;
});

after(() => env.cleanup());

test('shared folder: fresh install of both', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  for (const rel of [SKILL, TOKENS, A, B, C]) assert.ok(has(dir, rel), rel);
  assert.match(read(dir, SKILL), /Child block\./);
  const st = env.stateOf(dir);
  assert.equal(st.files[A].part, CHILD);
  assert.equal(st.files[TOKENS].part, PARENT);
  assert.equal(st.files[SKILL].part, PARENT);
  assert.ok(ids(dir).includes(PARENT));
  assert.ok(ids(dir).includes(CHILD));
});

test('shared folder: update from a release that had only the parent', () => {
  const dir = fresh();
  env.cloneAt(c1);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', PARENT]));
  assert.equal(has(dir, A), false);
  env.cloneAt(c2);
  ok(cli(dir, ['update', '--parts', CHILD]));
  for (const rel of [A, B, C]) assert.ok(has(dir, rel), rel);
  assert.match(read(dir, SKILL), /Child block\./);
  assert.equal(read(dir, TOKENS), 'tokens two\n');
  assert.equal(env.stateOf(dir).files[A].part, CHILD);
  env.cloneAt(c3);
  ok(cli(dir, ['update']));
  assert.equal(has(dir, C), false);
  assert.ok(has(dir, A));
  assert.ok(has(dir, B));
  assert.equal(read(dir, TOKENS), 'tokens two\n');
  assert.match(read(dir, SKILL), /Child block\./);
});

test('shared folder: removing only the child', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  const before = skillSnap(dir);
  ok(cli(dir, ['uninstall', '--parts', CHILD]));
  for (const rel of [A, B, C]) assert.equal(has(dir, rel), false, rel);
  assert.ok(has(dir, SKILL));
  assert.ok(has(dir, TOKENS));
  assert.doesNotMatch(read(dir, SKILL), /Child block\./);
  assert.equal(read(dir, SKILL), 'Base\nEnd\n');
  assert.ok(!ids(dir).includes(CHILD));
  assert.ok(ids(dir).includes(PARENT));
  ok(cli(dir, ['rollback', '--last']));
  assert.deepEqual(skillSnap(dir), before);
});

test('shared folder: removing the parent while the child stays is refused', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  const snapBefore = snap(dir);
  const r = cli(dir, ['uninstall', '--parts', PARENT]);
  assert.ok(r.status !== 0 || r.json?.ok !== true, `${r.text}\n${r.stderr}`);
  assert.deepEqual(snap(dir), snapBefore);
});

test('shared folder: removing everything leaves nothing of the folder behind', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  assert.ok(has(dir, FOLDER));
  ok(cli(dir, ['uninstall']));
  assert.equal(fs.existsSync(path.join(dir, FOLDER)), false);
  assert.equal(fs.existsSync(path.join(dir, 'skills')), false);
  assert.deepEqual(fs.readdirSync(dir), ['claude-manners']);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'claude-manners')), ['backups']);
});

test('shared folder: a person\'s own folder of that name', () => {
  const dir = fresh();
  fs.mkdirSync(path.join(dir, FOLDER), { recursive: true });
  fs.writeFileSync(path.join(dir, OWN), 'mine\n');
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  assert.deepEqual(fs.readdirSync(path.join(dir, FOLDER)), ['own.md']);
  assert.equal(read(dir, OWN), 'mine\n');
  assert.ok(!ids(dir).includes(PARENT));
  assert.ok(!ids(dir).includes(CHILD));
  assert.ok(env.stateOf(dir).parts.core);
});

test('shared folder: a release that changes only the parent keeps the child files', () => {
  const dir = fresh();
  env.cloneAt(c3);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  assert.equal(has(dir, C), false);
  env.cloneAt(c4);
  ok(cli(dir, ['update']));
  assert.equal(read(dir, TOKENS), 'tokens three\n');
  assert.equal(read(dir, SKILL), 'Base two\nChild block.\nEnd two\n');
  assert.equal(read(dir, A), '# A\n');
  assert.equal(read(dir, B), '# B\n');
  assert.equal(env.stateOf(dir).files[A].part, CHILD);
  assert.equal(env.stateOf(dir).files[SKILL].part, PARENT);
  ok(cli(dir, ['rollback', '--last']));
  assert.equal(read(dir, TOKENS), 'tokens two\n');
  assert.equal(read(dir, A), '# A\n');
  assert.equal(read(dir, B), '# B\n');
});

test('a hand-edited guide is reported when only the full pack is removed', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  fs.appendFileSync(path.join(dir, A), 'mine by hand\n');
  const r = cli(dir, ['uninstall', '--parts', CHILD]);
  assert.equal(r.status, 2, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.status, 'needs-answer');
  assert.ok(r.json.questions.some((q) => q.dest === A), r.text);
  assert.equal(read(dir, A), '# A\nmine by hand\n');
});

test('a hand-edited guide is reported on update', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', `${PARENT},${CHILD}`]));
  fs.appendFileSync(path.join(dir, A), 'mine by hand\n');
  env.putPart(entryV2(CHILD, {
    parent: PARENT,
    files: [
      { src: 'payload/skills/ui-craft-full/a.md', dest: A, mode: 'managed' },
      { src: 'payload/skills/ui-craft-full/b.md', dest: B, mode: 'managed' },
      { src: 'payload/skills/ui-craft-full/c.md', dest: C, mode: 'managed' },
    ],
  }), { 'payload/skills/ui-craft-full/a.md': '# A two\n' });
  const c5 = env.release('child a changed', 'v2026.12.15.5');
  env.cloneAt(c5);
  const r = cli(dir, ['update']);
  assert.equal(r.status, 2, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.status, 'needs-answer');
  assert.ok(r.json.questions.some((q) => q.dest === A && q.kind === 'local-edit'), r.text);
  assert.equal(read(dir, A), '# A\nmine by hand\n');
});

test('a hand-edited SKILL.md is kept when the full pack is added', () => {
  const dir = fresh();
  env.cloneAt(c2);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', PARENT]));
  fs.appendFileSync(path.join(dir, SKILL), 'mine by hand\n');
  const r = cli(dir, ['update', '--parts', CHILD]);
  assert.equal(r.status, 2, `${r.text}\n${r.stderr}`);
  assert.equal(r.json.status, 'needs-answer');
  assert.ok(r.json.questions.some((q) => q.dest === SKILL && q.kind === 'local-edit'), r.text);
  assert.match(read(dir, SKILL), /mine by hand\n$/);
});
