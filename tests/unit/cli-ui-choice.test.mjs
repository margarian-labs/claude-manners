import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const DESIGN = ['skill-ui-craft', 'skill-ui-craft-full', 'skill-readable-pages', 'skill-real-design', 'skill-design-md'];
const UI_SKILL = 'skills/ui-craft/SKILL.md';

let env;
let clone;
let r1;
let r2;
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
const ids = (dir) => Object.entries(env.stateOf(dir).parts).filter(([, p]) => p.installed).map(([id]) => id);
const idsOf = (rows) => rows.map((r) => (typeof r === 'string' ? r : r.id));
const to = (sha) => env.cloneAt(sha);

before(() => {
  env = createEnv();
  env.putPart(entryV2('core', {
    always_on: 'payload/core/core.md',
    files: [
      { src: 'payload/skills/verification-before-completion', dest: 'skills/verification-before-completion', mode: 'managed' },
      { src: 'payload/tools/core.sh', dest: 'claude-manners/tools/core.sh', mode: 'managed' },
    ],
  }), {
    'payload/core/core.md': 'Core rule line.\n',
    'payload/skills/verification-before-completion/SKILL.md': '# Ours\n',
    'payload/skills/verification-before-completion/ref.md': 'ours ref\n',
    'payload/tools/core.sh': 'echo core\n',
  });
  env.putPart(entryV2('skill-ui-craft', { files: [{ src: 'payload/skills/ui-craft', dest: 'skills/ui-craft', mode: 'managed' }] }), {
    'payload/skills/ui-craft/SKILL.md': 'Base\n<!-- if part:skill-ui-craft-full -->\nFull block.\n<!-- endif -->\n<!-- if part:skill-real-design -->\nReal block.\n<!-- endif -->\nEnd\n',
    'payload/skills/ui-craft/references/tokens.md': 'tokens\n',
  });
  for (const [id, name] of [['skill-readable-pages', 'readable-pages'], ['skill-real-design', 'real-design'], ['skill-design-md', 'design-md']]) {
    env.putPart(entryV2(id, { files: [{ src: `payload/skills/${name}`, dest: `skills/${name}`, mode: 'managed' }] }), { [`payload/skills/${name}/SKILL.md`]: `${name}\n` });
  }
  r1 = env.release('ui base', 'v2026.12.16.1');
  env.putPart(entryV2('skill-ui-craft-full', { parent: 'skill-ui-craft', needs: [], files: [{ src: 'payload/skills/ui-craft-full/a.md', dest: 'skills/ui-craft/references/a.md', mode: 'managed' }] }), {
    'payload/skills/ui-craft-full/a.md': '# A\n',
  });
  r2 = env.release('ui full', 'v2026.12.16.2');
  env.cloneAt(r1);
  clone = env.user;
});

after(() => env.cleanup());

test('ui choice: catalog has no question without the full pack and one question with it', () => {
  to(r1);
  assert.equal(ok(cli(fresh(), ['catalog'])).ui_question, null);
  to(r2);
  const q = ok(cli(fresh(), ['catalog'])).ui_question;
  assert.equal(q.kind, 'ui');
  assert.equal(q.flag, '--ui');
  assert.deepEqual(q.options.map((o) => o.choice), ['none', 'minimum', 'full']);
  assert.deepEqual(q.options.map((o) => o.label), ['No UI/UX', 'Minimum', 'Full']);
  assert.deepEqual(q.options.find((o) => o.choice === 'none').parts, []);
  assert.deepEqual(q.options.find((o) => o.choice === 'minimum').parts, ['skill-ui-craft']);
  assert.deepEqual(q.options.find((o) => o.choice === 'full').parts, DESIGN);
  assert.equal(typeof q.text, 'string');
  assert.equal(typeof q.how, 'string');
  assert.ok(q.cards.includes('Part skill-ui-craft'));
  assert.match(q.cards, /Adds: skill ui-craft\n/);
  assert.match(q.cards, /Adds: 1 file for skill ui-craft(\n|$)/);
});

test('ui choice: install --ui maps to parts', () => {
  to(r2);
  let dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only', '--ui', 'full']));
  for (const id of DESIGN) assert.ok(ids(dir).includes(id), id);
  assert.match(read(dir, UI_SKILL), /Full block\./);
  assert.match(read(dir, UI_SKILL), /Real block\./);

  dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only', '--ui', 'minimum']));
  assert.ok(ids(dir).includes('skill-ui-craft'));
  for (const id of DESIGN.slice(1)) assert.ok(!ids(dir).includes(id), id);
  assert.doesNotMatch(read(dir, UI_SKILL), /Full block\./);
  assert.doesNotMatch(read(dir, UI_SKILL), /Real block\./);

  dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only', '--ui', 'none']));
  for (const id of DESIGN) assert.ok(!ids(dir).includes(id), id);

  const bad = cli(fresh(), ['install', '--choice', 'core-only', '--ui', 'bogus']);
  assert.equal(bad.status, 1);
  assert.match(bad.json.error, /--ui needs none, minimum or full/);
});

