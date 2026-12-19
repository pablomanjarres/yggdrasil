import { applyCode, type Edits } from '../../src/live/files';
import type { JiraReadResult } from '../../src/jira';
import type { Draft, Snapshot, Workspace } from '../../src/store';
import { sampleRead, sampleStore } from './sample';

export const hosted = process.env.NEXT_PUBLIC_FORGE === '1';
type State = { snapshot: Snapshot; draft: Draft | null };

export function session(profile: string) {
  async function call<T>(name: string, payload: Record<string, unknown> = {}) {
    const { invoke } = await import('@forge/bridge');
    // Calls without metadata return the unwrapped resolver result.
    return invoke<T>(name, payload) as Promise<T>;
  }
  return {
    async discover() {
      return call<import('../../src/resolvers/discover').Impact[]>('discover');
    },
    async load(): Promise<State> {
      if (hosted) return call<State>('load');
      return { snapshot: await sampleStore.current(profile), draft: await sampleStore.getDraft(profile) };
    },
    async read(issueKey: string) {
      return hosted ? call<JiraReadResult>('read', { issueKey }) : sampleRead(issueKey);
    },
    async saveCode(edits: Edits, baseRevision: number) {
      if (hosted) return call<Snapshot>('saveCode', { edits, baseRevision });
      const { workspace } = await sampleStore.current(profile);
      const { code, ...other } = workspace;
      const next = applyCode(code ?? {}, edits);
      return sampleStore.commit(profile, Object.keys(next).length ? { ...other, code: next } : other, baseRevision);
    },
    async saveSource(source: string, baseRevision: number) {
      if (hosted) return call<Snapshot>('saveSource', { source, baseRevision });
      const { workspace } = await sampleStore.current(profile);
      return sampleStore.commit(profile, { ...workspace, source }, baseRevision);
    },
    async preview(workspace: Workspace, baseRevision: number) {
      return hosted ? call<Draft>('preview', { workspace, baseRevision })
        : sampleStore.saveDraft(profile, workspace, baseRevision);
    },
    async apply(draftId: string, baseRevision: number) {
      return hosted ? call<Snapshot>('apply', { draftId, baseRevision })
        : sampleStore.apply(profile, draftId, baseRevision);
    },
    async discard(draftId: string) {
      return hosted ? call<void>('discard', { draftId }) : sampleStore.discard(profile, draftId);
    },
    async undo(baseRevision: number) {
      return hosted ? call<Snapshot>('undo', { baseRevision }) : sampleStore.undo(profile, baseRevision);
    },
  };
}

export async function initialContext() {
  if (!hosted) return { key: 'PAY-42', locked: false, dark: false };
  const { view } = await import('@forge/bridge');
  const ctx = await view.getContext();
  const key = ctx.extension.issue?.key;
  return { key: typeof key === 'string' ? key : '', locked: !!key, dark: ctx.theme?.colorMode === 'dark' };
}

export async function openRovo(prompt: string) {
  const { rovo } = await import('@forge/bridge');
  if (!await rovo.isEnabled()) throw Error('Rovo is off for this site. Use the tool builder instead.');
  await rovo.open({ type: 'forge', agentKey: 'yggdrasil-agent', agentName: 'Yggdrasil', prompt });
}

export async function openSource(issueKey: string) {
  const { router } = await import('@forge/bridge');
  await router.open('/browse/' + encodeURIComponent(issueKey));
}
