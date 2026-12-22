import { useEffect, useRef, useState } from 'react';
import { ArrowUpRightIcon, CheckIcon, XIcon } from '@phosphor-icons/react';
import { hosted, openSource } from './host';
import { Customize } from './bench/Customize';
import { Notice } from './Shell';
import { Configure, Picker } from './bench/Configure';
import { Import, Settings, Share } from './Library';
import { Preview, ToolEditor } from './ToolEditor';
import { DiscoveryEmpty } from './DiscoveryEmpty';
import { tickets } from './sample';
import { directions } from './rules';
import type { Desk } from './useDesk';

function IssuePicker({ d }: { d: Desk }) {
  const [key, set] = useState(d.key);
  const [sprint, setSprint] = useState(true);
  const [items, setItems] = useState<Awaited<ReturnType<Desk['discover']>> | null>();
  const [attempt, setAttempt] = useState(0);
  const discover = d.discover;
  useEffect(() => {
    if (!hosted || d.locked) return;
    let current = true;
    discover(sprint).then(rows => current && setItems(rows), () => current && setItems(null));
    return () => { current = false; };
  }, [discover, d.locked, sprint, attempt]);
  const choose = (next: boolean) => { if (sprint !== next) { setItems(undefined); setSprint(next); } };
  return hosted ? <>
    {!d.locked && <div className="impact-picker">
      <div className="discovery-modes" role="group" aria-label="Find issues">
        {['Sprint recovery','Dependency impact'].map((name,i) =>
          <button key={name} className="small" aria-pressed={sprint === !i} onClick={() => choose(!i)}>{name}</button>)}
      </div>
      <h3>{sprint ? 'Who needs a backup plan?' : 'Which fix would help the most?'}</h3>
      {items === null || items?.length === 0
        ? <DiscoveryEmpty sprint={sprint} failed={items === null} busy={d.busy} onDependencies={() => choose(false)}
          onRetry={() => { setItems(undefined); setAttempt(n => n + 1); }}/>
        : <p className="hint" role="status">{items === undefined ? 'Looking for blockers in Jira…'
          : sprint ? 'Pick a blocked ticket to find other work in the same sprint.'
          : 'Recent blockers ranked by visible open issues waiting on each one.'}</p>}
      {items?.map(item => <button key={item.key} className="option" disabled={d.busy} onClick={() => d.refresh(item.key, '')}>
        <strong>{item.key}</strong><span>{item.summary}</span><b>{item.count} {sprint ? item.count === 1 ? 'blocker' : 'blockers' : 'waiting'}</b>
      </button>)}
    </div>}
    <form onSubmit={e => { e.preventDefault(); void d.refresh(key.trim().toUpperCase(), ''); }}>
      <label>Jira issue key<input autoFocus required value={key} placeholder="PAY-42" onChange={e => set(e.target.value)}/></label>
      <footer><button className="primary" disabled={d.busy}>Load issue</button></footer>
    </form>
  </> : <>{tickets.map(t => <button key={t.key} className="option" onClick={() => d.refresh(t.key)}>
    <strong>{t.key}</strong>{t.summary}{t.key === d.key && <CheckIcon/>}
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
      {hosted ? 'Open in Jira' : 'View issue'}<ArrowUpRightIcon/>
    </button></footer>
  </>;
}

function Guide({ d }: { d: Desk }) {
  if (d.page === 'bench') return <>
    <h3>Start in chat</h3>
    <p>Ask a question, paste a draft or pick a plugin next to the composer. Enter sends. Shift + Enter starts a new line. A new chat clears this conversation.</p>
    <h3>Keep tools close</h3>
    <p>Drag the Tools panel by its handle. Play runs on the text in the composer or your last reply. Pangram needs at least 50 words. Workflow passes a draft through the enabled steps in order.</p>
    <h3>Change your harness</h3>
    <p>Ask for a skill, icon or widget. Review the proposal and choose Apply to me. Customize changes widget placement. Undo restores your previous setup.</p>
    <footer><button className="primary" onClick={() => d.setPanel('layout')}>Customize</button></footer>
  </>;
  return <>
    <p>{hosted ? 'Ask Rovo to edit your Workspace.jsx or build a tool. Your view updates automatically. Use Undo to restore the last revision.' :
      'This local workspace uses sample issues and fixed shortcuts. Rovo is available only in Jira.'}</p>
    <h3>Try a shortcut</h3>
    {['Show open blockers', 'Show unassigned handoffs', 'List all links'].map(q =>
      <button className="option" key={q} onClick={() => {
        d.setPanel(null);
        d.setPage('home');
        d.setQuery(q);
        requestAnimationFrame(() => document.getElementById('request')?.focus());
      }}>{q}<ArrowUpRightIcon/></button>)}
    <p>Type “Run” followed by a saved tool’s name to use it on the current issue.</p>
    <footer><button className="primary" onClick={() => d.edit()}>Make a tool</button></footer>
  </>;
}

function Profiles({ d }: { d: Desk }) {
  return <>
    <p>Sample issues are shared. Each profile stores its own tools and revisions in this browser.</p>
    {[['alex', 'Alex Morgan'], ['sam', 'Sam Rivera']].map(([id, name]) =>
      <button className="option" key={id} onClick={() => d.switchProfile(id)}>{name}{d.profile === id && <CheckIcon/>}</button>)}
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
    detail: d.detail?.key, profile: 'Local profiles', layout: 'Customize widgets', picker: 'Add a plugin', configure: 'Edit plugin' };
  const Body = { edit: ToolEditor, settings: Settings, preview: Preview, share: Share, import: Import,
    help: Guide, issue: IssuePicker, detail: Detail, profile: Profiles, layout: Customize, picker: Picker, configure: Configure }[d.panel];
  const close = () => { if (!d.busy) d.setPanel(null); };
  return <dialog ref={ref} aria-labelledby="dialog-title" className={['preview','detail'].includes(d.panel) ? 'drawer' : ''}
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === ref.current) close(); }}>
    <div className="panel">
      <div className="section-heading"><h2 id="dialog-title">{labels[d.panel]}</h2>
        <button className="icon" aria-label="Close" onClick={close}><XIcon/></button></div>
      <Body d={d}/>
      <Notice d={d}/>
    </div>
  </dialog>;
}
