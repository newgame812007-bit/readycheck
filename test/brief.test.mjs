import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAgentBrief, formatReport } from '../src/lib/brief.js';
import { evaluateIssue } from '../src/lib/rules.js';
import { normalizeIssue } from '../src/lib/jira.js';
import { rawIssue, adfVague } from './fixtures.mjs';

const make = (o) => {
  const issue = normalizeIssue(rawIssue(o), { storyPointFields: ['customfield_10016'], remoteLinks: [{ title: 'Design', url: 'https://figma.com/file/1' }] });
  return { issue, result: evaluateIssue(issue) };
};

test('brief for a ready issue has criteria checklist, references and no stop warning', () => {
  const { issue, result } = make();
  const b = buildAgentBrief(issue, result);
  assert.match(b, /^# FIN-42: Add CSV export to the invoices page/);
  assert.doesNotMatch(b, /Stop before coding/);
  assert.equal((b.match(/^- \[ \] /gm) || []).length, 3);
  assert.match(b, /is blocked by FIN-7/);
  assert.match(b, /Design: https:\/\/figma.com\/file\/1/);
  assert.match(b, /Readiness: Ready 100\/100/);
});

test('brief for an unready issue starts with a stop section and does not invent criteria', () => {
  const { issue, result } = make({ fields: { summary: 'Fix export', description: adfVague } });
  const b = buildAgentBrief(issue, result);
  assert.ok(b.indexOf('Stop before coding') < b.indexOf('## Context'));
  assert.match(b, /Do not invent them/);
});

test('report lists gaps biggest first', () => {
  const { result } = make({ fields: { summary: 'Fix export', description: adfVague } });
  const r = formatReport(result);
  assert.match(r, /🔴 FIN-42 — Not ready/);
  assert.match(r, /1\. Testable acceptance criteria/);
});

test('brief context does not repeat the acceptance criteria section', () => {
  const { issue, result } = make();
  const b = buildAgentBrief(issue, result);
  const context = b.slice(b.indexOf('## Context'), b.indexOf('## Acceptance criteria (definition'));
  assert.doesNotMatch(context, /acceptance criteria/i);
  assert.ok(context.trim().length > 0);
});
