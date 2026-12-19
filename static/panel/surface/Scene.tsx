import { Live } from '../live/Live';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowClockwiseIcon, ArrowUUpLeftIcon, CodeIcon, DotsSixIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react';
import { compileSource, defaultSource, visible, type Component } from '../../../src/surface';
import { hosted } from '../host';
import { Composer } from '../Composer';
import { Results } from '../Results';
import { Content, counters } from './Content';
import type { Desk } from '../useDesk';

type Props = { d: Desk };
function Float({ d, node }: Props & { node: Component }) {
  const box = useRef<HTMLDivElement>(null);
  const [closed, toggle] = useState(false);
  const [pos, move] = useState<{ left: number; top: number }>();
  const origin = useRef({ x:0, y:0 });
  useEffect(() => {
    const reset = () => move(undefined);
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);
  return <div className="live-dock" data-corner={node.props.corner || 'top-right'}>
    <div ref={box} className="live-float" style={pos && { position:'fixed', ...pos }}>
      <div className="face">
        <button className="handle" title="Drag tools or double-click to reset" onDoubleClick={() => move(undefined)}
          onPointerDown={e => {
            const bounds = box.current!.getBoundingClientRect();
            origin.current = { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
            e.currentTarget.setPointerCapture(e.pointerId);
          }} onPointerMove={e => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const el = box.current!;
            move({ left: Math.max(4,Math.min(innerWidth-el.offsetWidth-4,e.clientX-origin.current.x)),
              top: Math.max(4,Math.min(innerHeight-el.offsetHeight-4,e.clientY-origin.current.y)) });
          }}><DotsSixIcon/>Tools</button>
        <button className="icon" aria-label={closed ? 'Expand tools' : 'Collapse tools'} onClick={() => {
          toggle(!closed); move(undefined);
        }}>{closed ? <PlusIcon/> : <MinusIcon/>}</button>
      </div>
      <div hidden={closed}><Content node={node} d={d}/></div>
    </div>
  </div>;
}

function View({ d, root }: Props & { root: Component }) {
  const [tab, choose] = useState(0);
  const counts = counters(d);
  const children = root.children.filter(child => visible(child,counts));
  const tabs = children.filter(n => n.tag === 'Canvas');
  const dock = children.find(n => n.tag === 'Float');
  const main = children.filter(n => !['Canvas','Float','Prompt'].includes(n.tag));
  const prompts = children.filter(n => n.tag === 'Prompt');
  const { side, width, title, accent } = root.props;
  const review = !tabs.length && !dock && (!d.workspace.source || title === 'Release review' || title === 'What can I help you ship?');
  return <div className={review ? 'workspace-stage review-desk' : 'workspace-stage'} data-color={accent || d.workspace.accent}>
    <div className="live-surface" data-width={width}>
      <Live name="Jira" parts={{
      Canvas: <>{tabs.length > 0 && <section className="live-canvas" data-side={side}>
        <div className="live-tabs">{tabs.map((n,i) => <button key={i} className="small"
          aria-pressed={i === Math.min(tab,tabs.length-1)} onClick={() => choose(i)}>{n.props.title || 'View ' + (i+1)}</button>)}</div>
        {tabs.map((node,i) => <div className="live-flow" hidden={i !== Math.min(tab,tabs.length-1)} key={i}><Content node={node} d={d}/></div>)}
      </section>}</>,
      Toolbar: <><div className="surface-strip">
          <button className="small" onClick={() => d.setCode(true)}><CodeIcon/>{review ? 'Workspace' : 'Workspace.jsx'} <span>v{d.revision}</span></button>
          {d.revision > 0 && <button className="small" disabled={d.busy} onClick={d.undo}><ArrowUUpLeftIcon/>Undo</button>}
          <div className="grow"/>
          {!hosted && <button className="small" onClick={() => d.setPage('bench')}>Back to chat</button>}
          <button className="icon" disabled={d.busy} title="Sync workspace" aria-label="Sync workspace"
            onClick={() => d.key ? d.refresh() : d.setPanel('issue')}><ArrowClockwiseIcon/></button>
        </div></>,
      Composer: <><Composer d={d} review={review} title={review ? 'Release review' : title || 'What can I help you ship?'} compact={!!(tabs.length || dock)}/></>,
      Results: <><div className="live-starters"><Content node={{ ...root, children: prompts }} d={d}/></div>
        {d.data?.partial && <p role="status" className="hint">Some Jira links are unavailable. Counts cover visible issues only.</p>}
        {d.active && !main.some(n => n.tag === 'Links') && <Results d={d}/>}
        <Content node={{ ...root, children: main }} d={d}/>
        {!d.data && <button className="primary" onClick={() => d.setPanel('issue')}>Select issue</button>}</>,
      Widgets: <>{dock && <Float d={d} node={dock}/>}</>,
    }}/>
    </div>
  </div>;
}

export function Scene({ d }: Props) {
  const source = d.workspace.source ?? defaultSource;
  const { root } = useMemo(() => compileSource(source), [source]);
  return <View d={d} root={root} key={d.profile + d.key + source}/>;
}
