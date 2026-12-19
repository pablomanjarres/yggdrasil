import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, X } from 'lucide-react';
import { hosted, openSource } from './host';
import { Notice } from './Shell';
import { Import, Settings, Share } from './Library';
import { Preview, ToolEditor } from './ToolEditor';
import { tickets } from './sample';
import { directions } from './rules';
import type { Desk } from './useDesk';

function IssuePicker({ d }: { d: Desk }) {
  const [key, set] = useState(d.key);
  return hosted ? <form onSubmit={e => { e.preventDefault(); void d.refresh(key.trim().toUpperCase(), ''); }}>
    <label>Jira issue key<input autoFocus required value={key} placeholder="PAY-42" onChange={e => set(e.target.value)}/></label>
    <footer><button className="primary">Load issue</button></footer>
  </form> : <>{tickets.map(t => <button key={t.key} className="option" onClick={() => d.refresh(t.key)}>
    <strong>{t.key}</strong>{t.summary}{t.key === d.key && <Check/>}
  </button>)}</>;
}

function Detail({ d }: { d: Desk }) {
  const fact = d.detail!;
  return <>
    <p>{d.key} · {directions[fact.direction]} · {fact.key}</p>
    <h3>{fact.summary ?? 'Details unavailable'}</h3>
    <p>Status · {fact.status || 'Unknown'}</p>
    <p>Assignee · {fact.assignee === null ? 'Unassigned' : fact.assignee || 'Unknown'}</p>
    <footer><button className="primary" onClick={() => hosted ? openSource(fact.key) : d.refresh(fact.key)}>
      {hosted ? 'Open in Jira' : 'View issue'}<ArrowUpRight/>
    </button></footer>
  </>;
}

function Guide({ d }: { d: Desk }) {
  return <>
    <p>{hosted ? 'Open Rovo to draft a tool. Refresh here to review it.' :
      'This local workspace uses sample issues and fixed shortcuts. Rovo is available only in Jira.'}</p>
    <h3>Try a shortcut</h3>
    {['Show open blockers', 'Show unassigned handoffs', 'List all links'].map(q =>
      <button className="option" key={q} onClick={() => {
        d.setPanel(null);
        d.setPage('home');
        d.setQuery(q);
        requestAnimationFrame(() => document.getElementById('request')?.focus());
      }}>{q}<ArrowUpRight/></button>)}
    <p>Type “Run” followed by a saved tool’s name to use it on the current issue.</p>
    <footer><button className="primary" onClick={() => d.edit()}>Make a tool</button></footer>
  </>;
}

function Profiles({ d }: { d: Desk }) {
  return <>
    <p>Sample issues are shared. Each profile stores its own tools and revisions in this browser.</p>
    {[['alex', 'Alex Morgan'], ['sam', 'Sam Rivera']].map(([id, name]) =>
      <button className="option" key={id} onClick={() => d.switchProfile(id)}>{name}{d.profile === id && <Check/>}</button>)}
  </>;
}

export function Panels({ d }: { d: Desk }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  if (!d.panel) return null;
  const labels = { edit: d.editing ? 'Edit tool' : 'Make a tool', settings: 'Settings', preview: 'Preview',
    share: 'Share a copy', import: 'Import plugin', help: 'Quick guide', issue: 'Choose issue',
    detail: d.detail?.key, profile: 'Sample profiles' };
  const Body = { edit: ToolEditor, settings: Settings, preview: Preview, share: Share, import: Import,
    help: Guide, issue: IssuePicker, detail: Detail, profile: Profiles }[d.panel];
  const close = () => { if (!d.busy) d.setPanel(null); };
  return <dialog ref={ref} aria-labelledby="dialog-title" className={['preview','detail'].includes(d.panel) ? 'drawer' : ''}
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === ref.current) close(); }}>
    <div className="panel">
      <div className="section-heading"><h2 id="dialog-title">{labels[d.panel]}</h2>
        <button className="icon" aria-label="Close" onClick={close}><X/></button></div>
      <Body d={d}/>
      <Notice d={d}/>
    </div>
  </dialog>;
}
