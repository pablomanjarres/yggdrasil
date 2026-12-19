// Consumes an Anthropic Messages server-sent event stream into the same
// { content, stop_reason } shape the non-streaming endpoint returns.
const MAX_BYTES = 2_000_000;
const MAX_EVENT = 512_000;
const MAX_BLOCKS = 64;
const MAX_DRAFT = 20000;
const DRAFT_TOOL = 'compose_canvas';

function fail(publicMessage) {
  throw Object.assign(new Error('Chat stream failed'), { publicMessage });
}

/** Reads a JSON string body from `start`; stops cleanly at an incomplete escape. */
function readString(src, start) {
  let text = '';
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '"') return { text, end: i };
    if (c !== '\\') { text += c; continue; }
    const e = src[i + 1];
    if (e === undefined) break;
    if (e === 'u') {
      const hex = src.slice(i + 2, i + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) break;
      text += String.fromCharCode(parseInt(hex, 16));
      i += 5;
      continue;
    }
    const plain = { '"': '"', '\\': '\\', '/': '/', b: '', f: '', n: '\n', r: '', t: '\t' }[e];
    if (plain === undefined) break;
    text += plain;
    i += 1;
  }
  return { text, end: -1 };
}

/** Best-effort plain text of blocks[*].value from partial compose_canvas tool JSON. */
export function draftText(src) {
  const stack = [];
  const blocks = [];
  let expectKey = false;
  let key = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const top = stack[stack.length - 1];
    if (c === '"') {
      const { text, end } = readString(src, i + 1);
      if (expectKey && top && !top.arr) key = text;
      else if (stack.length === 3 && stack[1].key === 'blocks' && top.block) {
        if (key === 'value') top.block.value = text;
        if (key === 'kind') top.block.kind = text;
      }
      if (end < 0) break;
      i = end;
    } else if (c === '{' || c === '[') {
      const frame = { arr: c === '[', key: top && !top.arr ? key : null };
      if (c === '{' && stack.length === 2 && stack[1].key === 'blocks' && stack[1].arr) {
        frame.block = { kind: '', value: '' };
        blocks.push(frame.block);
      }
      stack.push(frame);
      expectKey = c === '{';
      key = null;
    } else if (c === '}' || c === ']') {
      stack.pop();
      expectKey = false;
    } else if (c === ':') expectKey = false;
    else if (c === ',') { expectKey = Boolean(top && !top.arr); key = expectKey ? null : key; }
  }
  return blocks
    .filter(block => block.kind !== 'image' && block.value.trim())
    .map(block => block.value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, ''))
    .join('\n\n')
    .slice(0, MAX_DRAFT);
}

function parseEvent(raw) {
  const data = raw.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /, '')).join('\n');
  if (!data) return null;
  try { return JSON.parse(data); } catch { fail('The model returned an unreadable answer.'); }
}

/**
 * @param {Response} response
 * @param {(text: string) => void} [onDraft]
 * @returns {Promise<{ content: any[], stop_reason: string | null }>}
 */
export async function readStream(response, onDraft) {
  if (!response.body) fail('The model returned an unreadable answer.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const blocks = [];
  let stopReason = null;
  let started = false;
  let stopped = false;
  let draft = '';
  let bytes = 0;
  let buffer = '';

  const handle = (event) => {
    if (stopped) fail('The model returned an unreadable answer.');
    const { type } = event;
    if (type === 'ping') return;
    if (type === 'error') fail('The model stopped with an error. Try again.');
    if (type === 'message_start') { started = true; return; }
    if (!started) fail('The model returned an unreadable answer.');
    if (type === 'message_delta') { stopReason = event.delta?.stop_reason ?? stopReason; return; }
    if (type === 'message_stop') { stopped = true; return; }
    const index = event.index;
    if (!Number.isInteger(index) || index < 0 || index >= MAX_BLOCKS) fail('The model returned an unreadable answer.');
    const block = blocks[index];
    if (type === 'content_block_start') {
      if (block || !event.content_block?.type) fail('The model returned an unreadable answer.');
      blocks[index] = { ...event.content_block, json: '', done: false };
      return;
    }
    if (!block || block.done) fail('The model returned an unreadable answer.');
    if (type === 'content_block_delta') {
      const delta = event.delta || {};
      if (delta.type === 'text_delta' && block.type === 'text') block.text = (block.text || '') + String(delta.text ?? '');
      else if (delta.type === 'input_json_delta' && block.type === 'tool_use') {
        block.json += String(delta.partial_json ?? '');
        if (onDraft && block.name === DRAFT_TOOL) {
          const next = draftText(block.json);
          if (next && next !== draft) { draft = next; try { onDraft(draft); } catch { /* preview only */ } }
        }
      }
      return;
    }
    if (type === 'content_block_stop') {
      block.done = true;
      if (block.type === 'tool_use') {
        try { block.input = block.json.trim() ? JSON.parse(block.json) : {}; } catch { fail('The model returned an unreadable answer.'); }
      }
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) fail('The answer was too long. Try a narrower request.');
      buffer += decoder.decode(value, { stream: true });
      const tail = buffer.endsWith('\r') ? '\r' : '';
      buffer = buffer.slice(0, buffer.length - tail.length).replace(/\r\n?/g, '\n') + tail;
      let cut;
      while ((cut = buffer.indexOf('\n\n')) >= 0) {
        const event = parseEvent(buffer.slice(0, cut));
        buffer = buffer.slice(cut + 2);
        if (event) handle(event);
      }
      if (buffer.length > MAX_EVENT) fail('The model returned an unreadable answer.');
    }
    buffer += decoder.decode();
    if (buffer.trim()) { const event = parseEvent(buffer); if (event) handle(event); }
  } catch (error) {
    reader.cancel().catch(() => {});
    if (error?.publicMessage) throw error;
    fail('The model connection was interrupted.');
  }
  if (!stopped || blocks.some(block => block && !block.done)) fail('The model connection was interrupted.');
  const content = blocks.filter(Boolean).map(({ json, done, ...block }) => block);
  return { content, stop_reason: stopReason };
}
