// Thin Jira REST client. Calls run as the app, and every read and write is
// first checked against the calling user's own Jira permissions, so the MCP
// and Rovo tools never show a user an issue they could not open in Jira.
import api, { route } from '@forge/api';
import { adfToText, adfUrls } from './adf.js';

const STORY_POINT_NAMES = ['story point estimate', 'story points', 'story point'];
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,49}-\d{1,9}$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,49}$/;

export class ReadyCheckError extends Error {
  constructor(message, code = 'ERROR') {
    super(message);
    this.code = code;
  }
}

export function assertIssueKey(key) {
  const k = String(key || '').trim().toUpperCase();
  if (!ISSUE_KEY.test(k)) throw new ReadyCheckError(`"${key}" is not a valid Jira issue key (expected e.g. PROJ-123).`, 'BAD_INPUT');
  return k;
}

export function assertProjectKey(key) {
  const k = String(key || '').trim().toUpperCase();
  if (!PROJECT_KEY.test(k)) throw new ReadyCheckError(`"${key}" is not a valid Jira project key.`, 'BAD_INPUT');
  return k;
}

const defaultFetcher = (r, opts) => api.asApp().requestJira(r, opts);
const defaultUserFetcher = (r, opts) => api.asUser().requestJira(r, opts);

export function createJira({ fetcher = defaultFetcher, userFetcher = defaultUserFetcher } = {}) {
  let storyPointFieldsPromise;

  async function call(r, opts = {}, via = fetcher) {
    const res = await via(r, {
      ...opts,
      headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
    });
    if (res.status === 204) return null;
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      if (res.status === 404) throw new ReadyCheckError('Issue or resource not found, or you do not have access to it.', 'NOT_FOUND');
      throw new ReadyCheckError(`Jira API error ${res.status}: ${body.slice(0, 200)}`, 'JIRA_ERROR');
    }
    return res.json();
  }

  async function storyPointFields() {
    if (!storyPointFieldsPromise) {
      storyPointFieldsPromise = call(route`/rest/api/3/field`)
        .then((fields) => (fields || [])
          .filter((f) => STORY_POINT_NAMES.includes(String(f.name || '').toLowerCase()))
          .map((f) => f.id))
        .catch(() => []);
    }
    return storyPointFieldsPromise;
  }

  async function baseFields() {
    return ['summary', 'description', 'issuetype', 'status', 'priority', 'labels', 'components',
      'issuelinks', 'subtasks', 'parent', 'timeoriginalestimate', 'assignee', 'project',
      ...(await storyPointFields())];
  }

  /**
   * Bulk permission check for accountId. Tries the user's own token first (as
   * Forge's authorize() does) and falls back to the app token, which external
   * MCP calls may need. Any failure denies access.
   */
  async function checkPermissions(accountId, projectPermissions) {
    if (!accountId) throw new ReadyCheckError('No user context: ReadyCheck only answers on behalf of a signed-in user.', 'FORBIDDEN');
    const opts = { method: 'POST', body: JSON.stringify({ accountId, projectPermissions }) };
    try {
      return await call(route`/rest/api/3/permissions/check`, opts, userFetcher);
    } catch {
      try {
        return await call(route`/rest/api/3/permissions/check`, opts, fetcher);
      } catch {
        throw new ReadyCheckError('Could not verify your Jira permissions, so access is denied.', 'FORBIDDEN');
      }
    }
  }

  /** Throws NOT_FOUND unless accountId may browse every given issue. */
  async function assertCanBrowse(accountId, issueIds) {
    const ids = issueIds.map(Number).filter(Number.isFinite);
    if (!accountId) throw new ReadyCheckError('No user context: ReadyCheck only answers on behalf of a signed-in user.', 'FORBIDDEN');
    if (!ids.length) return;
    const res = await checkPermissions(accountId, [{ permissions: ['BROWSE_PROJECTS'], issues: ids }]);
    const allowed = new Set((res?.projectPermissions || []).flatMap((p) => p.issues || []).map(Number));
    if (ids.some((id) => !allowed.has(id))) {
      throw new ReadyCheckError('Issue or resource not found, or you do not have access to it.', 'NOT_FOUND');
    }
  }

  /** Returns issues the user may browse, silently dropping the rest. */
  async function filterBrowsable(accountId, issues) {
    if (!accountId) throw new ReadyCheckError('No user context.', 'FORBIDDEN');
    if (!issues.length) return issues;
    const res = await checkPermissions(accountId, [{ permissions: ['BROWSE_PROJECTS'], issues: issues.map((i) => Number(i.id)) }]);
    const allowed = new Set((res?.projectPermissions || []).flatMap((p) => p.issues || []).map(Number));
    return issues.filter((i) => allowed.has(Number(i.id)));
  }

  async function assertCanEdit(accountId, issueId) {
    const res = await checkPermissions(accountId, [{ permissions: ['EDIT_ISSUES', 'ADD_COMMENTS'], issues: [Number(issueId)] }]);
    const granted = new Set((res?.projectPermissions || [])
      .filter((p) => (p.issues || []).map(Number).includes(Number(issueId)))
      .map((p) => p.permission));
    if (!granted.has('EDIT_ISSUES') || !granted.has('ADD_COMMENTS')) {
      throw new ReadyCheckError('You need Edit issues and Add comments permission to mark this issue ready.', 'FORBIDDEN');
    }
  }

  /** Throws unless accountId administers the project (settings changes). */
  async function assertProjectAdmin(accountId, projectKey) {
    const project = await call(route`/rest/api/3/project/${projectKey}`);
    const res = await checkPermissions(accountId, [{ permissions: ['ADMINISTER_PROJECTS'], projects: [Number(project.id)] }]);
    const ok = (res?.projectPermissions || []).some((p) => p.permission === 'ADMINISTER_PROJECTS'
      && (p.projects || []).map(Number).includes(Number(project.id)));
    if (!ok) throw new ReadyCheckError('Only project administrators can change the Definition of Ready.', 'FORBIDDEN');
  }

  async function getRawIssue(key) {
    const fields = (await baseFields()).join(',');
    return call(route`/rest/api/3/issue/${key}?fields=${fields}`);
  }

  async function getRemoteLinks(key) {
    try {
      const links = await call(route`/rest/api/3/issue/${key}/remotelink`);
      return (links || []).map((l) => ({ title: l.object?.title || '', url: l.object?.url })).filter((l) => l.url);
    } catch {
      return [];
    }
  }

  /** Fetch, permission-check and normalize one issue for accountId. */
  async function getIssue(accountId, key) {
    const k = assertIssueKey(key);
    const raw = await getRawIssue(k);
    await assertCanBrowse(accountId, [raw.id]);
    const [remoteLinks, spFields] = await Promise.all([getRemoteLinks(k), storyPointFields()]);
    return normalizeIssue(raw, { remoteLinks, storyPointFields: spFields });
  }

  async function search(accountId, jql, maxResults = 20) {
    const fields = await baseFields();
    const res = await call(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: JSON.stringify({ jql, maxResults: Math.min(Math.max(1, maxResults), 50), fields }),
    });
    const visible = await filterBrowsable(accountId, res?.issues || []);
    const spFields = await storyPointFields();
    return visible.map((raw) => normalizeIssue(raw, { remoteLinks: [], storyPointFields: spFields }));
  }

  async function addLabelAndComment(accountId, issue, label, commentAdf) {
    await assertCanEdit(accountId, issue.id);
    await call(route`/rest/api/3/issue/${issue.key}`, {
      method: 'PUT',
      body: JSON.stringify({ update: { labels: [{ add: label }] } }),
    });
    await call(route`/rest/api/3/issue/${issue.key}/comment`, {
      method: 'POST',
      body: JSON.stringify({ body: commentAdf }),
    });
  }

  return { getIssue, search, addLabelAndComment, assertProjectAdmin, storyPointFields };
}

