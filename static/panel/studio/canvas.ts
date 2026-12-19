export type Block = {
  id: string;
  kind: 'text' | 'image' | 'heading' | 'quote' | 'check';
  value: string;
  checked?: boolean;
};
export type Meter = 'pangram' | 'length';
export type Canvas = {
  title: string;
  format: 'linkedin' | 'post' | 'document';
  side: 'left' | 'right';
  width: 'compact' | 'regular' | 'wide';
  corner: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
  meters: Meter[];
  blocks: Block[];
  open: boolean;
};

export const blank: Canvas = {
  title: 'Untitled draft', format: 'document', side: 'left', width: 'regular', corner: 'top-right',
  meters: [], blocks: [{ id: 'start', kind: 'text', value: '' }], open: true,
};

// Files stay outside the model's document, even during revisions and undo.
export type Frame = { goal?: number; canvas: Canvas; files: Map<string, File> };
export type History = { current: Frame; past: Frame[]; group?: string };

export function change(history: History | null, patch: Partial<Canvas>, group?: string, upload?: { id: string; file?: File }): History {
  const canvas = { ...(history?.current.canvas ?? blank), ...patch };
  const files = new Map(history?.current.files);
  for (const id of files.keys()) {
    if (!canvas.blocks.some(b => b.kind === 'image' && b.id === id)) files.delete(id);
  }
  if (upload) {
    if (upload.file) files.set(upload.id, upload.file);
    else files.delete(upload.id);
  }
  const past = !history ? [] : group && history.group === group ? history.past :
    [...history.past.slice(-11), history.current];
  return { current: { canvas, files, goal: history?.current.goal }, past, group };
}

export function undo(history: History): History {
  const current = history.past.at(-1);
  return current ? { current, past: history.past.slice(0, -1) } : history;
}

export function copyText(blocks: Block[]) {
  return blocks.filter(b => b.kind !== 'image' && b.value.trim())
    .map(b => b.kind === 'check' ? (b.checked ? '☑ ' : '☐ ') + b.value : b.value)
    .join('\n\n');
}

export function reorder(blocks: Block[], index: number, delta: number) {
  const result = blocks.slice();
  const target = index + delta;
  if (blocks[index] && blocks[target]) result.splice(target, 0, ...result.splice(index, 1));
  return result;
}
