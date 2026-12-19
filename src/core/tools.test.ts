import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import schema from '../../plugins/personal-tool.schema.json';
import { defaultTools, exportTool, MAX_TOOL_BYTES, parseTool, validateTool, type Tool, type ToolUI } from './tools';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const reference = ajv.compile(schema);
const [pangram, reply, length] = defaultTools();
const skill: Tool = { id: 'tone-check', name: 'Tone check', enabled: true, kind: 'skill', instruction: 'Point out stiff sentences.' };
const ui: ToolUI = { icon: 'linkedin', color: 'pine', widget: 'compact', shortcut: true, position: 1, standalone: false };
const icons = ['linkedin', 'pangram', 'type', 'sparkles', 'code', 'branch', 'gauge', 'check', 'file', 'zap', 'bug', 'message'];

const badCases: Array<[string, unknown]> = [
  ['an extra property', { ...pangram, prompt: 'Write like a human' }],
  ['a property of another kind', { ...pangram, tone: 'friendly' }],
  ['an unknown kind', { ...pangram, kind: 'script' }],
  ['a missing kind', { id: 'pangram', name: 'Pangram', enabled: true, show: ['ai'], target: 90 }],
  ['a missing setting', { ...reply, question: undefined }],
  ['a name with punctuation', { ...pangram, name: 'Pangram!' }],
  ['a name with a trailing newline', { ...pangram, name: 'Pangram\n' }],
  ['an id with a trailing newline', { ...pangram, id: 'pangram\n' }],
  ['an id with capitals', { ...pangram, id: 'Pangram' }],
  ['a non-boolean enabled', { ...pangram, enabled: 'yes' }],
  ['an empty show list', { ...pangram, show: [] }],
  ['a repeated score', { ...pangram, show: ['ai', 'ai'] }],
  ['an unknown score', { ...pangram, show: ['robot'] }],
  ['a target above 100', { ...pangram, target: 101 }],
  ['a target below 0', { ...pangram, target: -1 }],
  ['a fractional target', { ...pangram, target: 90.5 }],
  ['too few words', { ...reply, words: 9 }],
  ['too many words', { ...reply, words: 251 }],
  ['an unknown tone', { ...reply, tone: 'angry' }],
  ['an unknown language', { ...reply, language: 'French' }],
  ['a zero limit', { ...length, limit: 0 }],
  ['a limit above 100000', { ...length, limit: 100001 }],
  ['an unknown unit', { ...length, unit: 'pages' }],
  ['an array', [pangram]],
  ['null', null],
  ['an empty instruction', { ...skill, instruction: '' }],
  ['a blank instruction', { ...skill, instruction: ' \n\t ' }],
  ['an instruction over 500 characters', { ...skill, instruction: 'a'.repeat(501) }],
  ['a non-string instruction', { ...skill, instruction: ['Be kind'] }],
  ['a skill without an instruction', { ...skill, instruction: undefined }],
  ['a skill with a script', { ...skill, script: 'fetch("/steal")' }],
  ['a skill with a url', { ...skill, url: 'https://example.com/prompt' }],
  ['a skill with credentials', { ...skill, token: 'secret' }],
  ['a skill with another kind setting', { ...skill, words: 80 }],
  ['a ui missing a setting', { ...pangram, ui: { ...ui, standalone: undefined } }],
  ['an empty ui', { ...reply, ui: {} }],
  ['a ui with an extra key', { ...length, ui: { ...ui, label: 'Mine' } }],
  ['a ui with a url', { ...skill, ui: { ...ui, href: 'https://example.com' } }],
  ['a ui with css', { ...pangram, ui: { ...ui, style: 'color: red' } }],
  ['a ui with code', { ...reply, ui: { ...ui, onClick: 'alert(1)' } }],
  ['a ui position of 0', { ...length, ui: { ...ui, position: 0 } }],
  ['a ui position of 13', { ...length, ui: { ...ui, position: 13 } }],
  ['a fractional ui position', { ...length, ui: { ...ui, position: 1.5 } }],
  ['a string ui position', { ...length, ui: { ...ui, position: '2' } }],
  ['an icon url', { ...skill, ui: { ...ui, icon: 'https://example.com/icon.svg' } }],
  ['a hex color', { ...skill, ui: { ...ui, color: '#ff0000' } }],
  ['an unknown widget', { ...skill, ui: { ...ui, widget: 'full' } }],
  ['a non-boolean shortcut', { ...pangram, ui: { ...ui, shortcut: 'yes' } }],
  ['a non-boolean standalone', { ...pangram, ui: { ...ui, standalone: 1 } }],
  ['a null ui', { ...reply, ui: null }],
  ['an array ui', { ...reply, ui: [ui] }],
];

describe('defaultTools', () => {
  it('returns the three enabled defaults without ui', () => {
    expect(defaultTools()).toEqual([
      { id: 'pangram', name: 'Pangram', enabled: true, kind: 'pangram', show: ['human', 'assisted', 'ai'], target: 90 },
      {
        id: 'linkedin-reply', name: 'LinkedIn reply', enabled: true, kind: 'reply',
        tone: 'friendly', words: 80, language: 'English', question: false,
      },
      { id: 'text-length', name: 'Text length', enabled: true, kind: 'length', unit: 'words', limit: 100, readingTime: true },
    ]);
    for (const tool of defaultTools()) expect('ui' in tool).toBe(false);
  });

  it('returns fresh copies each call', () => {
    const first = defaultTools();
    first[0].enabled = false;
    if (first[0].kind === 'pangram') first[0].show.pop();
    expect(defaultTools()[0]).toEqual(pangram);
  });

  it('passes both validators', () => {
    for (const tool of defaultTools()) {
      expect(reference(tool)).toBe(true);
      expect(validateTool(tool)).toEqual({ ok: true, tool });
    }
  });
});

