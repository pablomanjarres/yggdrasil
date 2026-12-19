import { useEffect, useRef, useState } from 'react';
import { createTwoFilesPatch } from 'diff';
import { ArrowLeftIcon, ArrowUUpLeftIcon, DownloadSimpleIcon, FileCodeIcon, FileTextIcon, GitCommitIcon,
  GitDiffIcon, MagnifyingGlassIcon, PaperclipIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { request } from '../bench/engine';
import type { Attach } from './Project';
import type { Repo } from './terminal';
import { LocalWrite } from './LocalWrite';
import { FilePrompt } from './FilePrompt';

const CLAUDE_ROOTS = /^(?:static\/panel|local|src)\//;

type Edit = { base: string; text: string };
export type Drafts = Record<string,Edit>;
export function patch(path: string, draft: Edit) {
  return createTwoFilesPatch('a/' + path, 'b/' + path, draft.base, draft.text, '', '', { maxEditLength: 2000 });
}

function download(path: string, text: string) {
  const link = document.createElement('a');
  link.download = path.split('/').pop() + '.patch';
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

type Props = {
  file: string; open: (path: string) => void; repo: Repo; drafts: Drafts;
  edit: (path: string, base: string, value: string) => void; attach: Attach; compare: () => void;
};

export function Editor({ file, open, repo, drafts, edit, attach, compare }: Props) {
  const [filter,setFilter] = useState('');
  const [previous,setPrevious] = useState<{ file: string; value: string; error?: boolean }>();
  const text = useRef<HTMLTextAreaElement>(null);
  const [source,setSource] = useState<{ path: string; content?: string; error?: string }>();
  const [selected,setSelected] = useState('');
  const draft = drafts[file];
  const base = draft?.base ?? (source?.path === file ? source.content : undefined);
  const value = draft?.text ?? base ?? '';
  useEffect(() => {
    setSelected('');
    if (!file || draft) return;
    let stale = false;
    repo.read(file).then(content => { if (!stale) setSource({ path: file,content }); })
      .catch(e => { if (!stale) setSource({ path: file,error: e.message }); });
    return () => { stale = true; };
  },[file,!!draft]);
  const paths = repo.files.filter(path => path.toLowerCase().includes(filter.toLowerCase()));
  if (!file) return <>
    <label className="file-search"><MagnifyingGlassIcon/><input type="search" placeholder="Find a file…"
      aria-label="Find a file" value={filter} onChange={e => setFilter(e.target.value)}/><small>{paths.length}</small></label>
    <div className="file-list">
      {paths.map(path => <button key={path} onClick={() => open(path)}>
        {/\.mdx?$/.test(path) ? <FileTextIcon/> : <FileCodeIcon/>}
        <span>{path}</span>{drafts[path] && <PencilSimpleIcon/>}</button>)}
      {!paths.length && <p className="empty">No matching source files.</p>}
    </div>
    <p className="project-note">Committed text files up to 128 KB. Drafts stay in this tab.</p>
  </>;
  const masked = base?.includes('[redacted]');
  const commit = previous?.file === file ? previous : undefined;
  async function lastChange() {
    if (commit) { setPrevious(undefined); return; }
    try {
      const { text } = await request<{ text: string }>('project',{ op: 'diff',path: file });
      setPrevious({file, value: text || 'No changes to this file in the latest commit.', error: !text});
    } catch (e) {
      setPrevious({file, value: (e as Error).message, error: true});
    }
  }
  return <>
    <div className="project-actions"><button className="small" onClick={() => open('')}><ArrowLeftIcon/>Files</button>
      <span className="truncate" title={file}>{file}</span>
      <button className="small" onClick={lastChange}><GitCommitIcon/>{commit ? 'Editor' : 'Latest commit'}</button>
      {draft && <button className="small" onClick={compare}><GitDiffIcon/>Review</button>}
    </div>
    {commit ? <>
      <pre className="source-code">{commit.value}</pre>
      {!commit.error && <div className="project-actions"><button className="small" onClick={() =>
        attach(file + ' · latest commit',commit.value)}><PaperclipIcon/>Attach diff</button></div>}
    </> : base === undefined ? <p className="empty">{source?.path === file && source.error || 'Reading file…'}</p> : <>
      <textarea ref={text} className="source-code" value={value} spellCheck={false} readOnly={masked}
        aria-label={'Edit ' + file} wrap="off" maxLength={150000} autoCapitalize="off" autoCorrect="off"
        onSelect={() => setSelected(value.slice(text.current!.selectionStart,text.current!.selectionEnd))}
        onChange={e => { setSelected(''); edit(file,base,e.target.value); }}/>
      <div className="project-actions">
        <button className="small" disabled={!value} onClick={() => attach(file + (draft ? ' · draft' : '') +
          (selected ? ' · selection' : ''),selected || value)}><PaperclipIcon/>{selected ? 'Attach selection' : 'Attach to chat'}</button>
        {draft && <button className="small" onClick={() => edit(file,base,base)}><ArrowUUpLeftIcon/>Discard draft</button>}
      </div>
      {CLAUDE_ROOTS.test(file) && <FilePrompt key={file} file={file} value={value} masked={!!masked}
        apply={next => edit(file,base,next)}/>}
      <p className="project-note">{masked ? 'Sensitive values masked. Read only.' :
        'Draft only. Export a patch in Changes before reloading or switching profiles.'}</p>
    </>}
  </>;
}

export function Changes({ drafts, snapshot, attach, open }: {
  drafts: Drafts; snapshot: Pick<Repo,'changes' | 'log'>; attach: Attach; open: (path: string) => void;
}) {
  return <div className="project-scroll changes">
    <h3>Drafts in this tab</h3>
    {!Object.keys(drafts).length && <p className="hint">Edit a file to compare it with the committed version.</p>}
    {Object.entries(drafts).map(([path,draft]) => {
      const diff = patch(path,draft);
      return <div className="comparison" key={path}>
        <button className="small" onClick={() => open(path)}><PencilSimpleIcon/>{path}</button>
        {!diff ? <p className="hint">Change too large for a patch. Split the edit into smaller steps.</p> : <>
        <pre>{diff.split('\n').map((line,i) =>
          <span key={i} data-sign={line[0]}>{line + '\n'}</span>)}</pre>
        <div className="project-actions">
          <button className="small" onClick={() => attach(path + ' · draft diff',diff)}><PaperclipIcon/>Attach diff</button>
          <button className="small" onClick={() => download(path,diff)}><DownloadSimpleIcon/>Save patch</button>
          <LocalWrite path={path} draft={draft}/>
        </div></>}
      </div>;
    })}
    <h3>Checkout</h3>
    <p className="hint">Tracked source changes · {snapshot.changes.length}. Only file names are shown.</p>
    {snapshot.changes.map(path => <p key={path}>{path}</p>)}
    <h3>Recent commits</h3>
    {snapshot.log.split('\n').map((line,i) => <div key={i} className="commit"><GitCommitIcon/>
      <code>{line.split(' ')[0]}</code><span>{line.slice(line.indexOf(' ') + 1)}</span></div>)}
  </div>;
}
