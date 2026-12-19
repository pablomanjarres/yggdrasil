<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-dark.svg">
  <img src="brand/lockup-horizontal.svg" width="340" alt="Yggdrasil">
</picture>

# One core. Infinite branches.

**Ask your agent to change the workspace you use together.** Keep the result for yourself, or give someone else a plugin they can change again.

> Before I pick up a ticket, I always check who owns the open blockers. Make that a tool called Blocker owners, put it first and keep the rows compact.

The preview shows which tickets match on the current issue. You see the source tickets and the change to your panel before choosing **Apply to me**. Open another issue and run the same tool again. Your teammate still has their own view of the same issue.

The next time you correct the result, the agent can propose a revision. “Skip blockers that already have an owner” changes which tickets the tool finds. You see what would disappear and can undo the change. That feedback loop is what **self-improving** means here.

## What can change

| What you want | How it works |
| --- | --- |
| Change your layout, colors, tools or agent shortcuts | Describe the change or use the panel controls. Review it and save a personal revision. |
| Give someone a useful tool | Export one plugin definition. They preview it with their own Jira access and install an independent copy. |
| Redesign the app or create an interactive tool | Ask in chat. Your TSX and CSS changes take effect together in one personal revision. |
| Connect a service or add permissions | Extend the [MIT-licensed](LICENSE) host and release the change through Forge. |

### Find another ticket while blocked

In Jira, open Yggdrasil and choose **Sprint recovery**. Pick a blocked issue or enter its key. Select **Build a sprint picker** to start a request you can edit.

> Build me a sprint picker. Show up to three unblocked alternatives. When I pick one, draft my standup update.

Rovo writes a new tool for your workspace. Review the source and confirm the change in Jira. Pick another ticket to try it. The draft stays in the tool. Undo removes the personal change.

The tool reads `recovery.candidates` on each issue. Yggdrasil checks up to 50 open tickets in the same project and active sprint, removes work with visible open blockers, and returns up to five suggestions. The same developer’s work comes first, then unassigned work that hasn’t started. Within each group, a ticket that directly blocks the current issue comes first. If there’s no active sprint, the panel labels project-wide results. Check incomplete results in Jira.

### See what a fix would change

Open Yggdrasil in Jira, choose **Dependency impact** and pick a suggested issue or enter a key. The suggestions rank recent blockers by how many visible open issues depend on them. Choose **What if we fix…** to see which tickets have another blocker. The simulation leaves Jira unchanged. Missing evidence is marked for verification.

Choose **Draft updates by owner** and send the request to Rovo. Confirm the chart, then select an owner to edit their draft. **Add owner chart** installs the same editable personal tool directly. Neither path sends a message. Draft text lasts only for the current view.

For a custom tool, ask for a checklist of tickets that will still need attention. Personal tools can read `blockingThis`, `waitingOnThis`, and the arrays `afterFix.stillBlocked`, `afterFix.lastBlocker` and `afterFix.unknown`. These describe visible Jira links. Release approval stays with the team.

### Try a personal redesign

Ask “Redesign the app as a midnight console with a violet accent. Add a release bar above the header and build an interactive error rate calculator with requests and errors as inputs.” Try 12 errors in 800 requests. The rate should be 1.5%.

Local chat saves a valid edit automatically. In Jira, confirm the update in Rovo. Open **Edit app source** to browse the [live layouts](src/live/defaults), stylesheets and new files under `tools/`. Choose **Diff** to review manual edits and **Save and run** to apply them. The floating version control lets you pause your changes, reopen the editor or undo the whole revision.

Each tool is a synchronous TSX function with local state and event handlers. It can use the current text, the selected Jira issue and its visible links. State in the tool resets on reload. Saved code stays in your personal revision. The host runs personal code in QuickJS, passes data as JSON and renders supported HTML and SVG elements. The host retains the working controls, access to storage, network calls and Jira permissions. Personal styles apply inside the app. The recovery controls stay outside them.

The build generates a source catalog and translates the pinned QuickJS binary to JavaScript ahead of time. Run `pnpm build` before `pnpm start` on a fresh checkout.

## Start here

