# ReadyCheck — Definition of Ready for people *and* AI agents

ReadyCheck is an Atlassian Forge app for Jira. It scores every issue against your team's
**Definition of Ready**, shows exactly what is missing, and gives the same answer to people in
Jira, to a **Rovo agent**, and to **external AI coding agents over MCP** (Claude Code, Cursor,
VS Code…).

> Vague tickets were always expensive. With AI coding agents they are worse: an agent never asks
> "what did you mean?" — it guesses, and you review a confident pull request for the wrong thing.
> ReadyCheck makes "is this ready?" a deterministic check every human and agent runs before work starts.

## What it does

| Surface | What you get |
|---|---|
| **Jira issue panel** | Readiness score (0–100), verdict (Ready / Almost / Not ready), each check with a concrete fix, "Agent brief" preview and a "Mark agent-ready" button. |
| **Jira project page** | Backlog readiness: donut chart, stats and a sortable table of open issues (least ready first), scoped to all open / current sprint / to do. A second tab lets project admins tune the Definition of Ready. |
| **Rovo agent "ReadyCheck Coach"** | Ask "Is this ready?", "Which sprint issues are not ready?", "Write acceptance criteria to make this ready". The agent grounds every answer in ReadyCheck actions and drafts the missing pieces. |
| **MCP server (`rovo:mcp`)** | The same five tools for any MCP client. A coding agent calls `get-agent-brief` before writing code and stops when the ticket is not ready. |

### The checks (configurable per project)

| Rule | Default weight | Notes |
|---|---|---|
| Clear, specific summary | 10 | ≥ 3 words / 15 chars, not "Fix bug", "Improve dashboard"… |
| Description explains why and what | 15 | ≥ 25 words (configurable) |
| Testable acceptance criteria | 25 | "Acceptance criteria" / "Definition of done" section, checklists, `AC:` lines or Given/When/Then. Bugs pass with steps to reproduce + expected result. |
| No open questions | 10 | TBD, TODO, "???", "to be decided"… **Gate**: blocks Ready. |
| Estimated | 10 | Story points or original estimate (sub-tasks exempt). |
| Right-sized | 10 | Above N points (default 8) without sub-tasks fails. |
| No unresolved blockers | 15 | "is blocked by" links not in Done. **Gate**: blocks Ready. |
| Links to supporting context | 5 | Off by default. Remote links, smart links or URLs. |

Score = earned / enabled weight. Ready = score ≥ threshold (default 80) **and** no gate fails.
The engine is pure and deterministic (no LLM): the same issue always gets the same score, which
is what you need when an agent's go/no-go depends on it.

## Tools (Rovo actions, exposed over MCP)

| Tool | Verb | Purpose |
|---|---|---|
| `check-readiness` | GET | Score, verdict, checks and gaps for one issue. |
| `get-agent-brief` | GET | Markdown brief for coding agents: context, acceptance criteria checklist, related work, references; starts with **"Stop before coding"** when not ready. |
| `scan-backlog` | GET | Readiness of up to 50 open issues of a project (`scope`: open, current-sprint, to-do, in-progress). |
| `mark-agent-ready` | UPDATE | Re-checks and, only if Ready, adds the `agent-ready` label and an audit comment. |
| `get-definition-of-ready` | GET | The project's rules, weights and threshold. |

## Security model

* Every read is checked against the **calling user's own Jira permissions** (bulk permission
  check for `BROWSE_PROJECTS`); issues the user cannot open are reported as "not found" and
  dropped from scans. Writes additionally require `EDIT_ISSUES` + `ADD_COMMENTS`; changing the
  Definition of Ready requires `ADMINISTER_PROJECTS`.
* The caller's identity comes from the Forge invocation context, never from tool inputs.
* Tools never splice free text into JQL: scopes are a fixed list; keys are validated.
* Unexpected errors are logged and returned as a generic message.

## Architecture

```
src/
  lib/rules.js     deterministic rule engine + config merge
  lib/adf.js       Atlassian Document Format → structured text
  lib/jira.js      Jira REST client with per-user permission checks
  lib/brief.js     report + agent brief formatting
  lib/config.js    per-project Definition of Ready in Forge KVS
  lib/service.js   use cases shared by UI, Rovo and MCP
  actions.js       Rovo action / MCP tool handlers
  resolvers.js     UI Kit resolvers
  frontend/        UI Kit issue panel and project page
skills/readycheck/SKILL.md   open-source skill for coding agents using the MCP tools
scripts/seed-demo.mjs        creates demo issues of varying readiness
```

## Install and run

Prerequisites: Node.js 22+, a free Atlassian developer site (<https://go.atlassian.com/cloud-dev>)
with Jira and Rovo, and the Forge CLI (`npm i -g @forge/cli`).

```bash
npm install
npm test                      # 39 unit tests, no network
forge login                   # email + Atlassian API token
forge register                # gives the app your own app id
forge deploy
forge install --product jira --site <your-site>.atlassian.net
```

Optional demo data:

```bash
JIRA_SITE=https://<site>.atlassian.net JIRA_EMAIL=<email> JIRA_API_TOKEN=<token> \
PROJECT_KEY=<KEY> npm run seed
```

### Connect an MCP client

1. In admin.atlassian.com → Apps → Sites → your site → Connected apps → ReadyCheck, turn on
   the tools.
2. Endpoint: `https://mcp.atlassian.com/forge/<appId>` (`<appId>` = the UUID in `app.id` of `manifest.yml`).
3. Claude Code: `claude mcp add --transport http readycheck https://mcp.atlassian.com/forge/<appId>`,
   then `/mcp` and complete the OAuth consent.
4. Optional: copy `skills/readycheck/` to `~/.claude/skills/` so the agent checks readiness
   before every Jira ticket.

## Testing instructions for judges

1. Open the installation link, install on your Jira site, and open any project →
   **Apps → ReadyCheck** for the backlog view (or run the seed script for demo issues).
2. Open an issue: the **ReadyCheck** panel is in the right-hand context area.
3. Rovo: open Rovo chat → Agents → **ReadyCheck Coach** → "Which issues in project KEY are not ready?"
4. MCP: follow "Connect an MCP client" above and ask your agent
   "Get the agent brief for KEY-1 and implement it".

## License

MIT
