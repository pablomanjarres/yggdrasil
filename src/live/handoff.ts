// Generates a personal tool that charts the owners on one side of a Jira dependency
// and drafts an editable notice for each owner. Nothing is sent: drafts stay in the tool.
export type HandoffDirection = 'blocks' | 'blockedBy';

// Placeholders: {name} owner, {root} selected issue, {keys} linked keys, {open} root state,
// and singular/plural verbs {is} {has} {waits} {blocks} {it}.
const COPY: Record<HandoffDirection, Record<string, string>> = {
  blocks: {
    title: 'Who is waiting on this issue?',
    noun: 'waiting',
    empty: 'No visible open issues are waiting on {root}.',
    done: '{root} is done, so it no longer blocks other issues. No notices are drafted.',
    owner: 'Hi {name}, heads-up: {root}{open} blocks {keys}, which {is} assigned to you.',
    unassigned: 'Triage needed: {keys} {waits} on {root} and {has} no assignee. Please assign an owner.',
    unknown: 'Owner unknown: {keys} {waits} on {root}, but the assignee could not be read. Please confirm who owns {it}.',
  },
  blockedBy: {
    title: 'Who is blocking this issue?',
    noun: 'blocking',
    empty: 'No visible open issues are blocking {root}.',
    done: '{root} is done. No update requests are drafted.',
    owner: 'Hi {name}, {root} is blocked by {keys}, which {is} assigned to you. Could you share the current status and what is needed to resolve {it}?',
    unassigned: 'Triage needed: {keys} {blocks} {root} and {has} no assignee. Please assign an owner.',
    unknown: 'Owner unknown: {keys} {blocks} {root}, but the assignee could not be read. Please confirm who owns {it}.',
  },
};

