import { useState } from 'react';
import type { Tool } from '../../../src/core/tools';
import { change, copyText, undo, type Canvas, type History, type Meter } from './canvas';
import { useDetector } from './useDetector';

export type Studio = ReturnType<typeof useStudio>;

export function useStudio(active: Tool[], connected: boolean, show: () => void, visible: boolean) {
  const [history, set] = useState<History | null>(null);
  const [partial, stream] = useState<string | null>(null);
  const [generated, remember] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const canvas = history?.current.canvas ?? null;
  const text = canvas ? copyText(canvas.blocks) : '';
  const pangram = active.find(t => t.kind === 'pangram');
  const length = active.find(t => t.kind === 'length');
  const meters = canvas?.meters.filter(m => m === 'pangram' ? pangram : length) ?? [];
  const open = visible && (partial !== null || !!canvas?.open);
  const scan = useDetector(open && meters.includes('pangram') ? pangram : undefined, connected, text, generated);

  function apply(patch: Partial<Canvas>, goal?: number) {
    const next = change(history, { open: true, ...patch });
    next.current.goal = goal ?? history?.current.goal;
    const update = next.current.canvas;
    if (update.open) show();
    const updatedText = copyText(update.blocks);
    if (text !== updatedText || (patch.meters?.includes('pangram') && !canvas?.meters.includes('pangram'))) {
      remember(updatedText);
    }
    set(next);
    return update;
  }

  function toggle(meter: Meter) {
    const current = canvas?.meters ?? [];
    patch({ meters: current.includes(meter) ? current.filter(m => m !== meter) : [...current, meter] });
  }
  function patch(data: Partial<Canvas>, group?: string) {
    set(last => change(last, data, group));
  }
  function reveal() {
    show();
    if (!canvas) patch({ meters: length ? ['length'] : [] });
    else if (!canvas.open) patch({ open: true });
  }
  return {
    canvas, text, goal: history?.current.goal, meters, pangram, length, scan, open, stream, partial, preview, setPreview,
    reveal, apply, toggle, patch, files: history?.current.files, canUndo: !!history?.past.length,
    upload: (id: string, file?: File) => set(last => change(last, {}, undefined, { id, file })),
    undo: () => set(last => last && undo(last)),
  };
}
