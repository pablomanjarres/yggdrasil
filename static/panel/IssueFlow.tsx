import { useState } from 'react';
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CheckCircleIcon, CopyIcon, FileTextIcon, GitBranchIcon,
  PauseCircleIcon, QuestionIcon, UserCircleIcon } from '@phosphor-icons/react';
import { decision } from '../../src/core/decision';
import { dependencies, isOpen } from '../../src/core/dependencies';
import { charts } from '../../src/live/chart';
import { owner } from '../../src/core/release';
import type { Row } from '../../src/core';
import type { Desk } from './useDesk';
import { hosted, openSource } from './host';
import { ProductMark } from './ProductMark';

type Props = { d: Desk };

function Linked({ d, row, inbound, forecast }: Props & { row: Row; inbound: boolean; forecast?: string }) {
  const fact = d.data?.facts.find(f => f.key === row.key && f.direction === (inbound ? 'blockedBy' : 'blocks'));
  return <div className="trail-link">
    <button className="trail-source" disabled={!fact} onClick={() => { d.setDetail(fact); d.setPanel('detail'); }}>
      <span className="trail-key">{row.key}</span>
      <strong>{row.summary || 'Summary unavailable'}</strong>
      {forecast && <span className="trail-forecast" data-remaining={!!fact?.otherBlockers?.length}>{forecast}</span>}
      <span className="trail-meta">
        <span className="trail-state">{row.status || 'Unknown status'}</span>
        <span className={row.assignee === null ? 'needs-owner' : ''}><UserCircleIcon/>{owner(row)}</span>
      </span>
    </button>
    <button className="small follow-link" disabled={d.busy} onClick={() => d.locked ? openSource(row.key) : d.refresh(row.key,'')}
      aria-label={(d.locked ? 'Open ' : 'Review ') + row.key}>
      {d.locked ? <>Open in Jira<ArrowUpRightIcon/></> : <>Review<ArrowRightIcon/></>}
    </button>
  </div>;
}

function Brief({ value }: { value: string }) {
  const [copied, set] = useState<'copied' | 'manual'>();
  return <div className="brief-panel">
    <p>{value}</p>
    <button className="small" onClick={async e => {
      const text = e.currentTarget.previousElementSibling!;
      try { await navigator.clipboard.writeText(value); set('copied'); }
      catch { window.getSelection()?.selectAllChildren(text); set('manual'); }
    }}>
      {copied === 'copied' ? <><CheckIcon/>Copied</> : <><CopyIcon/>{copied === 'manual' ? 'Select and copy the text' : 'Copy handoff'}</>}
    </button>
  </div>;
}

function Alternatives({ d }: Props) {
  const result = d.data?.recovery;
  if (!result) return null;
  if (result.scope === 'unavailable') return <p role="status">Couldn’t check alternative work in Jira.</p>;
  const { candidates, label, partial, scope } = result;
  const count = candidates.length;
  const name = scope === 'sprint' ? label : label + ' · Project-wide';
  return <div className="recovery">
    <details>
      <summary>{name} · {count || 'No'} {count === 1 ? 'alternative' : 'alternatives'}{partial && ' · Partial results'}</summary>
      <small>Same owner or unassigned, with no visible open blockers.</small>
      {candidates.map(item => <button key={item.key} disabled={d.busy}
        onClick={() => d.locked ? openSource(item.key) : d.refresh(item.key,'')}>
        <span><strong>{item.key}</strong> {item.summary}</span>
        <small>{item.reason}</small>
      </button>)}
    </details>
    {count > 0 && hosted && <button className="small" disabled={d.busy} onClick={() => {
      d.setQuery('Build me a ' + (scope === 'sprint' ? 'sprint' : 'project') +
        ' picker. Show up to three unblocked alternatives. When I pick one, draft my standup update.');
      document.getElementById('request')?.focus();
    }}><ProductMark product="rovo"/>Build a {scope} picker</button>}
  </div>;
}

