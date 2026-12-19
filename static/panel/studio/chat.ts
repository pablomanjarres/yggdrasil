import type { Score } from '../bench/engine';
import type { Canvas } from './canvas';
import type { Summary } from './documents';
import type { Tool } from '../../../src/core/tools';

// create opens the patch as a new independent draft; switch reopens an existing draft by id.
export type Answer = { type: 'message' | 'plan'; text: string } | { type: 'run'; id: string }
  | { type: 'canvas'; text: string; goal?: number; patch: Partial<Canvas>; create?: boolean }
  | { type: 'code'; text: string; edits: Record<string,string | null> }
  | { type: 'source'; source: string; text: string }
  | { type: 'switch'; id: string; text: string };
type Input = {
  code?: Record<string,string>; repair?: string;
  tools: Tool[]; program?: string; scores?: Score; focus: string; canvas: Canvas | null; documents?: Summary;
  messages: { role: string; content: string }[];
};

export function encodeChat(input: Input) {
  const messages = input.messages.slice();
  const encode = () => JSON.stringify({ ...input, messages });
  const encoder = new TextEncoder();
  let body = encode();
  while (encoder.encode(body).byteLength > 65536) {
    if (messages.length <= 2) throw Error('Shorten the draft or your message to fit this chat.');
    messages.splice(0, 2);
    body = encode();
  }
  return body;
}

export async function readAnswer(response: Response, preview: (text: string) => void): Promise<Answer> {
  if (!response.headers.get('content-type')?.includes('application/x-ndjson')) {
    if (!response.headers.get('content-type')?.includes('application/json')) throw Error('Check the local server.');
    const body = await response.json();
    if (!response.ok) throw Error(body.error || 'Chat unavailable.');
    return body;
  }
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) throw Error('The draft was interrupted. Try again.');
    const lines = (buffer + value).split('\n');
    buffer = lines.pop()!;
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.error) throw Error(event.error);
      if (event.result) return event.result;
      if (typeof event.draft === 'string') preview(event.draft);
    }
  }
}

export async function sendChat(input: Input, signal: AbortSignal, preview: (text: string) => void) {
  const response = await fetch('/api/chat', {
    method: 'POST', redirect: 'error', signal, body: encodeChat(input),
    headers: { 'x-yggdrasil': '1', 'content-type': 'application/json', accept: 'application/x-ndjson' },
  });
  return readAnswer(response, preview);
}
