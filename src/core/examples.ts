import blockerOwnersInput from '../../plugins/blocker-owners.json';
import unassignedHandoffsInput from '../../plugins/unassigned-handoffs.json';
import type { Plugin } from './types';
import { validatePlugin } from './validate';

function example(input: unknown): Plugin {
  const result = validatePlugin(input);
  if (!result.ok) throw new Error(`Invalid example plugin: ${result.errors.join('; ')}`);
  return result.plugin;
}

export const starters = [example(blockerOwnersInput), example(unassignedHandoffsInput)];
