import { useEffect, useRef, useState } from 'react';
import { ArrowUUpLeftIcon, CheckIcon, CopyIcon, EyeIcon, FileTextIcon, NotePencilIcon, SlidersHorizontalIcon, XIcon, ArticleIcon } from '@phosphor-icons/react';
import { ProductMark } from '../ProductMark';
import { Blocks } from './Blocks';
import { Tabs } from './Tabs';
import type { Studio } from './useStudio';
import { blank } from './canvas';

export type StudioProps = { studio: Studio; busy: boolean };
function Layout({ studio }: { studio: Studio }) {
  const c = studio.canvas!;
  const { patch } = studio;
  const fields = {
    format: ['Format', ['document','linkedin','post']],
    side: ['Dock', ['left','right']],
    width: ['Width', ['compact','regular','wide']],
    corner: ['Meters', ['top-right','bottom-right','top-left','bottom-left']],
  } as const;
  return <div className="canvas-layout">
    {(Object.keys(fields) as (keyof typeof fields)[]).map(key => <label key={key}>{fields[key][0]}
      <select value={c[key]} onChange={e => patch({ [key]: e.target.value })}>
        {fields[key][1].map(option => <option key={option} value={option}>{option === 'linkedin' ? 'LinkedIn' : option.replace('-', ' ')}</option>)}
      </select></label>)}
    {(['pangram','length'] as const).map(m => studio[m] && <label key={m}>
      <input type="checkbox" checked={studio.meters.includes(m)} onChange={() => studio.toggle(m)}/>{studio[m]?.name}</label>)}
  </div>;
}

export function Editor({ studio, busy }: StudioProps) {
  const { canvas, partial, text, patch, preview, setPreview } = studio;
  const c = canvas ?? blank;
  const [settings, configure] = useState(false);
  const [copied, setCopied] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = scroll.current;
    if (view) view.scrollTop = partial !== null ? view.scrollHeight : 0;
  }, [partial, studio.id]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(''), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return <section className="sheet" aria-label="Writing canvas" data-width={c.width} data-side={c.side}>
    <Tabs studio={studio} busy={busy}/>
    <div className="sheet-top">
      <button className="icon" title="Undo canvas edit" aria-label="Undo canvas edit" disabled={busy || !studio.canUndo}
        onClick={studio.undo}><ArrowUUpLeftIcon/></button>
      <input aria-label="Draft title" maxLength={80} value={partial !== null ? 'Writing…' : c.title} placeholder="Untitled draft"
        disabled={busy || preview} onChange={e => patch({ title: e.target.value },'title')}/>
      <button className="icon" aria-label="Canvas layout" title="Canvas layout" aria-pressed={settings}
        disabled={busy} onClick={() => configure(!settings)}><SlidersHorizontalIcon/></button>
      <button className="icon" aria-label="Hide canvas" title="Hide canvas" disabled={busy} onClick={() => patch({ open: false })}><XIcon/></button>
    </div>
    {settings && canvas && !busy && <Layout studio={studio}/>}
    <div ref={scroll} className="sheet-scroll">
      <div className="sheet-kicker">
        {c.format === 'linkedin' ? <ProductMark product="linkedin"/> : c.format === 'post' ? <ArticleIcon/> : <FileTextIcon/>}
        {{ linkedin: 'LinkedIn post', document: 'Document', post: 'Social post' }[c.format]}
        <span className="grow"/>{partial !== null ? 'Streaming' : preview ? 'Preview' : 'Draft'}
      </div>
      {partial !== null ? <div className="stream-copy">{partial}</div> : <Blocks studio={studio} locked={busy}/>}
    </div>
    <div className="sheet-bottom">
      <button className="small" disabled={busy} onClick={() => { setPreview(!preview); configure(false); }}>
        {preview ? <><NotePencilIcon/>Edit draft</> : <><EyeIcon/>Preview</>}</button>
      <span className="grow"/>
      <button className="primary" disabled={!text || busy} onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopied('Copied'); }
        catch { setCopied('Copy failed'); }
      }}>{copied === 'Copied' ? <CheckIcon/> : <CopyIcon/>}{copied || 'Copy text'}</button>
    </div>
  </section>;
}