Yggdrasil is an open-source agent harness for [Codegeist 2026](https://codegeist2026.devpost.com/) in **Apps for Software Teams**. The local workbench runs personal plugins. The Forge app focuses on Jira dependency triage.

### Start a conversation

Use Node.js 24 and pnpm 10.28.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Yggdrasil](http://127.0.0.1:3147). For a local production build, run `pnpm build` followed by `pnpm start`. The server listens on the loopback address only.

Choose **General**, **Code review**, **Release review** or **Writing** in the composer. A mode changes Claude’s instructions and the available tools while keeping the conversation. Use **New mode** to save your own instructions and plugin selection. The tool panel floats above the conversation. Drag its handle to move it or double-click to reset. On small screens, open **Tools** first.

1. **Load example** and run **Text length** by itself. Run it twice to see a suggestion to pin the plugin. The suggestion uses the last two runs in this tab.
2. Open the plugin’s **Interface** tab to pick an icon, color, widget size and sidebar shortcut. Select **Customize** to move or hide widgets independently of execution order.
3. Use **Add plugin** to make a new skill. With Claude connected, try “Add a wide release notes widget with a branch icon. Pin it and run it only when I click it.” Preview the change and choose **Apply to me**. Use **Undo change** to restore the prior revision.
4. The **+** menu lets you select a plugin or **Run workflow**. A workflow passes a draft through each enabled step in order. A skill or reply replaces the working text. Counters and scans measure it. Manual-only plugins run on demand. The LinkedIn plugin drafts a reply to pasted text. Nothing is posted.

### Review a change

1. Open **Files** in a Git checkout. Find a tracked source file or document and select the lines that matter. **Edit with Claude** sends the displayed source file, path and instruction to Claude. Review its replacements in **Changes**. Switching profiles or reloading clears unsaved drafts.
2. Open **Changes** to compare a draft with its committed version. **Save patch** exports a unified diff. **Attach diff** puts it in the composer for review. When the browser supports folder access, **Apply to folder** asks for a local project root and confirmation. It writes one file only when the original bytes still match. Source changes can run code. Review them first and rebuild that copy to see the change.
3. Open **Terminal** and type `help`. File commands and `git status` use the tab’s drafts over committed files. **test** and **typecheck** run Vitest and TypeScript on the installed checkout, so they cannot validate unsaved drafts. Use a trusted checkout. The terminal accepts a fixed command set.
4. Choose **Release review**, open **Jira** and attach the sample blocker brief. Add any relevant command output and ask which blockers still need an owner. Review the full message before sending code or other material to a provider.

The local server reads selected text formats up to 128 KB from Git. It skips hidden files, symlinks and common credential paths. Masking is best effort. **Changes** lists tracked checkout changes by name only. The editor and terminal are local features.

### Draft beside chat

Ask “Write a LinkedIn post about the double refund bug. Leave a spot for a screenshot.” The agent can open a canvas, write into it, arrange image slots and show floating meters. Try “Move the screenshot below the first paragraph and put the canvas on the right.” The next request uses your current edits.

- Ask for another post, or use **New draft** and **Duplicate draft**. Switch between up to twelve tabs in a chat. Each has separate text, pictures, undo history and meter readings. Click the draft link in chat to reopen it.
- Open the canvas from the composer to start by hand. Add paragraphs, headings, quotes, images or checklist items. Use the grip beside a block to move or remove it. **Canvas layout** changes the width, side and meters.
- Drop in a local image. **Preview** hides the editing controls. **Copy text** leaves out the image and brief. Nothing is posted. Undo restores recent edits. Hiding the canvas keeps it in this chat. New chat, a profile switch or reload clears it.
- When connected, **Pangram on drafts** lets the agent scan generated copy with an enabled automatic Pangram plugin. Turn it off before sending to keep scans manual. **Scan my edits** also sends your changes after a pause. Each scan may use credits. A score applies only to matching text. Fewer than 50 words will not run a scan.
- An invalid generated layout or a specific word target can trigger one additional model request to correct the draft. The counter measures the result. Exact length can vary.

### Connect local providers

Set the variables you need in an ignored `.env.local` at the repository root and restart the server. Keep credentials out of plugin instructions and exports.

| Variable | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Generate drafts, run skills and propose workflow or interface changes. |
| `ANTHROPIC_MODEL` | Optionally select a Claude model. The default is `claude-haiku-4-5-20251001`. |
| `PANGRAM_API_KEY` | Scan text through the Pangram REST API. The workbench skips scans under 50 words. |
| `PANGRAM_RUNNER` | Optional absolute path to a trusted local Node adapter when no Pangram key is set. It reads text from stdin and returns JSON with `status` set to `checked` and the fields `fraction_human`, `fraction_ai_assisted` and `fraction_ai`. |

Chat sends the current message, mode instructions, available tool names and recent exchanges to Claude. That context includes the app source catalog, personal edits, Workspace.jsx, the open tab titles and IDs, the active canvas text, image briefs and current Pangram scores. A failed source edit can trigger one repair request. Image files and filenames stay in the tab. Running a plugin on pasted text does not add its raw input to later chat requests. New chat and reload clear the conversation. Text length runs in the browser. A model step sends its input and instructions to Claude. A scan sends the current text to Pangram. **Change with Claude** sends the change request and plugin settings, including skill instructions. Provider usage may incur charges. The app stores configuration revisions per local profile in this browser. Anyone with access to this browser can switch profiles. Saved source includes text written into workspace components. Keep private material out of source.

Use **Share a copy** in a plugin’s editor to export its [definition](plugins/personal-tool.schema.json). Importing creates a disabled copy. Review its instructions before enabling it. A definition selects built-in capabilities and display options. It cannot add scripts or endpoints. Try the [release notes plugin](plugins/release-notes.json).

### Sample Jira workspace

Select **Jira workspace** for six sample issues. You can ask Claude to edit Workspace.jsx from chat or use shortcuts. Pick **Blocker owners** on PAY-42, check PAY-7 and PAY-8, then choose **Apply to me**. Select **Refine** and **Unassigned** to see PAY-7 drop out. Try **Undo**, or switch sample profiles to see a separate workspace. Both sample profiles use browser storage.

Use **Jira tools** to share a plugin definition and **Import plugin** to preview a copy. A copy holds the rule alone. Issue results and personal settings stay out of it.

### Jira

The local Claude and Pangram adapters stay on the local server. The separate Jira export runs as Forge Custom UI on a Jira global page and an issue panel. Resolvers read Jira as the current user. The same evaluator and revision store serve the panel and the Rovo actions. Rovo can create a preview draft of a library change. It can also read and update the signed-in person's Workspace.jsx directly after the Jira confirmation.

Ask “Build a release workspace with a blocker owners tab, a checklist tab and a floating count of unassigned handoffs.” Rovo reads the current revision and generates JSX. Confirm the change in Jira. Yggdrasil picks up the revision automatically. Open **Workspace.jsx** to inspect or edit the source, preview an edit, or compare it to the active version. **Undo** restores the previous revision. The local workbench supports the same workspace language with sample issues.

[Workspace.jsx](src/surface/default.ts) supports a limited set of components and conditions. Tools in the source run against the selected issue's visible links. Rovo can discover and run them by ID. A checklist keeps its marks while the view is open. Image blocks in Jira hold a brief. Only the local writing canvas accepts photos. The [interpreter](src/surface/index.ts) rejects arbitrary JavaScript, imports, HTML and event handlers. Updates require the current revision and cannot replace an outstanding draft. The separate app source editor supports new interactive tools and changes to the surrounding UI.

Build the separate Jira resource with `pnpm build:forge`. For a fresh installation, [sign in to Forge](https://developer.atlassian.com/platform/forge/getting-started/) and [register your own app](https://developer.atlassian.com/platform/forge/cli-reference/register/) to set the app ID locally. Run `forge lint`, then `forge deploy -e development` and `forge install -e development` on a development site. After installation, open **Apps → Yggdrasil** and enter an issue key, or expand **Yggdrasil** on an issue. **Release check** shows open blockers and missing owners. Select **Blocker owners** to preview a saved check. If Rovo is available, ask Yggdrasil to run it on the same issue. See the [Jira app privacy policy](PRIVACY.md) for the data it reads and stores.

Run `pnpm typecheck`, `pnpm test` and `pnpm build` to check the local harness.

### Reference

- [Product identity](DESIGN.md) defines the logo, colors, typography and wording for the Jira sidebar.
- [Blocker owners](plugins/blocker-owners.json) and [Unassigned handoffs](plugins/unassigned-handoffs.json) are example inputs for the [plugin schema](plugins/plugin.schema.json).
