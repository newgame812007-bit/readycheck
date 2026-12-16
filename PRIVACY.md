# ReadyCheck privacy policy

Last updated: 16 December 2026

ReadyCheck is an Atlassian Forge app. It runs entirely on Atlassian's Forge platform.

**What it reads.** When you open the issue panel, the project page, the Rovo agent or an MCP tool, ReadyCheck reads the Jira work items you asked about (summary, description, estimate, links, labels) through the Jira REST API, and only items the requesting user is allowed to browse.

**What it stores.** Only your project's Definition of Ready settings (rule weights, threshold, label), saved in Forge storage inside your Atlassian site. It does not store work item content, personal data or account IDs.

**What it writes.** Only when a user clicks "Mark agent-ready" (or asks the agent to): it adds a label and a comment to that work item, as that user's permissions allow.

**What it sends elsewhere.** Nothing. ReadyCheck makes no calls outside Atlassian, uses no analytics and no third-party services.

**Removing data.** Uninstalling the app deletes its stored settings with the app's Forge storage.

Questions: open an issue in this repository.
