import test from 'node:test';
import assert from 'node:assert/strict';
import * as actions from '../src/actions.js';
import { definitions, __setService as setResolverService } from '../src/resolvers.js';

function spyService() {
  const calls = [];
  const rec = (name) => async (...args) => { calls.push({ name, args }); if (args[1] === 'BOOM-1') throw new Error('secret internal detail'); return { name }; };
  return {
    calls,
    checkReadiness: rec('checkReadiness'), agentBrief: rec('agentBrief'), scanProject: rec('scanProject'),
    markReady: rec('markReady'), getConfig: rec('getConfig'), saveConfig: rec('saveConfig'), resetConfig: rec('resetConfig'),
  };
}

test('actions take the account from context, never from inputs', async () => {
  const s = spyService();
  actions.__setService(s);
  await actions.checkReadiness({ issueKey: 'FIN-1', accountId: 'attacker' }, { principal: { accountId: 'alice' } });
  assert.deepEqual(s.calls[0].args, ['alice', 'FIN-1']);
});

test('actions fall back to the issue the user is viewing', async () => {
  const s = spyService();
  actions.__setService(s);
  await actions.getAgentBrief({ context: { jira: { issueKey: 'FIN-9', projectKey: 'FIN' } } }, { accountId: 'bob' });
  assert.deepEqual(s.calls[0].args, ['bob', 'FIN-9']);
  await actions.scanBacklog({ context: { jira: { projectKey: 'FIN' } }, scope: 'to-do', limit: '5' }, { accountId: 'bob' });
  assert.deepEqual(s.calls[1].args, ['bob', 'FIN', { limit: 5, scope: 'to-do' }]);
});

test('actions ask for missing keys and hide unexpected errors', async () => {
  actions.__setService(spyService());
  const r = await actions.markAgentReady({}, { accountId: 'a' });
  assert.equal(r.error, 'BAD_INPUT');
  const e = await actions.checkReadiness({ issueKey: 'BOOM-1' }, { accountId: 'a' });
  assert.equal(e.error, 'ERROR');
  assert.doesNotMatch(e.message, /secret/);
});

test('resolvers read issue and project from the Forge context', async () => {
  const s = spyService();
  setResolverService(s);
  const ctx = { accountId: 'alice', extension: { issue: { key: 'FIN-2' }, project: { key: 'FIN' } } };
  const r = await definitions.checkIssue({ context: ctx });
  assert.deepEqual(r, { ok: true, data: { name: 'checkReadiness' } });
  await definitions.saveConfig({ context: ctx, payload: { config: { threshold: 70 } } });
  assert.deepEqual(s.calls[1].args, ['alice', 'FIN', { threshold: 70 }]);
  const bad = await definitions.checkIssue({ context: { ...ctx, extension: { issue: { key: 'BOOM-1' } } } });
  assert.equal(bad.ok, false);
  assert.doesNotMatch(bad.error, /secret/);
});
