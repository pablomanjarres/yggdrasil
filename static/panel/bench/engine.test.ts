import { describe, expect, it } from 'vitest';
import { validateTool, type Tool } from '../../../src/core/tools';
import { defaultWorkspace } from '../../../src/store';
import notes from '../../../plugins/release-notes.json';
import { deck, duplicate, external, step } from './engine';
import { appearance, moveWidget, widgets, workflow } from './layout';
import { focused, presets } from './modes';
import { context } from './useThread';

const tools = deck(defaultWorkspace());
const signal = new AbortController().signal;
const [reply, length, scan, review] = tools;

describe('personal harness', () => {
  it('orders widgets independently of the workflow and leaves inputs unmodified', () => {
    const changed = moveWidget(tools,scan.id,1);
    expect(widgets(tools)[0]).toBe(scan);
    expect(widgets(changed)[0].id).toBe(length.id);
    expect(workflow(changed).map(t=>t.id)).toEqual([reply.id,length.id,scan.id]);
    expect(moveWidget(tools,scan.id,-1)).toBe(tools);
    expect(workflow(tools)).not.toContain(review);
  });

  it('loads the sample plugin with a manual widget and an independent copy', () => {
    const result = validateTool(notes);
    if (!result.ok) throw Error(result.errors.join(' '));
    const copy = duplicate(result.tool, [result.tool]);
    expect(copy.id).not.toBe(result.tool.id);
    expect(copy.name).not.toBe(result.tool.name);
    expect(appearance(copy)).toMatchObject({ icon:'branch', widget:'wide', shortcut:true });
    expect(workflow([copy])).toEqual([]);
    expect(widgets([copy])).toEqual([copy]);
    expect(validateTool(copy).ok).toBe(true);
  });

  it('keeps hidden steps runnable, while disabling a plugin removes it everywhere', () => {
    const hidden: Tool = { ...length, ui: { ...appearance(length), widget:'none' } };
    const disabled = { ...scan, enabled:false };
    expect(workflow([disabled,hidden])).toEqual([hidden]);
    expect(widgets([disabled,hidden])).toEqual([]);
    expect(external([disabled,hidden])).toBe('');
    expect(external([review,scan])).toBe('Claude and Pangram');
  });

  it('limits workflow execution to the focus selection without reordering steps', () => {
    expect(focused(tools,presets[0])).toEqual(tools);
    expect(focused(tools,presets[1])).toEqual([length,review]);
    expect(focused(tools,presets[2])).toEqual([reply,length,scan]);
    expect(focused(tools,{ name:'Check',instruction:'Check',ids:[scan.id,length.id] })).toEqual([length,scan]);
  });

  it('measures locally and skips short scans without a provider call', async () => {
    expect(await step(length,'one   two\nthree',signal)).toMatchObject({ count:3, minutes:1 });
    if (length.kind !== 'length') throw Error('Expected counter');
    expect(await step({ ...length, unit:'characters' },'𝕒b',signal)).toMatchObject({count:2});
    expect((await step(scan,'too short',signal)).skipped).toMatch(/50 words/);
    await expect(step({ ...review,enabled:false },'input',signal)).rejects.toThrow('enabled');
  });

  it('keeps generated drafts in chat context without forwarding raw tool inputs or local measurements', () => {
    const recent = context([
      { mode:'Writing', sent:'Draft a summary',reply:'The fix' },
      { mode:'Writing', sent:'unshared post',results:[{ tool:reply,output:'New version' }] },
      { mode:'Writing', sent:'local input',results:[{ tool:length,count:10 }] },
    ],'Shorten this');
    expect(recent.map(m=>m.content)).toEqual([
      'Draft a summary','The fix','Use the draft from my last tool run.','New version','Shorten this',
    ]);
    const long = Array.from({ length:20 }, () => ({ mode:'General',sent:'abc',reply:'x'.repeat(12000) }));
    expect(JSON.stringify(context(long,'continue')).length).toBeLessThan(47000);
  });
});
