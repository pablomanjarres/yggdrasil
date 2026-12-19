import { useState } from 'react';
import { CheckIcon, CopyIcon, EyeIcon, EyeSlashIcon, PencilSimpleIcon, PlayIcon, PlusIcon, PushPinIcon, PuzzlePieceIcon,
  ShareNetworkIcon } from '@phosphor-icons/react';
import { parsePlugin } from '../../src/core';
import { defaultWorkspace, enabledPlugins } from '../../src/store';
import { copyForInstall, describe, orderOf, share, toggle } from './rules';
import { Options } from './Options';
import { parseTool } from '../../src/core/tools';
import { deck, describeTool, duplicate } from './bench/engine';
import { hosted } from './host';
import type { Desk } from './useDesk';

export function Library({ d }: { d: Desk }) {
  const w = d.workspace;
  const order = orderOf(w);
  return <section className="library">
    <div className="section-heading"><h1>My tools</h1><div className="grow"/>
      <button className="primary" onClick={() => d.edit()}><PlusIcon/>New tool</button>
    </div>
    <p>Personal workspace · v{d.revision}</p>
    {!order.length && <p className="empty">Preview a tool and choose Apply to me to save it here.</p>}
    {order.map((id, i) => {
      const p = w.plugins.find(plugin => plugin.id === id)!;
      const hidden = w.hidden.includes(id), disabled = w.disabled.includes(id);
      return <article key={id}>
        <h2><PuzzlePieceIcon weight="duotone"/>{p.name} <small>v{p.version}</small></h2>
        <p>{describe(p)} · {p.view} {hidden && '· Hidden'} {disabled && '· Disabled'}</p>
        <div className="actions">
          {!disabled && <button onClick={() => d.refresh(d.key, p.id)}><PlayIcon weight="fill"/>Run</button>}
          <button onClick={() => d.edit(p)}><PencilSimpleIcon/>Refine</button>
          {i > 0 && <button onClick={() => d.preview({ ...w, order: [id, ...order.filter(x => x !== id)] })}>
            <PushPinIcon/>Pin first</button>}
          <button onClick={() => d.preview({ ...w, hidden: toggle(w.hidden, id) })}>
            {hidden ? <EyeIcon/> : <EyeSlashIcon/>}{hidden ? 'Show' : 'Hide'}</button>
          <button onClick={() => d.preview({ ...w, disabled: toggle(w.disabled, id) })}>
            {disabled ? 'Enable' : 'Disable'}</button>
          <button onClick={() => { d.setEditing(p); d.setPanel('share'); }}><ShareNetworkIcon/>Share a copy</button>
        </div>
      </article>;
    })}
    <h3>Agent shortcuts</h3>
    <p>Hiding a shortcut keeps it available to the agent. Disabling it stops it from running.</p>
    {enabledPlugins(w).map(p => <button key={p.id} className="small" onClick={() => d.refresh(d.key, p.id)}>Run {p.name}</button>)}
  </section>;
}

export function Settings({ d }: { d: Desk }) {
  const [workspace, set] = useState(d.workspace);
  return <>
    <p>Personal workspace · v{d.revision}</p>
    <Options label="Row spacing" value={workspace.density} choices={{ comfortable: 'Comfortable', compact: 'Compact' }}
      select={density => set({ ...workspace, density })}/>
    <Options label="Accent" value={workspace.accent} choices={{ pine: 'Pine', blue: 'Blue', plum: 'Plum' }}
      select={accent => set({ ...workspace, accent })}/>
    <footer>
      <button onClick={() => d.preview(defaultWorkspace())}>Reset my workspace</button>
      <button className="primary" onClick={() => d.preview(workspace)}>Preview</button>
    </footer>
  </>;
}

export function Share({ d }: { d: Desk }) {
  const [copied, setCopied] = useState(false);
  const content = share(d.editing!);
  return <>
    <p>Includes this rule and its name. Your results and settings stay private.</p>
    <textarea aria-label="Plugin definition" readOnly value={content} onFocus={e => e.target.select()} />
    <footer><button className="primary" onClick={async () => {
      try { await navigator.clipboard.writeText(content); setCopied(true); }
      catch { d.setNotice({ text: 'Select the definition above and copy it manually.' }); }
    }}>{copied ? <CheckIcon/> : <CopyIcon/>}{copied ? 'Copied' : 'Copy plugin'}</button></footer>
  </>;
}

export function Import({ d }: { d: Desk }) {
  const [text, set] = useState('');
  const result = parsePlugin(text);
  const personal = parseTool(text);
  const tool = !hosted && personal.ok ? duplicate(personal.tool, deck(d.workspace)) : null;
  if (tool) return <>
    <textarea aria-label="Plugin JSON" value={text} onChange={e => set(e.target.value)}/>
    <h3>{tool.name}</h3><p>{describeTool(tool)}</p>
    <p>Check the instructions before enabling an imported tool. This creates an independent copy.</p>
    <footer><button className="primary" onClick={() => d.configure({ ...tool, enabled: false })}>Review tool</button></footer>
  </>;
  const copy = result.ok ? copyForInstall(result.plugin, d.workspace.plugins) : undefined;
  return <>
    <p>Paste a plugin definition. Changes to your copy stay yours.</p>
    <textarea placeholder="Paste JSON here" aria-label="Plugin JSON" value={text} onChange={e => set(e.target.value)}/>
    {text && !result.ok && <p role="alert">{result.errors[0]}</p>}
    {result.ok && copy && <p>Install as {copy.name} · {copy.id}. {copy.id !== result.plugin.id && 'Your existing tool stays unchanged.'}</p>}
    <footer><button className="primary" disabled={!copy} onClick={() => copy && d.startTool(copy)}>Preview copy</button></footer>
  </>;
}
