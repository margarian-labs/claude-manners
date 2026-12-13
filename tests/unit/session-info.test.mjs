import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../payload/scripts/session-info.mjs');
const ID = '11111111-2222-3333-4444-555555555555';

function write(dir, rel, content) {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), content);
}

function run(home, id) {
  const r = spawnSync(process.execPath, [SCRIPT, id], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  return { status: r.status, out: r.stdout };
}

function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'session-info-'));
  try { fn(home); } finally { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}

test('finds a live session with no transcript yet by its session file', () => withHome((home) => {
  write(home, `.claude/sessions/4242.json`, JSON.stringify({ pid: 4242, sessionId: ID, name: 'arthu-f7', nameSource: 'derived', kind: 'interactive', status: 'idle', cwd: '/work', startedAt: 0 }));
  write(home, `.claude/sessions/4242.secret.key`, 'not json');
  fs.mkdirSync(path.join(home, '.claude/projects'), { recursive: true });
  const r = run(home, ID);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^name: arthu-f7 \(derived\) \| kind: interactive \| status: idle/m);
  assert.match(r.out, /^transcript: none yet/m);
}));

test('prints both the live session and its transcript when both exist', () => withHome((home) => {
  write(home, `.claude/sessions/7.json`, JSON.stringify({ sessionId: ID, name: 'MO build', nameSource: 'user' }));
  write(home, `.claude/projects/p/${ID}.jsonl`, JSON.stringify({ timestamp: '2026-12-13T10:00:00Z', cwd: '/work' }) + '\n');
  const r = run(home, ID);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /^name: MO build \(user\)/m);
  assert.match(r.out, /^first record: 2026-12-13T10:00:00Z/m);
}));

test('NOT FOUND when there is neither a live session nor a transcript', () => withHome((home) => {
  write(home, `.claude/sessions/7.json`, JSON.stringify({ sessionId: 'other-id-0000', name: 'x' }));
  const r = run(home, ID);
  assert.equal(r.status, 2);
  assert.match(r.out, /^NOT FOUND: no live session/m);
}));
