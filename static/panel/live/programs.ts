import { applyCode, type Code, type Edits } from '../../../src/live/files';
import { render } from './render';
import type { Data, Program } from './machine';

export const slots: Record<string, string[]> = {
  App: ['Sidebar','Topbar','Tools','Content'],
  Sidebar: ['Brand','Create','Navigation','Shortcuts','Settings','Profile'],
  Topbar: ['Navigation','Context','Project','Actions'],
  Chat: ['Widgets','Conversation','Composer'],
  Welcome: ['Grove'],
  Composer: ['Selection','Field','Actions','Usage','Ideas'],
  Jira: ['Canvas','Toolbar','Composer','Results','Widgets'],
};
export type Programs = Record<string, Program>;

export async function prepare(code: Code, data: Data) {
  const programs: Programs = {};
  const names = Object.keys(code).filter(name => name.endsWith('.tsx'));
  if (!names.length) return programs;
  const { compile } = await import('./machine');
  for (const path of names) {
    try {
      const fn = await compile(code[path]);
      const keys = slots[path.slice(0, -4)] ?? [];
      const { tree } = fn({ mode:'', instruction:'', ...data }, keys);
      render(tree, Object.fromEntries(keys.map(key => [key,null])), () => {});
      programs[path] = fn;
    } catch (error) {
      throw Error(path + ' · ' + (error instanceof Error ? error.message : 'Could not run this file.'));
    }
  }
  return programs;
}

export async function checkEdits(code: Code, edits: Edits, data: Data) {
  const next = applyCode(code, edits);
  await prepare(next, data);
  return next;
}
