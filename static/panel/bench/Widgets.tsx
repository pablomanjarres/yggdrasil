import { useEffect, useRef, useState } from 'react';
import { ArrowUpIcon, ArrowDownIcon, DotsSixIcon, SquaresFourIcon, CircleNotchIcon, MinusIcon, PlayIcon, PlusIcon, SlidersHorizontalIcon, GearSixIcon, ToolboxIcon, XIcon } from '@phosphor-icons/react';
import type { Tool } from '../../../src/core/tools';
import { Badge } from './Appearance';
import { appearance, moveWidget, widgets } from './layout';
import { words, type Result } from './engine';

type Props = {
  tools: Tool[]; input: string; latest: Result[]; busy: boolean; add: () => void; customize: () => void;
  run: (tool: Tool) => void; edit: (tool: Tool) => void; choose: (tool: Tool) => void;
};

function Readout({ tool, input, row }: { tool: Tool; input: string; row?: Result }) {
  if (row?.pending) return <CircleNotchIcon className="animate-spin"/>;
  if (row?.error || row?.skipped) return <small>{row.skipped ? 'Skipped' : 'Stopped'}</small>;
  if (tool.kind === 'length') {
    const count = row?.count ?? (tool.unit === 'words' ? words(input) : Array.from(input).length);
    return <small>{count} {tool.unit}</small>;
  }
  if (tool.kind === 'pangram' && row?.scores) return <div className="fractions">
    {tool.show.map(key => <span key={key}><strong>{Number((row.scores![key] * 100).toFixed(1))}%</strong>
      {{human:'Human',assisted:'Assisted',ai:'AI'}[key]}</span>)}</div>;
  return row?.output ? <small>Done</small> : null;
}

