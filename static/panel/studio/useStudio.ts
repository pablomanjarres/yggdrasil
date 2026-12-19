import { useState } from 'react';
import type { Tool } from '../../../src/core/tools';
import { blank, change, copyText, type Canvas, type Meter } from './canvas';
import * as shelves from './documents';
import { useDetector } from './useDetector';

export type Studio = ReturnType<typeof useStudio>;
const newId = () => crypto.randomUUID();

export function useStudio(active: Tool[], connected: boolean, show: () => void, visible: boolean) {
  const [shelf, setShelf] = useState<shelves.Shelf>(shelves.empty);
  const [partial, stream] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const doc = shelves.current(shelf);
  const history = doc?.history ?? null;
  const canvas = history?.current.canvas ?? null;
  const text = canvas ? copyText(canvas.blocks) : '';
  const pangram = active.find(t => t.kind === 'pangram');
  const length = active.find(t => t.kind === 'length');
  const meters = canvas?.meters.filter(m => m === 'pangram' ? pangram : length) ?? [];
  const open = visible && (partial !== null || !!canvas?.open);
  const docs = shelves.summary(shelf);
  const scan = useDetector(open && meters.includes('pangram') ? pangram : undefined, connected, text, doc?.generated ?? null, shelf.active);

  // Updates run on the latest shelf, so a reply never overwrites edits made while it was pending.
  function update(step: (s: shelves.Shelf) => shelves.Shelf) {
    setShelf(last => { try { return step(last); } catch { return last; } });
  }
  // Revises the active draft, or starts the first one. Returns the expected result for labels and links.
  function apply(patch: Partial<Canvas>, goal?: number) {
    const id = doc?.id ?? newId();
    update(s => shelves.revise(s, id, patch, goal));
    const result = { ...(canvas ?? blank), open: true, ...patch, id };
    if (result.open) show();
    return result;
  }
  // Starts an independent draft in a new tab and keeps every existing draft.
  function create(patch: Partial<Canvas>, goal?: number) {
    if (!canvas) return apply(patch, goal);
    if (docs.items.length >= shelves.MAX_DOCS) throw Error(shelves.FULL);
    const id = newId();
    update(s => shelves.create(s, id, patch, goal));
    setPreview(false);
    show();
    return { ...blank, ...patch, open: true, id };
  }
  function select(id: string) {
    if (!docs.items.some(item => item.id === id)) return false;
    update(s => shelves.select(s, id));
    setPreview(false);
    show();
    return true;
  }
  function add(copy?: boolean) {
    const id = newId();
    update(s => copy ? shelves.duplicate(s, id) : shelves.blankDraft(s, id));
    setPreview(false);
  }
  function patch(data: Partial<Canvas>, group?: string) {
    const id = newId();
    update(s => shelves.edit(s, id, h => change(h, data, group)));
  }
  function toggle(meter: Meter) {
    const current = canvas?.meters ?? [];
    patch({ meters: current.includes(meter) ? current.filter(m => m !== meter) : [...current, meter] });
  }
  function reveal() {
    show();
    if (!canvas) patch({ meters: length ? ['length'] : [] });
    else if (!canvas.open) patch({ open: true });
  }
  return {
    canvas, text, goal: history?.current.goal, meters, pangram, length, scan, open, stream, partial, preview, setPreview,
    reveal, apply, create, select, add, toggle, patch, docs, id: shelf.active, full: docs.items.length >= shelves.MAX_DOCS,
    files: history?.current.files, canUndo: !!history?.past.length,
    upload: (id: string, file?: File) => update(s => shelves.edit(s, newId(), h => change(h, {}, undefined, { id, file }))),
    remove: () => { update(shelves.removeActive); setPreview(false); },
    undo: () => update(shelves.undoActive),
  };
}
