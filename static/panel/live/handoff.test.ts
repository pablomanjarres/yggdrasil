import { describe, expect, it } from 'vitest';
import { handoffSource } from '../../../src/live/handoff';
import { compile, type Data, type Output, type Program } from './machine';
import { render } from './render';

type Node = { tag: string; attrs: Record<string, unknown>; kids: unknown[] };
const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && 'tag' in v;
const all = (v: unknown): Node[] => Array.isArray(v) ? v.flatMap(all) : isNode(v) ? [v, ...all(v.kids)] : [];
const text = (v: unknown): string => Array.isArray(v) ? v.map(text).join('') : isNode(v) ? text(v.kids) : v == null || typeof v === 'boolean' ? '' : String(v);

// Drives the compiled guest the way the host does: every event runs against the last state.
function session(fn: Program, data: Data) {
  let out: Output = fn(data, []);
  render(out.tree, {}, () => {});
  const tree = () => out.tree;
  const act = (node: Node, name: string, value?: string) => {
    out = fn(data, [], out.state, { id: node.attrs[name] as number, target: { value } });
    render(out.tree, {}, () => {});
  };
  const bars = () => all(tree()).filter(n => n.tag === 'button' && 'aria-expanded' in n.attrs);
  const bar = (name: string) => bars().find(n => String(n.attrs['aria-label']).startsWith(name + ','))!;
  const textarea = () => all(tree()).find(n => n.tag === 'textarea');
  return {
    tree, bars, textarea,
    click: (name: string) => act(bar(name), 'onClick'),
    type: (value: string) => act(textarea()!, 'onChange', value),
    reset: () => act(all(tree()).find(n => n.tag === 'button' && text(n) === 'Reset draft')!, 'onClick'),
    issues: () => all(tree()).filter(n => n.tag === 'li').map(n => text(n.kids[0])),
  };
}

const f = (key: string, direction: string, statusCategory: string | undefined, assignee?: string | null) =>
  ({ id: key, key, direction, statusCategory, status: statusCategory ? 'Some status' : undefined, summary: 'Work ' + key,
    ...(assignee === undefined ? {} : { assignee }) });
const facts = [
  f('APP-10', 'blocks', 'indeterminate', 'Ada Park'),
  f('APP-3', 'blocks', 'new', 'Ada Park'),
  f('APP-3', 'blocks', 'new', 'Ada Park'),
  f('APP-4', 'blocks', 'new', null),
  f('APP-5', 'blocks', 'indeterminate'),
  f('APP-6', 'blocks', 'done', 'Ada Park'),
  f('APP-7', 'blocks', undefined, 'Ada Park'),
  f('APP-8', 'other', 'new', 'Ada Park'),
  f('LIB-2', 'blockedBy', 'indeterminate', 'Kim Ito'),
  f('LIB-9', 'blockedBy', 'new', 'Kim Ito'),
  f('LIB-1', 'blockedBy', 'new', null),
  f('LIB-5', 'blockedBy', 'done', 'Sam Roe'),
];
const issue = { key: 'APP-1', summary: 'Checkout API', statusCategory: 'indeterminate' };

