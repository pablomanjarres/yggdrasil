import { useState } from 'react';
import { CaretRightIcon, CheckIcon, CopyIcon, PaperclipIcon, RocketLaunchIcon } from '@phosphor-icons/react';
import { owner, releaseCheck } from '../../src/core/release';
import { hosted } from './host';
import type { Desk } from './useDesk';

export function Release({ d, attach }: { d: Desk; attach?: (name: string, text: string) => void }) {
  const [copy, setCopy] = useState<'done' | 'manual'>();
  const { data } = d;
  if (!data) return null;
  const check = releaseCheck(data);
  const title = (hosted ? 'Jira' : 'Jira sample') + ' · ' + data.issue.key + ' · ' + data.issue.summary;
  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(title + '\n' + check.brief);
      setCopy('done');
      setTimeout(() => setCopy(undefined), 2000);
    } catch { setCopy('manual'); }
  }
  return <details className="release" open={attach ? true : undefined} key={d.key}>
    <summary><RocketLaunchIcon weight="duotone"/>Release check <strong>{check.headline}</strong>
      {check.partial && <span>Incomplete</span>}<CaretRightIcon/></summary>
    {check.partial && <p role="status">Some links or fields are missing. Verify them in Jira before deciding.</p>}
    {check.rows.map(row => <button className="blocker" key={row.key} onClick={() => {
      d.setDetail(data.facts.find(f => f.key === row.key && f.direction === 'blockedBy'));
      d.setPanel('detail');
    }}>
      <strong>{row.key}</strong><span>{row.summary ?? 'Summary unavailable'}
        <small>{row.status || 'Unknown status'}</small></span>
      <span className={row.assignee === null ? 'unowned' : ''}>{owner(row)}</span>
    </button>)}
    <div className="project-actions">
      {attach && <button className="small" onClick={() => attach(title,check.brief)}><PaperclipIcon/>Attach to chat</button>}
      <button className="small" onClick={copyBrief}>{copy === 'done' ? <><CheckIcon/>Copied</> : <><CopyIcon/>Copy brief</>}</button>
    </div>
    {copy === 'manual' && <textarea aria-label="Copy release brief" readOnly onFocus={e => e.target.select()}
      value={title + '\n' + check.brief}/>}
  </details>;
}
