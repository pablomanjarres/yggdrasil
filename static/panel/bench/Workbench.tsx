import { Live } from '../live/Live';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpIcon, StopCircleIcon, GitBranchIcon, PlusIcon, SlidersHorizontalIcon, MagicWandIcon, FlowArrowIcon, XIcon } from '@phosphor-icons/react';
import type { Tool } from '../../../src/core/tools';
import type { Desk } from '../useDesk';
import { Grove } from '../Grove';
import { Widgets } from './Widgets';
import { Modes } from './ModePicker';
import { Thread } from './Thread';
import { Badge } from './Appearance';
import { appearance, workflow } from './layout';
import { deck, external } from './engine';
import { focused, presets, readModes, type Mode } from './modes';
import { StudioView, CanvasButton, Disclosure } from '../studio/StudioView';
import { useThread } from './useThread';

const example = 'We spent a full morning trying to reproduce a checkout bug. The test database kept returning a successful refund because the first request had already gone through. Running two requests at once exposed the problem. Both could pass the duplicate check before either saved its result. We added a regression test for overlapping requests and moved the check into the same transaction as the refund.';
const idea = 'Add a Release notes skill that turns input into three changelog bullets. Give it a wide plum widget with a branch icon, pin it in the sidebar, and run it manually only.';

export function Workbench({ d }: { d: Desk }) {
  const [mode, setMode] = useState(presets[0]);
  const [custom, setCustom] = useState(() => readModes(d.profile));
  const [input, setInput] = useState('');
  const [target, setTarget] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const all = deck(d.workspace);
  const tools = focused(all,mode);
  const active = tools.filter(t => t.enabled);
  const sequence = workflow(tools);
  const plugin = active.find(t => t.id === target);
  const plan = target === '/change', chain = target === '/workflow';
  const session = useThread(d,mode,all,active);
  const { pending, busy, source, studio, turns, pin, providers } = session;
  useEffect(() => {
    d.askLocal.current = text => {
      if (busy || !providers.model) return false;
      void session.send(text, 'chat', text);
      return true;
    };
    return () => { d.askLocal.current = null; };
  }, [session]);
  useEffect(() => { d.setLiveInput(input || source); }, [input, source]);
  const empty = !turns.length && !studio.open;
  const suggestion = active.find(t => t.id === pin && !appearance(t).shortcut);
  const action: 'chat' | 'plan' | Tool[] = plan ? 'plan' : chain ? sequence : plugin ? [plugin] : 'chat';
  const services = Array.isArray(action) ? external(action) : 'Claude';
  const canRun = !!input.trim() || (Array.isArray(action) && !!source);
  const choose = (id = '') => {
    menu.current?.close();
    setTarget(id);
    requestAnimationFrame(() => field.current?.focus());
  };
  const change = (next: Mode) => { setMode(next); choose(); };
  function save(modes: Mode[], next: Mode) {
    try {
      localStorage.setItem('ygg.modes.' + d.profile,JSON.stringify(modes));
      setCustom(modes); change(next);
    } catch { d.setNotice({ text: 'Could not save this mode in browser storage.' }); }
  }
  useEffect(() => {
    if (!d.shortcut) return;
    if (!active.some(t => t.id === d.shortcut)) setMode(presets[0]);
    choose(d.shortcut); d.selectShortcut('');
  }, [d.shortcut]);
  useEffect(() => {
    if (d.page === 'bench') bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [turns, pending, d.page]);
  function submit(selected = action) {
    if (busy) return;
    const fromReply = !input.trim() && Array.isArray(selected);
    const text = fromReply ? source : input;
    if (!text.trim() || (Array.isArray(selected) && !selected.length)) return;
    const label = fromReply ? 'Run ' + (selected.length === 1 ? selected[0].name : 'workflow') + ' on the last result' : text;
    void session.send(text,selected,label);
    setInput(''); setTarget('');
  }
  useEffect(() => {
    d.attach.current = (title, text) => {
      const prefix = (input ? input + '\n\n' : '') + '[' + title + ']\n';
      const room = 12000 - prefix.length;
      if (room < 80) {
        d.setNotice({ text: 'Shorten the message before attaching more context.' });
        return;
      }
      const shortened = text.length > room;
      setInput(prefix + (shortened ? text.slice(0, room - 40) + '\n[… truncated]' : text));
      if (shortened) d.setNotice({ text: 'Excerpt added. Select a smaller section to send it in full.' });
      if (window.innerWidth <= 900) d.setSurface(null);
      choose();
    };
    return () => { d.attach.current = null; };
  });
  const changeRequest = (value: string) => { setInput(value); choose('/change'); };
  const reuse = (text: string) => { setInput(text.slice(0,12000)); choose(); };
  const refine = (t: Tool) => changeRequest('Change ' + t.name + ' to ');
  return <div className={'harness' + (empty ? ' fresh' : studio.open ? ' composing' : '')} hidden={d.page !== 'bench'}>
    <Live name="Chat" parts={{
      Widgets: <>{studio.open ? <StudioView studio={studio} busy={busy}/> : <Widgets tools={tools} input={input || source} latest={input ? [] : session.latest} busy={busy}
      add={d.create} customize={() => d.setPanel('layout')} edit={t => d.configure(t,true)} choose={t => choose(t.id)}
      run={t => input.trim() || source ? submit([t]) : choose(t.id)}/>}</>,
      Conversation: <>{empty ? <Live name="Welcome" parts={{ Grove: <Grove/> }} values={{ mode: mode === presets[0] ? '' : mode.name, instruction: mode.instruction }}/> : <div className="thread-scroll">
        <Thread session={session} tools={active} reuse={reuse} refine={refine}/>
        {suggestion && <div className="suggest">
          <p>You ran {suggestion.name} twice on its own. Pin it to your sidebar?</p>
          <button className="small" onClick={() => {
            const pinned = all.map(t => t.id === suggestion.id ? { ...t, ui: { ...appearance(t), shortcut: true } } : t);
            void d.preview({ ...d.workspace, tools: pinned });
          }}>Preview shortcut</button>
          <button className="small" onClick={session.dismiss}>Dismiss suggestion</button>
        </div>}
        <div ref={bottom}/>
      </div>}</>,
      Composer: <><Live name="Composer" parts={{
      Selection: <>{(plan || plugin || chain) && <div className="selection">
            {plugin ? <Badge t={plugin}/> : plan ? <MagicWandIcon weight="duotone"/> : <FlowArrowIcon/>}
            <span>{plugin?.name ?? (plan ? 'Change harness' : sequence.map(t=>t.name).join(' → '))}</span>
            <button className="icon" aria-label="Back to chat" onClick={() => choose()}><XIcon/></button>
          </div>}</>,
      Field: <><textarea aria-label="Message" ref={field} value={input} rows={2} maxLength={plan ? 1000 : 12000}
            placeholder={plan ? 'Describe a widget, skill or layout change…' : plugin || chain ?
              source ? 'Use the last result or paste text…' : 'Paste text to run…' : studio.open ? 'Ask for an edit or change the layout…' : 'Message Yggdrasil…'}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
              if (e.key === 'Escape') choose();
            }} onChange={e => setInput(e.target.value)}/></>,
      Actions: <><button className="icon" aria-label="Choose a tool" title="Choose a tool" onClick={() => menu.current?.showModal()}><PlusIcon/></button>
            <Modes selected={mode} custom={custom} choose={change} save={save} tools={all} disabled={busy}/>
            <div className="grow"/>
            <CanvasButton studio={studio} busy={busy}/>
            <button className="small reshape" title="Change harness" aria-label="Change harness" onClick={() => choose('/change')}>
              <MagicWandIcon weight="duotone"/><span>Change harness</span></button>
            {pending ? <button className="submit" aria-label="Stop" onClick={session.stop}><StopCircleIcon/></button> :
              <button className="submit" aria-label="Send" disabled={busy || !canRun || (chain && !sequence.length)}
                onClick={() => submit()}><ArrowUpIcon weight="bold"/></button>}</>,
      Usage: <><p className="usage">{plan ? 'App edits go live for you. Plugin changes open a preview.' :
          Array.isArray(action) ? (services ? 'Sends text to ' + services + '. Nothing is posted.' : 'Runs locally.') :
          providers.model ? <Disclosure studio={studio} connected={providers.pangram}/> : 'Claude unavailable · Local tools still work'}</p></>,
      Ideas: <>{empty && <div className="ideas">
          <button onClick={() => reuse('Write a LinkedIn post about catching a double refund with two simultaneous requests. Put a photo after the first paragraph and track it with Pangram.')}>Draft a post</button>
          <button onClick={() => reuse(example)}>Load example</button>
          <button onClick={() => changeRequest(idea)}><GitBranchIcon/>Add a release notes widget</button>
        </div>}</>,
    }}/></>,
    }}/>
    <dialog ref={menu} aria-label="Choose a tool" onClick={e => { if (e.target === menu.current) menu.current.close(); }}>
      <div className="panel tool-menu">
        <div className="section-heading"><h2>{mode.name} tools</h2>
          <button className="icon" onClick={() => menu.current?.close()} aria-label="Close tools"><XIcon/></button></div>
        {tools.map(t => <div className="face" key={t.id}>
          <button className="option" disabled={!t.enabled} onClick={() => choose(t.id)}><Badge t={t}/>{t.name}
            <small>{!t.enabled ? 'Disabled' : external([t]) || 'Local'}</small></button>
          <button className="icon" aria-label={'Configure ' + t.name} onClick={() => { menu.current?.close(); d.configure(t); }}>
            <SlidersHorizontalIcon/></button>
        </div>)}
        <button className="option" disabled={!sequence.length} onClick={() => choose('/workflow')}>
          <FlowArrowIcon/><span>Run workflow<small>{sequence.map(t=>t.name).join(' → ') || 'No automatic steps'}</small></span></button>
        <footer>
          <button onClick={() => { menu.current?.close(); d.setPanel('import'); }}>Import plugin</button>
          <button onClick={() => { menu.current?.close(); d.create(); }}><PlusIcon/>Add plugin</button>
        </footer>
      </div>
    </dialog>
  </div>;
}
