// ReadyCheck rule engine. Pure and deterministic: the same issue and config
// always give the same score, so humans, Rovo and external AI agents agree.

export const DEFAULT_CONFIG = Object.freeze({
  threshold: 80,
  readyLabel: 'agent-ready',
  rules: {
    clearSummary: { enabled: true, weight: 10 },
    description: { enabled: true, weight: 15, minWords: 25 },
    acceptanceCriteria: { enabled: true, weight: 25, minItems: 2 },
    noOpenQuestions: { enabled: true, weight: 10, gate: true },
    estimate: { enabled: true, weight: 10 },
    rightSized: { enabled: true, weight: 10, maxPoints: 8 },
    noOpenBlockers: { enabled: true, weight: 15, gate: true },
    contextLinks: { enabled: false, weight: 5 },
  },
});

export const RULE_META = {
  clearSummary: {
    title: 'Clear, specific summary',
    fix: 'Rewrite the summary as "<verb> <what> <for whom/where>", e.g. "Add CSV export to the invoices page".',
  },
  description: {
    title: 'Description explains the why and the what',
    fix: 'Describe the problem, who is affected and the expected outcome.',
  },
  acceptanceCriteria: {
    title: 'Testable acceptance criteria',
    fix: 'Add an "Acceptance criteria" heading with a bullet or checklist item per verifiable outcome, or Given/When/Then scenarios.',
  },
  noOpenQuestions: {
    title: 'No open questions or placeholders',
    fix: 'Resolve every TBD/TODO/"???" or move the question to a linked spike.',
  },
  estimate: {
    title: 'Estimated',
    fix: 'Set story points or an original time estimate.',
  },
  rightSized: {
    title: 'Small enough to finish in one go',
    fix: 'Split the work into smaller stories or sub-tasks.',
  },
  noOpenBlockers: {
    title: 'No unresolved blockers',
    fix: 'Resolve or unlink the blocking issues before starting.',
  },
  contextLinks: {
    title: 'Links to supporting context',
    fix: 'Link the spec, design or Confluence page the work depends on.',
  },
};

