import { useState } from 'react';
import { ArrowUpIcon, ArrowDownIcon, TrashIcon, DotsSixVerticalIcon, ImageIcon, TextTIcon, TextHIcon, QuotesIcon, CheckSquareIcon } from '@phosphor-icons/react';
import type { Studio } from './useStudio';
import { Picture } from './Picture';
import { reorder, type Block } from './canvas';

const types = {
  text: ['Paragraph', TextTIcon], heading: ['Heading', TextHIcon], image: ['Image', ImageIcon],
  quote: ['Quote', QuotesIcon], check: ['Checklist item', CheckSquareIcon],
} as const;

export function Blocks({ studio, locked }: { studio: Studio; locked: boolean }) {
  const { preview, canvas, patch, files, upload } = studio;
  const [selected, select] = useState('');
  if (!canvas) return null;
  const { blocks } = canvas;
  const left = 12000 - blocks.reduce((n, b) => n + b.value.length, 0);
  function add(kind: Block['kind']) {
    const id = crypto.randomUUID();
    patch({ blocks: [...blocks, { id, kind, value: '' }] });
    requestAnimationFrame(() => {
      const row = document.getElementById('block-' + id);
      row?.scrollIntoView({ block: 'nearest' });
      row?.querySelector('textarea')?.focus();
    });
  }
  return <>
    {blocks.map((b, i) => {
      const name = types[b.kind][0] + ' ' + (i + 1);
      const editing = selected === b.id && !preview && !locked;
      const limit = left + b.value.length;
      const edit = (data: Partial<Block>) => patch({
        blocks: blocks.map(item => item === b ? { ...item, ...data } : item),
      }, data.value !== undefined ? 'value:' + b.id : undefined);
      return <div key={b.id} id={'block-' + b.id} data-kind={b.kind} className="draft-block"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) select(''); }}>
        {!preview && <button className="block-grip" aria-label={'Edit block ' + (i+1)} title="Move or delete block" disabled={locked}
          aria-expanded={editing} onClick={() => select(editing ? '' : b.id)}><DotsSixVerticalIcon weight="bold"/></button>}
        {editing && <div className="block-controls">
          <button className="icon" title="Move up" aria-label="Move up" disabled={!i}
            onClick={() => patch({ blocks: reorder(blocks,i,-1) })}><ArrowUpIcon/></button>
          <button className="icon" title="Move down" aria-label="Move down" disabled={i === blocks.length - 1}
            onClick={() => patch({ blocks: reorder(blocks,i,1) })}><ArrowDownIcon/></button>
          <button className="icon" title="Delete block" aria-label="Delete block" disabled={blocks.length === 1}
            onClick={() => patch({ blocks: blocks.filter(item => item !== b) })}><TrashIcon/></button>
        </div>}
        {b.kind === 'check' && <input type="checkbox" aria-label={'Complete ' + name} checked={!!b.checked}
          disabled={preview || locked} onChange={e => edit({ checked: e.target.checked })}/>}
        {b.kind === 'image' ? <Picture brief={b.value} file={files?.get(b.id)} locked={locked} preview={preview}
          onBrief={value => edit({ value: value.slice(0, limit).replace(/[\r\n]+/g,' ') })}
          onFile={file => upload(b.id, file)}/> :
          preview ? <p>{b.value}</p> : <textarea rows={1} className="block-text" readOnly={locked} aria-label={name}
            placeholder={types[b.kind][0]} maxLength={limit} value={b.value} onChange={e => edit({ value: e.target.value })}/>}
      </div>;
    })}
    {!preview && <div className="insert-block" aria-label="Add a block">
      {(Object.keys(types) as Block['kind'][]).map(kind => {
        const [name, Icon] = types[kind];
        return <button key={kind} className="icon" title={'Add ' + name} aria-label={'Insert ' + name}
          disabled={locked || blocks.length >= 24 || !left} onClick={() => add(kind)}><Icon/></button>;
      })}
      <span>{!left ? 'Text limit reached' : blocks.length >= 24 ? '24 blocks' : 'Add block'}</span>
    </div>}
  </>;
}
