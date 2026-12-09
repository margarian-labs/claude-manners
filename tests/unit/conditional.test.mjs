import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasConditions, resolveConditions } from '../../sync/lib/conditional.mjs';

const set = (...ids) => new Set(ids);
const run = (text, ...ids) => resolveConditions(text, set(...ids));

test('single term keeps or drops a block', () => {
  const t = 'a\n<!-- if part:x -->\nb\n<!-- endif -->\nc\n';
  assert.equal(run(t, 'x'), 'a\nb\nc\n');
  assert.equal(run(t), 'a\nc\n');
  assert.equal(run(t, 'y'), 'a\nc\n');
});

test('AND list needs every term', () => {
  const t = 'a\n<!-- if part:x, part:y -->\nb\n<!-- endif -->\nc\n';
  assert.equal(run(t, 'x', 'y'), 'a\nb\nc\n');
  assert.equal(run(t, 'x'), 'a\nc\n');
  assert.equal(run(t, 'y'), 'a\nc\n');
  assert.equal(run('<!-- if part:x ,part:y -->\nb\n<!-- endif -->\n', 'x', 'y'), 'b\n');
});

test('negation', () => {
  const t = 'a\n<!-- if !part:x -->\nb\n<!-- endif -->\nc\n';
  assert.equal(run(t), 'a\nb\nc\n');
  assert.equal(run(t, 'x'), 'a\nc\n');
});

test('mixed list with negation', () => {
  const t = '<!-- if part:a,!part:b -->\nyes\n<!-- endif -->\n';
  assert.equal(run(t, 'a'), 'yes\n');
  assert.equal(run(t, 'a', 'b'), '');
  assert.equal(run(t, 'b'), '');
  assert.equal(run(t), '');
});

test('nesting: inner block needs the outer block too', () => {
  const t = '1\n<!-- if part:a -->\n2\n<!-- if part:b -->\n3\n<!-- endif -->\n4\n<!-- endif -->\n5\n';
  assert.equal(run(t, 'a', 'b'), '1\n2\n3\n4\n5\n');
  assert.equal(run(t, 'a'), '1\n2\n4\n5\n');
  assert.equal(run(t, 'b'), '1\n5\n');
  assert.equal(run(t), '1\n5\n');
});

test('standalone directive lines are removed with their line break, indented ones too', () => {
  assert.equal(run('a\n  <!-- if part:x -->\nb\n\t<!-- endif -->\nc', 'x'), 'a\nb\nc');
  assert.equal(run('a\n<!-- if part:x -->\nb\n<!-- endif -->', 'x'), 'a\nb\n');
  assert.equal(run('<!-- if part:x -->\nb\n<!-- endif -->', 'x'), 'b\n');
  assert.equal(run('a\n<!-- if part:x -->\nb\n<!-- endif -->', 'y'), 'a\n');
});

test('inline directive is removed alone', () => {
  const t = 'a <!-- if part:x -->b<!-- endif --> c\n';
  assert.equal(run(t, 'x'), 'a b c\n');
  assert.equal(run(t), 'a  c\n');
  assert.equal(run('<!-- if part:x --><!-- endif -->\n', 'x'), '\n');
});

test('CRLF text works and is preserved', () => {
  const t = 'a\r\n<!-- if part:x -->\r\nb\r\n<!-- endif -->\r\nc\r\n';
  assert.equal(run(t, 'x'), 'a\r\nb\r\nc\r\n');
  assert.equal(run(t), 'a\r\nc\r\n');
});

test('text without a directive is returned unchanged (same string)', () => {
  const t = 'plain <!-- a normal comment --> text\n<!-- iffy -->\n';
  assert.equal(resolveConditions(t, set('x')), t);
  assert.equal(resolveConditions('', set()), '');
});

test('whitespace variants inside the comment', () => {
  for (const open of ['<!--if part:x-->', '<!--   if   part:x   -->', '<!-- if part:x-->', '<!--if part:x -->']) {
    for (const close of ['<!--endif-->', '<!--   endif   -->', '<!-- endif-->']) assert.equal(run(`${open}\nb\n${close}\n`, 'x'), 'b\n', open + close);
  }
});

test('directives are also processed inside code fences', () => {
  assert.equal(run('```\n<!-- if part:x -->\ncode\n<!-- endif -->\n```\n'), '```\n```\n');
});

test('errors name the place and the line', () => {
  const err = (text, where) => {
    try {
      resolveConditions(text, set(), where);
    } catch (e) {
      return e.message;
    }
    return null;
  };
  assert.match(err('a\nb\n<!-- endif -->\n', 'f.md'), /^f\.md: line 3: endif without if/);
  assert.match(err('a\n<!-- if part:x -->\nb\n<!-- if part:y -->\n<!-- endif -->\n', 'f.md'), /^f\.md: line 2: if is never closed/);
  assert.match(err('a\n\n<!-- if x -->\nb\n<!-- endif -->\n'), /^text: line 3: bad condition term "x"/);
  assert.match(err('<!-- if part:Bad -->\n<!-- endif -->'), /line 1: bad condition term "part:Bad"/);
  assert.match(err('a\n<!-- if part:x,!!part:y -->\n<!-- endif -->'), /line 2: bad condition term "!!part:y"/);
  assert.match(err('a\n<!-- if part:x, -->\n<!-- endif -->'), /line 2: bad condition term ""/);
  assert.match(err('a\n\n\n<!-- if -->\n<!-- endif -->'), /line 4: empty condition/);
  assert.match(err('a\n<!--if   -->\n<!-- endif -->'), /line 2: empty condition/);
  assert.match(err('<!-- if part:x -->\n<!-- endif -->\n<!-- endif -->\n', 'g.md'), /^g\.md: line 3: endif without if/);
});

test('errors are raised also inside a dropped block', () => {
  assert.throws(() => resolveConditions('<!-- if part:x -->\n<!-- if nope -->\n<!-- endif -->\n<!-- endif -->\n', set()), /line 2: bad condition term/);
});

test('hasConditions', () => {
  assert.equal(hasConditions('a\n<!-- if part:x -->\nb\n<!-- endif -->\n'), true);
  assert.equal(hasConditions('<!--if !part:x-->'), true);
  assert.equal(hasConditions('plain <!-- note --> text'), false);
  assert.equal(hasConditions('<!-- endif -->'), false);
  assert.equal(hasConditions(''), false);
});