const SOURCE = String.raw`
const OPEN = ['new', 'indeterminate'];
const LABEL = { unassigned: 'Unassigned', unknown: 'Owner unknown' };
const RANK = { owner: 0, unassigned: 1, unknown: 2 };

function part(key) {
  const m = /^(.*)-(\d+)$/.exec(key);
  return m ? [m[1], Number(m[2])] : [key, 0];
}
function byKey(a, b) {
  const x = part(a), y = part(b);
  return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1];
}
function join(keys) {
  return keys.length < 2 ? keys.join('') : keys.slice(0, -1).join(', ') + ' and ' + keys[keys.length - 1];
}
function fill(text, vars) {
  return text.replace(/\{(\w+)\}/g, (all, name) => name in vars ? vars[name] : all);
}

export default function Handoff({ issue, facts, partial, waitingOnThis, blockingThis, afterFix }) {
  const [selected, select] = useState(null);
  const [drafts, setDrafts] = useState({});
  const root = issue && issue.key ? String(issue.key) : '';
  if (!root) return <section aria-label={COPY.title}><h3>{COPY.title}</h3><p style={muted}>Open an issue to see its owners.</p></section>;

  const open = DIRECTION === 'blocks' ? waitingOnThis : blockingThis;
  const unread = (facts || []).filter(f => f.direction === DIRECTION &&
    !OPEN.includes(f.statusCategory) && f.statusCategory !== 'done').map(f => f.key);
  const groups = {};
  for (const f of open) {
    const name = typeof f.assignee === 'string' ? f.assignee.trim() : '';
    const kind = name ? 'owner' : f.assignee === null ? 'unassigned' : 'unknown';
    const id = kind === 'owner' ? 'owner:' + name : kind;
    (groups[id] = groups[id] || { id, kind, name: name || LABEL[kind], keys: [], summaries: {} }).keys.push(String(f.key));
    groups[id].summaries[f.key] = f.summary ? String(f.summary) : '';
  }
  const list = Object.values(groups).map(g => ({ ...g, keys: g.keys.sort(byKey) }))
    .sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.keys.length - a.keys.length || (a.name < b.name ? -1 : 1));
  const most = Math.max(1, ...list.map(g => g.keys.length));
  const current = list.find(g => g.id === selected);
  const summary = issue.summary ? root + ' (' + issue.summary + ')' : root;
  const vars = { root, name: '', keys: '', open: OPEN.includes(issue.statusCategory) ? ' is still open and' : '' };
  const draft = g => fill(COPY[g.kind], { ...vars, root: summary, name: g.name, keys: join(g.keys),
    ...(g.keys.length > 1 ? { is: 'are', has: 'have', waits: 'wait', blocks: 'block', it: 'them' }
      : { is: 'is', has: 'has', waits: 'waits', blocks: 'blocks', it: 'it' }) });
  const remaining = DIRECTION === 'blocks' && current ? afterFix.stillBlocked
    .filter(f => current.keys.includes(f.key))
    .map(f => ' ' + f.key + ' would still be blocked by ' + join(f.otherBlockers) + '.').join('') : '';
  const text = current ? (current.id in drafts ? drafts[current.id] : draft(current) + remaining) : '';

  const warnings = [];
  if (partial) warnings.push('Some links could not be read. Showing visible issues only, so counts may be low.');
  if (unread.length) warnings.push('Status unknown for ' + join(unread.sort(byKey)) + '. Not counted. Check them in Jira.');

  return <section aria-label={COPY.title} style={{ display: 'grid', gap: '8px' }}>
    <h3 style={{ margin: 0 }}>{COPY.title}</h3>
    {issue.statusCategory === 'done' ? <p role="status" style={note}>{fill(COPY.done, vars)}</p> : <>
      <output aria-live="polite">{open.length} <small style={muted}>{open.length === 1 ? 'issue' : 'issues'} {COPY.noun} · {list.length} {list.length === 1 ? 'group' : 'groups'}</small></output>
      {warnings.map(w => <p key={w} role="status" style={note}>{w}</p>)}
      {list.length ? <div role="group" aria-label="Owners">{list.map(g => {
        const on = g.id === selected;
        return <button key={g.id} aria-expanded={on} aria-label={g.name + ', ' + g.keys.length + ' open'}
          onClick={() => select(on ? null : g.id)} style={{ display: 'block', width: '100%', textAlign: 'left', margin: '4px 0', padding: '6px 8px',
            borderRadius: '8px', color: 'var(--ink)', background: on ? 'var(--wash)' : 'transparent', border: '1px solid ' + (on ? 'var(--brand)' : 'var(--border)') }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '13px' }}>
            <span style={g.kind === 'owner' ? {} : { fontStyle: 'italic' }}>{g.name}</span><strong>{g.keys.length}</strong>
          </span>
          <span style={{ display: 'block', height: '6px', marginTop: '4px', borderRadius: '3px', background: 'var(--hover)' }}>
            <span style={{ display: 'block', height: '6px', borderRadius: '3px', width: Math.round(g.keys.length / most * 100) + '%',
              background: g.kind === 'owner' ? 'var(--brand)' : 'var(--muted)' }}/>
          </span>
        </button>;
      })}</div> : <p style={muted}>{fill(COPY.empty, vars)}</p>}
      {current ? <div style={{ display: 'grid', gap: '6px', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
        <ul aria-label={'Issues for ' + current.name} style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
          {current.keys.map(k => <li key={k}><strong>{k}</strong>{current.summaries[k] ? ' · ' + current.summaries[k] : ''}</li>)}
        </ul>
        <label>Draft for {current.name}
          <textarea rows={5} style={{ font: 'inherit', fontSize: '13px' }} value={text} onChange={e => setDrafts(d => ({ ...d, [current.id]: e.target.value }))}/>
        </label>
        <small style={muted}>Not sent. Drafts clear when you switch issues.</small>
        {current.id in drafts ? <button onClick={() => setDrafts(d => { const n = { ...d }; delete n[current.id]; return n; })}>Reset draft</button> : null}
      </div> : list.length ? <p style={muted}>Select a bar to see its issues and a draft.</p> : null}
    </>}
  </section>;
}
const muted = { margin: 0, color: 'var(--muted)', fontSize: '13px' };
const note = { margin: 0, padding: '6px 9px', borderRadius: '8px', fontSize: '13px', background: 'var(--wash)', color: 'var(--ink)', border: '1px solid var(--border)' };
`;

export function handoffSource(direction: HandoffDirection): string {
  if (!Object.hasOwn(COPY, direction)) throw new Error('Unsupported direction');
  return 'const DIRECTION = ' + JSON.stringify(direction) + ';\nconst COPY = ' + JSON.stringify(COPY[direction], null, 2) + ';\n' + SOURCE.trimStart();
}
