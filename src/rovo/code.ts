import { parse } from '@babel/parser';
import { readCode } from '../live/files';
import { ownerChart } from '../live/chart';
import { isRecord, principalAccount, RequestError, requireRevision } from '../resolvers/context';
import { withCodeEdits, type Services } from '../resolvers/handlers';
import type { Workspace } from '../store';

export type CodeRead = { revision: number; result: unknown };

export type CodeWrite = {
  revision: number;
  previousRevision: number;
  changed: boolean;
  files: string[];
  next: string;
};

export type CodeActions = {
  buildOwnerChart(payload: unknown, context: unknown): Promise<CodeWrite>;
  readAppCode(payload: unknown, context: unknown): Promise<CodeRead>;
  writeAppCode(payload: unknown, context: unknown): Promise<CodeWrite>;
};

const SAVED = 'Saved to your own app only. Undo in Yggdrasil restores the previous code.';
const UNCHANGED = 'The files already match your app. Nothing was saved.';
const GUIDANCE = 'Call read-app-code for the catalog and current files, then send corrected complete files.';
const MAX_EDITS_LENGTH = 200000;

/** A safe, bounded message from a validation failure, so the model can correct its edit. */
function reason(error: unknown, fallback: string): string {
  return (error instanceof Error ? error.message : fallback).replace(/\s+/g, ' ').slice(0, 300).replace(/\.+$/, '');
}

function optionalPath(payload: unknown): string | undefined {
  // Forge adds orgId and other metadata, so only the declared path is read.
  const path = isRecord(payload) ? payload.path : undefined;
  if (path === undefined || path === null || path === '') return undefined;
  if (typeof path !== 'string' || path.length > 200) throw new RequestError('invalid-input', 'path must be a file name');
  return path;
}

// CSS variables in JSX styles must be strings. Only quote the exact token the parser
// rejected, leaving valid expressions, text and comments alone. Normal validation follows.
function quoteStyleTokens(source: string) {
  let text = source;
  for (let i = 0; i < 8 && /[?:]\s*var\(--/.test(text); i++) {
    try {
      parse(text, { sourceType:'module', plugins:['typescript','jsx'] });
      break;
    } catch (error) {
      if (!(error instanceof SyntaxError) || !('pos' in error) || typeof error.pos !== 'number') break;
      const pos = error.pos;
      const token = /^var\(--[\w-]+\)(?=\s*[:,}])/.exec(text.slice(pos))?.[0];
      if (!token || !/[?:]\s*$/.test(text.slice(0,pos))) break;
      text = text.slice(0,pos) + "'" + token + "'" + text.slice(pos + token.length);
    }
  }
  return text;
}

// The action sometimes mixes escaped and literal line breaks in the same JSON string.
// Preserve code whitespace without rewriting quoted text, escapes or JSON structure.
function escapeCodeWhitespace(json: string) {
  let quoted = false, result = '';
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (quoted && ch === '\\' && i + 1 < json.length) {
      result += ch + json[++i];
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (quoted && ch === '\n') result += '\\n';
    else if (quoted && ch === '\r') result += '\\r';
    else if (quoted && ch === '\t') result += '\\t';
    else result += ch;
  }
  return result;
}

/** Edits arrive as a JSON object of file name to complete contents, or null to reset that file. */
function writeInputs(payload: unknown): { edits: unknown; baseRevision: number } {
  if (!isRecord(payload)) throw new RequestError('invalid-input', 'payload must be an object');
  const baseRevision = requireRevision(payload, 'baseRevision');
  let { edits } = payload;
  if (typeof edits === 'string') {
    if (edits.length > MAX_EDITS_LENGTH) throw new RequestError('invalid-input', `edits exceed ${MAX_EDITS_LENGTH} characters`);
    try {
      edits = JSON.parse(escapeCodeWhitespace(edits));
    } catch {
      throw new RequestError('invalid-input', `edits must be a JSON object of file name to complete contents. ${GUIDANCE}`);
    }
  }
  if (!isRecord(edits) || Object.keys(edits).length === 0) {
    throw new RequestError('invalid-input', `edits must name at least one file. ${GUIDANCE}`);
  }
  const normalized = Object.entries(edits).map(([file, source]) =>
    [file, file.endsWith('.tsx') && typeof source === 'string' && source.length <= 20000 ? quoteStyleTokens(source) : source]);
  return { edits: Object.fromEntries(normalized), baseRevision };
}

/**
 * Reads and rewrites the invoking account's own app files.
 * The account comes only from the function principal; nothing is shared or written to Jira.
 */
export function createCodeActions({ store }: Pick<Services, 'store'>): CodeActions {
  return {
    async buildOwnerChart(payload, context) {
      const account = principalAccount(context);
      const side = isRecord(payload) ? payload.side : undefined;
      if (!isRecord(payload) || (side !== 'waiting' && side !== 'blockers'))
        throw new RequestError('invalid-input', 'Choose waiting or blockers.');
      const baseRevision = requireRevision(payload, 'baseRevision');
      const { workspace } = await store.current(account);
      const chart = ownerChart(side, workspace.code);
      const next = chart.existing ? workspace : withCodeEdits(workspace, chart.edits);
      const saved = await store.commit(account, next, baseRevision);
      return { revision: saved.revision, previousRevision: baseRevision, changed: saved.revision !== baseRevision,
        files: [chart.path], next: chart.existing ? 'Chart already installed. Preserved your current code.' : SAVED };
    },

    async readAppCode(payload, context) {
      const account = principalAccount(context);
      const path = optionalPath(payload);
      const { revision, workspace } = await store.current(account);
      try {
        return { revision, result: readCode(workspace.code ?? {}, path) };
      } catch (error) {
        throw new RequestError('invalid-input', `${reason(error, 'unknown file')}. Omit path for the catalog`);
      }
    },

    async writeAppCode(payload, context) {
      const account = principalAccount(context);
      const { edits, baseRevision } = writeInputs(payload);
      const { workspace } = await store.current(account);
      let next: Workspace;
      try {
        next = withCodeEdits(workspace, edits);
      } catch (error) {
        throw new RequestError('invalid-input', `edits were rejected: ${reason(error, 'invalid edits')}. ${GUIDANCE}`);
      }
      const same = JSON.stringify(next.code ?? {}) === JSON.stringify(workspace.code ?? {});
      const snapshot = await store.commit(account, same ? workspace : next, baseRevision);
      const changed = snapshot.revision !== baseRevision;
      return {
        revision: snapshot.revision,
        previousRevision: baseRevision,
        changed,
        files: Object.keys(snapshot.workspace.code ?? {}),
        next: changed ? SAVED : UNCHANGED,
      };
    },
  };
}
