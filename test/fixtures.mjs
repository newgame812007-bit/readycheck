// Realistic Jira REST payloads used by the tests.
export const adfReadyStory = {
  type: 'doc', version: 1, content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Context' }] },
    { type: 'paragraph', content: [
      { type: 'text', text: 'Finance managers export invoices every month to reconcile payments in their accounting tool. Today they copy rows by hand, which takes about two hours and causes mistakes. See the ' },
      { type: 'text', text: 'export spec', marks: [{ type: 'link', attrs: { href: 'https://example.atlassian.net/wiki/spaces/FIN/pages/1/Export+spec' } }] },
      { type: 'text', text: '.' },
    ] },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance criteria' }] },
    { type: 'bulletList', content: [
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'An "Export CSV" button is shown on the invoices page for finance managers' }] }] },
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'The CSV contains the filtered invoices with number, date, customer, amount and status' }] }] },
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Exports over 10,000 rows are emailed instead of downloaded' }] }] },
    ] },
  ],
};

export const adfVague = {
  type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Make export better. Format TBD, ask Anna???' }] },
  ],
};

export function rawIssue(overrides = {}) {
  const { fields = {}, ...rest } = overrides;
  return {
    id: '10001',
    key: 'FIN-42',
    fields: {
      summary: 'Add CSV export to the invoices page',
      description: adfReadyStory,
      issuetype: { name: 'Story', subtask: false },
      status: { name: 'To Do', statusCategory: { key: 'new' } },
      priority: { name: 'High' },
      labels: ['billing'],
      components: [{ name: 'Web' }],
      project: { key: 'FIN' },
      customfield_10016: 3,
      timeoriginalestimate: null,
      issuelinks: [
        { type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'FIN-7', fields: { summary: 'Invoice API pagination', status: { name: 'Done', statusCategory: { key: 'done' } } } } },
      ],
      subtasks: [],
      ...fields,
    },
    ...rest,
  };
}

export const fieldList = [
  { id: 'summary', name: 'Summary' },
  { id: 'customfield_10016', name: 'Story point estimate' },
];
