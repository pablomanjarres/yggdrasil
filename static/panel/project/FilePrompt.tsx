import { useEffect, useRef, useState } from 'react';
import { SparkleIcon, StopIcon } from '@phosphor-icons/react';
import { request } from '../bench/engine';

const MAX_BODY = 64 * 1024;
type Props = { file: string; value: string; masked: boolean; apply: (text: string) => void };

async function send(data: { path: string; text: string; instruction: string }, signal: AbortSignal) {
  const body = await request<{ text?: unknown; message?: string }>('file-edit',data,signal);
  if (typeof body.text !== 'string') throw Error('The edit returned no text.');
  return { text: body.text, message: body.message };
}

/** Asks Claude to edit the open file. Render with key={file} so a new file starts clean. */
export function FilePrompt({ file, value, masked, apply }: Props) {
  const [instruction,setInstruction] = useState('');
  const [busy,setBusy] = useState<AbortController>();
  const [note,setNote] = useState<{ text: string; error?: boolean }>();
  const latest = useRef({ value, apply });
  useEffect(() => { latest.current = { value, apply }; },[value,apply]);
  useEffect(() => () => busy?.abort(),[busy]);
  const size = new TextEncoder().encode(JSON.stringify({ path: file, text: value, instruction })).length;
  const tooLarge = size > MAX_BODY;
  const ready = !masked && !tooLarge && !!value.trim() && !!instruction.trim() && instruction.length <= 1000;
  async function run() {
    if (!ready || busy) return;
    const controller = new AbortController();
    const sent = value;
    setBusy(controller);
    setNote(undefined);
    try {
      const result = await send({ path: file, text: sent, instruction: instruction.trim() },controller.signal);
      if (controller.signal.aborted) return;
      if (latest.current.value !== sent) {
        setNote({ text: 'The file changed while Claude worked. Nothing was applied. Ask again.', error: true });
        return;
      }
      latest.current.apply(result.text);
      setInstruction('');
      setNote({ text: (result.message || 'Edit applied.') + ' Applied to this tab\'s draft. Review it in Changes.' });
    } catch (e) {
      if (!controller.signal.aborted) setNote({ text: (e as Error).message, error: true });
    } finally {
      setBusy(current => current === controller ? undefined : current);
    }
  }
  function cancel() {
    busy?.abort();
    setBusy(undefined);
    setNote({ text: 'Edit cancelled. Nothing was applied.' });
  }
  if (masked) return <p className="project-note">Files with masked values cannot be sent to Claude.</p>;
  return <form className="file-prompt" onSubmit={e => { e.preventDefault(); run(); }}>
    <label className="file-search"><SparkleIcon/>
      <input type="text" placeholder="Edit with Claude…" aria-label={'Edit ' + file + ' with Claude'}
        value={instruction} maxLength={1000} disabled={!!busy} onChange={e => setInstruction(e.target.value)}/>
    </label>
    <div className="project-actions">
      {busy ? <button type="button" className="small" onClick={cancel}><StopIcon/>Cancel</button>
        : <button type="submit" className="small" disabled={!ready}><SparkleIcon/>Edit with Claude</button>}
    </div>
    <p className="project-note" role={note?.error ? 'alert' : 'status'}>
      {note?.text ?? (tooLarge ? 'This file is too large to send to Claude. Edit it by hand.' :
        `Sends this path, its current text (${value.length.toLocaleString()} characters) and your instruction to Claude. ` +
        'Nothing else is read. The result becomes a draft in this tab.')}
    </p>
  </form>;
}
