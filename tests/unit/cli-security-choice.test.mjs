import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createEnv, runCli, entryV2 } from '../helpers/cli-env.mjs';

const SECURITY = ['skill-security', 'skill-security-full', 'plugin-claude-security', 'tool-skillspector'];
const SKILL = 'skills/app-security/SKILL.md';

let env;
let clone;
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
const installed = (dir) => Object.entries(env.stateOf(dir).parts).filter(([, p]) => p.installed).map(([id]) => id);
const idsOf = (rows) => rows.map((r) => (typeof r === 'string' ? r : r.id));
const option = (q, choice) => q.options.find((o) => o.choice === choice);
const skill = (id, name, extra = {}) => env.putPart(entryV2(id, { files: [{ src: `payload/skills/${name}`, dest: `skills/${name}`, mode: 'managed' }], ...extra }), { [`payload/skills/${name}/SKILL.md`]: `${name}\n` });

let base;
let packs;
let noTool;

before(() => {
  env = createEnv();
  env.putPart(entryV2('core', { always_on: 'payload/core/core.md' }), { 'payload/core/core.md': 'Core rule line.\n' });
  skill('tidy', 'tidy');
  base = env.release('base', 'v2026.12.16.1');
  skill('skill-ui-craft', 'ui-craft');
  env.putPart(entryV2('skill-ui-craft-full', { parent: 'skill-ui-craft', files: [{ src: 'payload/skills/ui-full/a.md', dest: 'skills/ui-craft/references/a.md', mode: 'managed' }] }), { 'payload/skills/ui-full/a.md': '# A\n' });
  env.putPart(entryV2('skill-security', { files: [{ src: 'payload/skills/app-security', dest: 'skills/app-security', mode: 'managed' }] }), {
    'payload/skills/app-security/SKILL.md': 'Base\n<!-- if part:skill-security-full -->\nFull block.\n<!-- endif -->\nEnd\n',
  });
  env.putPart(entryV2('skill-security-full', { parent: 'skill-security', files: [{ src: 'payload/skills/sec-full/b.md', dest: 'skills/app-security/references/b.md', mode: 'managed' }] }), { 'payload/skills/sec-full/b.md': '# B\n' });
  env.putPart(entryV2('plugin-claude-security', { parent: 'skill-security', plugins: [{ name: 'claude-security', marketplace: 'anthropics/claude-plugins-official' }] }));
  const tool = (cmd) => entryV2('tool-skillspector', { parent: 'skill-security', needs: [`cmd:${cmd}`, 'part:skill-security-full'], machine_steps: [{ run: 'uv tool install x', undo: 'uv tool uninstall x', ask: 'Install it?' }] });
  env.putPart(tool('node'));
  packs = env.release('packs', 'v2026.12.16.2');
  env.putPart(tool('no-such-command-here'));
  noTool = env.release('packs without the tool', 'v2026.12.16.3');
  env.cloneAt(base);
  clone = env.user;
});

after(() => env.cleanup());

const baseInstall = () => {
  env.cloneAt(base);
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only']));
  env.cloneAt(packs);
  return dir;
};

test('security choice: catalog carries the question next to the UI/UX one', () => {
  env.cloneAt(base);
  assert.equal(ok(cli(fresh(), ['catalog'])).security_question, null);
  env.cloneAt(packs);
  const j = ok(cli(fresh(), ['catalog']));
  const q = j.security_question;
  assert.equal(j.ui_question.kind, 'ui');
  assert.deepEqual([q.kind, q.flag, q.header], ['security', '--security', 'Security']);
  assert.deepEqual(q.options.map((o) => o.label), ['No security pack', 'Minimum', 'Full']);
  assert.deepEqual(q.options.map((o) => o.parts), [[], ['skill-security'], SECURITY]);
  assert.match(q.how, /--security <choice>/);
  assert.match(q.cards, /Adds: plugin claude-security, after its own yes/);
});

test('security choice: install maps each choice to its parts', () => {
  env.cloneAt(packs);
  const has = (dir) => SECURITY.filter((id) => installed(dir).includes(id));
  for (const [choice, want] of [['none', []], ['minimum', ['skill-security']], ['full', SECURITY]]) {
    const dir = fresh();
    const r = ok(cli(dir, ['install', '--choice', 'core-only', '--security', choice]));
    assert.deepEqual(has(dir), want, choice);
    if (choice === 'none') continue;
    assert.equal(fs.readFileSync(path.join(dir, SKILL), 'utf8').includes('Full block.'), choice === 'full');
    assert.deepEqual(r.steps.map((s) => [s.part, s.kind]), choice === 'full' ? [['plugin-claude-security', 'plugin'], ['tool-skillspector', 'machine']] : []);
  }
  const bad = cli(fresh(), ['install', '--choice', 'core-only', '--security', 'bogus']);
  assert.equal(bad.status, 1);
  assert.match(bad.json.error, /--security needs none, minimum or full/);
});

