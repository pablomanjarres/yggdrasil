import { useEffect, useRef, useState } from 'react';
import type { Tool } from '../../../src/core/tools';
import { validateWorkspace } from '../../../src/store';
import type { Desk } from '../useDesk';
import { request, step, type Result } from './engine';
import { withUI } from './layout';
import type { Mode } from './modes';

type Answer = { type: 'message' | 'plan'; text: string } | { type: 'run'; id: string };
export type Turn = {
  sent: string; mode: string; reply?: string; error?: string; results?: Result[];
  offer?: { id: string; source: string }; revision?: number;
};

function answerText(turn: Turn) {
  return turn.reply || turn.results?.filter(r => r.output).at(-1)?.output;
}

export function context(turns: Turn[], text: string) {
  const messages = turns.slice(-12).flatMap(turn => {
    const reply = answerText(turn);
    if (!reply) return [];
    const sent = turn.reply ? turn.sent : 'Use the draft from my last tool run.';
    return [{ role: 'user', content: sent }, { role: 'assistant', content: reply.slice(0, 12000) }];
  }).slice(-10);
  messages.push({ role: 'user', content: text });
  while (messages.length > 1 && new TextEncoder().encode(JSON.stringify(messages)).length > 47000) messages.splice(0,2);
  return messages;
}

export function useThread(d: Desk, mode: Mode, all: Tool[], active: Tool[]) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState('');
  const current = useRef<AbortController | null>(null);
  const [latest, setLatest] = useState<Result[]>([]);
  const [source, setSource] = useState('');
  const [previous, setPrevious] = useState('');
  const [pin, setPin] = useState('');
  const [providers, setProviders] = useState({ model: false, pangram: false });
  useEffect(() => {
    const control = new AbortController();
    request<typeof providers>('status', {}, control.signal).then(setProviders).catch(() => {});
    return () => { control.abort(); current.current?.abort(); };
  }, []);
  useEffect(() => { setLatest([]); setPin(''); setPrevious(''); }, [d.revision]);
  const busy = !!pending || d.busy;
  const stop = () => current.current?.abort();
  const dismiss = () => { setPin(''); setPrevious(''); };

  async function propose(text: string, signal: AbortSignal) {
    setPending('Preparing preview');
    const tools = all.map(withUI);
    const response = await request<{ tools: Tool[] }>('plan', { tools, text }, signal);
    const check = validateWorkspace({ ...d.workspace, tools: response.tools });
    if (!check.ok || !check.workspace.tools) throw Error('Try describing a smaller change.');
    if (JSON.stringify(check.workspace.tools.map(withUI)) === JSON.stringify(tools)) throw Error('Your setup already has these settings.');
    if (!signal.aborted) await d.preview(check.workspace);
  }

  async function send(text: string, action: 'chat' | 'plan' | Tool[], label = text) {
    if (busy || !text.trim()) return;
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    const turn: Turn = { sent: label, mode: mode.name };
    const update = (part: Partial<Turn>) => setTurns([...turns, { ...turn, ...part }]);
    update({});
    setPending('Thinking');
    setPin('');
    try {
      if (Array.isArray(action)) {
        let input = text;
        const done: Result[] = [];
        if (text !== source) setLatest([]);
        for (const t of action) {
          setPending('Running ' + t.name);
          const loading = { tool: t, pending: true };
          setLatest(prev => [...prev.filter(r => r.tool.id !== t.id),loading]);
          let result: Result;
          try { result = await step(t, input, signal); }
          catch (e) {
            result = { tool: t, error: signal.aborted ? 'Stopped.' : e instanceof Error ? e.message : 'Tool failed.' };
          }
          setLatest(prev => [...prev.filter(r => r.tool.id !== t.id),result]);
          done.push(result);
          update({ results: done.slice() });
          if (result.error || signal.aborted) break;
          if (result.output) input = result.output;
        }
        setSource(input);
        const solo = action.length === 1 && !done[0]?.error && !done[0]?.skipped ? action[0].id : '';
        if (solo && previous === solo) setPin(solo);
        setPrevious(solo);
        return;
      }
      setPrevious('');
      if (action === 'plan') {
        await propose(text,signal);
        update({ revision: d.revision });
        return;
      }
      const answer = await request<Answer>('chat', {
        messages: context(turns,text), tools: active, focus: mode.instruction,
      }, signal);
      if (answer.type === 'run') {
        const reply = [...turns].reverse().map(answerText).find(Boolean);
        if (!reply) throw Error('Please paste the text to run that plugin.');
        update({ offer: { id: answer.id, source: reply } });
      } else if (answer.type === 'plan') {
        await propose(answer.text,signal);
        update({ revision: d.revision });
      } else {
        setSource(answer.text);
        setLatest([]);
        update({ reply: answer.text });
      }
    } catch (error) {
      update({ error: signal.aborted ? 'Stopped.' : error instanceof Error ? error.message : 'Something went wrong.' });
    } finally { setPending(''); }
  }

  return { turns, pending, latest, source, pin, providers, busy, stop, dismiss, send };
}
