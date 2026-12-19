import { useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon, CopySimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { type Tool, validateTool, exportTool } from '../../../src/core/tools';
import { validateWorkspace } from '../../../src/store';
import { Options } from '../Options';
import { toggle } from '../rules';
import type { Desk } from '../useDesk';
import { deck, describeTool, duplicate, templates } from './engine';
import { Badge, Appearance } from './Appearance';
import { appearancesEqual, surfaces, widgets } from './layout';

export function Picker({ d }: { d: Desk }) {
  return <>
    <p>Choose a starting point. Each copy has its own rules.</p>
    {templates().map(t => <button className="option" key={t.id} onClick={() => d.configure(duplicate(t, deck(d.workspace)))}>
      <Badge t={t}/><span><strong>{t.kind === 'skill' ? 'Custom skill' : t.name}</strong>
        <small>{{ reply: 'Draft a response to a pasted post', pangram: 'Check a draft inside your workspace',
          length: 'Count words or characters locally', skill: 'Describe a new text transformation' }[t.kind]}</small></span><PlusIcon/>
    </button>)}
    <footer><button onClick={() => d.setPanel('import')}>Import plugin</button></footer>
  </>;
}

function Fields({ t, set }: { t: Tool; set: (tool: Tool) => void }) {
  switch (t.kind) {
    case 'skill': return <label>Instructions<textarea maxLength={500} value={t.instruction}
      onChange={e => set({ ...t, instruction: e.target.value })}/></label>;
    case 'reply': return <>
      <Options label="Tone" value={t.tone} choices={{ friendly: 'Friendly', direct: 'Direct', curious: 'Curious' }}
        select={tone => set({ ...t, tone })}/>
      <Options label="Language" value={t.language} choices={{ English: 'English', Spanish: 'Spanish' }}
        select={language => set({ ...t, language })}/>
      <label>Word goal<input type="number" min={10} max={250} value={t.words}
        onChange={e => set({ ...t, words: Number(e.target.value) })}/></label>
      <label><input type="checkbox" checked={t.question} onChange={() => set({ ...t, question: !t.question })}/> End with a question</label>
    </>;
    case 'length': return <>
      <Options label="Count" value={t.unit} choices={{ words: 'Words', characters: 'Characters' }}
        select={unit => set({ ...t, unit })}/>
      <label>Limit<input type="number" min={1} max={100000} value={t.limit}
        onChange={e => set({ ...t, limit: Number(e.target.value) })}/></label>
      <label><input type="checkbox" checked={t.readingTime}
        onChange={() => set({ ...t, readingTime: !t.readingTime })}/> Show reading time</label>
    </>;
    case 'pangram': return <>
      <fieldset><legend>Show scores</legend><div className="choices">{(['human','assisted','ai'] as const).map(key =>
        <button key={key} aria-pressed={t.show.includes(key)} onClick={() => set({ ...t, show: toggle(t.show, key) })}>
          {{ human: 'Human', assisted: 'AI-assisted', ai: 'AI-generated' }[key]}</button>)}</div></fieldset>
      <label>Human target (%)<input type="number" min={0} max={100} value={t.target}
        onChange={e => set({ ...t, target: Number(e.target.value) })}/></label>
    </>;
  }
}

export function Configure({ d }: { d: Desk }) {
  const [tool, setTool] = useState(d.tool!);
  const [sharing, setSharing] = useState(false);
  const [pane, setPane] = useState<'Interface' | 'Behavior'>(d.interfaceFirst ? 'Interface' : 'Behavior');
  const [copied, setCopied] = useState(false);
  const items = deck(d.workspace);
  const index = items.findIndex(t => t.id === tool.id);
  const [position, setPosition] = useState(index < 0 ? items.length : index);
  const others = items.filter(t => t.id !== tool.id);
  const tools = others.slice();
  tools.splice(position, 0, tool);
  const valid = validateTool(tool);
  const validation = validateWorkspace({ ...d.workspace, tools });
  const content = valid.ok && sharing ? exportTool(tool) : '';
  return <>
    <label>Name<input maxLength={48} value={tool.name} onChange={e => setTool({ ...tool, name: e.target.value })}/></label>
    <div className="choices panes">{(['Interface','Behavior'] as const).map(tab =>
      <button key={tab} aria-pressed={tab === pane} onClick={() => setPane(tab)}>{tab}</button>)}</div>
    {pane === 'Interface' ? <Appearance t={tool} set={setTool}/> : <Fields t={tool} set={setTool}/>}
    <div className="arrange">
      <label><input type="checkbox" checked={tool.enabled}
        onChange={() => setTool({ ...tool, enabled: !tool.enabled })}/> Enabled</label>
      <div className="grow"/>Step {position + 1}
      <button className="icon" aria-label="Move earlier" disabled={!position} onClick={() => setPosition(position - 1)}><ArrowUpIcon weight="bold"/></button>
      <button className="icon" aria-label="Move later" disabled={position >= others.length} onClick={() => setPosition(position + 1)}><ArrowDownIcon/></button>
    </div>
    {!valid.ok && <p role="alert">{valid.errors[0]}</p>}
    {valid.ok && !validation.ok && <p role="alert">{validation.errors[0]}</p>}
    <div className="actions">
      {index >= 0 && <>
        <button disabled={!validation.ok} onClick={() => d.configure(duplicate(tool, items))}><CopySimpleIcon/>Duplicate</button>
        <button onClick={() => d.preview({ ...d.workspace, tools: others })}><TrashIcon/>Remove</button>
      </>}
      <button disabled={!valid.ok} onClick={() => setSharing(!sharing)}>Share a copy</button>
    </div>
    {content && <>
      <p>Includes the settings and any skill instructions. Review before sharing.</p>
      <textarea aria-label="Tool JSON" readOnly value={content} onFocus={e => e.target.select()}/>
      <button className="small" onClick={async () => {
        try { await navigator.clipboard.writeText(content); setCopied(true); }
        catch { d.setNotice({ text: 'Select and copy the definition above.' }); }
      }}>{copied ? 'Copied' : 'Copy plugin'}</button>
    </>}
    <footer><button onClick={() => d.setPanel(null)}>Cancel</button>
      <button className="primary" disabled={!validation.ok || d.busy} onClick={() => d.preview({ ...d.workspace, tools })}>
        Preview changes</button></footer>
  </>;
}

export function ToolDiff({ d }: { d: Desk }) {
  const before = deck(d.workspace), after = deck(d.draft!.workspace);
  if (JSON.stringify(before) === JSON.stringify(after)) return null;
  return <div className="proposal">
    <h3>Widget preview</h3>
    <div className="tiles miniature">{widgets(after).map(t =>
      <div className={'tile ' + t.ui?.widget} key={t.id}><div className="face"><Badge t={t}/>{t.name}</div></div>)}
      {!widgets(after).length && 'No widgets'}
    </div>
    <h3>Your workflow</h3>
    {after.map((t,i) => {
      const prev = before.find(p => p.id === t.id);
      const changed = !prev || !appearancesEqual(t, prev);
      return <div key={t.id}>
        <strong>{i + 1}. {t.name} · {prev ? (t.enabled ? 'On' : 'Off') : 'New'}</strong>
        {changed && prev && (prev.name !== t.name || describeTool(prev) !== describeTool(t)) &&
          <p><s>{prev.name} · {describeTool(prev)}</s></p>}
        {t.enabled && <p>{describeTool(t)}</p>}
        {t.enabled && <small>{surfaces(t)}</small>}
      </div>;
    })}
    {before.filter(p => !after.some(t => t.id === p.id)).map(t => <p key={t.id}>Remove {t.name}</p>)}
    <p>This changes your workflow. No step runs until you start it.</p>
  </div>;
}