test('security choice: Full names what cannot be installed here and still installs the rest', () => {
  env.cloneAt(noTool);
  const dir = fresh();
  const q = ok(cli(dir, ['catalog'])).security_question;
  assert.deepEqual(option(q, 'full').parts, SECURITY.slice(0, 3));
  assert.match(option(q, 'full').description, /Not available here: Part tool-skillspector \(needs no-such-command-here\)\./);
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  assert.deepEqual(SECURITY.filter((id) => installed(dir).includes(id)), SECURITY.slice(0, 3));
});

test('security choice: a skill folder of the person is named, and nothing is promised that it blocks', () => {
  env.cloneAt(packs);
  const dir = fresh();
  fs.mkdirSync(path.join(dir, 'skills/app-security'), { recursive: true });
  fs.writeFileSync(path.join(dir, SKILL), 'mine\n');
  const { security_question: q, ui_question: ui } = ok(cli(dir, ['catalog']));
  assert.deepEqual(q.options.map((o) => [o.choice, o.parts]), [['none', []], ['full', []]]);
  assert.match(option(q, 'full').description, /^Nothing can be added on this PC\. Not available here: Part skill-security \(you already have your own skills\/app-security\), /);
  assert.deepEqual(ui.options.map((o) => o.choice), ['none', 'minimum', 'full']);
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  assert.deepEqual(SECURITY.filter((id) => installed(dir).includes(id)), []);
  assert.equal(fs.readFileSync(path.join(dir, SKILL), 'utf8'), 'mine\n');
});

test('security choice: update asks both open packs at once and each flag answers only its own', () => {
  const dir = baseInstall();
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.deepEqual(option(plan.security_question, 'never').parts, SECURITY);
  assert.ok(!idsOf(plan.new_parts).some((id) => SECURITY.includes(id)));

  const both = cli(dir, ['update']);
  assert.equal(both.status, 2);
  assert.deepEqual(both.json.questions.map((q) => q.kind), ['ui', 'security']);
  assert.deepEqual(cli(dir, ['update', '--ui', 'none']).json.questions.map((q) => q.kind), ['security']);
  assert.deepEqual(cli(dir, ['update', '--security', 'none']).json.questions.map((q) => q.kind), ['ui']);
  assert.deepEqual(cli(dir, ['update', '--parts', 'skill-security']).json.questions.map((q) => q.kind), ['ui']);
  assert.ok(!installed(dir).includes('skill-security'));

  ok(cli(dir, ['update', '--ui', 'none', '--security', 'full']));
  assert.deepEqual(SECURITY.filter((id) => installed(dir).includes(id)), SECURITY);
  assert.ok(!installed(dir).includes('skill-ui-craft'));
  assert.equal(ok(cli(dir, ['update', '--plan'])).security_question, null);
});

test('security choice: Minimum leaves the Full offer, never hides the question', () => {
  const dir = baseInstall();
  ok(cli(dir, ['update', '--ui', 'none', '--security', 'minimum']));
  const q = ok(cli(dir, ['update', '--plan'])).security_question;
  assert.deepEqual(q.options.map((o) => o.label), ['Keep what I have', 'Full', 'Never ask again']);
  ok(cli(dir, ['offers', '--never', option(q, 'never').parts.join(',')]));
  const plan = ok(cli(dir, ['update', '--plan']));
  assert.equal(plan.security_question, null);
  assert.equal(plan.ui_question.kind, 'ui');
  assert.ok(!idsOf([...plan.new_parts, ...plan.not_added]).some((id) => SECURITY.includes(id)));
});

test('uninstall names every part that needs the removed one, with a list that works', () => {
  env.cloneAt(packs);
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  const refused = (id) => {
    const r = cli(dir, ['uninstall', '--parts', id]);
    assert.equal(r.status, 1);
    return r.json.error;
  };
  assert.match(refused('skill-security-full'), /^tool-skillspector needs skill-security-full: remove it too \(--parts skill-security-full,tool-skillspector\) or leave both$/);
  const text = refused('skill-security');
  for (const id of SECURITY.slice(1)) assert.ok(text.includes(id), text);
  assert.match(text, / need skill-security: remove them too \(--parts skill-security,.*\) or leave all of them$/);
  ok(cli(dir, ['uninstall', '--parts', /--parts ([^)]+)\)/.exec(text)[1]]));
  assert.deepEqual(SECURITY.filter((id) => installed(dir).includes(id)), []);
});

test('uninstall also names a part that needs the removed one only through another part', () => {
  env.putPart(entryV2('tidy', { needs: ['part:plugin-claude-security'], files: [{ src: 'payload/skills/tidy', dest: 'skills/tidy', mode: 'managed' }] }));
  env.cloneAt(env.release('chain', 'v2026.12.16.4'));
  const dir = fresh();
  ok(cli(dir, ['install', '--choice', 'core-only', '--security', 'full']));
  ok(cli(dir, ['update', '--parts', 'tidy', '--ui', 'none']));
  const r = cli(dir, ['uninstall', '--parts', 'skill-security']);
  assert.equal(r.status, 1);
  assert.match(r.json.error, /\btidy\b.* need skill-security, plugin-claude-security: |\btidy\b.* need skill-security: /);
  assert.match(r.json.error, /--parts skill-security,[^)]*tidy/);
});
