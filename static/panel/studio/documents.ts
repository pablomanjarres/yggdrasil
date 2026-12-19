import { blank, change, copyText, undo, type Canvas, type History } from './canvas';

// Each draft owns its history, local photos, layout and scan trigger. Only ids and titles reach the model.
export const MAX_DOCS = 12;
export type Doc = { id: string; history: History; generated?: string };
export type Shelf = { active: string; docs: Doc[] };
export type Summary = { active: string; items: { id: string; title: string }[] };
export const empty: Shelf = { active: '', docs: [] };
export const FULL = 'This chat holds ' + MAX_DOCS + ' drafts. Revise one of them instead.';

const title = (canvas: Canvas) => canvas.title.replace(/\s+/g, ' ').trim().slice(0, 80) || blank.title;

export function summary(shelf: Shelf): Summary {
  return { active: shelf.active, items: shelf.docs.map(d => ({ id: d.id, title: title(d.history.current.canvas) })) };
}

export function current(shelf: Shelf) {
  return shelf.docs.find(d => d.id === shelf.active);
}

function put(shelf: Shelf, doc: Doc): Shelf {
  const exists = shelf.docs.some(d => d.id === doc.id);
  if (!exists && shelf.docs.length >= MAX_DOCS) throw Error(FULL);
  return { active: doc.id, docs: exists ? shelf.docs.map(d => d.id === doc.id ? doc : d) : [...shelf.docs, doc] };
}

// Manual edits go to the active draft. Without one, the first draft starts with the given id.
export function edit(shelf: Shelf, id: string, step: (history: History | null) => History): Shelf {
  const doc = current(shelf);
  return put(shelf, { id: doc?.id ?? id, generated: doc?.generated, history: step(doc?.history ?? null) });
}

// A reply revises the draft that was sent with the request, creating it under that id when there was none.
export function revise(shelf: Shelf, id: string, patch: Partial<Canvas>, goal?: number): Shelf {
  const doc = shelf.docs.find(d => d.id === id);
  const before = doc?.history ?? null;
  const next = change(before, { open: true, ...patch });
  next.current.goal = goal ?? before?.current.goal;
  const text = copyText(next.current.canvas.blocks);
  const added = patch.meters?.includes('pangram') && !before?.current.canvas.meters.includes('pangram');
  const fresh = text !== copyText(before?.current.canvas.blocks ?? []) || added;
  return put(shelf, { id, history: next, generated: fresh ? text : doc?.generated });
}

// A new draft keeps the active dock, width, meter corner and meters, but none of its content or undo.
function basis(shelf: Shelf): Partial<Canvas> {
  const c = current(shelf)?.history.current.canvas;
  return c ? { side: c.side, width: c.width, corner: c.corner, meters: c.meters } : {};
}

export function create(shelf: Shelf, id: string, patch: Partial<Canvas>, goal?: number): Shelf {
  const history = change(null, { ...basis(shelf), open: true, ...patch });
  history.current.goal = goal;
  return put(shelf, { id, history, generated: copyText(history.current.canvas.blocks) });
}

export function blankDraft(shelf: Shelf, id: string): Shelf {
  return put(shelf, { id, history: change(null, { ...basis(shelf), blocks: [{ id: 'start', kind: 'text', value: '' }] }) });
}

export function duplicate(shelf: Shelf, id: string): Shelf {
  const doc = current(shelf);
  if (!doc) return shelf;
  const { canvas, files, goal } = doc.history.current;
  const copy = { ...canvas, open: true, title: (title(canvas) + ' copy').slice(0, 80) };
  return put(shelf, { id, history: { current: { canvas: copy, files: new Map(files), goal }, past: [] } });
}

// Switching never adds an undo step; it only reopens the target sheet.
export function select(shelf: Shelf, id: string): Shelf {
  const doc = shelf.docs.find(d => d.id === id);
  if (!doc) return shelf;
  const frame = doc.history.current;
  const history = frame.canvas.open ? doc.history : { ...doc.history, current: { ...frame, canvas: { ...frame.canvas, open: true } } };
  return put(shelf, { ...doc, history });
}

export function removeActive(shelf: Shelf): Shelf {
  const at = shelf.docs.findIndex(d => d.id === shelf.active);
  if (at < 0) return shelf;
  const docs = shelf.docs.filter(d => d.id !== shelf.active);
  if (!docs.length) return empty;
  const active = docs[Math.min(at,docs.length - 1)].id;
  return select({ active, docs },active);
}

export function undoActive(shelf: Shelf): Shelf {
  const doc = current(shelf);
  return doc ? put(shelf, { ...doc, history: undo(doc.history) }) : shelf;
}
