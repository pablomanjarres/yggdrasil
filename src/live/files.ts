import { parse } from '@babel/parser';
import catalog from './catalog.json';
import { codeGuide } from './guide';
import { validateStyles } from './styles';

export type Code = Record<string, string>;
export type Edits = Record<string, string | null>;
export const defaults: Code = catalog;

function checkPath(name: string) {
  if (!Object.hasOwn(defaults, name) && !/^tools\/[A-Z][A-Za-z0-9]{0,40}\.tsx$/.test(name))
    throw Error('Choose an existing file or tools/PascalCase.tsx.');
}

function checkModule(source: string, edited: boolean) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'], tokens: edited });
  if (ast.tokens?.some((token, i, tokens) => token.type.label === 'name' &&
      ['prompt','alert','confirm'].includes(token.value) && tokens[i+1]?.type.label === '('))
    throw Error('Popups are unavailable. Use an inline textarea and useState for editable drafts.');
  if (!ast.program.body.some(node => node.type === 'ExportDefaultDeclaration'))
    throw Error('Export a default component.');
  for (const node of ast.program.body) {
    if (node.type === 'ImportDeclaration' && node.importKind !== 'type' && node.source.value !== 'react')
      throw Error('Only React imports are available.');
  }
  if (/\b(?:fetch|XMLHttpRequest|WebSocket|document|globalThis|window|localStorage|navigator|setTimeout|setInterval|useEffect|eval|require|import)\s*(?:[.(]|\[)/.test(source))
    throw Error('Use synchronous local computation. Browser APIs are unavailable.');
}

export function validateCode(value: unknown, edited: string[] = []): Code {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected app files.');
  const entries = Object.entries(value);
  if (entries.length > 32 || new TextEncoder().encode(JSON.stringify(value)).length > 40000)
    throw Error('Keep your changes within 32 files and 40 KB.');
  for (const [name, text] of entries) {
    checkPath(name);
    if (typeof text !== 'string' || !text.trim() || text.length > 20000) throw Error('Provide 1–20000 characters for ' + name);
    try {
      if (name.endsWith('.css')) validateStyles(text);
      else checkModule(text, edited.includes(name));
    } catch (error) {
      throw Error(name + ' · ' + (error instanceof Error ? error.message : 'Invalid file'));
    }
  }
  return Object.fromEntries(entries);
}

export function applyCode(code: Code, edits: unknown) {
  if (!edits || typeof edits !== 'object' || Array.isArray(edits) || !Object.keys(edits).length)
    throw Error('Expected at least one app edit.');
  const next = { ...code };
  for (const [name, content] of Object.entries(edits)) {
    checkPath(name);
    if (content === null || content === defaults[name]) delete next[name];
    else next[name] = content;
  }
  return validateCode(next, Object.keys(edits));
}

export function readCode(code: Code, path?: string) {
  const current = { ...defaults, ...code };
  if (path) {
    if (!Object.hasOwn(current, path)) throw Error('Unknown app file');
    return { path, contents: current[path] };
  }
  const shown = Object.entries(current).filter(([name]) => !name.startsWith('styles/') && current[name].length < 2500);
  return { guide: codeGuide, files: Object.keys(current), overridden: Object.keys(code),
    sources: Object.fromEntries(shown.slice(0, 9)) };
}
