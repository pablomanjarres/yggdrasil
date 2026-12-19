import { useState } from 'react';
import { ArrowRightIcon, ArrowUpRightIcon, CheckIcon, CheckCircleIcon, CopyIcon, FileTextIcon, GitBranchIcon,
  PauseCircleIcon, QuestionIcon, UserCircleIcon } from '@phosphor-icons/react';
import { decision } from '../../src/core/decision';
import { owner } from '../../src/core/release';
import type { Row } from '../../src/core';
import type { Desk } from './useDesk';
import { openSource } from './host';

type Props = { d: Desk };

function Linked({ d, row, inbound }: Props & { row: Row; inbound: boolean }) {
  const fact = d.data?.facts.find(f => f.key === row.key && f.direction === (inbound ? 'blockedBy' : 'blocks'));
  return <div className="trail-link">
    <button className="trail-source" disabled={!fact} onClick={() => { d.setDetail(fact); d.setPanel('detail'); }}>
      <span className="trail-key">{row.key}</span>
      <strong>{row.summary || 'Summary unavailable'}</strong>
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

export function IssueFlow({ d }: Props) {
  const [handoff, toggle] = useState(false);
  if (!d.data) return null;
  const { issue } = d.data;
  const { blockers, downstream, unowned, brief, state, partial } = decision(d.data);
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
    {[blockers, downstream].map((rows,i) => rows.length > 0 && <div key={i} className="trail-group">
      <div>{i ? 'Waiting on ' + issue.key : 'Blocked by'}</div>
      {rows.map(row => <Linked key={row.key} row={row} d={d} inbound={i === 0}/>)}
    </div>)}
  </section>;
}
