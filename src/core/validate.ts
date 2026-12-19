import { Validator, type Schema } from '@cfworker/json-schema';
import schema from '../../plugins/plugin.schema.json';
import type { Plugin, ValidationResult } from './types';

/** Largest accepted plugin, as JSON text or serialized value, in UTF-8 bytes. */
export const MAX_PLUGIN_BYTES = 4096;

const validator = new Validator(schema as Schema, '2020-12', false);
const WRAPPER_KEYWORDS = new Set(['properties', 'items', 'false']);

function tooLarge(text: string): boolean {
  return text.length > MAX_PLUGIN_BYTES || new TextEncoder().encode(text).length > MAX_PLUGIN_BYTES;
}

function serialize(input: unknown): string | undefined {
  try {
    return JSON.stringify(input);
  } catch {
    return undefined;
  }
}

/**
 * Validates a value against the plugin schema. It checks a bounded JSON copy, so the returned plugin is fresh
 * plain data that never aliases the input. Properties holding undefined are dropped as JSON drops them.
 */
export function validatePlugin(input: unknown): ValidationResult {
  const text = serialize(input);
  if (text === undefined) return { ok: false, errors: ['Plugin must be plain JSON data.'] };
  if (tooLarge(text)) return { ok: false, errors: [`Plugin exceeds ${MAX_PLUGIN_BYTES} bytes.`] };

  const value: unknown = JSON.parse(text);
  const result = validator.validate(value);
  if (result.valid) return { ok: true, plugin: value as Plugin };

  const units = result.errors.filter((unit) => !WRAPPER_KEYWORDS.has(unit.keyword));
  const errors = (units.length > 0 ? units : result.errors).map((unit) => `${unit.instanceLocation} ${unit.error}`);
  return { ok: false, errors: [...new Set(errors)] };
}

/** Parses bounded JSON text, then validates it. */
export function parsePlugin(text: string): ValidationResult {
  if (tooLarge(text)) return { ok: false, errors: [`Plugin exceeds ${MAX_PLUGIN_BYTES} bytes.`] };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Plugin is not valid JSON.'] };
  }
  return validatePlugin(value);
}
