#!/usr/bin/env node
// Creates demo issues with different readiness levels in a Jira project, for
// trying ReadyCheck and recording the demo video.
//
// Usage (PowerShell / bash):
//   JIRA_SITE=https://your-site.atlassian.net JIRA_EMAIL=you@example.com \
//   JIRA_API_TOKEN=... PROJECT_KEY=DEMO node scripts/seed-demo.mjs
// Create the API token at https://id.atlassian.com/manage-profile/security/api-tokens

const { JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN, PROJECT_KEY } = process.env;
if (!JIRA_SITE || !JIRA_EMAIL || !JIRA_API_TOKEN || !PROJECT_KEY) {
  console.error('Set JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN and PROJECT_KEY.');
  process.exit(1);
}
const base = JIRA_SITE.replace(/\/$/, '');
const auth = `Basic ${Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString('base64')}`;

async function jira(path, method = 'GET', body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const h = (text) => ({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text }] });
const ul = (items) => ({ type: 'bulletList', content: items.map((t) => ({ type: 'listItem', content: [p(t)] })) });
const doc = (...content) => ({ type: 'doc', version: 1, content });

const ISSUES = [
  {
    ref: 'ready', type: 'Story', points: 3,
    summary: 'Add CSV export to the invoices page for finance managers',
    description: doc(
      h('Context'),
      p('Finance managers reconcile invoices in their accounting tool every month. Today they copy rows by hand, which takes about two hours per month and causes reconciliation mistakes. Spec: https://example.com/specs/invoice-export'),
      h('Acceptance criteria'),
      ul([
        'An "Export CSV" button is visible on the invoices page to users with the Finance role',
        'The CSV contains the currently filtered invoices with number, date, customer, amount and status',
        'Exports over 10,000 rows are emailed to the user instead of downloaded',
      ]),
    ),
  },
  {
    ref: 'almost', type: 'Story', points: 5,
    summary: 'Let customers reset their password from the login page',
    description: doc(
      p('Support receives about forty password reset tickets per week. Customers should be able to reset their own password with an email link that expires after 30 minutes.'),
      h('Acceptance criteria'),
      ul(['A "Forgot password?" link on the login page sends a reset email']),
      p('Email template copy: TBD with marketing.'),
    ),
  },
  {
    ref: 'vague', type: 'Story', points: null,
    summary: 'Improve dashboard',
    description: doc(p('Dashboard is slow and ugly. Make it better???')),
  },
  {
    ref: 'big', type: 'Story', points: 13,
    summary: 'Migrate notification service from cron jobs to an event queue',
    description: doc(
      p('Notifications are sent by six cron jobs that overlap and sometimes send duplicates. Move every notification type to the shared event queue so each event is delivered exactly once and retried on failure.'),
      h('Acceptance criteria'),
      ul(['All six notification types are published as queue events', 'Duplicate deliveries drop to zero in the staging soak test', 'Failed deliveries retry three times with backoff']),
    ),
  },
  {
    ref: 'blocked', type: 'Story', points: 2,
    summary: 'Show invoice payment status badges in the customer portal',
    description: doc(
      p('Customers ask support whether their payment arrived. Show a Paid, Pending or Overdue badge next to each invoice in the customer portal, using the payment status from the billing API.'),
      h('Acceptance criteria'),
      ul(['Each invoice row shows a Paid, Pending or Overdue badge', 'Badges update within one minute of a payment event', 'Badges have accessible text labels for screen readers']),
    ),
  },
  {
    ref: 'blocker', type: 'Task', points: 3,
    summary: 'Expose payment status in the billing API v2',
    description: doc(p('Add a paymentStatus field to the invoice resource of billing API v2 so client apps can show payment state.')),
  },
  {
    ref: 'bug', type: 'Bug', points: 1,
    summary: 'Invoice PDF download returns a blank page in Safari 17',
    description: doc(
      h('Steps to reproduce'),
      ul(['Open any invoice in Safari 17 on macOS', 'Click "Download PDF"']),
      p('Expected result: the PDF opens in a new tab. Actual result: a blank page is shown. Chrome and Firefox work. Affects about 12% of finance users.'),
    ),
  },
];

const project = await jira(`/rest/api/3/project/${PROJECT_KEY}`);
const types = await jira(`/rest/api/3/issuetype/project?projectId=${project.id}`);
const typeId = (name) => (types.find((t) => t.name === name) || types.find((t) => !t.subtask && t.name !== 'Epic'))?.id;
const fields = await jira('/rest/api/3/field');
// Sites can have both "Story Points" (company-managed) and "Story point estimate"
// (team-managed); only one is on the project's screens, so try each.
const spFields = fields.filter((f) => ['story point estimate', 'story points'].includes(String(f.name).toLowerCase())).map((f) => f.id);

const created = {};
for (const it of ISSUES) {
  const f = { project: { id: project.id }, issuetype: { id: typeId(it.type) }, summary: it.summary, description: it.description };
  const res = await jira('/rest/api/3/issue', 'POST', { fields: f });
  if (it.points != null) {
    let set = false;
    for (const id of spFields) {
      try { await jira(`/rest/api/3/issue/${res.key}`, 'PUT', { fields: { [id]: it.points } }); set = true; break; } catch { /* try next field */ }
    }
    if (!set) console.warn(`Could not set story points on ${res.key}; set them by hand.`);
  }
  created[it.ref] = res.key;
  console.log(`Created ${res.key}  ${it.summary}`);
}

// Jira's inward/outward naming on this endpoint is easy to get backwards, so
// create the link, verify the direction on the blocked issue, and swap if needed.
async function blockedByBlocker() {
  const i = await jira(`/rest/api/3/issue/${created.blocked}?fields=issuelinks`);
  const links = i.fields.issuelinks || [];
  return links.find((l) => l.inwardIssue?.key === created.blocker && /blocked/i.test(l.type.inward));
}
try {
  for (const [inward, outward] of [[created.blocker, created.blocked], [created.blocked, created.blocker]]) {
    await jira('/rest/api/3/issueLink', 'POST', { type: { name: 'Blocks' }, inwardIssue: { key: inward }, outwardIssue: { key: outward } });
    if (await blockedByBlocker()) break;
    const i = await jira(`/rest/api/3/issue/${created.blocked}?fields=issuelinks`);
    for (const l of i.fields.issuelinks || []) await jira(`/rest/api/3/issueLink/${l.id}`, 'DELETE');
  }
  console.log(await blockedByBlocker() ? `Linked: ${created.blocked} is blocked by ${created.blocker}` : 'Could not set the blocker link direction.');
} catch (e) {
  console.warn(`Could not create the blocker link: ${e.message}`);
}
console.log('\nDone. Open the ReadyCheck project page or any of the issues above.');
