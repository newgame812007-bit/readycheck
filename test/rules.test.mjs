import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateIssue, extractAcceptanceCriteria, findOpenQuestions, mergeConfig, DEFAULT_CONFIG } from '../src/lib/rules.js';
import { normalizeIssue } from '../src/lib/jira.js';
import { rawIssue, adfVague } from './fixtures.mjs';

const norm = (o) => normalizeIssue(rawIssue(o), { storyPointFields: ['customfield_10016'] });

test('a well-written story is READY with 100/100', () => {
  const r = evaluateIssue(norm());
  assert.equal(r.verdict, 'READY');
  assert.equal(r.score, 100);
  assert.equal(r.acceptanceCriteria.length, 3);
  assert.deepEqual(r.gaps, []);
});

test('a vague story is NOT_READY and gaps are ordered by lost points', () => {
  const r = evaluateIssue(norm({ fields: { summary: 'Fix export', description: adfVague, customfield_10016: null } }));
  assert.equal(r.verdict, 'NOT_READY');
  assert.ok(r.score < 40, `score ${r.score}`);
  assert.equal(r.gaps[0].id, 'acceptanceCriteria');
  const ids = r.gaps.map((g) => g.id);
  for (const id of ['clearSummary', 'description', 'noOpenQuestions', 'estimate']) assert.ok(ids.includes(id), id);
  assert.ok(r.openQuestions[0].includes('TBD'));
  r.gaps.forEach((g) => assert.ok(g.fix, `fix for ${g.id}`));
});

test('an unresolved blocker prevents READY even with a high score', () => {
  const r = evaluateIssue(norm({ fields: { issuelinks: [
    { type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'FIN-9', fields: { summary: 'x', status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } } } },
  ] } }));
  assert.ok(r.score >= 80);
  assert.equal(r.verdict, 'ALMOST');
  assert.deepEqual(r.blockedBy, ['FIN-9']);
});

test('outward "blocks" links do not count as blockers', () => {
  const r = evaluateIssue(norm({ fields: { issuelinks: [
    { type: { inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: 'FIN-9', fields: { summary: 'x', status: { name: 'To Do', statusCategory: { key: 'new' } } } } },
  ] } }));
  assert.equal(r.verdict, 'READY');
});

test('oversized story without sub-tasks fails rightSized', () => {
  const r = evaluateIssue(norm({ fields: { customfield_10016: 13 } }));
  const c = r.checks.find((x) => x.id === 'rightSized');
  assert.equal(c.passed, false);
  assert.match(c.detail, /13 points/);
});

test('bugs pass acceptance criteria with steps to reproduce and expected result', () => {
  const desc = 'Steps to reproduce:\n1. Open invoices\n2. Click export\nExpected result: a CSV downloads\nActual result: a blank page is shown to every finance user in Safari 17 on macOS.';
  const r = evaluateIssue(norm({ fields: { issuetype: { name: 'Bug' }, description: desc } }));
  assert.equal(r.checks.find((x) => x.id === 'acceptanceCriteria').passed, true);
});

test('time estimates count and sub-tasks skip estimation', () => {
  const r1 = evaluateIssue(norm({ fields: { customfield_10016: null, timeoriginalestimate: 7200 } }));
  assert.match(r1.checks.find((x) => x.id === 'estimate').detail, /2\.0 h/);
  const r2 = evaluateIssue(norm({ fields: { customfield_10016: null, issuetype: { name: 'Sub-task', subtask: true } } }));
  assert.equal(r2.checks.find((x) => x.id === 'estimate').passed, true);
});

test('extractAcceptanceCriteria supports inline AC, checklists and Given/When/Then', () => {
  assert.deepEqual(extractAcceptanceCriteria('AC: user can log in; error shown on bad password'), ['user can log in', 'error shown on bad password']);
  assert.deepEqual(extractAcceptanceCriteria('### Definition of done\n- [ ] tests pass\n- [x] docs updated\n## Notes\n- not an AC'), ['tests pass', 'docs updated']);
  const gwt = 'Given I am logged in\nWhen I click export\nThen a file downloads\nGiven I am a guest\nWhen I click export\nThen I see a login prompt';
  assert.equal(extractAcceptanceCriteria(gwt).length, 2);
  assert.deepEqual(extractAcceptanceCriteria('just text'), []);
});

test('findOpenQuestions ignores completed checklist items', () => {
  assert.deepEqual(findOpenQuestions('- [x] TODO resolved\nOwner TBD'), ['Owner TBD']);
});

test('mergeConfig validates input and ignores unknown rules', () => {
  const c = mergeConfig({ threshold: 150, readyLabel: 'bad label', rules: { estimate: { enabled: false, weight: -3 }, nope: { enabled: true } } });
  assert.equal(c.threshold, 100);
  assert.equal(c.readyLabel, 'agent-ready');
  assert.equal(c.rules.estimate.enabled, false);
  assert.equal(c.rules.estimate.weight, 10);
  assert.equal(c.rules.nope, undefined);
  assert.equal(DEFAULT_CONFIG.rules.estimate.enabled, true, 'defaults are not mutated');
});

test('disabled rules are excluded and custom threshold applies', () => {
  const cfg = mergeConfig({ threshold: 50, rules: { acceptanceCriteria: { enabled: false } } });
  const r = evaluateIssue(norm({ fields: { description: adfVague } }), cfg);
  assert.ok(!r.checks.some((c) => c.id === 'acceptanceCriteria'));
  assert.equal(r.threshold, 50);
});

test('evaluation is deterministic', () => {
  const i = norm({ fields: { description: adfVague } });
  assert.deepEqual(evaluateIssue(i), evaluateIssue(i));
});

test('an open question blocks READY even when the score is above the threshold', () => {
  const desc = '## Acceptance criteria\n- user gets an email link\n- link expires after 30 minutes\n\nThe email copy is TBD with marketing, everything else is agreed with support and the security team already.';
  const r = evaluateIssue(norm({ fields: { description: desc } }));
  assert.ok(r.score >= 80, `score ${r.score}`);
  assert.equal(r.verdict, 'ALMOST');
  assert.equal(r.acceptanceCriteria.length, 2, 'prose after the list is not a criterion');
});

test('gates can be switched off per project', () => {
  const desc = '## Acceptance criteria\n- user receives an email link\n- link expires after 30 minutes\n\nCopy TBD, rest agreed with support, security and the product owner in the planning meeting.';
  const cfg = mergeConfig({ rules: { noOpenQuestions: { gate: false } } });
  assert.equal(evaluateIssue(norm({ fields: { description: desc } }), cfg).verdict, 'READY');
});
