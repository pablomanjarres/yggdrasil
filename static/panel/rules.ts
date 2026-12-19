import type { Plugin } from '../../src/core';
import type { Workspace } from '../../src/store';
export { starters } from '../../src/core/examples';

export function copyForInstall(plugin: Plugin, installed: Plugin[]): Plugin {
  const name = plugin.name;
  const taken = (p: Plugin) => installed.some(i => i.id === p.id || i.name.toLowerCase() === p.name.toLowerCase());
  let copy = plugin;
  for (let n = 2; taken(copy); n++) {
    const suffix = ' ' + n;
    copy = { ...plugin, id: plugin.id.slice(0, 40 - suffix.length).replace(/-$/, '') + '-' + n,
      name: name.slice(0, 48 - suffix.length).trimEnd() + suffix };
  }
  return copy;
}

export function toggle<T>(items: T[], value: T) {
  return items.includes(value) ? items.filter(item => item !== value) : [...items, value];
}

export function orderOf(workspace: Workspace) {
  return [...new Set([...workspace.order, ...workspace.plugins.map(p => p.id)])];
}

export function saveRule(workspace: Workspace, plugin: Plugin, pin: boolean, compact: boolean): Workspace {
  const original = workspace.plugins.find(p => p.id === plugin.id);
  const plugins = original ? workspace.plugins.map(p => p.id === plugin.id ? plugin : p) : [...workspace.plugins, plugin];
  const order = orderOf({ ...workspace, plugins });
  return {
    ...workspace, plugins, density: compact ? 'compact' : 'comfortable',
    order: pin ? [plugin.id, ...order.filter(id => id !== plugin.id)]
      : order[0] === plugin.id ? [...order.slice(1), plugin.id] : order,
  };
}

export function changedRule(current: Workspace, next: Workspace) {
  return next.plugins.find(p => JSON.stringify(current.plugins.find(old => old.id === p.id)) !== JSON.stringify(p));
}

export function share(plugin: Plugin) {
  const { schemaVersion, id, version, name, capability, relation, status, assignee, fields, view } = plugin;
  return JSON.stringify({ schemaVersion, id, version, name, capability, relation, status, assignee, fields, view }, null, 2);
}

export const directions = { blockedBy: 'Is blocked by', blocks: 'Blocks', other: 'Other link' };
export function describe(p: Plugin) {
  const direction = { blockedBy: 'blockers', blocks: 'downstream issues', any: 'linked issues' }[p.relation];
  const status = { open: 'Open', done: 'Completed', any: 'All' }[p.status];
  return status + ' ' + direction + { assigned: ' with owners', unassigned: ' without owners', any: '' }[p.assignee];
}
