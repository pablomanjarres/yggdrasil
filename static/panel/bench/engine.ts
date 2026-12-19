import { defaultTools, type Tool } from '../../../src/core/tools';
import type { Workspace } from '../../../src/store';
import { workspaceTools } from '../../../src/store/workspace';

export type Score = { human: number; assisted: number; ai: number };
export type Result = {
  tool: Tool;
  error?: string;
  output?: string;
  scores?: Score;
  count?: number;
  minutes?: number;
  pending?: boolean;
  skipped?: string;
};

export function deck(w: Workspace) {
  const tools = workspaceTools(w);
  if (w.tools) return tools;
  const [scan, reply, count] = tools;
  const review: Tool = {
    id: 'review-code', kind: 'skill', name: 'Review code', enabled: true,
    instruction: 'Review this code or change for correctness. Quote the relevant line, explain the failure and suggest a regression test. Flag missing context.',
    ui: { icon: 'code', color: 'plum', widget: 'compact', shortcut: false, position: 4, standalone: true },
  };
  return [reply, count, scan, review];
}

export function describeTool(t: Tool) {
  switch (t.kind) {
    case 'reply': return t.tone[0].toUpperCase() + t.tone.slice(1) + ' · ' + t.language + ' · ' + t.words + ' words' + (t.question ? ' · End with a question' : '');
    case 'pangram': return 'Target ' + t.target + '% human · ' + t.show.join(', ');
    case 'length': return t.limit + ' ' + t.unit + (t.readingTime ? ' · Reading time' : '');
    case 'skill': return t.instruction;
  }
}

export function duplicate(t: Tool, tools: Tool[]) {
  let next = t;
  for (let n = 2; tools.some(p => p.name.toLowerCase() === next.name.toLowerCase() || p.id === next.id); n++) {
    next = { ...t, name: t.name.slice(0, 44).trim() + ' ' + n, id: t.id.slice(0, 36).replace(/-$/, '') + '-' + n };
  }
  return next;
}

export function templates(): Tool[] {
  return [...defaultTools(), { kind: 'skill', name: 'Release notes', id: 'release-notes', enabled: true,
    instruction: 'Turn this change description into release notes for developers. Write one heading and three short bullets. Keep issue keys. Never invent fixes.' }];
}

export async function request<T>(route: 'status' | 'run' | 'plan' | 'chat' | 'project' | 'check' | 'file-edit', data: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + route, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-yggdrasil': '1' },
    body: JSON.stringify(data), signal, redirect: 'error',
  });
  if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Start the local tool server to connect providers.');
  const body = await response.json();
  if (!response.ok) throw Error(body.error || 'Tool unavailable.');
  return body;
}

export function words(text: string) { return text.match(/\S+/gu)?.length ?? 0; }

export async function step(tool: Tool, text: string, signal: AbortSignal): Promise<Result> {
  if (!tool.enabled || !text.trim()) throw Error('Choose an enabled tool and enter some text.');
  if (tool.kind === 'length') {
    return { tool, count: tool.unit === 'words' ? words(text) : Array.from(text).length, minutes: Math.ceil(words(text) / 220) };
  }
  if (tool.kind === 'pangram' && words(text) < 50) return { tool, skipped: 'Pangram needs at least 50 words. Add more text to scan.' };
  const { output, scores } = await request<{ output?: string; scores?: Score }>('run', { tool, text }, signal);
  if (tool.kind === 'pangram' && scores) return { tool, scores };
  if (!output) throw Error('No result returned.');
  return { tool, output };
}

export function external(steps: Tool[]) {
  const names = new Set(steps.filter(t => t.enabled && t.kind !== 'length')
    .map(t => t.kind === 'pangram' ? 'Pangram' : 'Claude'));
  return Array.from(names).join(' and ');
}
