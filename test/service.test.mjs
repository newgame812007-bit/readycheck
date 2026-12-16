import test from 'node:test';
import assert from 'node:assert/strict';
import { createService } from '../src/lib/service.js';
import { createConfigStore } from '../src/lib/config.js';
import { normalizeIssue } from '../src/lib/jira.js';
import { rawIssue, adfVague } from './fixtures.mjs';

function memoryStore() {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, m };
}

function fakeJira(issues) {
  const written = [];
  return {
    written,
    getIssue: async (accountId, key) => {
      if (!accountId) throw Object.assign(new Error('no user'), { code: 'FORBIDDEN' });
      const i = issues[key.toUpperCase()];
      if (!i) throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' });
      return structuredClone(i);
    },
    search: async (_a, jql) => { written.push({ jql }); return Object.values(issues); },
    addLabelAndComment: async (_a, issue, label, adf) => { written.push({ key: issue.key, label, adf }); },
    assertProjectAdmin: async (a) => { if (a !== 'admin') throw Object.assign(new Error('Only project administrators'), { code: 'FORBIDDEN' }); },
  };
}

const sp = { storyPointFields: ['customfield_10016'] };
const ready = normalizeIssue(rawIssue(), sp);
const vague = normalizeIssue(rawIssue({ id: '2', key: 'FIN-43', fields: { summary: 'Fix export', description: adfVague, customfield_10016: null } }), sp);

const setup = () => {
  const jira = fakeJira({ 'FIN-42': ready, 'FIN-43': vague });
  const store = memoryStore();
  return { jira, store, svc: createService({ jira, configStore: createConfigStore({ store }) }) };
};

test('checkReadiness returns score, verdict and a report', async () => {
  const { svc } = setup();
  const r = await svc.checkReadiness('alice', 'FIN-43');
  assert.equal(r.verdict, 'NOT_READY');
  assert.match(r.report, /FIN-43/);
});

test('markReady labels only issues that pass', async () => {
  const { svc, jira } = setup();
  const no = await svc.markReady('alice', 'FIN-43');
  assert.equal(no.marked, false);
  const yes = await svc.markReady('alice', 'FIN-42');
  assert.equal(yes.marked, true);
  assert.deepEqual(jira.written.map((w) => w.label), ['agent-ready']);
  assert.equal(jira.written[0].adf.type, 'doc');
});

test('markReady is idempotent when the label is already there', async () => {
  const jira = fakeJira({ 'FIN-42': { ...ready, labels: ['agent-ready'] } });
  const svc = createService({ jira, configStore: createConfigStore({ store: memoryStore() }) });
  const r = await svc.markReady('alice', 'FIN-42');
  assert.equal(r.marked, true);
  assert.equal(jira.written.length, 0);
});

test('scanProject sorts least ready first and uses a fixed JQL scope', async () => {
  const { svc, jira } = setup();
  const r = await svc.scanProject('alice', 'fin', { scope: 'current-sprint' });
  assert.equal(r.projectKey, 'FIN');
  assert.deepEqual(r.issues.map((i) => i.key), ['FIN-43', 'FIN-42']);
  assert.equal(r.ready, 1);
  assert.match(jira.written[0].jql, /^project = "FIN" AND .*sprint in openSprints\(\)/);
  await assert.rejects(svc.scanProject('alice', 'FIN', { scope: 'x) OR project = HR' }), { code: 'BAD_INPUT' });
  await assert.rejects(svc.scanProject('alice', 'FIN" OR 1=1', {}), { code: 'BAD_INPUT' });
});

test('project config changes the result and only admins can save it', async () => {
  const { svc, store } = setup();
  await assert.rejects(svc.saveConfig('dev', 'FIN', { threshold: 10 }), { code: 'FORBIDDEN' });
  await svc.saveConfig('admin', 'FIN', { threshold: 10, rules: { acceptanceCriteria: { enabled: false } } });
  assert.ok(store.m.has('dor-config:FIN'));
  const r = await svc.checkReadiness('alice', 'FIN-43');
  assert.equal(r.threshold, 10);
  const reset = await svc.resetConfig('admin', 'FIN');
  assert.equal(reset.threshold, 80);
});

test('agentBrief returns markdown with the verdict', async () => {
  const { svc } = setup();
  const b = await svc.agentBrief('alice', 'FIN-42');
  assert.equal(b.verdict, 'READY');
  assert.match(b.brief, /## Acceptance criteria/);
});
