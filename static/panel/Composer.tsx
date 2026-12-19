import { useState } from 'react';
import { ArrowUpIcon, BarricadeIcon, CaretDownIcon, KeyboardIcon, PlusIcon, SlidersHorizontalIcon,
  UserCircleDashedIcon } from '@phosphor-icons/react';
import { shortcut } from '../../src/core/commands';
import { enabledPlugins } from '../../src/store';
import { hosted } from './host';
import { Grove } from './Grove';
import { ProductMark } from './ProductMark';
import { starters } from './rules';
import type { Desk } from './useDesk';

export function Composer({ d }: { d: Desk }) {
  const { query, setQuery } = d;
  const [unrecognized, setUnrecognized] = useState('');
  const enabled = enabledPlugins(d.workspace);
  function send() {
    if (!query.trim() || d.busy) return;
    if (hosted) { void d.ask(query); return; }
    const action = shortcut(query, enabled);
    if (action.kind === 'unknown') { setUnrecognized(query); return; }
    if (action.kind === 'run') void d.refresh(d.key, action.id);
    if (action.kind === 'all') void d.refresh(d.key, '');
    if (action.kind === 'create') {
      void d.startTool(action.plugin, action.compact || d.workspace.density === 'compact', action.pin);
    }
    setQuery('');
  }
  return <section className="composer" aria-label="Workspace">
    <Grove/>
    <h1>What can I help you ship?</h1>
    <form onSubmit={e => { e.preventDefault(); send(); }}>
      <textarea id="request" aria-label="Request" placeholder={hosted ? 'Ask Rovo about this issue or describe a new tool…' :
        'Try “Who owns the open blockers?” or run a saved tool…'}
        value={query} onChange={e => { setQuery(e.target.value); setUnrecognized(''); }}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
        }}/>
      <div className="flex items-center gap-2">
        <button className="icon add" type="button" onClick={() => d.edit()} aria-label="Make a tool" title="Make a tool"><PlusIcon/></button>
        <button className="mode" type="button" onClick={() => d.setPanel('help')}>
          {hosted ? <ProductMark product="rovo"/> : <KeyboardIcon weight="duotone"/>}{hosted ? 'Ask Rovo' : 'Shortcuts'}<CaretDownIcon/>
        </button>
        <div className="grow"/>
        <button className="submit" disabled={d.busy || !query.trim()} aria-label={hosted ? 'Ask Rovo' : 'Run shortcut'}><ArrowUpIcon weight="bold"/></button>
      </div>
    </form>
    {unrecognized && query === unrecognized && <p className="hint" role="status">Local mode uses fixed shortcuts. <button onClick={() => d.setPanel('help')}>
      See supported requests</button> or <button onClick={() => d.edit()}>make a tool</button>.</p>}
    <div className="starters">
      {starters.map((plugin, i) => {
        const saved = enabled.find(p => p.name === plugin.name);
        return <button key={plugin.id} onClick={() => saved ? d.refresh(d.key, saved.id) : d.startTool(plugin)}>
          {i ? <UserCircleDashedIcon weight="duotone"/> : <BarricadeIcon weight="duotone"/>}{plugin.name}
        </button>;
      })}
      <button onClick={() => d.edit()}><SlidersHorizontalIcon weight="duotone"/>Custom tool</button>
    </div>
  </section>;
}
