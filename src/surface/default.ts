// Workspace.jsx is the starting program for a new personal workspace.
export const defaultSource = `<Workspace title="Release review" side="left" width="regular">
  {waiting > 0 && <Prompt label="Draft updates by owner" text="Build a chart for the people waiting on this fix and let me draft updates for each person." />}
  {waiting > 0 && <Prompt label="Build a recheck list" text="Build a personal floating checklist for after this fix. Group the tickets by whether they still have other blockers, need verification or have no other visible blocker. Show remaining blocker keys. Let me check off each ticket as I verify it and count how many are left." />}
  {blockers > 0 && <Prompt label="Build a follow-up tool" text="Build me an interactive floating tool called Follow-ups. List each open blocker and its owner for the current issue. Let me check off who I contacted and show a live count of who is left. Use the linked Jira data. Only change my app." />}
  {linked === 0 && <Prompt label="Build a release checklist" text="Build a floating personal release checklist with tests, rollback, monitoring and an editable list of extra checks. Count remaining checks. Never approve a release." />}
  <Release />
  <Links />
</Workspace>`;

export const sourceGuide = `Workspace.jsx is a single JSX expression. Return the complete source, without code fences.
Use only the specified attributes and double quoted strings. Never write fields={["key"]}, fields must be a quoted comma-separated string like fields="key,status". No imports, JavaScript calls, HTML, URLs, event handlers or scripts.
<Workspace title="My workspace" side="left" width="regular" accent="pine"> ... </Workspace>
Side left or right. Width compact, regular or wide. Accent pine, blue or plum. Only Workspace is required.
Direct children in order appear in the center. Direct <Canvas title="Handoff">...</Canvas> children become switchable tabs on the side. Up to 8 tabs. One direct <Float corner="top-right">...</Float> creates a draggable box. Corner top-right, bottom-right, top-left or bottom-left.
Use <Row>...</Row> for columns. Use <Heading text="..." />, <Note text="..." />, <Quote text="..." />, <Check text="..." />, <Image brief="..." /> for content. To offer another request use <Prompt label="..." text="..." />. <Release /> shows the release check. <Links /> shows the linked issues. These use live Jira access.
Define tools inline with unique IDs. Example:
<Tool id="open-owners" name="Open owners" relation="blockedBy" status="open" assignee="any" fields="key,assignee,status" view="list" icon="people" />
relation blockedBy|blocks|any, status open|done|any, assignee assigned|unassigned|any, view list|count, fields comma-separated beginning with key then any of summary,status,assignee. icon people|flag|branch|check|clock|warning|list. Names use letters, numbers and spaces only. Do not reuse a saved plugin id.
A JSX child can be conditional, e.g. {blockers > 0 && <Note text="Check the blockers" />}. Counters are blockers (open issues blocking this one), waiting (open issues waiting on this one), unassigned, linked, done. Operators >, >=, <, <=, ===, !== with integer constants.
For live numbers use Tool with view="count". For example:
<Float corner="top-right"><Tool id="missing" name="Unassigned handoffs" relation="blocks" assignee="unassigned" view="count" icon="flag" /></Float>
<Canvas title="Checklist"><Check text="Confirm the owner" /><Check text="Verify the rollback plan" /></Canvas>
Every Check and Note must have meaningful nonempty text. No interpolation, variables in attributes, or template literals.
Keep unaffected components and existing tools. Use short original labels and never store issue data, personal details or secrets in source.`;