test('ui choice: update asks before it changes anything and --ui answers it', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  to(r2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.ui_question.options.map((o) => o.choice), ['none', 'minimum', 'full', 'never']);
  for (const id of [...idsOf(plan.new_parts), ...idsOf(plan.not_added), ...plan.install_all, ...plan.ask_separately]) {
    assert.ok(!DESIGN.includes(id), id);
  }
  assert.deepEqual(plan.ui_question.options.find((o) => o.choice === 'never').parts, DESIGN);

  const before = snap(dir);
  const r = cli(dir, ['update']);
  assert.equal(r.status, 2);
  assert.equal(r.json.status, 'needs-answer');
  assert.equal(r.json.questions.length, 1);
  assert.equal(r.json.questions[0].kind, 'ui');
  assert.deepEqual(snap(dir), before);

  ok(cli(dir, ['update', '--ui', 'none']));
  for (const id of DESIGN) assert.ok(!ids(dir).includes(id), id);
  assert.equal(ok(cli(dir, ['update'])).nothing_to_do, true);
});

test('ui choice: update --ui full installs the five parts and a plan with --ui carries no question', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  to(r2);
  const p = ok(cli(dir, ['update', '--plan', '--ui', 'full']));
  assert.equal(p.ui_question, null);
  ok(cli(dir, ['update', '--ui', 'full']));
  for (const id of DESIGN) assert.ok(ids(dir).includes(id), id);
});

test('ui choice: with only UI craft installed the options adapt', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-ui-craft']));
  to(r2);
  const q = ok(cli(dir, ['update', '--plan'])).ui_question;
  assert.deepEqual(q.options.map((o) => o.choice), ['none', 'full', 'never']);
  assert.equal(q.options.find((o) => o.choice === 'none').label, 'Keep what I have');
  assert.deepEqual(q.options.find((o) => o.choice === 'full').parts, DESIGN.filter((id) => id !== 'skill-ui-craft'));
});

test('ui choice: with all four old parts installed only the full pack is offered', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-ui-craft,skill-readable-pages,skill-real-design,skill-design-md']));
  to(r2);
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(plan.ui_question.options.find((o) => o.choice === 'full').parts, ['skill-ui-craft-full']);
  assert.ok(!idsOf(plan.new_parts).includes('skill-ui-craft-full'));
});

test('ui choice: a never mark on Real Design is named in Full and cleared by it', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  ok(cli(dir, ['offers', '--never', 'skill-real-design']));
  to(r2);
  const q = ok(cli(dir, ['update', '--plan'])).ui_question;
  assert.match(q.options.find((o) => o.choice === 'full').description, /Removes your never mark on Part skill-real-design/);
  ok(cli(dir, ['update', '--ui', 'full']));
  assert.ok(!env.stateOf(dir).never_ask.includes('skill-real-design'));
  assert.ok(ids(dir).includes('skill-real-design'));
});

test('ui choice: never answered through offers hides the question', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  to(r2);
  const q = ok(cli(dir, ['update', '--plan'])).ui_question;
  ok(cli(dir, ['offers', '--never', q.options.find((o) => o.choice === 'never').parts.join(',')]));
  const plan2 = ok(cli(dir, ['update', '--plan']));
  assert.equal(plan2.ui_question, null);
});

test('ui choice: --only does not stop on the question', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  to(r2);
  assert.equal(cli(dir, ['update', '--only', 'core']).status, 0);
});

test('ui choice: removing Real Design alone works with the full pack; UI craft alone is refused', () => {
  const dir = fresh();
  to(r2);
  ok(cli(dir, ['install', '--choice', 'core-only', '--ui', 'full']));
  ok(cli(dir, ['uninstall', '--parts', 'skill-real-design']));
  assert.ok(ids(dir).includes('skill-ui-craft'));
  assert.ok(ids(dir).includes('skill-ui-craft-full'));
  assert.doesNotMatch(read(dir, UI_SKILL), /Real block\./);
  assert.match(read(dir, UI_SKILL), /Full block\./);
  const r = cli(dir, ['uninstall', '--parts', 'skill-ui-craft']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /needs skill-ui-craft/);
  ok(cli(dir, ['rollback', '--last']));
  assert.match(read(dir, UI_SKILL), /Real block\./);
  assert.ok(ids(dir).includes('skill-real-design'));
});

test('ui choice: naming a design part with --parts does not ask', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'pick', '--parts', 'skill-ui-craft']));
  to(r2);
  ok(cli(dir, ['update', '--parts', 'skill-readable-pages']));
  assert.ok(ids(dir).includes('skill-readable-pages'));
  assert.ok(!ids(dir).includes('skill-ui-craft-full'));
});

test('ui choice: Minimum names the never mark it removes', () => {
  const dir = fresh();
  to(r1);
  ok(cli(dir, ['install', '--choice', 'core-only']));
  ok(cli(dir, ['offers', '--never', 'skill-ui-craft']));
  to(r2);
  const q = ok(cli(dir, ['update', '--plan'])).ui_question;
  assert.match(q.options.find((o) => o.choice === 'minimum').description, /Removes your never mark/);
  ok(cli(dir, ['update', '--ui', 'minimum']));
  assert.ok(ids(dir).includes('skill-ui-craft'));
  assert.ok(!env.stateOf(dir).never_ask.includes('skill-ui-craft'));
});
