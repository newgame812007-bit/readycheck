---
name: readycheck
description: Before writing code for a Jira issue, fetch its ReadyCheck agent brief over MCP and stop if the issue is not ready. Use whenever a task references a Jira issue key (e.g. PROJ-123).
---

# ReadyCheck: only start Jira work that is ready

Requires the ReadyCheck MCP server (`https://mcp.atlassian.com/forge/<appId>`).

1. When a task names a Jira issue key, call **`get-agent-brief`** with `issueKey` before reading
   or changing code.
2. If the brief contains **"Stop before coding"** (verdict is not READY):
   - Do not write code and do not invent requirements.
   - Report the gaps to the user, quoting the brief, and suggest wording that would fix them
     (for example Given/When/Then acceptance criteria).
   - Continue only if the user explicitly tells you to proceed anyway, and say so in the PR.
3. If READY:
   - Treat the "Acceptance criteria" checklist as the definition of done. Cover each item with a
     test or a written manual check.
   - Use the issue key in the branch name, commit messages and pull request title.
   - In the pull request description, repeat the checklist and tick what is covered.
4. To plan work across a project, call **`scan-backlog`** (`projectKey`, optional
   `scope`: `current-sprint`, `to-do`) and pick READY issues first.
5. Call **`mark-agent-ready`** only when the user asks to label an issue ready.
