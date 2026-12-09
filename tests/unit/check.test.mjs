import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doubleShipped } from '../../owner/check.mjs';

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
