import type { Tool } from '../../../src/core/tools';

export type Mode = { name: string; instruction: string; ids?: string[] };
export const presets: Mode[] = [
  { name: 'General', instruction: '' },
  { name: 'Code review', instruction: 'Review code and design changes. Start with the highest impact issue. Explain how to reproduce it and suggest a small fix. Mark assumptions and missing context.' },
  { name: 'Writing', instruction: 'Act as an editor. Preserve the facts and the voice. Give the requested copy directly. Do not invent claims, dates or personal experience.' },
];

export function focused(tools: Tool[], mode: Mode) {
  if (mode.ids) return tools.filter(t => mode.ids?.includes(t.id));
  if (mode === presets[1]) return tools.filter(t => t.kind === 'skill' || t.kind === 'length');
  if (mode === presets[2]) return tools.filter(t => t.id !== 'review-code');
  return tools;
}

export function readModes(profile: string): Mode[] {
  try {
    const data = JSON.parse(localStorage.getItem('ygg.modes.' + profile) ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.filter(m => typeof m?.name === 'string' && m.name.length <= 32 &&
      typeof m.instruction === 'string' && m.instruction.length <= 600 &&
      Array.isArray(m.ids) && m.ids.every((id: unknown) => typeof id === 'string'));
  } catch { return []; }
}
