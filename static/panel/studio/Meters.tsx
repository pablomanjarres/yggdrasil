import { useEffect, useRef, useState } from 'react';
import { ArrowClockwiseIcon, CaretDownIcon, CircleNotchIcon, DotsSixIcon, MinusIcon, XIcon } from '@phosphor-icons/react';
import { words } from '../bench/engine';
import { Badge } from '../bench/Appearance';
import type { StudioProps } from './Editor';
import type { Studio } from './useStudio';

const percent = (n: number) => Number((100*n).toFixed(1)) + '%';

function Detection({ studio }: { studio: Studio }) {
  const { scan, pangram } = studio;
  const scores = scan.scores;
  if (!pangram) return null;
  return <div className="detection" aria-live="polite">
    {scores && <>
      <div className="score-value"><strong>{percent(scores.ai)}</strong> AI</div>
      <div className="score-strip">{(['ai','assisted','human'] as const).map(key =>
        <i key={key} data-score={key} style={{ flexGrow: scores[key] }}/>)}</div>
      {pangram.show.map(key => <div key={key} className="score-row">
        <i data-score={key}/>{{ ai: 'AI', assisted: 'AI-assisted', human: 'Human' }[key]}
        <strong>{percent(scores[key])}</strong></div>)}
    </>}
    <div className="meter-state">
      {scan.pending && <CircleNotchIcon className="animate-spin"/>}
      <span>{scan.status}</span>
      <button className="icon" aria-label="Scan draft" title="Send current draft to Pangram" disabled={!scan.canScan}
        onClick={scan.scan}><ArrowClockwiseIcon/></button>
    </div>
    {scan.automatic && <label className="scan-switch" title="Send edits to Pangram after a pause. Scans may use credits.">
      <input type="checkbox" checked={scan.live} onChange={e => scan.setLive(e.target.checked)}/>Scan my edits · uses credits
    </label>}
  </div>;
}

function Length({ studio }: { studio: Studio }) {
  const text = studio.partial ?? studio.text;
  const count = words(text);
  const length = studio.length!;
  const size = Array.from(text).length;
  const n = length.unit === 'words' ? count : size;
  const limit = length.unit === 'words' && studio.goal ? studio.goal : length.limit;
  return <div className="draft-length">
    <div className="score-row"><b>{n}</b> / {limit} {length.unit}</div>
    <progress max={limit} value={n} aria-label={length.unit}/>
    <span>{length.unit === 'words' ? size + ' characters' : count + ' words'}
      {length.readingTime && ' · ' + Math.ceil(count/220) + ' min read'}</span>
  </div>;
}

type Point = { left: number; top: number };

export function Meters({ studio, busy }: StudioProps) {
  const { meters, scan, partial } = studio;
  const [point, place] = useState<Point>();
  const [small, collapse] = useState(false);
  const [expanded, expand] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const offset = useRef<Point | null>(null);
  useEffect(() => {
    const reset = () => place(undefined);
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(() => place(last => last && bounded(last)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  function bounded({ left, top }: Point) {
    const el = box.current!;
    return { left: Math.max(6,Math.min(left,innerWidth-el.offsetWidth-6)), top: Math.max(6,Math.min(top,innerHeight-el.offsetHeight-6)) };
  }
  const score = meters.includes('pangram') && scan.scores;
  const summary = partial !== null ? 'Writing…' : score ? percent(score.ai) + ' AI' : scan.pending ? 'Scanning…' : 'Meters';
  return <div className="meter-dock" data-corner={studio.canvas?.corner}>
    <button className="meter-toggle small" onClick={() => { collapse(false); expand(!expanded); }} aria-expanded={expanded}>
      {summary}<CaretDownIcon/></button>
    <div ref={box} className="instruments" data-expanded={expanded} style={point && { position:'fixed', ...point }}>
      <div className="instruments-head">
        <button className="handle" title="Drag meters or double-click to reset" aria-label="Move meters"
          onDoubleClick={() => place(undefined)}
          onKeyDown={e => { if (e.key === 'Enter') place(undefined); }}
          onPointerDown={e => {
            const pos = box.current!.getBoundingClientRect();
            offset.current = { left: e.clientX-pos.left, top: e.clientY-pos.top };
            e.currentTarget.setPointerCapture(e.pointerId);
          }} onLostPointerCapture={() => { offset.current = null; }}
          onPointerMove={e => {
            if (offset.current) place(bounded({ left: e.clientX-offset.current.left, top: e.clientY-offset.current.top }));
          }}><DotsSixIcon weight="bold"/>{small ? summary : 'Draft meters'}</button>
        <button className="icon" title="Collapse meters" aria-label={small ? 'Expand meters' : 'Collapse meters'}
          onClick={() => { if (!expanded) collapse(!small); expand(false); }}>{small ? <CaretDownIcon/> : <MinusIcon/>}</button>
      </div>
      {!small && meters.map(m => <div className="instrument" key={m}>
        <div className="face"><Badge t={studio[m]!}/><strong>{studio[m]!.name}</strong>
          <button className="icon" aria-label={'Hide ' + studio[m]!.name} disabled={busy} onClick={() => studio.toggle(m)}><XIcon/></button>
        </div>
        {m === 'length' ? <Length studio={studio}/> : partial !== null ?
          <p className="meter-state">Waiting for the new draft…</p> : <Detection studio={studio}/>}
      </div>)}
    </div>
  </div>;
}
