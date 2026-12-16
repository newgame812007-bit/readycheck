// Use cases shared by the Jira UI, the Rovo agent and the MCP server.
import { createJira, assertIssueKey, assertProjectKey, ReadyCheckError } from './jira.js';
import { createConfigStore } from './config.js';
import { evaluateIssue } from './rules.js';
import { buildAgentBrief, formatReport, readyCommentLines } from './brief.js';
import { textToAdf } from './adf.js';

// Fixed JQL fragments: tools never splice free text into JQL.
export const SCOPES = {
  open: '',
  'current-sprint': ' AND sprint in openSprints()',
  'to-do': ' AND statusCategory = "To Do"',
  'in-progress': ' AND statusCategory = "In Progress"',
};

export function createService({ jira = createJira(), configStore = createConfigStore() } = {}) {
  async function check(accountId, issueKey) {
    const issue = await jira.getIssue(accountId, issueKey);
    const config = await configStore.get(issue.projectKey);
    return { issue, config, result: evaluateIssue(issue, config) };
  }

  return {
    async checkReadiness(accountId, issueKey) {
      const { result } = await check(accountId, issueKey);
      return { ...result, report: formatReport(result) };
    },

    async agentBrief(accountId, issueKey) {
      const { issue, result } = await check(accountId, issueKey);
      return { key: issue.key, verdict: result.verdict, score: result.score, brief: buildAgentBrief(issue, result) };
    },

    /** Readiness of the backlog: open, not-done issues of a project. */
    async scanProject(accountId, projectKey, { limit = 20, scope = 'open' } = {}) {
      const pk = assertProjectKey(projectKey);
      const extra = SCOPES[String(scope || 'open').toLowerCase()];
      if (extra == null) throw new ReadyCheckError(`Unknown scope "${scope}". Use one of: ${Object.keys(SCOPES).join(', ')}.`, 'BAD_INPUT');
      const query = `project = "${pk}" AND statusCategory != Done AND issuetype not in subTaskIssueTypes()${extra} ORDER BY Rank ASC`;
      const issues = await jira.search(accountId, query, limit);
      const config = await configStore.get(pk);
      const rows = issues.map((issue) => {
        const r = evaluateIssue(issue, config);
        return { key: r.key, summary: r.summary, score: r.score, verdict: r.verdict, topGap: r.gaps[0]?.title || null };
      }).sort((a, b) => a.score - b.score);
      const ready = rows.filter((r) => r.verdict === 'READY').length;
      return {
        projectKey: pk,
        scanned: rows.length,
        ready,
        notReady: rows.length - ready,
        averageScore: rows.length ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : null,
        issues: rows,
      };
    },

    /** Adds the ready label and an audit comment, only if the issue passes. */
    async markReady(accountId, issueKey) {
      const { issue, config, result } = await check(accountId, issueKey);
      if (result.verdict !== 'READY') {
        return {
          key: issue.key,
          marked: false,
          score: result.score,
          message: `${issue.key} is not ready (${result.score}/100), so it was not labelled.`,
          report: formatReport(result),
        };
      }
      if (issue.labels.includes(config.readyLabel)) {
        return { key: issue.key, marked: true, score: result.score, message: `${issue.key} is already labelled "${config.readyLabel}".` };
      }
      await jira.addLabelAndComment(accountId, issue, config.readyLabel, textToAdf(readyCommentLines(result, config.readyLabel)));
      return { key: issue.key, marked: true, score: result.score, message: `${issue.key} passed (${result.score}/100) and is now labelled "${config.readyLabel}".` };
    },

    getConfig: (projectKey) => configStore.get(assertProjectKey(projectKey)),
    async saveConfig(accountId, projectKey, cfg) {
      const pk = assertProjectKey(projectKey);
      await jira.assertProjectAdmin(accountId, pk);
      return configStore.save(pk, cfg);
    },
    async resetConfig(accountId, projectKey) {
      const pk = assertProjectKey(projectKey);
      await jira.assertProjectAdmin(accountId, pk);
      return configStore.reset(pk);
    },
  };
}

export { ReadyCheckError, assertIssueKey };
