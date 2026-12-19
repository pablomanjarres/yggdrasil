export type RequestErrorCode = 'unauthenticated' | 'invalid-input' | 'issue-mismatch' | 'tool-unavailable';

/** A rejected request. The message carries only the code and safe details. */
export class RequestError extends Error {
  readonly code: RequestErrorCode;

  constructor(code: RequestErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'RequestError';
    this.code = code;
  }
}

type Json = Record<string, unknown>;

export const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const prop = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);

/** Requires an account to be present. The store owns its format and rejects malformed IDs. */
function account(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new RequestError('unauthenticated');
  return value;
}

/** The signed-in account from a trusted resolver context. Never read from the payload. */
export function resolverAccount(context: unknown): string {
  return account(prop(context, 'accountId'));
}

/** The invoking account from a function's trusted principal. Never read from the payload. */
export function principalAccount(context: unknown): string {
  return account(prop(prop(context, 'principal'), 'accountId'));
}

/**
 * The issue a module is rendered on, when the host supplies one.
 * An issue context without an issue key is rejected rather than treated as global.
 */
export function contextIssueKey(context: unknown): string | null {
  const extension = prop(context, 'extension');
  const key = prop(prop(extension, 'issue'), 'key');
  if (typeof key === 'string' && key.length > 0) return key;
  if (prop(extension, 'type') === 'jira:issueContext') throw new RequestError('issue-mismatch', 'no issue in context');
  return null;
}

/** Accepts only the listed payload keys, so forged extras such as an account are refused. */
export function payloadOf(payload: unknown, allowed: readonly string[]): Json {
  if (payload === undefined || payload === null) return {};
  if (!isRecord(payload)) throw new RequestError('invalid-input', 'payload must be an object');
  for (const key of Object.keys(payload)) {
    if (!allowed.includes(key)) throw new RequestError('invalid-input', `unexpected property ${key}`);
  }
  return payload;
}

export function requireString(payload: Json, key: string, max = 128): string {
  const value = payload[key];
  if (typeof value !== 'string' || value.length === 0 || value.length > max) {
    throw new RequestError('invalid-input', `${key} must be a non-empty string`);
  }
  return value;
}

/** A revision number. Digit strings are accepted because some callers send typed inputs as text. */
export function requireRevision(payload: Json, key: string): number {
  const value = payload[key];
  const parsed = typeof value === 'string' && /^[0-9]{1,9}$/.test(value) ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 0) {
    throw new RequestError('invalid-input', `${key} must be a revision number`);
  }
  return parsed;
}
