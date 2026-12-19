import { describe, expect, it, vi } from 'vitest';
import { change, copyText, reorder, undo, type Block } from './canvas';
import { encodeChat, readAnswer } from './chat';

const blocks: Block[] = [
  { id: 'lead', kind: 'text', value: 'One ticket.' },
  { id: 'im', kind: 'image', value: 'Issue screenshot' },
  { id: 'next', kind: 'check', value: 'Review blockers', checked: true },
];

describe('writing canvas', () => {
  it('retains photos across layout and text changes by id, excluding files and image briefs from scans', () => {
    const file = new File(['local-only'], 'shot.png');
    const draft = change(null, { blocks }, undefined, { id: 'im', file });
    const moved = change(draft, { side: 'right', blocks: reorder(blocks, 1, 1) });
    const { canvas, files } = moved.current;
    expect(files.get('im')).toBe(file);
    expect(canvas.blocks.at(-1)?.id).toBe('im');
    expect(copyText(canvas.blocks)).toBe('One ticket.\n\n☑ Review blockers');
    const body = encodeChat({ canvas, tools: [], focus: '', messages: [{ role: 'user', content: 'Rework it' }] });
    expect(body).not.toMatch(/shot.png|local-only|files/);
    const removed = change(moved, { blocks: [blocks[0]] });
    expect(removed.current.files.size).toBe(0);
    expect(undo(removed).current.files.get('im')).toBe(file);
    expect(undo(moved).current.canvas.side).toBe('left');
  });
  it('groups manual typing, isolates revisions and restores edits on undo', () => {
    const draft = change(null, { blocks });
    const first = change(draft, { title: 'F' }, 'title');
    const final = change(first, { title: 'Final' }, 'title');
    const generated = change(final, { title: 'Revised' });
    expect(undo(generated).current.canvas.title).toBe('Final');
    expect(undo(final).current.canvas).toEqual(draft.current.canvas);
    expect(change(null, {}).current.files.size).toBe(0);
    expect(reorder(blocks, 0, -1)).toEqual(blocks);
  });
  it('bounds the full UTF-8 request by dropping old pairs and keeping the latest draft', () => {
    const canvas = change(null, { blocks }).current.canvas;
    const messages = ['user','assistant','user'].map(role => ({ role, content: '漢'.repeat(12000) }));
    const json = encodeChat({ canvas, tools: [], focus: '', messages });
    expect(JSON.parse(json).messages).toEqual(messages.slice(-1));
    expect(JSON.parse(json).canvas).toEqual(canvas);
    expect(messages.length).toBe(3);
    expect(() => encodeChat({ canvas, tools: [], focus: '漢'.repeat(12000), messages })).toThrow(/Shorten/);
  });
  it('never applies an interrupted preview and reports late provider errors', async () => {
    const preview = vi.fn();
    const send = (tail: string) => readAnswer(new Response('{"draft":"Part"}\n' + tail,
      { headers: { 'content-type': 'application/x-ndjson' } }), preview);
    await expect(send('')).rejects.toThrow(/interrupted/);
    await expect(send('{"error":"Rejected"}\n')).rejects.toThrow('Rejected');
    await expect(send('{"result":{"type":"message","text":"OK"}}\n')).resolves.toMatchObject({ text:'OK' });
    expect(preview).toHaveBeenCalledWith('Part');
  });
});
