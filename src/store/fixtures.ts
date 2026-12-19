import type { Plugin } from '../core';
import { starters } from '../core/examples';
import { defaultWorkspace } from './workspace';
import type { Workspace } from './types';

export const [blockerOwners, unassignedHandoffs] = starters;

export function workspaceWith(...plugins: Plugin[]): Workspace {
  return { ...defaultWorkspace(), plugins, order: plugins.map((item) => item.id) };
}
