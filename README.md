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
| Add a capability the harness cannot perform yet | Extend the [MIT-licensed](LICENSE) runtime in source. New permissions and executable code go through a normal Forge release. |

The shared app ships once per release. Personal changes are data, so nobody needs to maintain a fork, wait for an admin or deploy to production to change their own setup.

## Start here

Yggdrasil is an open-source agent harness for [Codegeist 2026](https://codegeist2026.devpost.com/) in **Apps for Software Teams**. The first workflow is Jira dependency triage. The same harness should eventually support a writer's score checker, a developer's review tools or a floating desktop assistant.

### Run the dashboard

Use Node.js 24 and pnpm 10.28.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the workspace](http://127.0.0.1:3147). Local mode uses six sample issues and fixed text shortcuts. Pick **Blocker owners** on PAY-42, check PAY-7 and PAY-8, then choose **Apply to me**. Select **Refine** and **Unassigned** to see PAY-7 drop out. Try **Undo**, or switch sample profiles to see a separate workspace. Both sample profiles use browser storage.

Use **My tools** to share a plugin definition and **Import plugin** to preview a copy. A copy holds the rule alone. Issue results and personal settings stay out of it.

### Jira

The Next.js static export runs as Forge Custom UI on a Jira global page and an issue panel. Resolvers read Jira as the current user. The same evaluator and revision store serve the panel and the Rovo actions. Rovo can save a draft. Only the panel can apply it.

Build the separate Jira resource with `pnpm build:forge`. For a fresh installation, [sign in to Forge](https://developer.atlassian.com/platform/forge/getting-started/) and [register your own app](https://developer.atlassian.com/platform/forge/cli-reference/register/) to set the app ID locally. Run `forge lint`, then `forge deploy -e development` and `forge install -e development` on a development site. Live Jira and Rovo integration still needs verification on a registered installation.

Run `pnpm typecheck`, `pnpm test` and `pnpm build` to check the local dashboard.

### Reference

- [Product identity](DESIGN.md) defines the logo, colors, typography and wording for the Jira sidebar.
- [Blocker owners](plugins/blocker-owners.json) and [Unassigned handoffs](plugins/unassigned-handoffs.json) are example inputs for the [plugin schema](plugins/plugin.schema.json).
