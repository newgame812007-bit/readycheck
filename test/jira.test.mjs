import test from 'node:test';
import assert from 'node:assert/strict';
import { createJira, assertIssueKey } from '../src/lib/jira.js';
import { rawIssue, fieldList } from './fixtures.mjs';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

/** Fake Jira: routes by method + path; permission grants per accountId. */
function fakeJira({ grants = {}, userFails = false, issue = rawIssue() } = {}) {
  const calls = [];
  const handle = (via) => async (r, opts = {}) => {
    const path = r.value_;
    const method = opts.method || 'GET';
    calls.push({ via, method, path, body: opts.body && JSON.parse(opts.body) });
    if (path === '/rest/api/3/permissions/check') {
      if (via === 'user' && userFails) throw new Error('NEEDS_AUTHENTICATION_ERR');
      const { accountId, projectPermissions } = JSON.parse(opts.body);
      const mine = grants[accountId] || [];
      return json(200, { projectPermissions: projectPermissions.flatMap((pp) => pp.permissions
        .filter((p) => mine.includes(p))
        .map((p) => ({ permission: p, issues: pp.issues || [], projects: pp.projects || [] }))) });
    }
    if (path === '/rest/api/3/field') return json(200, fieldList);
    if (path.startsWith('/rest/api/3/issue/FIN-42?')) return json(200, issue);
    if (path === '/rest/api/3/issue/FIN-42/remotelink') return json(200, [{ object: { title: 'Spec', url: 'https://wiki/spec' } }]);
    if (path === '/rest/api/3/issue/NOPE-1?fields=' || path.startsWith('/rest/api/3/issue/NOPE-1?')) return json(404, {});
    if (path === '/rest/api/3/search/jql') return json(200, { issues: [issue, { ...rawIssue({ id: '10002', key: 'FIN-43' }) }] });
    if (path === '/rest/api/3/project/FIN') return json(200, { id: '100', key: 'FIN' });
    if (path === '/rest/api/3/issue/FIN-42' && method === 'PUT') return json(204, null);
    if (path === '/rest/api/3/issue/FIN-42/comment') return json(201, { id: '1' });
    return json(404, {});
  };
  return { calls, jira: createJira({ fetcher: handle('app'), userFetcher: handle('user') }) };
}

test('getIssue normalizes the issue for a user with browse permission', async () => {
  const { jira, calls } = fakeJira({ grants: { alice: ['BROWSE_PROJECTS'] } });
  const issue = await jira.getIssue('alice', 'fin-42');
  assert.equal(issue.key, 'FIN-42');
  assert.equal(issue.storyPoints, 3);
  assert.deepEqual(issue.remoteLinks, [{ title: 'Spec', url: 'https://wiki/spec' }]);
  assert.ok(calls.find((c) => c.path.includes('customfield_10016')), 'story point field requested');
  assert.equal(calls.find((c) => c.path.endsWith('permissions/check')).via, 'user');
});

test('getIssue hides issues the user cannot browse', async () => {
  const { jira } = fakeJira({ grants: { mallory: [] } });
  await assert.rejects(jira.getIssue('mallory', 'FIN-42'), { code: 'NOT_FOUND' });
});

test('getIssue refuses calls without a user', async () => {
  const { jira } = fakeJira();
  await assert.rejects(jira.getIssue(undefined, 'FIN-42'), { code: 'FORBIDDEN' });
});

test('permission check falls back to the app token when the user token is unavailable', async () => {
  const { jira, calls } = fakeJira({ grants: { alice: ['BROWSE_PROJECTS'] }, userFails: true });
  await jira.getIssue('alice', 'FIN-42');
  const checks = calls.filter((c) => c.path.endsWith('permissions/check'));
  assert.deepEqual(checks.map((c) => c.via), ['user', 'app']);
  assert.equal(checks[1].body.accountId, 'alice');
});

test('search drops issues the user cannot see', async () => {
  const { jira } = fakeJira({ grants: { alice: ['BROWSE_PROJECTS'] } });
  const all = await jira.search('alice', 'project = FIN', 20);
  assert.equal(all.length, 2);
  const { jira: j2 } = fakeJira({ grants: {} });
  assert.equal((await j2.search('bob', 'project = FIN', 20)).length, 0);
});

test('addLabelAndComment requires edit and comment permission', async () => {
  const { jira, calls } = fakeJira({ grants: { alice: ['EDIT_ISSUES', 'ADD_COMMENTS'], viewer: ['BROWSE_PROJECTS'] } });
  const issue = { id: '10001', key: 'FIN-42' };
  await assert.rejects(jira.addLabelAndComment('viewer', issue, 'agent-ready', {}), { code: 'FORBIDDEN' });
  await jira.addLabelAndComment('alice', issue, 'agent-ready', { type: 'doc' });
  const put = calls.find((c) => c.method === 'PUT');
  assert.deepEqual(put.body, { update: { labels: [{ add: 'agent-ready' }] } });
  assert.ok(calls.find((c) => c.path.endsWith('/comment')));
});

test('assertProjectAdmin checks ADMINISTER_PROJECTS on the project', async () => {
  const { jira } = fakeJira({ grants: { admin: ['ADMINISTER_PROJECTS'], dev: ['BROWSE_PROJECTS'] } });
  await jira.assertProjectAdmin('admin', 'FIN');
  await assert.rejects(jira.assertProjectAdmin('dev', 'FIN'), { code: 'FORBIDDEN' });
});

test('issue key validation rejects path tricks', () => {
  assert.equal(assertIssueKey(' fin-1 '), 'FIN-1');
  assert.throws(() => assertIssueKey('FIN-1/../../x'), { code: 'BAD_INPUT' });
  assert.throws(() => assertIssueKey(''), { code: 'BAD_INPUT' });
});
