import { validatePlugin, type Plugin } from '../core';
import { defaultTools, validateTool, type Tool } from '../core/tools';
import { validateCode } from '../live/files';
import { compileSource, defaultSource } from '../surface';
import type { Accent, Density, Workspace } from './types';

export const MAX_PLUGINS = 20;
export const MAX_TOOLS = 12;
export const MAX_SOURCE_LENGTH = 12000;
const DENSITIES: readonly Density[] = ['compact', 'comfortable'];
const ACCENTS: readonly Accent[] = ['pine', 'blue', 'plum'];
const WORKSPACE_KEYS = ['plugins', 'disabled', 'hidden', 'order', 'density', 'accent', 'tools', 'source', 'code'];

export function defaultWorkspace(): Workspace {
  return { plugins: [], disabled: [], hidden: [], order: [], density: 'comfortable', accent: 'pine' };
}

export type WorkspaceResult = { ok: true; workspace: Workspace } | { ok: false; errors: string[] };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function idList(name: string, value: unknown, installed: Set<string>, errors: string[]): string[] {
  if (!Array.isArray(value)) {
    errors.push(`${name} must be an array`);
    return [];
  }
  const seen = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string' || !installed.has(id)) errors.push(`${name} names an unknown plugin`);
    else if (seen.has(id)) errors.push(`${name} repeats ${id}`);
    else seen.add(id);
  }
  return [...seen];
}

/** Validates a present tools list. Ids and names, compared without case, must be unique. */
function toolList(value: unknown, errors: string[]): Tool[] {
  if (!Array.isArray(value)) {
    errors.push('tools must be an array');
    return [];
  }
  if (value.length > MAX_TOOLS) {
    errors.push(`at most ${MAX_TOOLS} tools`);
    return [];
  }
  const tools: Tool[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  value.forEach((candidate: unknown, index: number) => {
    const result = validateTool(candidate);
    if (!result.ok) errors.push(...result.errors.map((error) => `tools[${index}]: ${error}`));
    else if (ids.has(result.tool.id)) errors.push(`duplicate tool id ${result.tool.id}`);
    else if (names.has(result.tool.name.toLowerCase())) errors.push(`duplicate tool name ${result.tool.name}`);
    else {
      ids.add(result.tool.id);
      names.add(result.tool.name.toLowerCase());
      tools.push(result.tool);
    }
  });
  return tools;
}

/** Compiles a present source. Its tools live apart from plugins, so their IDs may not collide. */
function sourceText(value: unknown, installed: Set<string>, errors: string[]): string | undefined {
  if (typeof value !== 'string' || value.length === 0) {
    errors.push('source must be a non-empty string');
    return undefined;
  }
  if (value.length > MAX_SOURCE_LENGTH) {
    errors.push(`source exceeds ${MAX_SOURCE_LENGTH} characters`);
    return undefined;
  }
  try {
    const { tools } = compileSource(value);
    for (const tool of tools) {
      if (installed.has(tool.id)) errors.push(`source tool ${tool.id} collides with a saved plugin`);
    }
  } catch (error) {
    errors.push(`source: ${error instanceof Error ? error.message : 'invalid source'}`);
    return undefined;
  }
  return value;
}

/** Validates personal code overrides through the owner of the file contract. */
function codeFiles(value: unknown, errors: string[]): Record<string, string> | undefined {
  try {
    return validateCode(value);
  } catch (error) {
    errors.push(`code: ${error instanceof Error ? error.message : 'invalid code'}`);
  }
}

/** The Workspace.jsx program in effect: the saved one, or the default. */
export function currentSource(workspace: Workspace): string {
  return workspace.source ?? defaultSource;
}

/** Tools defined by the workspace source, separate from installed plugins. */
export function sourceTools(workspace: Workspace): Plugin[] {
  return compileSource(currentSource(workspace)).tools;
}

/** The personal tools in a workspace: its own list, or the defaults when it has none. */
export function workspaceTools(workspace: Workspace): Tool[] {
  return workspace.tools ?? defaultTools();
}

/**
 * Validates untrusted workspace input and rebuilds it from allowed fields only,
 * so nothing beyond the plugin definitions and layout settings is ever stored.
 */
export function validateWorkspace(input: unknown): WorkspaceResult {
  if (!isRecord(input)) return { ok: false, errors: ['workspace must be an object'] };
  const errors: string[] = [];
  for (const key of Object.keys(input)) {
    if (!WORKSPACE_KEYS.includes(key)) errors.push(`unexpected property ${key}`);
  }

  const plugins: Plugin[] = [];
  const installed = new Set<string>();
  if (!Array.isArray(input.plugins)) errors.push('plugins must be an array');
  else if (input.plugins.length > MAX_PLUGINS) errors.push(`at most ${MAX_PLUGINS} plugins`);
  else {
    input.plugins.forEach((candidate: unknown, index: number) => {
      const result = validatePlugin(candidate);
      if (!result.ok) errors.push(...result.errors.map((error) => `plugins[${index}]: ${error}`));
      else if (installed.has(result.plugin.id)) errors.push(`duplicate plugin id ${result.plugin.id}`);
      else {
        installed.add(result.plugin.id);
        plugins.push({ ...result.plugin, fields: [...result.plugin.fields] });
      }
    });
  }

  const disabled = idList('disabled', input.disabled, installed, errors);
  const hidden = idList('hidden', input.hidden, installed, errors);
  const order = idList('order', input.order, installed, errors);
  const density = DENSITIES.find((value) => value === input.density);
  const accent = ACCENTS.find((value) => value === input.accent);
  if (!density) errors.push('density must be compact or comfortable');
  if (!accent) errors.push('accent must be pine, blue or plum');
  const tools = input.tools === undefined ? undefined : toolList(input.tools, errors);
  const source = input.source === undefined ? undefined : sourceText(input.source, installed, errors);
  const code = input.code === undefined ? undefined : codeFiles(input.code, errors);

  if (errors.length || !density || !accent) return { ok: false, errors };
  const workspace: Workspace = { plugins, disabled, hidden, order, density, accent };
  if (tools) workspace.tools = tools;
  if (source !== undefined) workspace.source = source;
  if (code !== undefined) workspace.code = code;
  return { ok: true, workspace };
}

/** Plugins in display order: listed order first, then the rest as installed. */
function ordered(workspace: Workspace): Plugin[] {
  const rank = new Map(workspace.order.map((id, index) => [id, index]));
  const position = (plugin: Plugin, index: number) => rank.get(plugin.id) ?? workspace.order.length + index;
  return workspace.plugins
    .map((plugin, index) => ({ plugin, at: position(plugin, index) }))
    .sort((a, b) => a.at - b.at)
    .map(({ plugin }) => plugin);
}

/** Cards shown in the panel. Hiding changes layout only. */
export function visiblePlugins(workspace: Workspace): Plugin[] {
  return ordered(workspace).filter((plugin) => !workspace.hidden.includes(plugin.id));
}

/** Tools the agent may discover and run. Disabling blocks execution. */
export function enabledPlugins(workspace: Workspace): Plugin[] {
  return ordered(workspace).filter((plugin) => !workspace.disabled.includes(plugin.id));
}

export function runnablePlugin(workspace: Workspace, id: string): Plugin | null {
  return enabledPlugins(workspace).find((plugin) => plugin.id === id) ?? null;
}
