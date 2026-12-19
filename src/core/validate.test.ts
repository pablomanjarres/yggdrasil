import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import blockerOwners from '../../plugins/blocker-owners.json';
import unassignedHandoffs from '../../plugins/unassigned-handoffs.json';
import schema from '../../plugins/plugin.schema.json';
import { MAX_PLUGIN_BYTES, parsePlugin, validatePlugin } from './index';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const reference = ajv.compile(schema);

const badCases: Array<[string, unknown]> = [
  ['an extra property', { ...blockerOwners, script: 'alert(1)' }],
  ['schema version 2', { ...blockerOwners, schemaVersion: 2 }],
  ['another capability', { ...blockerOwners, capability: 'jira.issues.write' }],
  ['a name with punctuation', { ...blockerOwners, name: 'Blocker owners!' }],
  ['a name with a trailing newline', { ...blockerOwners, name: 'Blocker owners\n' }],
  ['an id with a trailing newline', { ...blockerOwners, id: 'blocker-owners\n' }],
  ['fields without key', { ...blockerOwners, fields: ['assignee', 'status'] }],
  ['duplicate fields', { ...blockerOwners, fields: ['key', 'status', 'status'] }],
  ['a missing property', { ...blockerOwners, view: undefined }],
  ['an array', [blockerOwners]],
  ['null', null],
];

describe('validatePlugin', () => {
  it.each([
    ['Blocker owners', blockerOwners],
    ['Unassigned handoffs', unassignedHandoffs],
  ])('accepts the %s example', (_name, input) => {
    const result = validatePlugin(input);
    expect(result).toEqual({ ok: true, plugin: input });
  });

  it('returns a copy that does not alias the input', () => {
    const input = structuredClone(blockerOwners);
    const result = validatePlugin(input);
    if (!result.ok) throw new Error(result.errors.join('; '));
    input.fields.push('summary');
    expect(result.plugin.fields).toEqual(['key', 'assignee', 'status']);
  });

  it.each(badCases)('rejects %s with a reason', (_name, input) => {
    const result = validatePlugin(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });

  it('agrees with the Ajv 2020-12 reference on every case', () => {
    for (const input of [blockerOwners, unassignedHandoffs, ...badCases.map(([, value]) => value)]) {
      const plain: unknown = JSON.parse(JSON.stringify(input) ?? 'null');
      expect(validatePlugin(plain).ok).toBe(reference(plain));
    }
  });

  it('names the failing property', () => {
    const result = validatePlugin({ ...blockerOwners, schemaVersion: 2 });
    expect(result).toEqual({ ok: false, errors: [expect.stringContaining('/schemaVersion')] });
  });

  it('rejects oversized and non-JSON values before schema checks', () => {
    const huge = { ...blockerOwners, name: 'A'.repeat(MAX_PLUGIN_BYTES) };
    expect(validatePlugin(huge)).toEqual({ ok: false, errors: [`Plugin exceeds ${MAX_PLUGIN_BYTES} bytes.`] });

    const cyclic: Record<string, unknown> = { ...blockerOwners };
    cyclic.self = cyclic;
    expect(validatePlugin(cyclic)).toEqual({ ok: false, errors: ['Plugin must be plain JSON data.'] });
    expect(validatePlugin(() => blockerOwners).ok).toBe(false);
  });
});

describe('parsePlugin', () => {
  it('accepts example text', () => {
    expect(parsePlugin(JSON.stringify(unassignedHandoffs, null, 2))).toEqual({ ok: true, plugin: unassignedHandoffs });
  });

  it('rejects malformed and oversized text', () => {
    expect(parsePlugin('{"schemaVersion":')).toEqual({ ok: false, errors: ['Plugin is not valid JSON.'] });
    const padded = JSON.stringify(blockerOwners) + ' '.repeat(MAX_PLUGIN_BYTES);
    expect(parsePlugin(padded)).toEqual({ ok: false, errors: [`Plugin exceeds ${MAX_PLUGIN_BYTES} bytes.`] });
    expect(parsePlugin('"' + 'é'.repeat(MAX_PLUGIN_BYTES / 2) + '"').ok).toBe(false);
  });
});
