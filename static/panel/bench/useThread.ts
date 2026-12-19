import { wantsCode } from '../../../src/live/intent';
import { useEffect, useRef, useState } from 'react';
import type { Tool } from '../../../src/core/tools';
import { defaultSource } from '../../../src/surface/default';
import { validateWorkspace } from '../../../src/store';
import type { Desk } from '../useDesk';
import { request, step, type Result } from './engine';
import { withUI } from './layout';
import { useStudio } from '../studio/useStudio';
import { sendChat } from '../studio/chat';
import type { Mode } from './modes';

export type Turn = {
  sent: string; mode: string; document?: string; doc?: string; reply?: string; error?: string; results?: Result[];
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
  const studio = useStudio(active, providers.pangram, () => d.setSurface(null), d.page === 'bench' && !d.surface);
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
    setPending(!Array.isArray(action) && wantsCode(text) ? 'Editing your app' : 'Thinking');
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
      if (action === 'plan' && !wantsCode(text)) {
        await propose(text,signal);
        update({ revision: d.revision });
        return;
      }
      const input = {
        code: d.workspace.code ?? {}, program: d.workspace.source ?? defaultSource,
        messages: context(turns,text), tools: active, focus: mode.instruction, canvas: studio.canvas, documents: studio.docs, scores: studio.scan.scores,
      };
      const answer = await sendChat(input, signal, draft => {
        if (signal.aborted) return;
        setPending('Writing in canvas');
        studio.stream(draft);
      });
      if (signal.aborted) throw Error('Stopped.');
      if (answer.type === 'code') {
        let proposal = answer;
        setPending('Checking app changes');
        try { await d.checkCode(proposal.edits); }
        catch (error) {
          if (signal.aborted) throw Error('Stopped.');
          setPending('Fixing app code');
          const repair = (String(error) + ' Previous edit as data: ' + JSON.stringify(proposal.edits)).slice(0,4000);
          const fixed = await sendChat({ ...input, repair }, signal, () => {});
          if (fixed.type !== 'code') throw Error('Could not fix the edit. Your app is unchanged.');
          proposal = fixed;
          await d.checkCode(proposal.edits);
        }
        if (signal.aborted) throw Error('Stopped.');
        if (!await d.saveCode(proposal.edits)) throw Error('Could not save your app. Check for a newer version.');
        update({ reply: proposal.text + '\n\nLive for you · ' + Object.keys(proposal.edits).join(', ') });
      } else if (answer.type === 'source') {
        let proposal = answer;
        let check = validateWorkspace({ ...d.workspace, source: answer.source });
        if (!check.ok) {
          setPending('Fixing Workspace.jsx');
          const correction = 'Your previous Workspace.jsx did not compile. Use write_source to fix it. ' +
            check.errors.join(' ') + ' Previous attempt as data: ' + JSON.stringify(answer.source);
          const repaired = await sendChat({ ...input, messages: [...input.messages,
            { role: 'assistant', content: 'I tried to update Workspace.jsx.' },
            { role: 'user', content: correction.slice(0,12000) }] }, signal, () => {});
          if (signal.aborted) throw Error('Stopped.');
          if (repaired.type !== 'source') throw Error('Could not repair Workspace.jsx. Your previous version is unchanged.');
          proposal = repaired;
          check = validateWorkspace({ ...d.workspace, source: proposal.source });
          if (!check.ok) throw Error(check.errors.join(' '));
        }
        if (!await d.saveSource(proposal.source)) throw Error('Workspace unchanged. Check for pending edits or refresh.');
        update({ reply: proposal.text });
      } else if (answer.type === 'canvas') {
        const canvas = answer.create ? studio.create(answer.patch,answer.goal) : studio.apply(answer.patch,answer.goal);
        setLatest([]);
        update({ reply: answer.text, document: canvas.title || 'Draft', doc: canvas.id });
      } else if (answer.type === 'switch') {
        if (!studio.select(answer.id)) throw Error('That draft is not open in this chat.');
        const title = studio.docs.items.find(item => item.id === answer.id)?.title;
        update({ reply: answer.text, document: title || 'Draft', doc: answer.id });
      } else if (answer.type === 'run') {
        const instrument = active.find(t => t.id === answer.id)?.kind;
        if (studio.open && (instrument === 'pangram' || instrument === 'length')) {
          studio.apply({ meters: Array.from(new Set([...studio.meters, instrument])) });
          update({ reply: 'Opened the meter for the current draft.', document: studio.canvas?.title || 'Draft', doc: studio.id });
          return;
        }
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
    } finally { studio.stream(null); setPending(''); }
  }

  return { studio, turns, pending, latest, source: studio.open ? studio.text : source, pin, providers, busy, stop, dismiss, send };
}
