import { useState } from 'react';
import Markdown from 'markdown-to-jsx';
import { CopyIcon, FileTextIcon, CheckIcon, ArrowUpRightIcon, CircleNotchIcon, ArrowBendDownLeftIcon } from '@phosphor-icons/react';
import type { Tool } from '../../../src/core/tools';
import { Trace } from './Trace';
import type { useThread } from './useThread';
import type { Studio } from '../studio/useStudio';

function Reply({ text, use }: { text: string; use: () => void }) {
  const [copied, set] = useState(false);
  return <>
    <div className="prose-chat">
      <Markdown options={{ disableParsingRawHTML: true, overrides: {
        img: () => null, a: { props: { target: '_blank', rel: 'noopener noreferrer' } },
      } }}>{text}</Markdown>
    </div>
    <div className="reply-controls">
      <button className="small" onClick={async e => {
        const block = e.currentTarget.parentElement?.previousElementSibling;
        try { await navigator.clipboard.writeText(text); set(true); }
        catch { if (block) window.getSelection()?.selectAllChildren(block); }
      }}>{copied ? <CheckIcon/> : <CopyIcon/>}{copied ? 'Copied' : 'Copy'}</button>
      <button className="small" onClick={use}><ArrowBendDownLeftIcon/>Use as input</button>
    </div>
  </>;
}

// A reply's link reopens the draft it changed, under that draft's current title.
function DraftLink({ studio, busy, id, label }: { studio: Studio; busy: boolean; id?: string; label: string }) {
  const found = studio.docs.items.find(item => item.id === id);
  if (id && !found) return <span className="hint">Draft deleted</span>;
  const title = found?.title ?? label;
  return <button className="canvas-link" disabled={busy} title={'Open ' + title}
    onClick={() => { if (!id || !studio.select(id)) studio.reveal(); }}>
    <FileTextIcon weight="duotone"/><span>{title}</span><ArrowUpRightIcon/></button>;
}

export function Thread({ session, tools, reuse, refine }: {
  session: ReturnType<typeof useThread>; tools: Tool[]; reuse: (text: string) => void; refine: (t: Tool) => void;
}) {
  return <div role="log" aria-label="Conversation" className="messages" aria-live="polite">
    {session.turns.map((turn,i) => {
      const offer = turn.offer;
      const tool = offer && tools.find(t => t.id === offer.id && t.enabled);
      return <div className="turn" key={i}>
        {turn.mode !== session.turns[i-1]?.mode && <div className="mode-note">{turn.mode}</div>}
        <div className="user-bubble">{turn.sent}</div>
        {turn.reply && turn.document && <p>{turn.reply}</p>}
        {turn.reply && !turn.document && <Reply text={turn.reply} use={() => reuse(turn.reply!)}/>}
        {turn.document && <DraftLink studio={session.studio} busy={session.busy} id={turn.doc} label={turn.document}/>}
        {turn.error && <p role="alert">{turn.error} <button className="small" onClick={() => reuse(turn.sent)}>Edit message</button></p>}
        {turn.revision !== undefined && <p className="mode-note">Change requested from v{turn.revision}</p>}
        {tool && offer && <button className="offer" disabled={session.busy}
          onClick={() => session.send(offer.source,[tool],'Run ' + tool.name + ' on this reply')}>
          Run {tool.name} on the previous reply <ArrowUpRightIcon/></button>}
        {turn.results?.map(row => <Trace key={row.tool.id} row={row} reuse={reuse} refine={() => refine(row.tool)}/>)}
      </div>;
    })}
    {session.pending && <p className="thinking"><CircleNotchIcon className="animate-spin"/>{session.pending}…</p>}
  </div>;
}
