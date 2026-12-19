import { useState } from 'react';
import { FileCodeIcon, FileCssIcon, PlusIcon, PuzzlePieceIcon } from '@phosphor-icons/react';
import catalog from '../../../src/live/catalog.json';

export type Edits = Record<string, string | null>;
export const builtIn = catalog as Record<string, string>;

export const toolTemplate = (name: string) => `export default function ${name}({ input, issue, facts }) {
  const [n, setN] = useState(0);
  return <button onClick={() => setN(n + 1)}>Count {n}</button>;
}
`;

/** Saved text of a file: your override, else the built-in default. */
export function savedText(path: string, code: Record<string, string>) {
  return code[path] ?? builtIn[path];
}

/** Text after pending edits. A pending null resets a built-in file and deletes a tool. */
export function currentText(path: string, code: Record<string, string>, edits: Edits) {
  if (!(path in edits)) return savedText(path, code);
  return edits[path] ?? builtIn[path];
}

export function fileState(path: string, code: Record<string, string>, edits: Edits) {
  const now = currentText(path, code, edits);
  if (now === undefined) return 'deleted';
  if (now !== savedText(path, code)) return savedText(path, code) === undefined ? 'new' : 'edited';
  return path in code ? 'yours' : '';
}

export function allFiles(code: Record<string, string>, edits: Edits) {
  const names = new Set([...Object.keys(builtIn), ...Object.keys(code), ...Object.keys(edits)]);
  const rank = (p: string) => p === 'App.tsx' ? 0 : p.startsWith('tools/') ? 2 : p.endsWith('.css') ? 3 : 1;
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Turns "release risks" into "ReleaseRisks". Returns undefined when no letters remain. */
export function toolName(text: string) {
  const name = text.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('').replace(/^[0-9]+/, '');
  return name ? name.slice(0, 40) : undefined;
}

const labels: Record<string, string> = { yours: 'Yours', edited: 'Edited', new: 'New', deleted: 'Removed' };

type Props = {
  files: string[]; open: string; code: Record<string, string>; edits: Edits;
  select: (path: string) => void; create: (path: string) => void; disabled: boolean;
};

export function CodeFiles({ files, open, code, edits, select, create, disabled }: Props) {
  const [name, setName] = useState('');
  const next = toolName(name);
  const path = next && `tools/${next}.tsx`;
  const taken = !!path && files.includes(path) && currentText(path, code, edits) !== undefined;
  const add = () => { if (path && !taken) { create(path); setName(''); } };
  return <nav className="code-files" aria-label="App files">
    <ul>{files.map(f => {
      const state = fileState(f, code, edits);
      const Icon = f.endsWith('.css') ? FileCssIcon : f.startsWith('tools/') ? PuzzlePieceIcon : FileCodeIcon;
      return <li key={f}><button aria-current={f === open ? 'true' : undefined} data-state={state || undefined}
        onClick={() => select(f)} title={f}>
        <Icon/><span>{f}</span>{state && <em>{labels[state]}</em>}
      </button></li>;
    })}</ul>
    <form className="code-new" onSubmit={e => { e.preventDefault(); add(); }}>
      <label htmlFor="code-new-tool">New interactive tool</label>
      <div>
        <input id="code-new-tool" placeholder="Release risks" value={name} maxLength={48} disabled={disabled}
          onChange={e => setName(e.target.value)} aria-describedby="code-new-hint"/>
        <button type="submit" className="icon" aria-label="Add tool" disabled={disabled || !path || taken}><PlusIcon/></button>
      </div>
      <small id="code-new-hint">{taken ? `${path} already exists.` : path ? `Creates ${path}` : 'Mounted on its own after you save.'}</small>
    </form>
  </nav>;
}