/** Turn a Jira REST issue into the flat shape the rule engine reads. */
export function normalizeIssue(raw, { remoteLinks = [], storyPointFields = [] } = {}) {
  const f = raw.fields || {};
  let storyPoints = null;
  for (const id of storyPointFields) {
    if (typeof f[id] === 'number') { storyPoints = f[id]; break; }
  }
  const links = (f.issuelinks || []).map((l) => {
    const other = l.outwardIssue || l.inwardIssue;
    const relation = l.outwardIssue ? l.type?.outward : l.type?.inward;
    return {
      relation: String(relation || 'relates to').toLowerCase(),
      key: other?.key,
      summary: other?.fields?.summary,
      status: other?.fields?.status?.name,
      statusCategory: other?.fields?.status?.statusCategory?.key,
    };
  }).filter((l) => l.key);

  return {
    id: raw.id,
    key: raw.key,
    projectKey: f.project?.key || String(raw.key || '').split('-')[0],
    summary: f.summary || '',
    issueType: f.issuetype?.name || '',
    isSubtask: Boolean(f.issuetype?.subtask),
    status: f.status?.name || '',
    statusCategory: f.status?.statusCategory?.key || '',
    priority: f.priority?.name || '',
    labels: f.labels || [],
    components: (f.components || []).map((c) => c.name),
    assignee: f.assignee?.displayName || null,
    descriptionText: adfToText(f.description),
    urls: adfUrls(f.description),
    storyPoints,
    originalEstimateSeconds: f.timeoriginalestimate || 0,
    links,
    remoteLinks,
    subtasks: (f.subtasks || []).map((s) => ({ key: s.key, summary: s.fields?.summary, status: s.fields?.status?.name })),
    subtaskCount: (f.subtasks || []).length,
    parentKey: f.parent?.key || null,
    parentSummary: f.parent?.fields?.summary || null,
  };
}
