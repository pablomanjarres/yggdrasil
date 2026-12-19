import type { Tool, ToolUI } from '../../../src/core/tools';

const defaults: Record<Tool['kind'], ToolUI> = {
  pangram: { icon: 'pangram', color: 'pine', position: 1, shortcut: true, widget: 'compact', standalone: false },
  length: { icon: 'type', color: 'amber', position: 2, shortcut: false, widget: 'compact', standalone: false },
  reply: { icon: 'linkedin', color: 'blue', position: 3, shortcut: true, widget: 'compact', standalone: false },
  skill: { icon: 'sparkles', color: 'plum', position: 4, shortcut: false, widget: 'compact', standalone: false },
};

export const appearance = (t: Tool): ToolUI => t.ui ?? { ...defaults[t.kind] };

export const withUI = (t: Tool) => ({ ...t, ui: appearance(t) });
export const appearancesEqual = (a: Tool, b: Tool) => JSON.stringify(withUI(a)) === JSON.stringify(withUI(b));

export function surfaces(t: Tool) {
  const ui = appearance(t);
  return [ui.widget !== 'none' && ui.widget + ' widget · slot ' + ui.position, ui.shortcut && 'sidebar',
    ui.standalone ? 'manual only' : 'workflow', ui.icon + ' icon', ui.color].filter(Boolean).join(' · ');
}

export function widgets(tools: Tool[]) {
  return tools.filter(t => t.enabled && appearance(t).widget !== 'none')
    .sort((a, b) => appearance(a).position - appearance(b).position);
}

export function moveWidget(tools: Tool[], id: string, delta: number) {
  const shown = widgets(tools);
  const i = shown.findIndex(t => t.id === id);
  if (i < 0 || !shown[i + delta]) return tools;
  shown.splice(i + delta, 0, ...shown.splice(i, 1));
  return tools.map(t => shown.includes(t) ? { ...t, ui: { ...appearance(t), position: shown.indexOf(t) + 1 } } : t);
}

export function workflow(tools: Tool[]) {
  return tools.filter(t => t.enabled && !appearance(t).standalone);
}
