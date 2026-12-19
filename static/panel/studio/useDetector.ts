import { useEffect, useState } from 'react';
import type { Tool } from '../../../src/core/tools';
import { step, words, type Score } from '../bench/engine';

type Reading = { key: string; scores?: Score; error?: string };
export function useDetector(tool: Tool | undefined, connected: boolean, text: string, generated: string | null) {
  const [auto, setAuto] = useState(true);
  const [live, setLive] = useState(false);
  const [manual, setManual] = useState({ text: '', run: 0 });
  const [reading, setReading] = useState<Reading>();
  const [running, setRunning] = useState('');
  const config = JSON.stringify(tool);
  const count = words(text);
  const enabled = !!tool && connected && count >= 50 && text.length <= 12000;
  const automatic = auto && !tool?.ui?.standalone;
  const requested = manual.text === text ? manual.run : 0;
  const key = JSON.stringify([config, text, requested]);
  const current = reading?.key === key ? reading : undefined;
  const delay = requested ? 0 : automatic && generated === text ? 350 : automatic && live ? 4500 : null;
  const pending = enabled && !current && delay !== null;

  useEffect(() => {
    if (!pending || delay === null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setRunning(key);
      try {
        const { scores } = await step(JSON.parse(config), text, controller.signal);
        if (!controller.signal.aborted) setReading({ key, scores });
      } catch (e) {
        if (!controller.signal.aborted) setReading({ key, error: e instanceof Error ? e.message : 'Scan failed.' });
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [config, pending, delay, key, text]);

  const status = !connected ? 'Connect Pangram to scan.' : count < 50 ? 'Needs ' + (50-count) + ' more words' :
    text.length > 12000 ? 'Shorten the draft to 12,000 characters.' :
    current?.error || (pending ? running === key ? 'Scanning draft…' : 'Waiting to scan…' :
      current?.scores ? 'Current draft' : reading ? 'Draft changed' : 'Ready to scan');
  return {
    status, pending, scores: enabled ? current?.scores : undefined, error: current?.error,
    auto, setAuto, live, setLive, automatic, canScan: enabled && !pending,
    scan: () => setManual(last => ({ text, run: last.run + 1 })),
  };
}
