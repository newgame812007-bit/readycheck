// Formats ReadyCheck results for people, Rovo and external AI coding agents.
import { VERDICT_LABEL } from './rules.js';

const ICON = { READY: '🟢', ALMOST: '🟡', NOT_READY: '🔴' };

/** Short markdown report of a readiness evaluation. */
export function formatReport(result) {
  const lines = [
    `${ICON[result.verdict]} ${result.key} — ${VERDICT_LABEL[result.verdict]} (${result.score}/100, threshold ${result.threshold})`,
    `Summary: ${result.summary}`,
  ];
  if (result.gaps.length) {
    lines.push('', 'Gaps to fix (biggest first):');
    result.gaps.forEach((g, i) => lines.push(`${i + 1}. ${g.title}: ${g.detail} Fix: ${g.fix}`));
  } else {
    lines.push('', 'All Definition of Ready checks pass.');
  }
  return lines.join('\n');
}

/**
 * Agent brief: everything a coding agent needs to start the ticket, in one
 * deterministic markdown block. If the ticket is not ready the brief says so
 * first, so agents stop instead of guessing.
 */
export function buildAgentBrief(issue, result) {
  const out = [];
  out.push(`# ${issue.key}: ${issue.summary}`);
  out.push('');
  out.push(`- Type: ${issue.issueType || 'Unknown'} · Status: ${issue.status || 'Unknown'} · Priority: ${issue.priority || 'None'}`);
  if (issue.storyPoints != null) out.push(`- Estimate: ${issue.storyPoints} points`);
  if (issue.components?.length) out.push(`- Components: ${issue.components.join(', ')}`);
  if (issue.labels?.length) out.push(`- Labels: ${issue.labels.join(', ')}`);
  if (issue.parentKey) out.push(`- Parent: ${issue.parentKey}${issue.parentSummary ? ` (${issue.parentSummary})` : ''}`);
  out.push(`- Readiness: ${VERDICT_LABEL[result.verdict]} ${result.score}/100`);
  out.push('');

  if (result.verdict !== 'READY') {
    out.push('## ⚠️ Stop before coding');
    out.push('This ticket does not meet the team\'s Definition of Ready. Ask the ticket owner to resolve these first, and do not guess:');
    result.gaps.forEach((g) => out.push(`- ${g.title}: ${g.detail}`));
    out.push('');
  }

  out.push('## Context');
  const context = result.acceptanceCriteria.length ? withoutCriteriaSection(issue.descriptionText) : issue.descriptionText;
  out.push(context ? context : '_No description._');
  out.push('');

  out.push('## Acceptance criteria (definition of done for this change)');
  if (result.acceptanceCriteria.length) {
    result.acceptanceCriteria.forEach((c) => out.push(`- [ ] ${c}`));
  } else {
    out.push('_None written. Do not invent them; ask the ticket owner._');
  }
  out.push('');

  const related = (issue.links || []).map((l) => `- ${l.relation} ${l.key}: ${l.summary || ''} [${l.status || '?'}]`);
  const docs = [...new Set([...(issue.remoteLinks || []).map((r) => `- ${r.title ? `${r.title}: ` : ''}${r.url}`), ...(issue.urls || []).map((u) => `- ${u}`)])];
  if (related.length || docs.length) {
    out.push('## Related work and references');
    out.push(...related, ...docs);
    out.push('');
  }
  if (issue.subtasks?.length) {
    out.push('## Sub-tasks');
    issue.subtasks.forEach((s) => out.push(`- ${s.key}: ${s.summary} [${s.status}]`));
    out.push('');
  }
  out.push('## Working agreement');
  out.push(`- Reference ${issue.key} in the branch name, commits and pull request.`);
  out.push('- Cover each acceptance criterion with a test or a manual check note.');
  out.push('- If something in this brief is ambiguous, stop and ask rather than assume.');
  return out.join('\n');
}

/** Plain-text comment lines posted when a ticket is marked agent-ready. */
export function readyCommentLines(result, label) {
  return [
    `✅ ReadyCheck: ${result.key} meets the Definition of Ready (${result.score}/100) and is labelled "${label}".`,
    `Acceptance criteria found: ${result.acceptanceCriteria.length}.`,
    'Coding agents can fetch the brief with the ReadyCheck MCP tool "get-agent-brief".',
  ];
}

// The criteria are listed once as a checklist below, so drop their section
// from the context to avoid repeating them.
function withoutCriteriaSection(text) {
  const out = [];
  let skipping = false;
  for (const line of (text || '').split('\n')) {
    if (/^\s*(#{1,6}\s*)?acceptance criteria\s*:?\s*$/i.test(line)) { skipping = true; continue; }
    if (skipping && /^\s*#{1,6}\s/.test(line)) skipping = false;
    if (!skipping) out.push(line);
  }
  return out.join('\n').trim();
}
