import { useEffect, useState } from 'react';
import { ArrowClockwiseIcon, CaretRightIcon, FolderOpenIcon, GitBranchIcon, GitDiffIcon, TerminalWindowIcon, XIcon } from '@phosphor-icons/react';
import type { Desk } from '../useDesk';
import { ProductMark } from '../ProductMark';
import { Release } from '../Release';
import { request } from '../bench/engine';
import { Editor, Changes, patch, type Drafts } from './Editor';
import { Console } from './Console';
import type { Repo } from './terminal';

const buttons = [
  ['files', 'Files', FolderOpenIcon], ['terminal', 'Terminal', TerminalWindowIcon],
  ['changes', 'Changes', GitDiffIcon], ['jira', 'Jira', null],
] as const;

export function ProjectButtons({ d }: { d: Desk }) {
  return <div className="project-buttons" role="group" aria-label="Project">
    {buttons.map(([id, name, Icon]) => <button key={id} className="small" title={name} aria-label={name}
      aria-pressed={d.surface === id} onClick={() => d.setSurface(d.surface === id ? null : id)}>
      {Icon ? <Icon weight={d.surface === id ? 'duotone' : 'regular'}/> : <ProductMark product="jira"/>}
      <span>{name}</span>
    </button>)}
  </div>;
}

type Snapshot = Omit<Repo, 'read' | 'diff'>;
export type Attach = (title: string, text: string) => void;

export function Project({ d }: { d: Desk }) {
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [error,setError] = useState('');
  const [drafts,setDrafts] = useState<Drafts>({});
  const [file,setFile] = useState('');
  const active = d.surface;
  const title = buttons.find(([id]) => id === active)?.[1];
  const attach: Attach = (name,text) => d.attach.current?.(name,text);
  const needCode = !!active && active !== 'jira';
  useEffect(() => {
    if (!needCode || snapshot || error) return;
    const controller = new AbortController();
    request<Snapshot>('project',{ op: 'list' },controller.signal).then(setSnapshot).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  },[needCode,snapshot,error]);
  function edit(path: string, base: string, text: string) {
    const next = { ...drafts };
    if (text === base) delete next[path];
    else next[path] = { base, text };
    setDrafts(next);
  }
  const repo = snapshot && {
    ...snapshot,
    changes: Object.keys(drafts),
    read: async (path: string) => drafts[path]?.text ?? (await request<{text: string}>('project',{ op: 'read',path })).text,
    diff: async (path: string) => patch(path,drafts[path]) ?? 'Change too large for a patch.',
  };
  const hasDrafts = !!Object.keys(drafts).length;
  return <section className="project" aria-label="Project workspace" hidden={!active}>
    <div className="project-top">
      <h2>{title}</h2>
      {needCode && snapshot && <span className="truncate" title={snapshot.branch}>
        <GitBranchIcon/>{snapshot.branch} · {snapshot.head}</span>}
      {active === 'jira' && <span>Sample data</span>}
      <div className="grow"/>
      {needCode && <button className="icon" aria-label="Refresh project" disabled={hasDrafts}
        title={hasDrafts ? 'Export and discard drafts before refreshing' : 'Refresh project'}
        onClick={() => { setSnapshot(undefined); setError(''); setFile(''); }}><ArrowClockwiseIcon/></button>}
      <button className="icon" aria-label="Close workspace" onClick={() => d.setSurface(null)}><XIcon/></button>
    </div>
    {needCode && !repo && <p className="empty">{error || 'Opening project…'}</p>}
    {repo && <>
      <div hidden={active !== 'files'} className="work-pane">
        <Editor repo={repo} file={file} open={setFile} drafts={drafts} edit={edit} attach={attach}
          compare={() => d.setSurface('changes')}/>
      </div>
      <div hidden={active !== 'terminal'} className="work-pane">
        <Console repo={repo} attach={attach} visible={active === 'terminal' && d.page === 'bench'}/>
      </div>
      {active === 'changes' && <Changes drafts={drafts} snapshot={snapshot!} attach={attach}
        open={path => { setFile(path); d.setSurface('files'); }}/>}
    </>}
    {active === 'jira' && <div className="project-scroll">
      {d.data && <><button className="small" onClick={() => d.setPanel('issue')}>
        <ProductMark product="jira"/>{d.key}<CaretRightIcon/></button>
        <h2>{d.data.issue.summary}</h2><p className="hint">{d.data.issue.status}</p>
        <Release d={d} attach={attach}/></>}
      <button className="small" onClick={() => d.data ? d.setPage('home') : d.setPanel('issue')}>
        Open Jira workspace<CaretRightIcon/></button>
    </div>}
  </section>;
}
