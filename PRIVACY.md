# Yggdrasil for Jira privacy policy

Effective December 19, 2026

This policy covers the Yggdrasil app installed in Jira Cloud through Atlassian Forge. The [local workbench](README.md#connect-local-providers) runs separately and has its own optional provider connections.

## What the app reads

When you open the issue picker on the Jira global page, Yggdrasil checks up to 40 recent open issues with dependency links to suggest blockers. When you open an issue or run a tool, Yggdrasil uses your Jira permissions to read the issue, its links and the linked work you can see. It also checks the linked work for other blockers. It uses issue keys and IDs, link types, summaries, statuses and assignee display names to show dependencies and identify missing owners. It reads these details from Jira on demand. It does not write to your Jira issues or save a copy of these results in its workspace store.

Sprint recovery looks for blocked tickets in active sprints. For an open, blocked ticket, the app reads Jira field definitions, project and sprint details, and the assignee’s account ID to find work for the same person or unassigned work. It checks priorities and links on up to 50 open tickets in the project, limited to the active sprint when present. Personal tools receive up to five suggestions with issue keys, summaries, statuses, priorities, assignment categories and ranking reasons. Assignee account IDs stay in the Forge resolver.

## What the app saves

Yggdrasil uses your Atlassian account ID in Forge storage keys to keep your settings separate from those of other users on the same installation. The workspace contains tool names and rules, display preferences, pending changes, personal TSX, CSS and Workspace.jsx source and a revision history. This includes text in components such as notes, labels and checklists. Avoid putting personal information, confidential text or issue details into tool names or source.

Drafts expire after 30 minutes. Applying or discarding a draft clears it. Applied revisions remain in the installation's Forge storage. Undo adds a revision that restores earlier settings and preserves the history. Removing a tool from the current workspace leaves its earlier revisions intact. After an administrator uninstalls the app, [Atlassian’s storage retention policy](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/) applies.

## Rovo and sharing

If you use Rovo, Atlassian processes the prompt, issue context, app source, personal overrides and relevant tool inputs and results. Confirming a workspace source update saves a personal revision. Your organization’s Rovo settings and [Atlassian privacy policy](https://www.atlassian.com/legal/privacy-policy) apply. The installed Forge app has no external provider connections. It does not send your Jira data to the separate local workbench.

**Share a copy** exports a tool name and its rule. Recipients run that copy with their own access. **Copy brief** includes issue details and may include assignee names. Check who can see the destination before pasting a brief.

## Questions and requests

For help with access, correction or deletion, start with your Jira site administrator. For product support, contact the maintainer through [Yggdrasil Issues](https://github.com/pablomanjarres/yggdrasil/issues). Issues are public. Leave out account IDs, ticket details, credentials and personal information.
