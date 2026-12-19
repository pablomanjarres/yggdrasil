import { useEffect, useMemo, useRef, useState } from 'react';
import { CodeIcon, XIcon, ArrowCounterClockwiseIcon } from '@phosphor-icons/react';
import { diffLines } from 'diff';
import { compileSource, defaultSource, sourceGuide } from '../../../src/surface';
import { validateWorkspace } from '../../../src/store';
import { Content } from './Content';
import type { Desk } from '../useDesk';

export const example = `<Workspace title="Release handoff" accent="pine">
  <Canvas title="Blockers">
    <Heading text="Who owns the next step?" />
    <Tool id="upstream" name="Blocker owners" relation="blockedBy" fields="key,assignee,status" icon="people" />
  </Canvas>
  <Canvas title="Checklist">
    <Check text="Confirm the rollout owner" />
    <Check text="Verify the rollback plan" />
  </Canvas>
  <Float corner="top-right">
    <Tool id="waiting" name="Unassigned handoffs" relation="blocks" assignee="unassigned" view="count" icon="flag" />
  </Float>
  {blockers > 0 && <Note text="Resolve upstream work before releasing." />}
  <Release />
  <Links />
</Workspace>`;

export function SourceEditor({ d }: { d: Desk }) {
  const original = d.workspace.source ?? defaultSource;
  const [value, edit] = useState(original);
  const [mode, select] = useState<'Preview'|'Diff'|'Guide'>('Preview');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const result = useMemo(() => {
    const check = validateWorkspace({ ...d.workspace, source: value });
    return check.ok ? { root: compileSource(value).root } : { error: check.errors.join(' ') };
  }, [d.workspace, value]);
  const dirty = value !== original;
  const delta = mode === 'Diff' ? diffLines(original,value,{ maxEditLength: 600 }) : undefined;
  return <dialog ref={ref} className="code-window" aria-label="Workspace source" onCancel={() => d.setCode(false)}>
    <div className="source-head"><CodeIcon/><strong>Workspace.jsx</strong><span>v{d.revision} · Only you</span>
      <div className="grow"/><button className="icon" aria-label="Close source" onClick={() => d.setCode(false)}><XIcon/></button>
    </div>
    <div className="source-panes">
      <textarea spellCheck={false} autoCapitalize="off" aria-label="Edit Workspace.jsx" maxLength={12000} value={value}
        onChange={e => edit(e.target.value)}/>
      <div className="source-preview">
        <div className="live-tabs">{(['Preview','Diff','Guide'] as const).map(m =>
          <button className="small" key={m} aria-pressed={mode === m} onClick={() => select(m)}>{m}</button>)}</div>
        {mode === 'Guide' ? <pre>{sourceGuide}</pre> : mode === 'Diff' ?
          <pre>{delta ? delta.map((part,i) => <span key={i} data-line={part.added ? 'add' : part.removed ? 'del' : ''}>{part.value}</span>) :
            'The change is too large for an inline diff.'}</pre> :
          result.root && <div className="live-flow"><h2>{result.root.props.title}</h2><Content node={result.root} d={d} preview/></div>}
      </div>
    </div>
    {result.error && <p role="alert">{result.error}</p>}
    {d.notice?.error && <p role="alert">{d.notice.text}</p>}
    {d.draft && <p role="alert">Review or discard the pending draft before saving source.</p>}
    <div className="source-head">
      <button className="small" onClick={() => edit(example)}>Release example</button>
      <button className="small" onClick={() => edit(defaultSource)}>Default</button>
      <div className="grow"/>
      {dirty && <button className="icon" aria-label="Reset edits" onClick={() => edit(original)}><ArrowCounterClockwiseIcon/></button>}
      <button className="primary" disabled={!dirty || !result.root || d.busy || !!d.draft} onClick={() => d.saveSource(value)}>Apply to me</button>
    </div>
  </dialog>;
}
