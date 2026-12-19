import { useEffect, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUUpLeftIcon, CodeIcon, PauseIcon, PlayIcon } from '@phosphor-icons/react';
import { defaults, type Code } from '../../../src/live/files';
import type { Desk } from '../useDesk';
import { Live, LiveContext } from './Live';
import { prepare, type Programs } from './programs';
import { Tools } from './Tools';
import { CodeEditor } from './CodeEditor';

const empty: Code = {};
const sheets = 'shell workspace panels narrow bench widgets project studio picture meters documents surface tools review'.split(' ');
function useStyles(code: Code) {
  const [error, warn] = useState('');
  useInsertionEffect(() => {
    const base = new CSSStyleSheet();
    const changed = new CSSStyleSheet();
    let problem = '';
    const paths = ['theme.css', ...sheets.map(s => 'styles/' + s + '.css')];
    base.replaceSync(paths.map(p => defaults[p]).join('\n'));
    for (const path of [...paths.slice(1), 'styles/base.css', 'theme.css']) {
      if (!code[path]) continue;
      // insertRule accepts exactly one rule. User rules stay inside the app,
      // while the recovery buttons and editor live outside this scope.
      const css = code[path].replace(/:root\b/g, '.app');
      try { changed.insertRule('@scope ([data-live-boundary]) { ' + css + ' }', changed.cssRules.length); }
      catch { problem = 'Unable to apply ' + path + ' in this browser.'; }
    }
    const frame = requestAnimationFrame(() => warn(problem));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, base, changed];
    return () => {
      cancelAnimationFrame(frame);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== base && s !== changed);
    };
  }, [code]);
  return error;
}

type Props = { d: Desk; sidebar: ReactNode; topbar: ReactNode; children: ReactNode; classes: string; shade: ReactNode };
export function Root({ d, sidebar, topbar, children, classes, shade }: Props) {
  const [paused, pause] = useState(false);
  const [loaded, load] = useState<{ key: string; programs: Programs; error?: string }>();
  const personal = d.workspace.code ?? empty;
  const code = paused ? empty : personal;
  const active = !!Object.keys(personal).length;
  useEffect(() => { pause(false); }, [d.revision]);
  const data = useMemo(() => ({ issue: d.data?.issue ?? null, facts: d.data?.facts ?? [], partial: d.data?.partial ?? true,
    recovery: d.data?.recovery, input: d.liveInput }),
    [d.data,d.liveInput]);
  // A CSS-only edit must keep the same compiled functions and their live tool state.
  const key = useMemo(() => JSON.stringify([
    d.profile, Object.entries(code).filter(([name]) => name.endsWith('.tsx')).sort(([a],[b]) => a.localeCompare(b)),
  ]), [code, d.profile]);
  useEffect(() => {
    let stale = false;
    prepare(code, data).then(programs => !stale && load({ key, programs }))
      .catch(error => !stale && load({ key, programs: {}, error: String(error) }));
    return () => { stale = true; };
  }, [key]);
  const current = loaded?.key === key ? loaded : undefined;
  const styleError = useStyles(current && !current.error ? code : empty);
  const shell = useRef<HTMLDivElement>(null);
  // A personal background can be dark even with the light preference selected.
  useLayoutEffect(() => {
    const el = shell.current;
    if (!el) return;
    const rgb = getComputedStyle(el).backgroundColor.match(/^rgba?\((\d+), (\d+), (\d+)/);
    if (!rgb) { delete el.dataset.paper; return; }
    const [r,g,b] = rgb.slice(1).map(v => {
      const c = Number(v)/255;
      return c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055) ** 2.4;
    });
    el.dataset.paper = 0.2126*r + 0.7152*g + 0.0722*b < 0.18 ? 'dark' : 'light';
  }, [current, code, classes, d.workspace.accent]);
  const problem = current?.error || styleError;
  // Reparent the same page node when a new shell changes the DOM hierarchy.
  // The conversation, unsent input and open documents keep their React state.
  const [page] = useState(() => {
    const el = document.createElement('div');
    el.style.display = 'contents';
    return el;
  });
  const content = useMemo(() => <div style={{display:'contents'}} ref={el => { if (el) el.appendChild(page); }}/>,[page]);
  const value = { programs: current?.programs ?? {}, data };
  return <>
    <div data-live-boundary="">
      <div ref={shell} className={classes} data-color={d.workspace.accent} data-density={d.workspace.density}>
        <LiveContext.Provider value={value}>
          {shade}
          <Live name="App" parts={{ Sidebar: sidebar, Topbar: topbar, Tools: <Tools requested={d.requestedTool}/>, Content: content }}/>
          {createPortal(children,page)}
        </LiveContext.Provider>
      </div>
    </div>
    {active && <div role="group" aria-label="Personal version" className="live-rescue">
      {problem && <span role="alert">{problem.slice(0,160)}</span>}
      <button onClick={() => pause(!paused)} title={paused ? 'Resume personal changes' : 'Pause personal changes'}>
        {paused ? <PlayIcon/> : <PauseIcon/>}{paused ? 'Paused' : problem ? 'Fallback' : current ? 'Live' : 'Loading'} · v{d.revision}
      </button>
      <button aria-label="Open app files" onClick={() => d.openEditor(true)}><CodeIcon/></button>
      <button aria-label="Undo personal change" disabled={d.busy} onClick={() => { pause(false); void d.undo(); }}><ArrowUUpLeftIcon/></button>
    </div>}
    {d.editor && <div className="app editor-host"><CodeEditor d={d} close={() => d.openEditor(false)}/></div>}
  </>;
}
