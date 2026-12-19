import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { Validator } from '@cfworker/json-schema';
import schema from '../plugins/personal-tool.schema.json' with { type: 'json' };
import { scan, scores } from './pangram.mjs';
import { project } from './project.mjs';
import { runCheck } from './checks.mjs';
import { editFile } from './file-edit.mjs';
import { chat } from './chat.mjs';
import { generate, plan } from './model.mjs';

const validator = new Validator(schema, '2020-12', false);
function reject(publicMessage) {
  throw Object.assign(new Error('Tool request failed'), { publicMessage });
}

function valid(tool) {
  return tool && Buffer.byteLength(JSON.stringify(tool)) <= 1024 && validator.validate(tool).valid;
}

function list(tools) {
  if (!Array.isArray(tools) || tools.length > 12 || !tools.every(valid) ||
      new Set(tools.map(t => t.id)).size !== tools.length ||
      new Set(tools.map(t => t.name.toLowerCase())).size !== tools.length) {
    reject('That tool configuration is invalid. Try one change at a time.');
  }
  return tools;
}

// An optional administrator-configured adapter accepts text on stdin.
// Neither the executable nor its arguments come from the workspace.
function runDetector(file, text, signal) {
  const { HOME, PATH, LANG, TMPDIR } = process.env;
  return new Promise((resolve, fail) => {
    const child = execFile(process.execPath, [file], {
      signal, timeout: 90000, maxBuffer: 16384, env: { HOME, PATH, LANG, TMPDIR },
    }, (error, stdout) => {
      try {
        const data = JSON.parse(stdout);
        if (!error && data.status === 'checked') return resolve(scores(data));
        if (data.reason === 'insufficient API credits') return fail(new Error('Pangram credits are exhausted.'));
      } catch { /* Ignore malformed provider data. */ }
      fail(new Error('Pangram did not return a score. Check the connection before retrying.'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(text);
  });
}

function history(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 12 ||
      messages.some(m => !['assistant','user'].includes(m?.role) || typeof m.content !== 'string' ||
        !m.content.trim() || m.content.length > 12000) || messages.at(-1).role !== 'user') {
    reject('Send a shorter message or start a new chat.');
  }
  return messages.map(({ role, content }) => ({ role, content }));
}

let active = 0;
export async function api(path, body, signal, onDraft) {
  const key = process.env.ANTHROPIC_API_KEY;
  const detector = process.env.PANGRAM_API_KEY;
  const file = process.env.PANGRAM_RUNNER;
  const runner = !!file && isAbsolute(file);
  if (path === '/api/status') return { model: !!key, pangram: !!detector || runner };
  if (path === '/api/project') return project(body, signal);
  if (path === '/api/check') return runCheck(body?.name, signal);
  const text = path === '/api/chat' && Array.isArray(body?.messages) ? body.messages.at(-1)?.content : body?.text;
  if (path !== '/api/file-edit' && (typeof text !== 'string' || !text.trim() || text.length > 12000)) reject('Enter 1 to 12,000 characters.');
  if (active >= 3) reject('Wait for a running tool to finish.');
  active++;
  try {
    if (path === '/api/file-edit') {
      if (!key) reject('Connect Claude to edit files.');
      return await editFile(key,body,signal);
    }
    if (path === '/api/chat') {
      if (!key) reject('Connect Claude to chat. Local tools still work.');
      const focus = body.focus ?? '';
      if (typeof focus !== 'string' || focus.length > 600) reject('Check your mode instructions.');
      return await chat(key, history(body.messages), list(body.tools).filter(t => t.enabled), signal, focus,
        body.canvas, onDraft, body.scores, body.documents, body.program,
        body.code === undefined && body.repair === undefined ? undefined : { files: body.code ?? {}, repair: body.repair ?? '' });
    }
    if (path === '/api/plan') {
      if (!key) reject('Connect the model before requesting changes.');
      if (text.length > 1000) reject('Keep the change request under 1,000 characters.');
      const draft = await plan(key, text, list(body.tools), signal);
      return { tools: list(draft) };
    }
    if (path !== '/api/run' || !valid(body.tool) || !body.tool.enabled) reject('Select an enabled tool.');
    const { tool } = body;
    if (tool.kind === 'pangram') {
      if (!detector && !runner) reject('Connect Pangram to scan text.');
      if ((text.match(/\S+/gu) ?? []).length < 50) reject('Use at least 50 words for a Pangram scan.');
      try {
        const result = detector ? await scan(text, detector, { signal }) : await runDetector(file, text, signal);
        return { scores: result };
      } catch (e) { reject(e.message); }
    }
    if (tool.kind !== 'reply' && tool.kind !== 'skill') reject('This tool runs in your browser.');
    if (!key) reject('Connect the model before running this step.');
    return { output: await generate(key, tool, text, signal) };
  } finally { active--; }
}
