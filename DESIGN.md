---
# gstack: design-md-format=spec
name: Yggdrasil
description: A small World Tree in a quiet Jira workspace. The current issue and the person who can unblock it get the most space.
colors:
  primary: "#00654B"
  on-primary: "#FFFFFF"
  surface: "#F5F8F3"
  text: "#0B302A"
  text-muted: "#465F57"
  accent: "#C0F575"
  line: "#CBD9D1"
  dark-surface: "#0B302A"
  dark-text: "#F5F8F3"
  dark-muted: "#B0CCC2"
  dark-line: "#36584F"
  success: "#126547"
  warning: "#895000"
  error: "#AB302D"
typography:
  display:
    fontFamily: "IBM Plex Sans"
    fontWeight: 600
    fontSize: 1.5rem
    letterSpacing: -0.02em
  body:
    fontFamily: "IBM Plex Sans"
    fontWeight: 400
    fontSize: 0.875rem
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans"
    fontWeight: 500
    fontSize: 0.8125rem
    letterSpacing: 0em
rounded:
  sm: 4px
  md: 6px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.md}"
  button-primary-dark:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.dark-surface}"
    rounded: "{rounded.md}"
  issue-link:
    textColor: "{colors.primary}"
---

# Yggdrasil

**One core. Infinite branches.**

A personal agent harness for people who want to change how they work without changing their teammates' tools. Write **Yggdrasil** in the product, `yggdrasil` for the repository and `ygg` for the planned command. Use the tagline on the project page or opening frame. In Jira, give that space to the issue.

![World Tree, custom lettering, app icon and a proposed Jira sidebar in dark mode](brand/preview.png)

The sidebar above is a mockup with sample data.

## The mark

Five Git-style nodes grow from a single trunk. The roots stand for infrastructure, the trunk for the shared harness, each branch for a person's workspace and the tips for plugins. The small circles echo the dot in the hand-drawn wordmark.

| Surface | Use |
| --- | --- |
| Jira button or compact header | Transparent [pine tree](brand/symbol.svg) or [light tree](brand/symbol-dark.svg), 16–32 px. Use the symbol alone below 132 px of available width. |
| Project page and wide header | [Light background](brand/lockup-horizontal.svg) or [dark background](brand/lockup-dark.svg). Keep the gap and aspect ratio. |
| App directory | [Square icon](brand/app-icon.svg) or [512 px PNG](brand/app-icon.png). Keep the breathing room for circular masks. |
| When the symbol is already present | [Outlined wordmark](brand/wordmark.svg). Avoid repeating the tree beside it. |

Keep clear space of at least one node diameter around the symbol. Preserve the flat fills and rounded terminals. Give the lockup the accessible name “Yggdrasil”. Hide the symbol from assistive technology if adjacent text already provides the name.

## In Jira

- **Hierarchy.** Show the tool name, current issue, matches and owners before settings. Use a single column. Collapse narrow rows to key and owner on top with status below. At 320 px, wrap long names and keep every action reachable.
- **Color.** Follow the host theme. On light surfaces use pine for links and the primary action. On deep green use the bright leaf color for these roles. Never put white type on the leaf color. Use the host's theme-aware status colors in Jira and pair them with text. A green tree never means a release is safe.
- **Type.** IBM Plex Sans gives issue keys, names and numbers distinct shapes in the specimen. Use tabular numbers for counts. In Jira inherit the host font when the brand face is unavailable. No remote font request. Production logo files have their own outlines.
- **Controls.** Use flat rows and dividers. Keep one filled action. Underline links on hover, show a two-pixel focus ring with a gap, and explain disabled actions. Change density through spacing, never by shrinking the type or hiding evidence.
- **Motion.** After apply, highlight the changed row for 150 ms and move focus to its heading. Respect reduced motion and announce the result even with animation off.

## Wording

| Moment | Copy |
| --- | --- |
| Personal preview | “Only you” · “Apply to me” · “Edit” · “Discard” |
| Saved | “Blocker owners is now first in your workspace.” · “Undo” |
| No matches | “No open blockers visible on this issue.” |
| Incomplete evidence | “Some linked issues couldn't be checked.” · “Try again” |
| Export | “Share a copy” · “Includes this rule and its name. Your results and settings stay private.” |
| Import | “Add to my tools” · “Changes to your copy stay yours.” |

## Rebuild

Edit [brand/build.mjs](brand/build.mjs) and run `node brand/build.mjs` from the repository root. The export needs Node and `rsvg-convert` from librsvg. Install IBM Plex Sans locally to reproduce the preview labels. The master mirrors one branch path around x = 32 on a 64-unit square and uses the same outline for both g's. Check both lockups on their intended backgrounds before replacing exports.
