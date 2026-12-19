import { execFile } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { devNull } from 'node:os';

const LIMIT = 128 * 1024;
const MAX_FILES = 5000;
const EXTENSIONS = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'css', 'json', 'md', 'mdx', 'yaml', 'yml', 'txt', 'html']);
const DENIED_DIRS = new Set(['node_modules', 'vendor', 'dist', 'build', 'out', 'coverage', 'target', 'private', 'secrets', 'forge-dist']);
const DENIED_NAMES = new Set(['pnpm-lock.yaml', 'package-lock.json', 'npm-shrinkwrap.json', 'bun.lock']);
const SECRET_NAME = /secret|credential|passw|\.env|id_rsa|api[-_]?key|auth[-_]?token|access[-_]?token/i;
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.@+-]*$/;
const DIFF_FLAGS = ['--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '-U3'];

const TOKENS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g,
  /\b(?<=Bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/g,
];
const ASSIGNED = /\b([A-Za-z0-9_]*(?:api[_-]?key|secret|token|passw(?:or)?d|credential)[A-Za-z0-9_]*["']?\s*[:=]\s*["']?)([A-Za-z0-9_\-+/=.]{16,})/gi;
const OPAQUE = /\b[A-Za-z0-9_\-+/]{40,}/g;
const EMAIL = /[^\s<>@]+@[^\s<>@]+\.[A-Za-z]{2,}/g;

/** @param {string} publicMessage @returns {never} */
function reject(publicMessage) {
  throw Object.assign(new Error('Project request failed'), { publicMessage });
}

/** @param {string} value */
const mixed = value => /\d/.test(value) && /[a-z]/.test(value) && /[A-Z]/.test(value);

/** Masks values that look like credentials. @param {string} text */
export function redact(text) {
  let out = TOKENS.reduce((acc, pattern) => acc.replace(pattern, '[redacted]'), text);
  out = out.replace(ASSIGNED, (all, key, value) => /\d/.test(value) && /[A-Za-z]/.test(value) ? `${key}[redacted]` : all);
  return out.replace(OPAQUE, value => mixed(value) ? '[redacted]' : value);
}

/** True for an ordinary tracked source or docs path. @param {unknown} path @returns {path is string} */
export function allowed(path) {
  if (typeof path !== 'string' || !path || path.length > 240) return false;
  const parts = path.split('/');
  const name = parts.at(-1) ?? '';
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  return parts.length <= 16 && parts.every(p => SEGMENT.test(p) && !DENIED_DIRS.has(p.toLowerCase())) &&
    EXTENSIONS.has(ext) && !DENIED_NAMES.has(name) && !SECRET_NAME.test(name);
}

/** @param {string} cwd @param {string[]} args @param {AbortSignal | undefined} signal @param {number} [max] @returns {Promise<Buffer>} */
function git(cwd, args, signal, max = 1 << 20) {
  const env = {
    PATH: process.env.PATH, LANG: 'C', LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull,
    GIT_ATTR_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_LITERAL_PATHSPECS: '1', GIT_NO_REPLACE_OBJECTS: '1',
  };
  return new Promise((resolve, fail) => {
    execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', ...args],
      { cwd, signal, env, timeout: 5000, maxBuffer: max, encoding: 'buffer', windowsHide: true },
      (error, stdout) => error ? fail(error) : resolve(stdout));
  });
}

/** @param {Buffer} out */
const records = out => out.toString('utf8').split('\0').filter(Boolean);

/** @param {string} root @param {AbortSignal | undefined} signal */
async function top(root, signal) {
  const real = await realpath(root);
  const found = (await git(real, ['rev-parse', '--show-toplevel'], signal, 4096)).toString('utf8').trim();
  if (await realpath(found) !== real) reject('Open the project from its repository root.');
  return real;
}

/** Regular files at HEAD that pass every filter. @param {string} cwd @param {AbortSignal | undefined} signal */
async function tracked(cwd, signal) {
  /** @type {Map<string, string>} */
  const files = new Map();
  for (const row of records(await git(cwd, ['ls-tree', '-r', '-z', '-l', '--full-tree', 'HEAD'], signal, 8 << 20))) {
    const match = /^(100644|100755) blob ([0-9a-f]{40,64}) +(\d+)\t(.+)$/s.exec(row);
    if (match && Number(match[3]) <= LIMIT && allowed(match[4])) files.set(match[4], match[2]);
    if (files.size >= MAX_FILES) break;
  }
  return files;
}

/** @param {Buffer} data */
function decode(data) {
  if (data.includes(0)) reject('That file is not text.');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return reject('That file is not text.');
  }
}

/** @param {string} cwd @param {AbortSignal | undefined} signal */
async function list(cwd, signal) {
  const files = await tracked(cwd, signal);
  const [branch, head, status, log] = await Promise.all([
    git(cwd, ['symbolic-ref', '-q', '--short', 'HEAD'], signal, 4096).then(b => b.toString('utf8').trim(), () => ''),
    git(cwd, ['rev-parse', '--short', 'HEAD'], signal, 4096),
    git(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=no', '--no-renames', '--ignore-submodules=all'], signal, 4 << 20),
    git(cwd, ['log', '-n', '6', '--no-decorate', '--no-show-signature', '--format=%h %s', 'HEAD'], signal, 65536),
  ]);
  const changed = new Set(records(status).map(row => row.slice(3)));
  return {
    branch: branch || 'detached',
    head: head.toString('utf8').trim(),
    files: [...files.keys()],
    changes: [...files.keys()].filter(path => changed.has(path)),
    log: redact(log.toString('utf8').trim()).replace(EMAIL, '[email]'),
  };
}

/** @param {string} cwd @param {string} sha @param {AbortSignal | undefined} signal */
async function read(cwd, sha, signal) {
  return { text: redact(decode(await git(cwd, ['cat-file', 'blob', sha], signal, LIMIT + 1))) };
}

/** @param {string} cwd @param {string} path @param {AbortSignal | undefined} signal */
async function diff(cwd, path, signal) {
  const [commit, parent] = (await git(cwd, ['rev-list', '--parents', '-n', '1', 'HEAD'], signal, 4096)).toString('utf8').trim().split(' ');
  const args = parent ? ['diff', ...DIFF_FLAGS, parent, commit, '--', path] : ['show', '--format=', ...DIFF_FLAGS, commit, '--', path];
  try {
    return { text: redact(decode(await git(cwd, args, signal, 4 * LIMIT))) };
  } catch (error) {
    if (/** @type {{ code?: string }} */ (error).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') reject('That change is too large to show.');
    throw error;
  }
}

/**
 * Read-only view of the repository committed at HEAD.
 * @param {unknown} body
 * @param {AbortSignal} [signal]
 * @param {string} [root]
 */
export async function project(body, signal, root = process.cwd()) {
  const request = /** @type {{ op?: unknown, path?: unknown } | null} */ (typeof body === 'object' ? body : null);
  const op = request?.op;
  if (op !== 'list' && op !== 'read' && op !== 'diff') reject('Choose list, read or diff.');
  if (op !== 'list' && !allowed(request?.path)) reject('That file is not available.');
  try {
    const cwd = await top(root, signal);
    if (op === 'list') return await list(cwd, signal);
    const path = /** @type {string} */ (request?.path);
    const sha = (await tracked(cwd, signal)).get(path);
    if (!sha) reject('That file is not available.');
    return op === 'read' ? await read(cwd, sha, signal) : await diff(cwd, path, signal);
  } catch (error) {
    if (error && typeof error === 'object' && 'publicMessage' in error) throw error;
    return reject(signal?.aborted ? 'The project request was cancelled.' : 'The project could not be read.');
  }
}
