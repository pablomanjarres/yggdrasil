import { Validator, type Schema } from '@cfworker/json-schema';
import schema from '../../plugins/personal-tool.schema.json';

/** Optional dashboard presentation of a tool. When present, every setting is set. */
export type ToolUI = {
  icon: 'linkedin' | 'pangram' | 'type' | 'sparkles' | 'code' | 'branch' | 'gauge' | 'check' | 'file' | 'zap' | 'bug' | 'message';
  color: 'pine' | 'blue' | 'plum' | 'amber' | 'slate';
  widget: 'none' | 'compact' | 'wide';
  shortcut: boolean;
  position: number;
  standalone: boolean;
};

/** A validated personal tool, matching plugins/personal-tool.schema.json. */
export type Tool = { id: string; name: string; enabled: boolean; ui?: ToolUI } & (
  | { kind: 'skill'; instruction: string }
  | { kind: 'pangram'; show: ('human' | 'assisted' | 'ai')[]; target: number }
  | { kind: 'reply'; tone: 'friendly' | 'direct' | 'curious'; words: number; language: 'English' | 'Spanish'; question: boolean }
  | { kind: 'length'; unit: 'words' | 'characters'; limit: number; readingTime: boolean }
);

export type ToolResult = { ok: true; tool: Tool } | { ok: false; errors: string[] };

/** Largest accepted tool, as JSON text or serialized value, in UTF-8 bytes. */
export const MAX_TOOL_BYTES = 1024;

const validator = new Validator(schema as Schema, '2020-12', false);
const WRAPPER_KEYWORDS = new Set(['properties', 'items', 'false', 'allOf', 'if', 'then', '$ref']);

export function defaultTools(): Tool[] {
  return [
    { id: 'pangram', name: 'Pangram', enabled: true, kind: 'pangram', show: ['human', 'assisted', 'ai'], target: 90 },
    {
      id: 'linkedin-reply', name: 'LinkedIn reply', enabled: true, kind: 'reply',
      tone: 'friendly', words: 80, language: 'English', question: false,
    },
    { id: 'text-length', name: 'Text length', enabled: true, kind: 'length', unit: 'words', limit: 100, readingTime: true },
  ];
}

function tooLarge(text: string): boolean {
  return text.length > MAX_TOOL_BYTES || new TextEncoder().encode(text).length > MAX_TOOL_BYTES;
}

function serialize(input: unknown): string | undefined {
  try {
    return JSON.stringify(input);
  } catch {
    return undefined;
  }
}

/** Rebuilds a schema-valid tool from its allowed fields, in a fixed key order, with ui last when present. */
function canonical(tool: Tool): Tool {
  const settings = canonicalSettings(tool);
  if (!tool.ui) return settings;
  const { icon, color, widget, shortcut, position, standalone } = tool.ui;
  return { ...settings, ui: { icon, color, widget, shortcut, position, standalone } };
}

function canonicalSettings(tool: Tool): Tool {
  const { id, name, enabled } = tool;
  switch (tool.kind) {
    case 'skill':
      return { id, name, enabled, kind: tool.kind, instruction: tool.instruction };
    case 'pangram':
      return { id, name, enabled, kind: tool.kind, show: [...tool.show], target: tool.target };
    case 'reply':
      return {
        id, name, enabled, kind: tool.kind,
        tone: tool.tone, words: tool.words, language: tool.language, question: tool.question,
      };
    case 'length':
      return { id, name, enabled, kind: tool.kind, unit: tool.unit, limit: tool.limit, readingTime: tool.readingTime };
  }
}

/**
 * Validates a value against the personal tool schema. It checks a bounded JSON copy, so the returned tool is
 * fresh plain data that never aliases the input.
 */
export function validateTool(value: unknown): ToolResult {
  const text = serialize(value);
  if (text === undefined) return { ok: false, errors: ['Tool must be plain JSON data.'] };
  if (tooLarge(text)) return { ok: false, errors: [`Tool exceeds ${MAX_TOOL_BYTES} bytes.`] };

  const copy: unknown = JSON.parse(text);
  const result = validator.validate(copy);
  if (result.valid) return { ok: true, tool: canonical(copy as Tool) };

  const units = result.errors.filter((unit) => !WRAPPER_KEYWORDS.has(unit.keyword));
  const errors = (units.length > 0 ? units : result.errors).map((unit) => `${unit.instanceLocation} ${unit.error}`);
  return { ok: false, errors: [...new Set(errors)] };
}

/** Parses bounded JSON text, then validates it. */
export function parseTool(text: string): ToolResult {
  if (tooLarge(text)) return { ok: false, errors: [`Tool exceeds ${MAX_TOOL_BYTES} bytes.`] };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Tool is not valid JSON.'] };
  }
  return validateTool(value);
}

/** Exports a tool as JSON text rebuilt from its validated fields. Throws when the tool is invalid. */
export function exportTool(tool: Tool): string {
  const result = validateTool(tool);
  if (!result.ok) throw new Error(`Invalid tool: ${result.errors.join('; ')}`);
  return JSON.stringify(result.tool, null, 2);
}
