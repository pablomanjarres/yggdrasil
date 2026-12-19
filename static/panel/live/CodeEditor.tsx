import { useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwiseIcon, CodeIcon, PlayIcon, TrashIcon, XIcon } from '@phosphor-icons/react';
import { diffLines } from 'diff';
import { codeGuide } from '../../../src/live/guide';
import { CodeFiles, allFiles, builtIn, currentText, fileState, savedText, toolTemplate, type Edits } from './CodeFiles';
import type { Desk } from '../useDesk';

type View = 'Edit' | 'Diff' | 'Guide';

export function CodeEditor({ d, close }: { d: Desk; close: () => void }) {
  const code = d.workspace.code ?? {};
  const [edits, setEdits] = useState<Edits>({});
  const [open, setOpen] = useState('App.tsx');
  const [view, setView] = useState<View>('Edit');
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);

  const files = allFiles(code, edits);
  const text = currentText(open, code, edits);
  const saved = savedText(open, code);
  const state = fileState(open, code, edits);
  const tool = open.startsWith('tools/');
  const changed = Object.keys(edits).filter(f => currentText(f, code, edits) !== savedText(f, code));
  const dirty = changed.length > 0;

  const put = (path: string, value: string | null) => setEdits(e => ({ ...e, [path]: value }));
  const revert = (path: string) => {
    setEdits(e => { const rest = { ...e }; delete rest[path]; return rest; });
    if (savedText(path, code) === undefined) setOpen('App.tsx');
  };
  const create = (path: string) => { put(path, toolTemplate(path.slice(6, -4))); setOpen(path); setView('Edit'); };
  const save = async () => {
    const payload = Object.fromEntries(changed.map(f => [f, edits[f] ?? null]));
    if (await d.saveCode(payload)) setEdits({});
  };
  const delta = view === 'Diff' && text !== undefined && saved !== undefined
    ? diffLines(saved, text, { maxEditLength: 600 }) : undefined;

  return <dialog ref={ref} className="code-window live-editor" aria-label="App source" onCancel={close}>
    <header className="source-head">
      <CodeIcon/><strong>App source</strong>
      <span>{Object.keys(code).length} saved {Object.keys(code).length === 1 ? 'change' : 'changes'} · Only you</span>
      <div className="grow"/>
      <button className="icon" aria-label="Close source" onClick={close}><XIcon/></button>
    </header>
    <div className="code-body">
      <CodeFiles files={files} open={open} code={code} edits={edits} disabled={d.busy}
        select={f => { setOpen(f); if (view === 'Guide') setView('Edit'); }} create={create}/>
      <section className="code-main" aria-label={open}>
        <div className="live-tabs">
          <code className="code-path">{open}</code>
          <div className="grow"/>
          {(['Edit', 'Diff', 'Guide'] as const).map(m =>
            <button className="small" key={m} aria-pressed={view === m} onClick={() => setView(m)}>{m}</button>)}
        </div>
        {view === 'Guide' ? <pre className="code-guide">{codeGuide}</pre>
          : text === undefined ? <div className="code-empty">
            <p><strong>{open}</strong> will be removed when you save.</p>
            <button className="small" onClick={() => revert(open)}>Keep this tool</button>
          </div>
          : view === 'Diff' ? <pre className="code-diff">{saved === undefined
            ? <span data-line="add">{text}</span>
            : delta ? delta.map((part, i) => <span key={i} data-line={part.added ? 'add' : part.removed ? 'del' : undefined}>{part.value}</span>)
            : 'This change is too large for an inline diff.'}</pre>
          : <textarea className="code-text" spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={`Edit ${open}`}
              maxLength={20000} value={text} disabled={d.busy} onChange={e => put(open, e.target.value)}
              onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (dirty && !d.busy) void save(); } }}/>}
      </section>
    </div>
    {d.notice?.error && <p role="alert">{d.notice.text}</p>}
    <footer className="source-head code-actions">
      <FileActions path={open} state={state} tool={tool} hasDefault={open in builtIn} overridden={open in code}
        disabled={d.busy} revert={() => revert(open)} reset={() => put(open, null)}/>
      <div className="grow"/>
      <span aria-live="polite">{dirty ? `${changed.length} unsaved ${changed.length === 1 ? 'file' : 'files'}` : 'No unsaved changes'}</span>
      {dirty && <button className="small" disabled={d.busy} onClick={() => setEdits({})}>Discard all</button>}
      <button className="primary" disabled={!dirty || d.busy} onClick={() => void save()}><PlayIcon weight="fill"/>Save and run</button>
    </footer>
  </dialog>;
}

type ActionProps = {
  path: string; state: string; tool: boolean; hasDefault: boolean; overridden: boolean;
  disabled: boolean; revert: () => void; reset: () => void;
};

/** One clear action per state: undo unsaved text, restore the built-in default, or remove your tool. */
function FileActions({ path, state, tool, hasDefault, overridden, disabled, revert, reset }: ActionProps) {
  if (state === 'edited' || state === 'new' || state === 'deleted') return <button className="small" disabled={disabled}
    onClick={revert}><ArrowCounterClockwiseIcon/>Undo edits to {path.split('/').pop()}</button>;
  if (overridden && hasDefault) return <button className="small" disabled={disabled} onClick={reset}>
    <ArrowCounterClockwiseIcon/>Reset to default</button>;
  if (overridden && tool) return <button className="small danger" disabled={disabled} onClick={reset}>
    <TrashIcon/>Remove tool</button>;
  return <span>{hasDefault ? 'Built-in default' : ''}</span>;
}
