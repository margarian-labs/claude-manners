import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coerceValue, fillText, fillTyped, mergedValues, renderAlwaysOn, settingValueFragments, valueText } from '../../sync/lib/values.mjs';

const num = { key: 'N', type: 'number', default: 5, ask: 'n', target: { setting: '/n' }, min: 1, max: 10, whole: true };
const lst = { key: 'L', type: 'list', default: [], ask: 'l', target: { setting: '/l' } };
const str = { key: 'S', type: 'string', default: 'x', ask: 's', target: { always_on: true } };

test('coerceValue number: strings and numbers, errors name the key', () => {
  assert.equal(coerceValue(num, '7'), 7);
  assert.equal(coerceValue(num, 3), 3);
  assert.equal(coerceValue({ ...num, whole: false }, '2.5'), 2.5);
  assert.throws(() => coerceValue(num, 'abc'), /value N: .*not a number/);
  assert.throws(() => coerceValue(num, 'Infinity'), /value N/);
  assert.throws(() => coerceValue(num, NaN), /value N/);
  assert.throws(() => coerceValue(num, ''), /value N/);
  assert.throws(() => coerceValue(num, 0), /value N: .*below the minimum 1/);
  assert.throws(() => coerceValue(num, '11'), /value N: .*above the maximum 10/);
  assert.throws(() => coerceValue(num, '2.5'), /value N: .*not a whole number/);
  assert.equal(coerceValue({ key: 'F', type: 'number', default: 0 }, '-4.5'), -4.5);
});

