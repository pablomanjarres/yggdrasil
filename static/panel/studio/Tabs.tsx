import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CopySimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import type { Studio } from './useStudio';

// Drafts in this chat. Each tab keeps its own text, layout, photos, undo and Pangram reading.
export function Tabs({ studio, busy }: { studio: Studio; busy: boolean }) {
  const { docs, id } = studio;
  const list = useRef<HTMLDivElement>(null);
  const index = docs.items.findIndex(item => item.id === id);
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [id]);
  if (!docs.items.length) return null;
  function move(e: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1, Home: -index, End: docs.items.length - 1 - index }[e.key];
    const next = step !== undefined && docs.items[index + step];
    if (!next || busy) return;
    e.preventDefault();
    studio.select(next.id);
    requestAnimationFrame(() => document.getElementById('draft-tab-' + next.id)?.focus());
  }
  const limit = studio.full ? 'Up to 12 drafts' : '';
  return <div className="draft-tabs">
    <div ref={list} className="draft-tab-list" role="tablist" aria-label="Drafts" onKeyDown={move}>
      {docs.items.map((item, i) => {
        const selected = item.id === id;
        return <button key={item.id} id={'draft-tab-' + item.id} role="tab" aria-selected={selected}
          tabIndex={selected ? 0 : -1} title={item.title} disabled={busy && !selected}
          onClick={() => selected || studio.select(item.id)}><b>{i + 1}</b><span>{item.title}</span></button>;
      })}
    </div>
    <span className="draft-count" aria-live="polite">{index + 1}/{docs.items.length}</span>
    <button className="icon" title={limit || 'New draft'} aria-label="New draft" disabled={busy || studio.full}
      onClick={() => studio.add()}><PlusIcon/></button>
    <button className="icon" title={limit || 'Duplicate draft'} aria-label="Duplicate draft" disabled={busy || studio.full}
      onClick={() => studio.add(true)}><CopySimpleIcon/></button>
    <button className="icon" title="Delete draft" aria-label="Delete draft" disabled={busy}
      onClick={() => { if (window.confirm('Delete this draft and its images from this chat?')) studio.remove(); }}><TrashIcon/></button>
  </div>;
}
