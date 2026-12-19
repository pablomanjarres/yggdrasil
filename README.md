<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-dark.svg">
  <img src="brand/lockup-horizontal.svg" width="340" alt="Yggdrasil">
</picture>

# One core. Infinite branches.

**Ask your agent to change the workspace you use together.** Keep the result for yourself, or give someone else a plugin they can change again.

> Before I pick up a ticket, I always check who owns the open blockers. Make that a tool called Blocker owners, put it first and keep the rows compact.

In the proposed Jira workflow, the agent shows what the new tool would return on the current issue. You see the source tickets and the change to your panel before choosing **Apply to me**. Open another issue and the tool runs on fresh data. Ask the agent to use it by name. Your teammate still has their own view of the same issue.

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

**Status** · Design and plugin contract. The Forge app has yet to be built.

- [Product identity](DESIGN.md) defines the logo, colors, typography and wording for the Jira sidebar.
- [Blocker owners](plugins/blocker-owners.json) and [Unassigned handoffs](plugins/unassigned-handoffs.json) are example inputs for the [plugin schema](plugins/plugin.schema.json).