export function IssueFlow({ d }: Props) {
  const [handoff, toggle] = useState(false);
  const [simulate, setSimulate] = useState(false);
  if (!d.data) return null;
  const { issue } = d.data;
  const { blockers, downstream, unowned, brief, state, partial } = decision(d.data);
  const { afterFix } = dependencies(d.data);
  const chart = downstream.length ? 'waiting' : 'blockers';
  const saved = d.workspace.code?.[charts[chart].path];
  const scenario = simulate && isOpen(issue.statusCategory) && downstream.length > 0;
  const projected = [...afterFix.stillBlocked, ...afterFix.unknown, ...afterFix.lastBlocker];
  function outcome(row: Row) {
    const other = afterFix.stillBlocked.find(f => f.key === row.key)?.otherBlockers;
    if (other) return 'Still blocked by ' + other.join(', ');
    return afterFix.lastBlocker.some(f => f.key === row.key) ? 'No other visible blocker' : 'Check other blockers in Jira';
  }
  const Icon = state === 'blocked' ? PauseCircleIcon : state === 'unknown' ? QuestionIcon : CheckCircleIcon;
  return <section className="issue-flow" aria-label="Release check" data-verdict={state}>
    <div className="trail-head">
      <Icon weight="fill"/>
      <strong>{state === 'blocked' ? 'Hold for ' + blockers.length + ' open blocker' + (blockers.length === 1 ? '' : 's')
        : state === 'unknown' ? 'Check missing issue data' : 'No open blockers in visible links'}</strong>
      {unowned > 0 && <span className="needs-owner">{unowned} unassigned</span>}
      <button className="small" aria-expanded={handoff} onClick={() => toggle(!handoff)}>
        <FileTextIcon/>{handoff ? 'Hide handoff' : 'View handoff'}
      </button>
    </div>
    {partial && <p role="status">Some links or fields are missing. Verify them in Jira before deciding.</p>}
    {handoff && <Brief key={brief} value={brief}/>}
    <div className="trail-root"><GitBranchIcon weight="duotone"/><strong>{issue.key}</strong>
      <span>{issue.summary}</span><small>{issue.status}</small>
    </div>
    <Alternatives d={d} key={issue.key}/>
    {isOpen(issue.statusCategory) && !!(blockers.length || downstream.length) && <div className="impact-actions">
      {!!downstream.length && <button className="small" aria-pressed={scenario} onClick={() => setSimulate(!scenario)}>
        {scenario ? 'Back to current links' : 'What if we fix ' + issue.key + '?'}</button>}
      <button className="small" disabled={d.busy} onClick={() => d.addChart(chart)}>
        {saved ? 'Open' : 'Add'} {chart === 'waiting' ? 'owner chart' : 'blocker chart'}</button>
    </div>}
    {scenario && <div className="impact-summary" role="status">
      <strong>If {issue.key} were resolved</strong>
      <div className="impact-bar" aria-hidden="true">
        <span style={{flexGrow:afterFix.lastBlocker.length}}/>
        <span style={{flexGrow:afterFix.stillBlocked.length}}/>
        <span style={{flexGrow:afterFix.unknown.length}}/>
      </div>
      <div className="impact-legend">
        <span>{afterFix.lastBlocker.length} with no other visible blocker</span>
        <span>{afterFix.stillBlocked.length} still blocked</span>
        {!!afterFix.unknown.length && <span>{afterFix.unknown.length} to verify</span>}
      </div>
      <small>Simulation only. Jira stays unchanged.</small>
    </div>}
    {!blockers.length && !downstream.length && !partial && <p>Open an issue with a Blocks link to compare the impact of a fix.</p>}
    {(scenario ? [[], projected] : [blockers, downstream]).map((rows,i) => rows.length > 0 && <div key={i} className="trail-group">
      <div>{scenario ? 'After the fix' : i ? 'Waiting on ' + issue.key : 'Blocked by'}</div>
      {rows.map(row => <Linked key={row.key} row={row} d={d} inbound={i === 0} forecast={scenario ? outcome(row) : undefined}/>)}
    </div>)}
  </section>;
}
