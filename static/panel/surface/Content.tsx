import { useState } from 'react';
import { ArrowUpRightIcon, CheckCircleIcon, ClockIcon, FlagIcon, GitBranchIcon, ListChecksIcon, UsersIcon, WarningIcon, ImageIcon } from '@phosphor-icons/react';
import { evaluate } from '../../../src/core';
import { dependencies, isOpen } from '../../../src/core/dependencies';
import { visible, type Component } from '../../../src/surface';
import type { Desk } from '../useDesk';
import { Matches, Results } from '../Results';
import { IssueFlow } from '../IssueFlow';

const icons = { people: UsersIcon, flag: FlagIcon, branch: GitBranchIcon, check: CheckCircleIcon,
  warning: WarningIcon, clock: ClockIcon, list: ListChecksIcon };

export function counters(d: Desk) {
  const facts = d.data?.facts ?? [];
  const { blockingThis, waitingOnThis } = dependencies({facts});
  return {
    linked: facts.length,
    blockers: blockingThis.length,
    waiting: isOpen(d.data?.issue.statusCategory) ? waitingOnThis.length : 0,
    unassigned: facts.filter(f => f.assignee === null).length,
    done: facts.filter(f => f.statusCategory === 'done').length,
  };
}

type Props = { node: Component; d: Desk; preview?: boolean };

function Widget({ node, d, preview }: Props) {
  const plugin = node.tool!;
  const Icon = icons[node.props.icon as keyof typeof icons] ?? ListChecksIcon;
  const result = d.data && evaluate(plugin, d.data.facts);
  return <section className="live-widget">
    <div className="face"><Icon weight="duotone"/><strong>{plugin.name}</strong>
      {result && <span className="count">{result.count}{(d.data?.partial || result.partial) && ' · partial'}</span>}</div>
    {d.data ? <Matches d={d} plugin={plugin} preview={preview}/> : <p className="hint">Choose an issue to run this tool.</p>}
  </section>;
}

function Block({ node, d, preview }: Props) {
  const { tag, props: p } = node;
  const [checked, set] = useState(false);
  if (node.tool) return <Widget node={node} d={d} preview={preview}/>;
  switch (tag) {
    case 'Heading': return <h2>{p.text}</h2>;
    case 'Note': return <p className="live-text">{p.text}</p>;
    case 'Quote': return <blockquote className="live-text">{p.text}</blockquote>;
    case 'Check': return <label className="live-check">
      <input type="checkbox" checked={checked} disabled={preview} onChange={e => set(e.target.checked)}/>{p.text}</label>;
    case 'Image': return <div className="live-image"><ImageIcon size={25}/>{p.brief || 'Image slot'}</div>;
    case 'Prompt': return <button className="live-prompt" disabled={preview} onClick={() => {
      d.setQuery(p.text); document.getElementById('request')?.focus();
    }}>{p.label || p.text}<ArrowUpRightIcon/></button>;
    case 'Release': return preview ? <div className="hint">Release check · {d.key}</div> : <IssueFlow d={d}/>;
    case 'Links': return preview ? <div className="hint">Linked issues · {d.key}</div> : d.data ? <Results d={d}/> : null;
    default: return <div className={tag === 'Row' ? 'live-row' : 'live-flow'}>
      {preview && tag === 'Canvas' && <h2>{p.title || 'Canvas'}</h2>}
      <Content node={node} d={d} preview={preview}/></div>;
  }
}

export function Content({ node, d, preview }: Props) {
  const counts = counters(d);
  return <>{node.children.map((child, i) => visible(child, counts) &&
    <Block node={child} d={d} preview={preview} key={i}/>)}</>;
}