test('coerceValue list: array, JSON string, comma string', () => {
  assert.deepEqual(coerceValue(lst, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(coerceValue(lst, '["a","b"]'), ['a', 'b']);
  assert.deepEqual(coerceValue(lst, ' a, b ,, c '), ['a', 'b', 'c']);
  assert.deepEqual(coerceValue(lst, ''), []);
  assert.deepEqual(coerceValue(lst, 'single'), ['single']);
  assert.throws(() => coerceValue(lst, [1, 2]), /value L: expected a list of strings/);
  assert.throws(() => coerceValue(lst, '[1]'), /value L/);
  assert.throws(() => coerceValue(lst, '[oops'), /value L: .*JSON/);
  assert.throws(() => coerceValue(lst, 5), /value L/);
});

test('coerceValue string', () => {
  assert.equal(coerceValue(str, 'hi'), 'hi');
  assert.equal(coerceValue(str, 12), '12');
  assert.equal(coerceValue(str, ''), '');
});

test('valueText: string as is, number as String, list joined with ", "', () => {
  assert.equal(valueText('a b'), 'a b');
  assert.equal(valueText(2.5), '2.5');
  assert.equal(valueText(['a', 'b']), 'a, b');
  assert.equal(valueText([]), '');
});

test('mergedValues: defaults, coerced given for defined keys, unknown keys unchanged, null and undefined ignored', () => {
  const entry = { values: [num, lst, str] };
  assert.deepEqual(mergedValues(entry, undefined), { N: 5, L: [], S: 'x' });
  assert.deepEqual(mergedValues(entry, { N: '8', L: 'a,b', other: { z: 1 }, S: null }), { N: 8, L: ['a', 'b'], S: 'x', other: { z: 1 } });
  assert.deepEqual(mergedValues(entry, { N: undefined }), { N: 5, L: [], S: 'x' });
  assert.throws(() => mergedValues(entry, { N: '99' }), /value N/);
  assert.deepEqual(mergedValues({}, { a: 1 }), { a: 1 });
});

test('fillText: all placeholders, text forms, missing value throws', () => {
  assert.equal(fillText('a {{k}} b {{k}} {{l}}', { k: 1, l: ['x', 'y'] }), 'a 1 b 1 x, y');
  assert.equal(fillText('{{ not a key }} {{9}}', {}), '{{ not a key }} {{9}}');
  assert.throws(() => fillText('{{missing}}', {}), /no value for \{\{missing\}\}/);
  assert.throws(() => fillText('{{n}}', { n: null }), /no value for/);
});

test('fillTyped: a whole-string placeholder keeps the type, embedded ones use the text form', () => {
  const out = fillTyped({ a: '{{N}}', b: '{{L}}', c: '{{S}}', d: 'n={{N}} l={{L}}', e: ['{{N}}', 'plain', 3, true, null], f: { g: '{{N}}' } }, { N: 4, L: ['x', 'y'], S: 'str' });
  assert.deepEqual(out, { a: 4, b: ['x', 'y'], c: 'str', d: 'n=4 l=x, y', e: [4, 'plain', 3, true, null], f: { g: 4 } });
  assert.throws(() => fillTyped({ a: '{{nope}}' }, {}), /no value for \{\{nope\}\}/);
  assert.throws(() => fillTyped('x {{nope}}', {}), /no value for/);
});

test('settingValueFragments: string, number, list plain, list with map_to, empty list, nested pointer', () => {
  const entry = {
    values: [
      { key: 'A', type: 'string', default: 'x', ask: 'a', target: { setting: '/theme' } },
      { key: 'B', type: 'number', default: 30, ask: 'b', target: { setting: '/cleanupPeriodDays' } },
      { key: 'C', type: 'list', default: [], ask: 'c', target: { setting: '/allow' } },
      { key: 'D', type: 'list', default: [], ask: 'd', target: { setting: '/skillOverrides', map_to: 'off' } },
      { key: 'E', type: 'list', default: [], ask: 'e', target: { setting: '/skillOverrides', map_to: 'user-invocable-only' } },
      { key: 'F', type: 'string', default: '1', ask: 'f', target: { setting: '/env/PYTHONUTF8' } },
      { key: 'G', type: 'string', default: 'g', ask: 'g', target: { file: 'claude-manners/x.md' } },
      { key: 'H', type: 'string', default: 'h', ask: 'h', target: { always_on: true } },
      { key: 'I', type: 'string', default: 'i', ask: 'i', target: { setting: '/a~1b/c~0d' } },
    ],
  };
  const values = { A: 'dark', B: 14, C: ['p', 'q'], D: ['one', 'two'], E: [], F: '1', G: 'g', H: 'h', I: 'v' };
  assert.deepEqual(settingValueFragments(entry, values), [
    { key: 'A', pointer: '/theme', fragment: { theme: 'dark' } },
    { key: 'B', pointer: '/cleanupPeriodDays', fragment: { cleanupPeriodDays: 14 } },
    { key: 'C', pointer: '/allow', fragment: { allow: ['p', 'q'] } },
    { key: 'D', pointer: '/skillOverrides', fragment: { skillOverrides: { one: 'off', two: 'off' } } },
    { key: 'F', pointer: '/env/PYTHONUTF8', fragment: { env: { PYTHONUTF8: '1' } } },
    { key: 'I', pointer: '/a~1b/c~0d', fragment: { 'a/b': { 'c~d': 'v' } } },
  ]);
  assert.deepEqual(settingValueFragments({}, {}), []);
  assert.deepEqual(settingValueFragments({ values: [{ key: 'Z', type: 'number', default: 1, ask: 'z', target: { setting: '/z' } }] }, {}), []);
});

test('renderAlwaysOn: conditions first, then values; a missing value throws', () => {
  const entry = { id: 'p1', values: [str] };
  const text = 'Say {{S}}.\n<!-- if part:a -->\nWith a {{S}}.\n<!-- endif -->\n<!-- if !part:a -->\nWithout a.\n<!-- endif -->\n';
  assert.equal(renderAlwaysOn(entry, text, { S: 'hi' }, new Set(['a'])), 'Say hi.\nWith a hi.\n');
  assert.equal(renderAlwaysOn(entry, text, { S: 'hi' }, new Set()), 'Say hi.\nWithout a.\n');
  assert.throws(() => renderAlwaysOn(entry, text, {}, new Set()), /no value for \{\{S\}\}/);
  assert.equal(renderAlwaysOn(entry, '<!-- if part:a -->\n{{GONE}}\n<!-- endif -->\nok\n', {}, new Set()), 'ok\n');
  assert.throws(() => renderAlwaysOn(entry, '<!-- if part:a -->\nx\n', {}, new Set()), /p1 always_on: line 1: if is never closed/);
});