const VAGUE_SUMMARIES = /^(fix(es|ed)?|bug|update|change|improve(ment)?|misc|stuff|issue|problem|task|todo|tbd|test|story|new feature|cleanup|refactor|various|small fixes?)( (it|this|that|stuff|things|bug|issue|issues|problem))?\.?$/i;
const OPEN_QUESTION = /(\bTBD\b|\bTBC\b|\bTODO\b|\bFIXME\b|\?\?\?+|\bto be (decided|determined|confirmed|defined)\b|\bnot sure\b|\bunclear\b|\bopen question)/i;
const AC_HEADING = /^(#+\s*|\*+\s*|)(acceptance criteria|acceptance tests?|\bAC\b|definition of done|done when|success criteria)\s*:?\s*\**\s*$/i;
const AC_INLINE = /^(acceptance criteria|\bAC\b)\s*:\s*(.+)$/i;
const GWT = /^\s*(-\s*(\[[ x]\]\s*)?)?(given)\b/i;

export function mergeConfig(partial) {
  const base = structuredClone(DEFAULT_CONFIG);
  if (!partial || typeof partial !== 'object') return base;
  if (Number.isFinite(partial.threshold)) base.threshold = clamp(partial.threshold, 0, 100);
  if (typeof partial.readyLabel === 'string' && /^[^\s]{1,255}$/.test(partial.readyLabel)) {
    base.readyLabel = partial.readyLabel;
  }
  for (const [id, rule] of Object.entries(partial.rules || {})) {
    if (!base.rules[id] || typeof rule !== 'object') continue;
    for (const [k, v] of Object.entries(rule)) {
      if ((k === 'enabled' || k === 'gate') && typeof v === 'boolean') base.rules[id][k] = v;
      else if (k !== 'enabled' && k !== 'gate' && Number.isFinite(v) && v >= 0 && v <= 1000) base.rules[id][k] = v;
    }
  }
  return base;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const words = (s) => (s || '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

/** Extract acceptance-criteria items from structured description text. */
export function extractAcceptanceCriteria(text) {
  const lines = (text || '').split('\n');
  const items = [];
  let inSection = false;
  let sawListItem = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const inline = line.match(AC_INLINE);
    if (inline) {
      items.push(...inline[2].split(/;\s*/).map((s) => s.trim()).filter(Boolean));
      inSection = true;
      continue;
    }
    if (AC_HEADING.test(line)) { inSection = true; sawListItem = false; continue; }
    if (inSection && /^#+\s/.test(line)) { inSection = false; continue; }
    if (inSection) {
      const m = line.match(/^(?:-|\*|\d+[.)])\s*(?:\[[ xX]\]\s*)?(.+)$/);
      if (m) { items.push(m[1].trim()); sawListItem = true; }
      else if (/^(given|when|then|and)\b/i.test(line)) {
        if (/^given\b/i.test(line)) items.push(line);
      } else if (/^\w[^:]{0,40}:\s*$/.test(line)) {
        inSection = false; // a new "Label:" section starts
      } else if (sawListItem) {
        inSection = false; // prose after the list is not a criterion
      } else {
        items.push(line);
      }
    }
  }
  if (items.length === 0) {
    // No explicit section: Given/When/Then scenarios still count.
    lines.filter((l) => GWT.test(l)).forEach((l) => items.push(l.trim().replace(/^-\s*(\[[ x]\]\s*)?/, '')));
  }
  return [...new Set(items.filter((i) => i.length > 2))];
}

export function findOpenQuestions(text) {
  return (text || '').split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^-\s*\[x\]/i.test(l) && OPEN_QUESTION.test(l))
    .slice(0, 5);
}

const isDone = (statusCategory) => String(statusCategory || '').toLowerCase() === 'done';

/** Check one normalized issue (see jira.normalizeIssue) against the config. */
export function evaluateIssue(issue, config = DEFAULT_CONFIG) {
  const cfg = config === DEFAULT_CONFIG ? mergeConfig() : config;
  const text = issue.descriptionText || '';
  const isSubtask = Boolean(issue.isSubtask);
  const isBug = /bug|defect|incident/i.test(issue.issueType || '');
  const ac = extractAcceptanceCriteria(text);
  const questions = findOpenQuestions(`${issue.summary || ''}\n${text}`);
  const blockers = (issue.links || []).filter((l) => l.relation === 'is blocked by' && !isDone(l.statusCategory));
  const docLinks = [...new Set([...(issue.urls || []), ...(issue.remoteLinks || []).map((r) => r.url)])];

  const checks = {
    clearSummary: () => {
      const s = (issue.summary || '').trim();
      const n = words(s).length;
      if (n < 3 || s.length < 15) return fail(`Summary "${s}" is too short to say what changes (${n} words).`);
      if (VAGUE_SUMMARIES.test(s)) return fail(`Summary "${s}" is too vague.`);
      return pass(`Summary is specific (${n} words).`);
    },
    description: () => {
      const r = cfg.rules.description;
      const n = words(text.replace(/```[\s\S]*?```/g, '')).length;
      if (n === 0) return fail('Description is empty.');
      if (n < r.minWords) return partial(n / r.minWords, `Description has ${n} words; at least ${r.minWords} expected.`);
      return pass(`Description has ${n} words.`);
    },
    acceptanceCriteria: () => {
      const r = cfg.rules.acceptanceCriteria;
      if (isBug && /steps to reproduce|expected (result|behaviou?r)/i.test(text)) {
        return pass('Bug has steps to reproduce and an expected result.');
      }
      if (ac.length === 0) return fail('No acceptance criteria found.');
      if (ac.length < r.minItems) return partial(ac.length / r.minItems, `Only ${ac.length} acceptance criterion found; ${r.minItems} expected.`);
      return pass(`${ac.length} acceptance criteria found.`);
    },
    noOpenQuestions: () => (questions.length
      ? fail(`${questions.length} open question(s): ${questions.map((q) => `"${truncate(q, 60)}"`).join(', ')}`)
      : pass('No TBD/TODO or unanswered questions.')),
    estimate: () => {
      if (isSubtask) return pass('Sub-tasks inherit the parent estimate.');
      if (issue.storyPoints != null || issue.originalEstimateSeconds > 0) {
        return pass(issue.storyPoints != null ? `Estimated at ${issue.storyPoints} points.` : `Estimated at ${(issue.originalEstimateSeconds / 3600).toFixed(1)} h.`);
      }
      return fail('No story points or time estimate.');
    },
    rightSized: () => {
      const max = cfg.rules.rightSized.maxPoints;
      if (issue.storyPoints != null && issue.storyPoints > max && !(issue.subtaskCount > 0)) {
        return fail(`${issue.storyPoints} points is above the ${max}-point limit and has no sub-tasks.`);
      }
      if (ac.length > 10) return partial(0.5, `${ac.length} acceptance criteria suggests the story is too big.`);
      return pass('Size is within limits.');
    },
    noOpenBlockers: () => (blockers.length
      ? fail(`Blocked by ${blockers.map((b) => `${b.key} (${b.status || 'open'})`).join(', ')}.`)
      : pass('No unresolved blockers.')),
    contextLinks: () => (docLinks.length
      ? pass(`${docLinks.length} supporting link(s).`)
      : fail('No linked spec, design or Confluence page.')),
  };

  const results = [];
  let earned = 0;
  let total = 0;
  for (const [id, rule] of Object.entries(cfg.rules)) {
    if (!rule.enabled || !checks[id]) continue;
    const r = checks[id]();
    const points = Math.round(rule.weight * r.ratio * 10) / 10;
    earned += points;
    total += rule.weight;
    results.push({
      id,
      title: RULE_META[id].title,
      passed: r.ratio >= 1,
      gate: Boolean(rule.gate),
      points,
      maxPoints: rule.weight,
      detail: r.detail,
      fix: r.ratio >= 1 ? null : RULE_META[id].fix,
    });
  }
  const score = total ? Math.round((earned / total) * 100) : 100;
  // Gate rules block READY whatever the score: agents must not guess around
  // open questions or start work that is blocked.
  const hardFail = results.some((r) => !r.passed && cfg.rules[r.id].gate);
  let verdict = 'NOT_READY';
  if (score >= cfg.threshold && !hardFail) verdict = 'READY';
  else if (score >= cfg.threshold - 20) verdict = 'ALMOST';

  return {
    key: issue.key,
    summary: issue.summary,
    score,
    threshold: cfg.threshold,
    verdict,
    blockedBy: blockers.map((b) => b.key),
    acceptanceCriteria: ac,
    openQuestions: questions,
    checks: results,
    gaps: results.filter((r) => !r.passed).sort((a, b) => (b.maxPoints - b.points) - (a.maxPoints - a.points)),
  };
}

function pass(detail) { return { ratio: 1, detail }; }
function fail(detail) { return { ratio: 0, detail }; }
function partial(ratio, detail) { return { ratio: clamp(ratio, 0, 0.99), detail }; }
function truncate(s, n) { return s.length > n ? `${s.slice(0, n - 1)}…` : s; }

export const VERDICT_LABEL = {
  READY: 'Ready',
  ALMOST: 'Almost ready',
  NOT_READY: 'Not ready',
};
