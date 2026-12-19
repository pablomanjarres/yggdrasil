import { describe, expect, it } from 'vitest';
import { change, type Block } from './canvas';
import { encodeChat } from './chat';
import * as shelves from './documents';

const post = (value: string): Block[] => [{ id: 'lead', kind: 'text', value }];
const first = () => shelves.revise(shelves.empty, 'a', { title: 'Launch post', blocks: post('First post.'), side: 'right' });

describe('draft tabs', () => {
  it('removes only the selected draft and returns to an adjacent post', () => {
    const two = shelves.create(first(), 'b', { title: 'Second', blocks: post('More') });
    const one = shelves.removeActive(two);
    expect(one.active).toBe('a');
    expect(shelves.current(one)?.history.current.canvas.title).toBe('Launch post');
    expect(shelves.removeActive(one)).toEqual(shelves.empty);
  });
  it('creates a new independent draft and keeps the existing one unchanged', () => {
    const one = first();
    const two = shelves.create(one, 'b', { title: 'Second', blocks: post('Another post.') }, 120);
    expect(two.active).toBe('b');
    expect(two.docs[0]).toBe(one.docs[0]);
    expect(two.docs[1].history.current.canvas).toMatchObject({ title: 'Second', side: 'right', open: true });
    expect(two.docs[1].history.past).toEqual([]);
    expect(two.docs[1].history.current.goal).toBe(120);
    expect(two.docs[1].generated).toBe('Another post.');
  });
  it('revises the requested draft by default, even after another tab became active', () => {
    const two = shelves.create(first(), 'b', { blocks: post('Second.') });
    const revised = shelves.revise(two, 'a', { blocks: post('First, revised.') });
    expect(revised.active).toBe('a');
    expect(revised.docs.map(d => d.history.current.canvas.blocks[0].value)).toEqual(['First, revised.', 'Second.']);
    expect(revised.docs[0].generated).toBe('First, revised.');
  });
  it('switches without an undo step and keeps photos, layout and undo per draft', () => {
    const file = new File(['local'], 'shot.png');
    const photo = shelves.edit(first(), 'x', h => change(h, { blocks: [...post('First post.'), { id: 'im', kind: 'image', value: 'Chart' }] }));
    const uploaded = shelves.edit(photo, 'x', h => change(h, {}, undefined, { id: 'im', file }));
    const hidden = shelves.edit(uploaded, 'x', h => change(h, { open: false }));
    const two = shelves.blankDraft(hidden, 'b');
    expect(shelves.current(two)?.history.current.files.size).toBe(0);
    const back = shelves.select(two, 'a');
    const doc = shelves.current(back)!;
    expect(doc.history.current.canvas.open).toBe(true);
    expect(doc.history.past.length).toBe(hidden.docs[0].history.past.length);
    expect(doc.history.current.files.get('im')).toBe(file);
    expect(shelves.select(two, 'missing')).toBe(two);
    const undone = shelves.undoActive(back);
    expect(shelves.current(undone)?.history.current.canvas.open).toBe(true);
    expect(undone.docs[1]).toBe(two.docs[1]);
  });
  it('duplicates the current draft with its own history', () => {
    const copy = shelves.duplicate(first(), 'b');
    expect(copy.docs.map(d => d.history.current.canvas.title)).toEqual(['Launch post', 'Launch post copy']);
    expect(copy.docs[1].history.past).toEqual([]);
    expect(shelves.duplicate(shelves.empty, 'b')).toBe(shelves.empty);
  });
  it('caps a chat at twelve drafts and never deletes one', () => {
    let shelf = first();
    for (let i = 1; i < shelves.MAX_DOCS; i++) shelf = shelves.blankDraft(shelf, 'd' + i);
    expect(shelf.docs.length).toBe(12);
    expect(() => shelves.create(shelf, 'z', {})).toThrow(/12 drafts/);
    expect(() => shelves.duplicate(shelf, 'z')).toThrow(/12 drafts/);
    expect(shelves.revise(shelf, 'a', { title: 'Still here' }).docs.length).toBe(12);
  });
  it('sends only ids and bounded titles, and keeps the legacy request shape without documents', () => {
    const long = shelves.revise(shelves.empty, 'a', { title: 'T'.repeat(200), blocks: post('Private text.') });
    const documents = shelves.summary(long);
    expect(documents).toEqual({ active: 'a', items: [{ id: 'a', title: 'T'.repeat(80) }] });
    expect(shelves.summary(shelves.empty)).toEqual({ active: '', items: [] });
    expect(shelves.summary(shelves.revise(shelves.empty, 'a', { title: ' Two\nlines ' })).items[0].title).toBe('Two lines');
    const input = { canvas: null, tools: [], focus: '', messages: [{ role: 'user', content: 'Hi' }] };
    expect(JSON.parse(encodeChat({ ...input, documents })).documents).toEqual(documents);
    expect(Object.keys(JSON.parse(encodeChat(input)))).not.toContain('documents');
  });
});
