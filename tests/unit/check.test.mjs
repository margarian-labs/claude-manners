import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeProblems, changeRowProblems, doubleShipped, pitchProblems } from '../../owner/check.mjs';

const part = (id, question, dests, settings = []) => ({ id, question, files: dests.map((dest) => ({ dest })), settings });
const qs = (kind) => new Map([['sessions', { id: 'sessions', kind }]]);

test('doubleShipped: parts of a one-of question may share a file and a settings fragment', () => {
  const entries = [part('a', 'sessions', ['x.md'], ['s/a.json']), part('b', 'sessions', ['x.md'], ['s/a.json'])];
  assert.deepEqual(doubleShipped(entries, qs('one-of')), []);
});

test('doubleShipped: a multi question still reports sharing', () => {
  const entries = [part('a', 'sessions', ['x.md'], ['s/a.json']), part('b', 'sessions', ['x.md'], ['s/a.json'])];
  assert.deepEqual(doubleShipped(entries, qs('multi')), [
    'file x.md is shipped by both a and b',
    'settings fragment s/a.json is shipped by both a and b',
  ]);
});

test('doubleShipped: parts of different questions are reported', () => {
  const entries = [part('a', 'sessions', ['x.md']), part('b', 'other', ['x.md'])];
  assert.deepEqual(doubleShipped(entries, qs('one-of')), ['file x.md is shipped by both a and b']);
});

test('doubleShipped: without questions the old behavior stays', () => {
  const entries = [part('a', 'sessions', ['x.md']), part('b', 'sessions', ['x.md'])];
  assert.deepEqual(doubleShipped(entries), ['file x.md is shipped by both a and b']);
});

test('doubleShipped: a third part outside the one-of question is still reported', () => {
  const entries = [part('a', 'sessions', ['x.md']), part('b', 'sessions', ['x.md']), part('c', 'other', ['x.md'])];
  assert.deepEqual(doubleShipped(entries, qs('one-of')), ['file x.md is shipped by both a and c']);
});

test('pitchProblems: a broken pitches file gives one clear message, a missing file the missing parts', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    assert.deepEqual(await pitchProblems(dir, ['a', 'b']), ['pitches: missing pitch for a', 'pitches: missing pitch for b']);
    fs.mkdirSync(path.join(dir, 'catalog', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'pitches.json'), '{ nope');
    assert.deepEqual(await pitchProblems(dir, ['a', 'b']), ['pitches: catalog/cards/pitches.json is not valid JSON']);
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'pitches.json'), JSON.stringify({ a: 'One.' }));
    assert.deepEqual(await pitchProblems(dir, ['a', 'b']), ['pitches: missing pitch for b']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('beforeProblems: a missing file and a broken before file each give one clear message', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    assert.deepEqual(await beforeProblems(dir, ['a', 'b']), ['before: catalog/cards/before.json is missing']);
    fs.mkdirSync(path.join(dir, 'catalog', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'before.json'), '{ nope');
    assert.deepEqual(await beforeProblems(dir, ['a', 'b']), ['before: catalog/cards/before.json is not valid JSON']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('changeRowProblems: a missing file is accepted and a broken changes file gives one clear message', async () => {
  const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-check-'));
  try {
    fs.cpSync(path.join(project, 'sync', 'lib'), path.join(dir, 'sync', 'lib'), { recursive: true });
    assert.deepEqual(await changeRowProblems(dir), []);
    fs.mkdirSync(path.join(dir, 'catalog', 'cards'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'catalog', 'cards', 'changes.json'), '{ nope');
    assert.deepEqual(await changeRowProblems(dir), ['changes: catalog/cards/changes.json is not valid JSON']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
