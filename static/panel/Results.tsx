import { useState } from 'react';
import { ArrowClockwiseIcon, ArrowDownLeftIcon, ArrowUpRightIcon, CheckCircleIcon, CircleDashedIcon, CircleHalfIcon,
  CircleIcon, FunnelSimpleIcon, LinkSimpleIcon, PencilSimpleLineIcon, UserIcon, XIcon } from '@phosphor-icons/react';
import { evaluate, type Fact, type Plugin, type Row } from '../../src/core';
import { runnablePlugin } from '../../src/store';
import { directions } from './rules';
import type { Desk } from './useDesk';

function Owner({ name }: { name?: string | null }) {
  return <span title={name === null ? 'Unassigned' : name ?? 'Unknown'} aria-label={name === null ? 'Unassigned' : name ?? 'Unknown'} className={'owner' + (name ? ' assigned' : '')}>
    {name ? name[0] : <UserIcon/>}
  </span>;
}

function Status({ fact }: { fact: Fact }) {
  const Icons = { new: CircleIcon, indeterminate: CircleHalfIcon, done: CheckCircleIcon };
  const Icon = Icons[fact.statusCategory as keyof typeof Icons] ?? CircleDashedIcon;
  return <span className="status" data-state={fact.statusCategory}><Icon weight={fact.statusCategory === 'done' ? 'fill' : 'bold'}/>{fact.status || 'Unknown'}</span>;
}

export function Details({ d, fact }: { d: Desk; fact: Fact }) {
  const Icon = fact.direction === 'blocks' ? ArrowUpRightIcon : fact.direction === 'blockedBy' ? ArrowDownLeftIcon : LinkSimpleIcon;
  return <button className="line" onClick={() => { d.setDetail(fact); d.setPanel('detail'); }}>
    <span className="issueKey">{fact.key}</span>
    <span className="summary">{fact.summary || 'Details unavailable'}</span>
    <span className="relation"><Icon/>{directions[fact.direction]}</span>
    <Status fact={fact}/><Owner name={fact.assignee}/>
  </button>;
}

export function Matches({ d, plugin, preview = false }: { d: Desk; plugin: Plugin; preview?: boolean }) {
  const facts = d.data?.facts ?? [];
  const { rows, count, partial } = evaluate(plugin, facts);
  const [open, setOpen] = useState(false);
  function rowView(row: Row) {
    const fact = facts.find(f => f.key === row.key);
    if (!fact) return null;
    return <button key={row.key} className="match" disabled={preview}
      onClick={() => { d.setDetail(fact); d.setPanel('detail'); }}>
      {plugin.fields.map(field => {
        if (field === 'assignee') return <span className="person" key={field}><Owner name={row.assignee}/>
          {row.assignee === null ? 'Unassigned' : row.assignee || 'Unknown'}</span>;
        if (field === 'status') return <Status key={field} fact={fact}/>;
        return <span className={field === 'key' ? 'issueKey' : 'summary'} key={field}>{row[field] || 'Unknown'}</span>;
      })}
    </button>;
  }
  return <>
    {(partial || d.data?.partial) && <p className="hint">Some linked issues couldn’t be checked. Results are partial.</p>}
    {count === 0 ? <p className="empty">No visible matches on this issue.</p> : <>
      {!preview && plugin.view === 'count' && <button className="text-link" onClick={() => setOpen(!open)} aria-expanded={open}>
        {count} {count === 1 ? 'match' : 'matches'} · {open ? 'Hide issues' : 'Show issues'}
      </button>}
      {(preview || open || plugin.view === 'list') && rows.map(rowView)}
    </>}
  </>;
}

export function Results({ d }: { d: Desk }) {
  const [filter, setFilter] = useState('any');
  const tool = runnablePlugin(d.workspace, d.active);
  const facts = d.data?.facts ?? [];
  const shown = facts.filter(f => filter === 'any' || filter === f.direction);
  const count = tool ? evaluate(tool, facts).count : shown.length;
  return <section className="results" aria-busy={d.busy}>
    <div className="section-heading">
      <h2 id="results" tabIndex={-1}>{tool?.name ?? 'Linked issues'} <span className="count">{count}</span></h2>
      <div className="grow"/>
      {tool ? <button className="small" onClick={() => d.edit(tool)}><PencilSimpleLineIcon/>Refine</button> :
        <label className="filter"><FunnelSimpleIcon/>{filter === 'any' ? 'Filter' : directions[filter as Fact['direction']]}
          <select value={filter} aria-label="Filter links" onChange={e => setFilter(e.target.value)}>
            <option value="any">All links</option>
            {Object.entries(directions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
      <button className="icon" title="Refresh" aria-label="Refresh" onClick={() => d.refresh()} disabled={d.busy}>
        <ArrowClockwiseIcon className={d.busy ? 'glyph animate-spin' : 'glyph'}/>
      </button>
      {tool && <button className="icon" aria-label="Show all links" onClick={() => d.setActive('')}><XIcon/></button>}
    </div>
    {tool ? <Matches key={tool.id} d={d} plugin={tool}/> : <>
      {d.data?.partial && <p className="hint">Some linked issues couldn’t be checked. <button onClick={() => d.refresh()}>Try again</button></p>}
      {shown.map((fact, i) => <Details key={i} d={d} fact={fact}/>)}
      {!shown.length && <p className="empty">No visible links for this selection.</p>}
    </>}
  </section>;
}
