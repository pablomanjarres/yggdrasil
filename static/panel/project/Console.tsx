import { useEffect, useRef, useState } from 'react';
import { ArrowElbowDownLeftIcon, PaperclipIcon, PlayIcon, TrashSimpleIcon } from '@phosphor-icons/react';
import { request } from '../bench/engine';
import type { Attach } from './Project';
import { execute, type Repo, type Result } from './terminal';

type Entry = Result & { command: string; location: string };

async function invoke(command: string, cwd: string, repo: Repo): Promise<Result> {
  const name = /^(?:pnpm )?(test|typecheck)$/.exec(command)?.[1];
  if (name) {
    const result = await request<{passed: boolean; output: string}>('check',{ name });
    const status = result.passed ? 'Passed' : 'Failed';
    return { cwd, output: status + ' · checkout\n' + result.output, error: !result.passed };
  }
  const result = await execute(command,cwd,repo);
  if (command === 'help') result.output += '\n  test | typecheck     check the installed checkout\n  clear                clear output';
  return result;
}

export function Console({ repo, attach, visible }: { repo: Repo; attach: Attach; visible: boolean }) {
  const [entries,setEntries] = useState<Entry[]>([]);
  const [cwd,setCwd] = useState('');
  const [command,setCommand] = useState('');
  const [running,setRunning] = useState('');
  const [index,setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const output = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!visible || !output.current) return;
    output.current.scrollTop = output.current.scrollHeight;
    if (!running) input.current?.focus({preventScroll:true});
  },[visible,running,entries]);
  async function run(raw: string) {
    const command = raw.trim();
    if (running || !command) return;
    setCommand(''); setIndex(0);
    if (command === 'clear') { setEntries([]); input.current?.focus(); return; }
    setRunning(command);
    const result = await invoke(command,cwd,repo).catch(e => ({ cwd,error:true,output:e.message || 'Command failed.' }));
    setCwd(result.cwd);
    setEntries([...entries.slice(-49),{ ...result, command, location: cwd }]);
    setRunning('');
  }
  return <>
    <div className="project-actions">
      {['git log','test','typecheck'].map(command =>
        <button key={command} className="small" disabled={!!running} onClick={() => run(command)}>
          <PlayIcon weight="fill"/>{command}</button>)}
      <div className="grow"/>
      <button className="icon" title="Clear terminal" aria-label="Clear terminal" disabled={!!running}
        onClick={() => run('clear')}><TrashSimpleIcon/></button>
    </div>
    <div className="console">
      <div className="transcript" ref={output} role="log" aria-label="Terminal output">
        <p>Yggdrasil · Project terminal</p>
        <p>Type help for commands. Use ↑ and ↓ for history.</p>
        {entries.map(({ command,location,output,error },i) => <div key={i} className="entry">
          <div><b>~/{location} $</b> {command}</div>
          {output && <><pre className={error ? 'failed' : ''}>{output}</pre>
            <button className="small" onClick={() => attach('Terminal · ~/' + location + ' $ ' + command,output)}>
              <PaperclipIcon/>Attach output</button></>}
        </div>)}
        {running && <p role="status">Running {running}…</p>}
      </div>
      <form onSubmit={e => { e.preventDefault(); run(command); }}>
        <b className="truncate">~/{cwd} $</b>
        <input aria-label="Terminal command" ref={input} disabled={!!running} autoComplete="off" spellCheck={false}
          autoCorrect="off" autoCapitalize="off" maxLength={1000} value={command}
          onChange={e => { setCommand(e.target.value); setIndex(0); }}
          onKeyDown={e => {
            if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const next = Math.min(entries.length,Math.max(0,index + (e.key === 'ArrowUp' ? 1 : -1)));
            setIndex(next); setCommand(entries[entries.length - next]?.command || '');
          }}/>
        <button className="icon" disabled={!!running || !command.trim()} aria-label="Run command"><ArrowElbowDownLeftIcon/></button>
      </form>
    </div>
    <p className="project-note">Files and Git status use tab drafts over HEAD. Tests and type checks run on disk.</p>
  </>;
}
