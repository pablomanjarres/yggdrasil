import { ArrowUpIcon, BarricadeIcon, CaretDownIcon, KeyboardIcon, PlusIcon, SlidersHorizontalIcon,
  UserCircleDashedIcon } from '@phosphor-icons/react';
import { defaults } from '../../src/live/files';
import { backgroundColor } from '../../src/live/intent';
import { chartRequest, charts } from '../../src/live/chart';
import { themeWithBackground } from '../../src/live/palette';
import { shortcut } from '../../src/core/commands';
import { enabledPlugins } from '../../src/store';
import { hosted } from './host';
import { Grove } from './Grove';
import { ProductMark } from './ProductMark';
import { starters } from './rules';
import type { Desk } from './useDesk';

export function Composer({ d, title, compact, review }: { d: Desk; title: string; compact: boolean; review?: boolean }) {
  const { query, setQuery } = d;
  const enabled = enabledPlugins(d.workspace);
  const color = backgroundColor(query);
  const chart = chartRequest(query);
  async function send() {
    if (!query.trim() || d.busy) return;
    if (chart) {
      if (await d.addChart(chart)) setQuery(current => current === query ? '' : current);
      return;
    }
    if (color) {
      const css = d.workspace.code?.['theme.css'] ?? defaults['theme.css'];
      const next = themeWithBackground(css, color);
      if (css !== next && !await d.saveCode({ 'theme.css': next })) return;
      setQuery(current => current === query ? '' : current);
      d.setNotice({ text: 'Background ' + color + ' · Only you' });
      return;
    }
    if (hosted) { void d.ask(query); return; }
    const action = shortcut(query, enabled);
    if (action.kind === 'unknown') {
      d.setPage('bench');
      if (!d.askLocal.current?.(query)) d.attach.current?.('Workspace.jsx request',query);
      setQuery('');
      return;
    }
    if (action.kind === 'run') void d.refresh(d.key, action.id);
    if (action.kind === 'all') void d.refresh(d.key, '');
    if (action.kind === 'create') {
      void d.startTool(action.plugin, action.compact || d.workspace.density === 'compact', action.pin);
    }
    setQuery('');
  }
  return <section className="composer" aria-label="Workspace">
    <div className="review-title">
      {!compact && <Grove/>}
      <h1>{title}</h1>
    </div>
    <form onSubmit={e => { e.preventDefault(); send(); }}>
      <textarea id="request" aria-label="Request" placeholder={hosted ? 'Ask Rovo to change this workspace or build a tool…' :
        'Ask Claude to redesign the app or build a tool…'}
        value={query} onChange={e => { setQuery(e.target.value); }}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
        }}/>
      <div className="flex items-center gap-2">
        <button className="icon add" type="button" onClick={() => d.edit()} aria-label="Make a tool" title="Make a tool"><PlusIcon/></button>
        <button className="mode" type="button" onClick={() => d.setPanel('help')}>
          {chart ? <UserCircleDashedIcon/> : color ? <span className="size-3 rounded-full border" style={{ background: color }}/> :
            hosted ? <ProductMark product="rovo"/> : <KeyboardIcon weight="duotone"/>}
          {chart ? charts[chart].label : color ? 'Personal theme' : hosted ? 'Ask Rovo' : 'Shortcuts'}<CaretDownIcon/>
        </button>
        <div className="grow"/>
        <button className="submit" disabled={d.busy || !query.trim()} aria-label={chart ? 'Open personal chart' : color ? 'Apply background' : hosted ? 'Ask Rovo' : 'Run shortcut'}><ArrowUpIcon weight="bold"/></button>
      </div>
    </form>
    {!review && <div className="starters">
      {starters.map((plugin, i) => {
        const saved = enabled.find(p => p.name === plugin.name);
        return <button key={plugin.id} onClick={() => saved ? d.refresh(d.key, saved.id) : d.startTool(plugin)}>
          {i ? <UserCircleDashedIcon weight="duotone"/> : <BarricadeIcon weight="duotone"/>}{plugin.name}
        </button>;
      })}
      <button onClick={() => d.edit()}><SlidersHorizontalIcon weight="duotone"/>Custom tool</button>
    </div>}
  </section>;
}
