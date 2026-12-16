# Devpost submission text (copy into the form)

**Project name:** ReadyCheck

**Tagline (≤ 200 chars):** Definition of Ready for Jira, shared by people, a Rovo agent and AI coding agents over MCP — so no one, human or AI, starts work on a ticket that isn't ready.

**Category:** Apps for Software Teams

**Bonus prizes:** Best app with Atlassian MCP (rovo:mcp) · Best Agents (rovo:agent + rovo:action)

## Inspiration
Every team has felt it: a ticket called "Improve dashboard" goes into a sprint, and two days later the developer and the product owner discover they meant different things. Now AI coding agents pick up Jira tickets too, and an agent never stops to ask "what did you mean?". It guesses, confidently, and opens a pull request for the wrong thing. Teams write a Definition of Ready on a Confluence page and nobody checks it. We wanted the Definition of Ready to be something that is *executed*, by every human and every agent, before work starts.

## What it does
ReadyCheck scores each Jira issue 0–100 against the team's Definition of Ready: a specific summary, a real description, testable acceptance criteria (sections, checklists, Given/When/Then; bugs need steps to reproduce and an expected result), no open questions (TBD, TODO, "???"), an estimate, a sensible size and no unresolved blockers. Open questions and blockers are *gates*: they block "Ready" whatever the score.

The same deterministic engine powers four surfaces:
- **Issue panel** — score, verdict, each check with a concrete fix, an "Agent brief" preview and a "Mark agent-ready" button that only works when the issue passes (it adds a label and an audit comment).
- **Project page** — backlog readiness with summary stats, progress bars and a sortable table, least ready first, for all open issues or the current sprint; plus a settings tab where project admins tune rules, weights, gates and the threshold.
- **Rovo agent "ReadyCheck Coach"** — answers "Which sprint issues aren't ready?" and drafts the missing pieces (a sharper summary, Given/When/Then criteria), always grounded in ReadyCheck actions.
- **MCP server** — the same five tools (`check-readiness`, `get-agent-brief`, `scan-backlog`, `mark-agent-ready`, `get-definition-of-ready`) for any MCP client, such as a coding agent in your editor. `get-agent-brief` returns a markdown brief with context, an acceptance-criteria checklist and related work; when the ticket isn't ready it starts with **"Stop before coding"**, so the agent asks instead of guessing. An open-source `SKILL.md` teaches coding agents to check readiness before every ticket.

## How we built it
- Forge (Node.js 22 runtime) with UI Kit for the issue panel and project page, Forge KVS for per-project settings.
- `rovo:agent` + five `action` modules; the same action keys are exposed through a `rovo:mcp` module.
- A pure rule engine (no LLM) over Jira REST v3 data: Atlassian Document Format is converted to structured text so headings, lists and task items can be read reliably. Determinism matters: a go/no-go gate for agents must give the same answer every time.
- Security: every read is checked against the calling user's own Jira permissions (bulk permission check), writes need Edit + Comment permissions, settings need project admin; identity comes from the Forge context, never from tool inputs; JQL scopes are a fixed list.
- 40 unit tests (node:test) cover the engine, ADF parsing, permission enforcement, the service layer and the handlers.

## Challenges
- External MCP calls may not carry a user token, so ReadyCheck checks the user's permissions first with their own token and falls back to an app-token bulk permission check for the same account — and denies on any failure.
- Detecting acceptance criteria in free-form ADF without an LLM: sections, checklists, inline `AC:` lines and Given/When/Then scenarios, while not counting prose that follows a list.

## Accomplishments
One source of truth for "ready" that a person in Jira, a Rovo agent and an external coding agent all agree on, with no LLM cost and no data leaving Atlassian.

## What we learned
Agents are only as good as the tickets they are given. The cheapest place to improve AI-written code is the ticket.

## What's next
Confluence-hosted Definition of Ready pages as rule sources, a JQL function (`issue in notReady()`), workflow validators that block "In Progress" for unready issues, and Teamwork Graph signals (linked designs, PR history) as extra checks.

## Built with
forge, jira, rovo, mcp, ui-kit, javascript, node.js

## How the project meets the technology requirement
ReadyCheck is a Forge app (manifest + Forge functions) that integrates with Jira (issueContext and projectPage modules, Jira REST API) and Rovo (`rovo:agent`, `action` modules and a `rovo:mcp` module exposing the actions as MCP tools).

## Bonus prize materials
- **Best app with Atlassian MCP:** `rovo:mcp` module `readycheck-mcp` exposing 5 tools; endpoint `https://mcp.atlassian.com/forge/0faf25db-c06f-4390-8339-6936bf2706e6`; open-source skill file `skills/readycheck/SKILL.md`; the video shows the exact `get-agent-brief` output for an unready ticket (0:54, "Stop before coding") and for a ready one (1:37), and the MCP tool set at 1:47.
- **Best Agents:** `rovo:agent` "ReadyCheck Coach" with 5 `action` modules that other agents can reuse; demo at 1:06 (agent grounds its answer in the check, then drafts the missing summary and Given/When/Then criteria).

## Testing instructions
1. Install with the installation link on a Jira Cloud site with Rovo enabled.
2. Optional demo data: `node scripts/seed-demo.mjs` (see README) creates 7 issues of varying readiness.
3. Open a project → Apps → ReadyCheck; open any issue → ReadyCheck panel in the right-hand context area.
4. Rovo chat → Agents → ReadyCheck Coach.
5. MCP: an admin enables the tools in admin.atlassian.com → Apps → Sites → Connected apps → ReadyCheck; then `claude mcp add --transport http readycheck https://mcp.atlassian.com/forge/0faf25db-c06f-4390-8339-6936bf2706e6`.
