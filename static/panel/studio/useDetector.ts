import { useEffect, useState } from 'react';
import type { Tool } from '../../../src/core/tools';
import { step, words, type Score } from '../bench/engine';

type Reading = { key: string; scores?: Score; error?: string };
// Readings are kept per draft, so switching tabs shows the last score and never starts another paid scan.
export function useDetector(tool: Tool | undefined, connected: boolean, text: string, generated: string | null, doc = '') {
  const [auto, setAuto] = useState(true);
  const [live, setLive] = useState(false);
  const [manual, setManual] = useState({ text: '', run: 0 });
  const [readings, setReadings] = useState<Record<string, Reading[]>>({});
  const [base, setBase] = useState({ doc, text });
  if (base.doc !== doc) setBase({ doc, text });
  const [running, setRunning] = useState('');
  const config = JSON.stringify(tool);
  const count = words(text);
  const enabled = !!tool && connected && count >= 50 && text.length <= 12000;
  const automatic = auto && !tool?.ui?.standalone;
  const requested = manual.text === text ? manual.run : 0;
  const key = JSON.stringify([config, text, requested]);
  const mine = readings[doc] ?? [];
  const current = mine.find(r => r.key === key);
  const edited = base.doc === doc && base.text !== text;
  const delay = requested ? 0 : automatic && generated === text ? 350 : automatic && live && edited ? 4500 : null;
  const pending = enabled && !current && delay !== null;

  useEffect(() => {
    if (!pending || delay === null) return;
    const controller = new AbortController();
    const keep = (reading: Reading) => setReadings(all =>
      ({ ...all, [doc]: [...(all[doc] ?? []).filter(r => r.key !== key), reading].slice(-4) }));
    const timer = window.setTimeout(async () => {
      setRunning(key);
      try {
        const { scores } = await step(JSON.parse(config), text, controller.signal);
        if (!controller.signal.aborted) keep({ key, scores });
      } catch (e) {
        if (!controller.signal.aborted) keep({ key, error: e instanceof Error ? e.message : 'Scan failed.' });
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [config, pending, delay, key, text, doc]);

  const status = !connected ? 'Connect Pangram to scan.' : count < 50 ? 'Needs ' + (50-count) + ' more words' :
    text.length > 12000 ? 'Shorten the draft to 12,000 characters.' :
    current?.error || (pending ? running === key ? 'Scanning draft…' : 'Waiting to scan…' :
      current?.scores ? 'Current draft' : mine.length ? 'Draft changed' : 'Ready to scan');
  return {
    status, pending, scores: enabled ? current?.scores : undefined, error: current?.error,
    auto, setAuto, live, setLive, automatic, canScan: enabled && !pending,
    scan: () => setManual(last => ({ text, run: last.run + 1 })),
  };
}