describe('dependency owner chart', () => {
  it('names the remaining blocker only in the affected owner’s draft', async () => {
    const fn = await compile(handoffSource('blocks'));
    const rows = [
      {...f('APP-2', 'blocks', 'new', 'Sam'), otherBlockers: []},
      {...f('APP-8', 'blocks', 'new', 'Sam'), otherBlockers: ['API-4']},
      {...f('APP-9', 'blocks', 'new', 'Ash'), otherBlockers: ['WEB-5']},
    ];
    const s = session(fn, {issue, facts: rows, partial: false});
    s.click('Sam');
    expect(s.textarea()!.attrs.value).toContain('APP-8 would still be blocked by API-4.');
    expect(s.textarea()!.attrs.value).not.toContain('WEB-5');
    s.click('Ash');
    expect(s.textarea()!.attrs.value).toContain('APP-9 would still be blocked by WEB-5.');
    expect(s.textarea()!.attrs.value).not.toContain('API-4');
    const incomplete = session(fn, {issue, facts: rows, partial: true});
    incomplete.click('Sam');
    expect(incomplete.textarea()!.attrs.value).not.toContain('API-4');
  });

  it('charts distinct open downstream issues by assignee and drafts blocker notices that survive owner switches', async () => {
    const s = session(await compile(handoffSource('blocks')), { issue, facts, partial: false });
    expect(text(s.tree())).toContain('Who is waiting on this issue?');
    expect(s.bars().map(text)).toEqual(['Ada Park2', 'Unassigned1', 'Owner unknown1']);
    expect(text(all(s.tree()).find(n => n.tag === 'output'))).toMatch(/^4 issues waiting · 3 groups$/);
    expect(text(s.tree())).toContain('Status unknown for APP-7. Not counted');
    expect(text(s.tree())).not.toMatch(/APP-6|APP-8|LIB-|Not sent/);
    expect(s.textarea()).toBeUndefined();

    s.click('Ada Park');
    expect(s.issues()).toEqual(['APP-3', 'APP-10']);
    expect(s.textarea()!.attrs.value).toBe('Hi Ada Park, heads-up: APP-1 (Checkout API) is still open and blocks APP-3 and APP-10, which are assigned to you.');
    expect(text(s.tree())).toContain('Not sent.');
    s.type('Ada, APP-1 blocks your two issues.');
    s.click('Unassigned');
    expect(s.issues()).toEqual(['APP-4']);
    expect(s.textarea()!.attrs.value).toBe('Triage needed: APP-4 waits on APP-1 (Checkout API) and has no assignee. Please assign an owner.');
    s.click('Owner unknown');
    expect(s.textarea()!.attrs.value).toMatch(/^Owner unknown: APP-5 waits on APP-1 .* could not be read\. Please confirm who owns it\.$/);
    s.click('Ada Park');
    expect(s.textarea()!.attrs.value).toBe('Ada, APP-1 blocks your two issues.');
    s.reset();
    expect(s.textarea()!.attrs.value).toMatch(/^Hi Ada Park, heads-up/);
    s.click('Ada Park');
    expect(s.textarea()).toBeUndefined();
  });

  it('requests updates from upstream blocker owners naming the blockers and the root', async () => {
    const s = session(await compile(handoffSource('blockedBy')), { issue: { key: 'APP-1' }, facts, partial: false });
    expect(text(s.tree())).toContain('Who is blocking this issue?');
    expect(s.bars().map(text)).toEqual(['Kim Ito2', 'Unassigned1']);
    s.click('Kim Ito');
    expect(s.issues()).toEqual(['LIB-2', 'LIB-9']);
    expect(s.textarea()!.attrs.value).toBe('Hi Kim Ito, APP-1 is blocked by LIB-2 and LIB-9, which are assigned to you. Could you share the current status and what is needed to resolve them?');
    s.click('Unassigned');
    expect(s.textarea()!.attrs.value).toBe('Triage needed: LIB-1 blocks APP-1 and has no assignee. Please assign an owner.');
    expect(text(s.tree())).not.toMatch(/APP-3|APP-10|still open/);
  });

  it('drafts nothing when the selected issue is done', async () => {
    for (const direction of ['blocks', 'blockedBy'] as const) {
      const s = session(await compile(handoffSource(direction)), { issue: { ...issue, statusCategory: 'done' }, facts, partial: false });
      expect(text(s.tree())).toMatch(/APP-1 is done/);
      expect(s.bars()).toEqual([]);
      expect(s.textarea()).toBeUndefined();
    }
  });

  it('labels empty, partial and unrelated data without claiming nothing is waiting', async () => {
    const fn = await compile(handoffSource('blocks'));
    const only = [f('APP-6', 'blocks', 'done', 'Ada Park'), f('LIB-2', 'blockedBy', 'new', 'Kim Ito'), f('APP-8', 'other', 'new', 'Ada Park')];
    const s = session(fn, { issue, facts: only, partial: true });
    expect(s.bars()).toEqual([]);
    expect(text(s.tree())).toContain('No visible open issues are waiting on APP-1.');
    expect(text(s.tree())).toContain('Some links could not be read.');
    expect(text(session(fn, { issue: null, facts, partial: false }).tree())).toContain('Open an issue');
    expect(text(session(fn, { issue, facts: undefined, partial: false }).tree())).toContain('No visible open issues');
  });

  it('is deterministic, data-free and limited to the two directions', () => {
    expect(handoffSource('blocks')).toBe(handoffSource('blocks'));
    expect(handoffSource('blocks')).not.toBe(handoffSource('blockedBy'));
    expect(handoffSource('blocks')).not.toMatch(/[A-Z]+-\d+/);
    for (const bad of ['other', 'toString']) expect(() => handoffSource(bad as 'blocks')).toThrow(/Unsupported/);
  });
});