type Point = { x: number; y: number };
export function Widgets({ tools, input, latest, busy, run, edit, choose, add, customize }: Props) {
  const shown = widgets(tools);
  const [open, show] = useState(() => window.innerWidth > 970);
  const [point, move] = useState<Point>();
  const drag = useRef<Point | null>(null);
  const box = useRef<HTMLDivElement>(null);
  function bounded(x: number, y: number, b: HTMLDivElement) {
    return { x: Math.max(6, Math.min(x, window.innerWidth - b.offsetWidth - 6)),
      y: Math.max(6, Math.min(y, window.innerHeight - b.offsetHeight - 6)) };
  }
  function position(x: number, y: number) {
    if (box.current) move(bounded(x, y, box.current));
  }
  useEffect(() => {
    const resize = () => { move(undefined); show(window.innerWidth > 970); };
    window.addEventListener('resize',resize);
    return () => window.removeEventListener('resize',resize);
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const b = box.current;
      if (b?.offsetWidth) move(last => last && bounded(last.x, last.y, b));
    });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, [open]);
  if (!open) return <button className="float-toggle" aria-label="Show tools" onClick={() => show(true)}>
    <ToolboxIcon weight="duotone"/>Tools</button>;
  return <div ref={box} className="floating" role="region" aria-label="Floating tools"
    style={point ? { left: point.x, top: point.y, right: 'auto' } : undefined}>
    <div className="float-bar">
      <button className="handle" aria-label="Move tools" title="Drag to move · double-click to reset"
        onPointerDown={e => {
          const rect = box.current!.getBoundingClientRect();
          drag.current = { x:e.clientX-rect.left, y:e.clientY-rect.top };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => { const p = drag.current; if (p) position(e.clientX-p.x,e.clientY-p.y); }}
        onPointerUp={e => { const p = drag.current; if (p) position(e.clientX-p.x,e.clientY-p.y); }}
        onLostPointerCapture={() => { drag.current = null; }}
        onDoubleClick={() => move(undefined)} onKeyDown={e => {
          if (e.key === 'Enter') move(undefined);
          if (!e.key.startsWith('Arrow')) return;
          e.preventDefault();
          const rect = box.current!.getBoundingClientRect();
          position(rect.left + (e.key === 'ArrowLeft' ? -24 : e.key === 'ArrowRight' ? 24 : 0),
            rect.top + (e.key === 'ArrowUp' ? -24 : e.key === 'ArrowDown' ? 24 : 0));
        }}><DotsSixIcon/>Tools</button>
      <button className="icon" title="Add plugin" aria-label="Add plugin" onClick={add}><PlusIcon/></button>
      <button className="icon" title="Customize" aria-label="Customize" onClick={customize}><SlidersHorizontalIcon/></button>
      <button className="icon" title="Hide tools" aria-label="Hide tools" onClick={() => { move(undefined); show(false); }}><MinusIcon/></button>
    </div>
    {shown.map(t => {
      const row = latest.find(r=>r.tool.id===t.id);
      const wide = appearance(t).widget === 'wide';
      const detail = wide && (row?.output || (t.kind === 'skill' ? t.instruction : t.kind === 'reply' ?
        t.language + ' · ' + t.tone + ' · ' + t.words + ' words' : t.kind === 'length' ? 'Limit · ' + t.limit :
        'Human target · ' + t.target + '%'));
      return <div className={'widget-row' + (wide ? ' detailed' : '')} key={t.id}>
        <div className="face">
          <button className="widget-name" aria-label={'Select ' + t.name} onClick={() => {
            choose(t); if (window.innerWidth <= 970) show(false);
          }} disabled={busy}><Badge t={t}/><strong>{t.name}</strong></button>
          {(!row?.scores || t.kind !== 'pangram') && <Readout tool={t} input={input} row={row}/>}
          <button className="icon" title="Edit plugin" aria-label={'Edit ' + t.name + ' widget'} onClick={() => edit(t)} disabled={busy}><GearSixIcon/></button>
          <button className="icon" title="Run on draft or last reply" aria-label={'Run ' + t.name + ' widget'}
            disabled={busy} onClick={() => { run(t); if (window.innerWidth <= 970) show(false); }}><PlayIcon weight="fill"/></button>
        </div>
        {row?.scores && <Readout tool={t} input={input} row={row}/>}
        {detail && <p className="widget-detail">{detail}</p>}
      </div>;
    })}
    {!shown.length && <button className="small" onClick={customize}>Choose widgets</button>}
  </div>;
}

export function Layout({ tools, update, edit }: {
  tools: Tool[]; update: (tools: Tool[]) => void; edit: (t: Tool) => void;
}) {
  const list = widgets(tools);
  return <>
    <p>Arrange widgets independently of run order. Open a plugin to change its icon, color, size and sidebar shortcut.</p>
    <div className="tiles miniature">{list.map((t,i) =>
      <div className={'tile ' + appearance(t).widget} key={t.id}>
        <button className="widget-name" onClick={() => edit(t)}><Badge t={t}/><strong>{t.name}</strong></button>
        <div className="face">
          <button className="icon" aria-label={'Move ' + t.name + ' up'} disabled={!i} onClick={() => update(moveWidget(tools,t.id,-1))}><ArrowUpIcon weight="bold"/></button>
          <button className="icon" aria-label={'Move ' + t.name + ' down'} disabled={i === list.length - 1} onClick={() => update(moveWidget(tools,t.id,1))}><ArrowDownIcon/></button>
          <button className="icon" aria-label={'Hide ' + t.name + ' widget'}
            onClick={() => update(tools.map(p => p === t ? { ...p, ui: { ...appearance(p), widget: 'none' } } : p))}><XIcon/></button>
        </div>
      </div>)}</div>
    {tools.filter(t => !list.includes(t)).map(t => <button key={t.id} className="option" onClick={() => edit(t)}>
      <Badge t={t}/>{t.name}<small>{t.enabled ? 'Hidden' : 'Disabled'}</small><SquaresFourIcon/></button>)}
  </>;
}
