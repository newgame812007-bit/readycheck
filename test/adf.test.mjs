import test from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, adfUrls, textToAdf } from '../src/lib/adf.js';
import { adfReadyStory } from './fixtures.mjs';

test('adfToText keeps headings and bullets', () => {
  const t = adfToText(adfReadyStory);
  assert.match(t, /^## Context/m);
  assert.match(t, /^## Acceptance criteria/m);
  assert.match(t, /^- An "Export CSV" button/m);
  assert.equal(t.split('\n').filter((l) => l.startsWith('- ')).length, 3);
});

test('adfToText handles task lists, nested lists, code and null', () => {
  const doc = { type: 'doc', content: [
    { type: 'taskList', content: [
      { type: 'taskItem', attrs: { state: 'TODO' }, content: [{ type: 'text', text: 'open item' }] },
      { type: 'taskItem', attrs: { state: 'DONE' }, content: [{ type: 'text', text: 'done item' }] },
    ] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'parent' }] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'child' }] }] }] },
    ] }] },
    { type: 'codeBlock', content: [{ type: 'text', text: 'npm test' }] },
  ] };
  const t = adfToText(doc);
  assert.match(t, /- \[ \] open item/);
  assert.match(t, /- \[x\] done item/);
  assert.match(t, /^- parent\n {2}- child/m);
  assert.match(t, /```\nnpm test\n```/);
  assert.equal(adfToText(null), '');
  assert.equal(adfToText('plain'), 'plain');
});

test('adfUrls finds link marks, cards and plain-text URLs', () => {
  assert.deepEqual(adfUrls(adfReadyStory), ['https://example.atlassian.net/wiki/spaces/FIN/pages/1/Export+spec']);
  const card = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'inlineCard', attrs: { url: 'https://figma.com/x' } }] }] };
  assert.deepEqual(adfUrls(card), ['https://figma.com/x']);
  assert.deepEqual(adfUrls('see https://a.b/c and more'), ['https://a.b/c']);
});

test('textToAdf builds a valid doc', () => {
  const d = textToAdf(['a', '', 'b']);
  assert.equal(d.type, 'doc');
  assert.equal(d.content.length, 3);
  assert.deepEqual(d.content[1].content, []);
});