describe('validateTool', () => {
  it('accepts the bounds of every range', () => {
    for (const tool of [
      { ...pangram, show: ['ai'], target: 0 },
      { ...pangram, show: ['ai', 'human'], target: 100 },
      { ...reply, tone: 'curious', words: 10, language: 'Spanish', question: true },
      { ...reply, tone: 'direct', words: 250 },
      { ...length, unit: 'characters', limit: 1, readingTime: false },
      { ...length, limit: 100000 },
      skill, { ...skill, instruction: 'a'.repeat(500) },
    ]) {
      expect(reference(tool)).toBe(true);
      expect(validateTool(tool).ok).toBe(true);
    }
  });

  it('accepts a complete ui on every kind and every allowed value', () => {
    const uis: ToolUI[] = [
      ui,
      { icon: 'message', color: 'slate', widget: 'wide', shortcut: false, position: 12, standalone: true },
      { icon: 'bug', color: 'amber', widget: 'none', shortcut: false, position: 6, standalone: false },
      ...icons.map((icon, index) => ({ ...ui, icon: icon as ToolUI['icon'], position: index + 1 })),
      ...(['blue', 'plum'] as const).map((color) => ({ ...ui, color })),
    ];
    for (const base of [pangram, reply, length, skill]) {
      for (const look of uis) {
        const tool = { ...base, ui: look };
        expect(reference(tool)).toBe(true);
        expect(validateTool(tool)).toEqual({ ok: true, tool });
      }
    }
  });

  it.each(badCases)('rejects %s', (_name, input) => {
    expect(reference(JSON.parse(JSON.stringify(input) ?? 'null'))).toBe(false);
    const result = validateTool(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });

  it('names the offending setting', () => {
    const result = validateTool({ ...reply, words: 9 });
    expect(result.ok ? [] : result.errors.join(' ')).toContain('/words');
    const nested = validateTool({ ...reply, ui: { ...ui, position: 13 } });
    expect(nested.ok ? [] : nested.errors.join(' ')).toContain('/ui/position');
  });

  it('returns fresh data in a fixed key order', () => {
    const input = { target: 50, show: ['ai'], kind: 'pangram', enabled: false, name: 'Mine', id: 'mine' };
    const result = validateTool(input);
    if (!result.ok) throw new Error('expected valid');
    expect(Object.keys(result.tool)).toEqual(['id', 'name', 'enabled', 'kind', 'show', 'target']);
    if (result.tool.kind === 'pangram') expect(result.tool.show).not.toBe(input.show);
  });

  it('orders ui keys canonically, puts ui last and copies it', () => {
    const look = { standalone: true, position: 3, shortcut: false, widget: 'wide', color: 'plum', icon: 'gauge' };
    const input = { ui: look, instruction: 'Keep it short.', kind: 'skill', enabled: true, name: 'Short', id: 'short' };
    const result = validateTool(input);
    if (!result.ok) throw new Error('expected valid');
    expect(Object.keys(result.tool)).toEqual(['id', 'name', 'enabled', 'kind', 'instruction', 'ui']);
    expect(Object.keys(result.tool.ui ?? {})).toEqual(['icon', 'color', 'widget', 'shortcut', 'position', 'standalone']);
    expect(result.tool.ui).not.toBe(look);
    const again = validateTool(result.tool);
    expect(again.ok && again.tool.ui !== result.tool.ui && again.tool.ui?.position === 3).toBe(true);
    look.position = 9;
    expect(result.tool.ui?.position).toBe(3);
  });

  it('rejects values that are not plain JSON or are too large', () => {
    expect(validateTool({ ...pangram, show: [1n] })).toEqual({ ok: false, errors: ['Tool must be plain JSON data.'] });
    const big = { ...pangram, name: 'a'.repeat(MAX_TOOL_BYTES) };
    expect(validateTool(big)).toEqual({ ok: false, errors: [`Tool exceeds ${MAX_TOOL_BYTES} bytes.`] });
  });
});

describe('parseTool and exportTool', () => {
  it('round-trips every tool, with and without ui, through export and parse', () => {
    const tools = [...defaultTools(), skill, ...[pangram, reply, length, skill].map((tool) => ({ ...tool, ui }))];
    for (const tool of tools) {
      const text = exportTool(tool);
      expect(text).toBe(JSON.stringify(tool, null, 2));
      expect(parseTool(text)).toEqual({ ok: true, tool });
    }
  });

  it('rejects text that is not JSON, too large or invalid', () => {
    expect(parseTool('{')).toEqual({ ok: false, errors: ['Tool is not valid JSON.'] });
    expect(parseTool(' '.repeat(MAX_TOOL_BYTES + 1))).toEqual({ ok: false, errors: [`Tool exceeds ${MAX_TOOL_BYTES} bytes.`] });
    expect(parseTool(JSON.stringify({ ...length, code: 'run()' })).ok).toBe(false);
    expect(parseTool(JSON.stringify({ ...skill, ui: { ...ui, css: 'x' } })).ok).toBe(false);
  });

  it('refuses to export an invalid tool and drops nothing silently', () => {
    const leaky: Tool = Object.assign({ ...reply }, { secret: 'token' });
    expect(() => exportTool(leaky)).toThrow(/Invalid tool/);
    const styled: Tool = { ...skill, ui: Object.assign({ ...ui }, { url: 'https://example.com' }) };
    expect(() => exportTool(styled)).toThrow(/Invalid tool/);
  });
});
