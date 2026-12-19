import { useState } from 'react';
import { Check, LockKeyhole } from 'lucide-react';
import { evaluate, validatePlugin, type Plugin, type PluginField } from '../../src/core';
import type { Workspace } from '../../src/store';
import { changedRule, describe, orderOf, saveRule, starters, toggle } from './rules';
import { Matches } from './Results';
import type { Desk } from './useDesk';

export function Options<T extends string>({ label, value, choices, select }: {
  label: string; value: T; choices: Record<T, string>; select: (value: T) => void;
}) {
  return <fieldset><legend>{label}</legend>
    <div className="choices">{(Object.keys(choices) as T[]).map(k =>
      <button type="button" key={k} aria-pressed={value === k} onClick={() => select(k)}>{choices[k]}</button>)}</div>
  </fieldset>;
}

export function ToolEditor({ d }: { d: Desk }) {
  const [plugin, set] = useState<Plugin>(() => d.editing ?? { ...starters[0], name: '', id: '' });
  const { workspace } = d;
  const original = workspace.plugins.find(p => p.id === plugin.id);
  const base = d.draft?.workspace.plugins.includes(plugin) ? d.draft.workspace : workspace;
  const [pin, setPin] = useState(!plugin.id || orderOf(base)[0] === plugin.id);
  const [compact, setCompact] = useState(base.density === 'compact');
  const [error, setError] = useState('');
  const columns: PluginField[] = ['key', 'assignee', 'status', 'summary'];
  function submit() {
    const name = plugin.name.trim();
    const id = plugin.id || name.toLowerCase().replace(/ +/g, '-').replace(/^([0-9])/, 'tool-$1').slice(0, 40).replace(/-$/, '');
    if (workspace.plugins.some(p => p !== original && (p.name.toLowerCase() === name.toLowerCase() || p.id === id))) {
      setError('A tool with this name or ID exists. Choose another name.'); return;
    }
    const result = validatePlugin({ ...plugin, name, id, version: original ? original.version + 1 : plugin.version });
    if (!result.ok) { setError('Use letters, digits and single spaces for the name.'); return; }
    void d.preview(saveRule(base, result.plugin, pin, compact));
  }
  return <form onSubmit={e => { e.preventDefault(); submit(); }}>
    <label>Tool name<input required autoFocus maxLength={48} placeholder="e.g. Release blockers" value={plugin.name}
      onChange={e => set({ ...plugin, name: e.target.value })}/></label>
    <Options label="Which linked issues?" value={plugin.relation}
      choices={{ blockedBy: 'Blocking this issue', blocks: 'Blocked by this issue', any: 'All links' }}
      select={relation => set({ ...plugin, relation })}/>
    <Options label="Status" value={plugin.status} choices={{ open: 'Open', done: 'Done', any: 'Any' }}
      select={status => set({ ...plugin, status })}/>
    <Options label="Assignee" value={plugin.assignee} choices={{ any: 'Anyone', assigned: 'Assigned', unassigned: 'Unassigned' }}
      select={assignee => set({ ...plugin, assignee })}/>
    <fieldset><legend>Show fields</legend><div className="choices">{columns.map(field =>
      <button type="button" key={field} aria-pressed={plugin.fields.includes(field)} disabled={field === 'key'}
        onClick={() => set({ ...plugin, fields: toggle(plugin.fields, field) })}>
        {plugin.fields.includes(field) && <Check/>}{field === 'key' ? 'Issue key' : field[0].toUpperCase() + field.slice(1)}
      </button>)}</div></fieldset>
    <Options label="Results" value={plugin.view} choices={{ list: 'List', count: 'Count' }}
      select={view => set({ ...plugin, view })}/>
    <div className="flex flex-wrap gap-5">
      <label><input type="checkbox" checked={pin} onChange={() => setPin(!pin)}/> Pin first</label>
      <label><input type="checkbox" checked={compact} onChange={() => setCompact(!compact)}/> Compact rows</label>
    </div>
    {error && <p role="alert">{error}</p>}
    <footer><button className="primary" disabled={d.busy}>Preview</button></footer>
  </form>;
}

function changes(before: Workspace, next: Workspace) {
  const lines: string[] = [];
  if (before.density !== next.density) lines.push('Row spacing → ' + next.density);
  if (before.accent !== next.accent) lines.push('Accent → ' + next.accent);
  if (before.plugins.length > next.plugins.length) lines.push('Remove all saved tools');
  if (orderOf(before).join() !== orderOf(next).join() && next.plugins.length) {
    lines.push('Tool order → ' + orderOf(next).map(id => next.plugins.find(p => p.id === id)?.name).join(', '));
  }
  for (const p of next.plugins) {
    for (const key of ['hidden', 'disabled'] as const) {
      if (before[key].includes(p.id) !== next[key].includes(p.id)) {
        const action = key === 'hidden' ? 'Hide' : 'Disable';
        lines.push((next[key].includes(p.id) ? action : key === 'hidden' ? 'Show' : 'Enable') + ' ' + p.name);
      }
    }
  }
  return lines;
}

export function Preview({ d }: { d: Desk }) {
  if (!d.draft || !d.data) return null;
  const next = d.draft.workspace, facts = d.data.facts;
  const changed = next.plugins.filter(p => changedRule(d.workspace, { ...next, plugins: [p] }));
  const expired = d.revision !== d.draft.baseRevision || d.draft.expiresAt <= Date.now();
  return <>
    <p className="privacy"><LockKeyhole/>Only you · {d.key} · v{d.draft.baseRevision} → v{d.draft.baseRevision + 1}</p>
    {changes(d.workspace, next).map(line => <p key={line}>{line}</p>)}
    <div data-density={next.density} data-color={next.accent}>
      {changed.map(p => {
        const old = d.workspace.plugins.find(o => o.id === p.id);
        const before = old ? evaluate(old, facts).rows : facts;
        const after = evaluate(p, facts).rows;
        const removed = before.filter(o => !after.some(n => o.key === n.key));
        const added = after.filter(o => !before.some(n => o.key === n.key));
        return <section key={p.id} className="preview">
          <h3>{p.name}</h3><p>{describe(p)} · {p.view}</p>
          <p>Before · {before.map(row => row.key).join(', ') || 'None'}</p>
          <h4>After · {after.length}</h4>
          <Matches d={d} plugin={p} preview/>
          {!!removed.length && <p>Filtered out · {removed.map(o => o.key).join(', ')}</p>}
          {!!added.length && <p>Added · {added.map(o => o.key).join(', ')}</p>}
          <p>Displays {p.fields.join(', ')}.</p>
        </section>;
      })}
    </div>
    <p>Reads this issue and linked issue keys, links, summaries, statuses and assignees. No Jira edits.</p>
    {expired && <p role="alert">Draft is stale. Discard and preview again.</p>}
    <footer>
      <button onClick={d.discard}>Discard</button>
      {changed.length === 1 && <button onClick={() => d.edit(changed[0])}>Edit</button>}
      <button className="primary" disabled={expired || d.busy} onClick={d.apply}>Apply to me</button>
    </footer>
  </>;
}
