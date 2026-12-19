import { useContext, useRef, useState } from 'react';
import { CaretDownIcon, CaretUpIcon, DotsSixIcon } from '@phosphor-icons/react';
import { Guest, LiveContext } from './Live';

function issueKey(issue: unknown) {
  return issue && typeof issue === 'object' && 'key' in issue ? String(issue.key) : '';
}

export function Tools({ requested }: { requested?: {path:string} }) {
  const { programs, data } = useContext(LiveContext);
  const [collapsed, collapse] = useState<{path:string} | null | undefined>(() => window.innerWidth >= 1120 ? null : undefined);
  const expanded = collapsed !== requested;
  const [position, move] = useState<{left:number;top:number}>();
  const start = useRef([0,0]);
  const tools = Object.entries(programs).filter(([name]) => name.startsWith('tools/'));
  tools.sort(([a],[b]) => Number(b === requested?.path) - Number(a === requested?.path));
  if (!tools.length) return null;
  return <section className="live-tools" aria-label="Personal tools" data-minimized={expanded ? undefined : ''} style={position}>
    <div className="tool-grip">
      <button title="Drag to move · Double-click to reset" onDoubleClick={() => move(undefined)}
        onPointerDown={e => {
          const rect = e.currentTarget.closest('section')!.getBoundingClientRect();
          start.current = [e.clientX - rect.left,e.clientY - rect.top];
          e.currentTarget.setPointerCapture(e.pointerId);
        }} onPointerMove={e => {
          const el = e.currentTarget;
          if (!el.hasPointerCapture(e.pointerId)) return;
          move({ left: Math.max(5,Math.min(innerWidth - el.closest('section')!.offsetWidth - 5,e.clientX-start.current[0])),
            top: Math.max(5,Math.min(innerHeight - 50,e.clientY-start.current[1])) });
        }}><DotsSixIcon/>My tools</button>
      <button className="icon" aria-label={expanded ? 'Minimize my tools' : 'Show my tools'} onClick={() => collapse(expanded ? requested : null)}>
        {expanded ? <CaretUpIcon/> : <CaretDownIcon/>}
      </button>
    </div>
    <div hidden={!expanded}>{tools.map(([name,fn]) =>
      <article key={name + ':' + issueKey(data.issue)} className="live-tool" data-tool={name.slice(6,-4)}>
        <Guest fn={fn} data={data}/>
      </article>)}</div>
  </section>;
}
