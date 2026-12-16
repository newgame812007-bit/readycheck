# Demo video script (target 3:30, hard limit < 5:00)

Record at 1920×1080. Use the seeded demo project (npm run seed). Voice-over in English; captions
optional. Each block = one continuous screen recording, cut together afterwards.

| Time | Screen | Narration (English) |
|---|---|---|
| 0:00–0:20 | Title card: "ReadyCheck — Definition of Ready for people and AI agents" | "AI coding agents now pick up Jira tickets. But an agent never asks what you meant: give it a vague ticket and it guesses. ReadyCheck makes 'is this ticket ready?' one deterministic check that people, Rovo and coding agents all share." |
| 0:20–0:55 | Jira project → Apps → ReadyCheck → Backlog readiness tab. Hover the donut, sort the table. | "Here is a real backlog. ReadyCheck scores every open issue against the team's Definition of Ready: four issues are ready, three need work, least ready first, with the biggest gap for each. One click scopes it to the current sprint." |
| 0:55–1:30 | Open the vague issue "Improve dashboard". Panel on the right: 31/100, Not ready. Scroll the checks. | "This one scores 31. No acceptance criteria, a vague summary, an open question and no estimate. Every check says exactly how to fix it, and 'Mark agent-ready' stays disabled." |
| 1:30–2:05 | Rovo chat → ReadyCheck Coach → "Write acceptance criteria to make DEMO-3 ready". Show the answer. Paste the criteria into the issue, Re-check → score jumps. | "The ReadyCheck Coach Rovo agent calls the same check, then drafts what is missing: a sharper summary and testable Given-When-Then criteria. I paste them in, re-check, and the score jumps." |
| 2:05–2:25 | Open the blocked issue: 84/100 but "Almost". | "Scores are not everything. This issue scores 84, but it is blocked by an unfinished API task, so it is not ready. Open questions are a gate too." |
| 2:25–3:10 | Terminal: Claude Code with the ReadyCheck MCP server. Prompt: "Implement DEMO-3". Agent calls get-agent-brief → sees "Stop before coding" → stops and lists the gaps. Then "Implement DEMO-1" → brief is READY → agent starts with the acceptance criteria as its checklist. | "And this is the part that matters most. ReadyCheck is also an MCP server. My coding agent calls get-agent-brief before writing a line. For an unready ticket the brief starts with 'Stop before coding', so the agent asks instead of guessing. For a ready ticket it gets the context and the acceptance criteria as its definition of done." |
| 3:10–3:25 | Project page → Definition of Ready tab: change threshold, toggle a rule, Save. | "Each team tunes its own Definition of Ready. Only project admins can change it, and every tool respects the user's own Jira permissions." |
| 3:25–3:40 | Closing card: Forge · Jira · Rovo agent · rovo:mcp · 39 tests | "ReadyCheck: built on Forge, with a Rovo agent and an MCP server. Ready work in, good work out." |

## Recording checklist
- Browser zoom 110–125 % so text is readable; hide bookmarks and personal tabs.
- Use demo data only; no real names or e-mails on screen.
- Upload to YouTube as **Public**, title "ReadyCheck — Codegeist 2026", add the GitHub/installation link in the description.
