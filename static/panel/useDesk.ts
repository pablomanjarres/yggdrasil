import { checkEdits } from './live/programs';
import type { Edits } from '../../src/live/files';
import { ownerChart, type Chart } from '../../src/live/chart';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Fact, Plugin } from '../../src/core';
import type { Tool } from '../../src/core/tools';
import type { IssueData } from './host';
import { defaultWorkspace, type Draft, type Snapshot, type Workspace } from '../../src/store';
import { useSync } from './surface/useSync';
import { initialContext, hosted, openRovo, session } from './host';
import { changedRule, copyForInstall, saveRule } from './rules';

type Panel = 'edit' | 'preview' | 'share' | 'settings' | 'profile' | 'issue' | 'detail' | 'help' | 'import' | 'configure' | 'picker' | 'layout';
type Notice = { text: string; error?: boolean };

export function useDesk() {
  const [editor, openEditor] = useState(false);
  const [requestedTool, showTool] = useState<{path:string}>();
  const [liveInput, setLiveInput] = useState('');
  const [code, setCode] = useState(false);
  const [profile, setProfile] = useState('alex');
  const host = useMemo(() => session(profile), [profile]);
  const [snapshot, setSnapshot] = useState<Snapshot>({ revision: 0, workspace: defaultWorkspace() });
  const { workspace, revision } = snapshot;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [page, setPage] = useState<'home' | 'tools' | 'bench'>(hosted ? 'home' : 'bench');
  const [tool, setTool] = useState<Tool>();
  const [shortcut, selectShortcut] = useState('');
  const [surface, setSurface] = useState<'files' | 'changes' | 'terminal' | 'jira' | null>(null);
  const askLocal = useRef<((text: string) => boolean) | null>(null);
  const attach = useRef<((title: string, text: string) => void) | null>(null);
  const [thread, setThread] = useState(0);
  const [interfaceFirst, setInterfaceFirst] = useState(false);
  function configure(t: Tool, appearance = false) {
    setTool(t); setInterfaceFirst(appearance); setPanel('configure');
  }
  function create() { if (page === 'bench') setPanel('picker'); else edit(); }
  const [data, setData] = useState<IssueData>();
  const [detail, setDetail] = useState<Fact>();
  const [active, setActive] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Plugin>();
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [dark, setDark] = useState(false);
  const [ready, setReady] = useState(false);
  const pending = useRef(false);
  const key = data?.issue.key ?? '';

  useEffect(() => {
    let cancelled = false;
    async function start() {
      try {
        const ctx = await initialContext();
        const state = await host.load();
        if (cancelled) return;
        setSnapshot(state.snapshot);
        setDraft(state.draft);
        setDark(hosted ? ctx.dark : localStorage.getItem('ygg.theme') === 'dark');
        setLocked(ctx.locked);
        if (!ctx.key) setPanel('issue');
        else {
          const fresh = await host.read(ctx.key);
          if (!cancelled) setData(fresh);
        }
      } catch (error) {
        if (!cancelled) setNotice({ text: explain(error), error: true });
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    void start();
    return () => { cancelled = true; };
  }, [host]);

  async function perform(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice(undefined);
    try { await action(); }
    catch (error) { setNotice({ text: explain(error), error: true }); }
    finally { pending.current = false; setBusy(false); }
  }
  const sync = useSync(host, ready && !busy && !editor && !code && !panel, revision, draft?.id, state => {
    setSnapshot(state.snapshot); setDraft(state.draft);
    if (state.snapshot.revision !== revision) {
      setActive(''); setPage('home');
      setNotice({ text: 'Your workspace updated to v' + state.snapshot.revision + '.' });
    } else if (state.draft) setNotice({ text: 'Rovo prepared a draft. Choose Review draft.' });
  });
  const checkCode = (edits: Edits) => checkEdits(workspace.code ?? {}, edits,
    { issue: data?.issue ?? null, facts: data?.facts ?? [], partial: data?.partial ?? true, recovery: data?.recovery, input: liveInput });
  const saveCode = async (edits: Edits) => {
    let saved = false;
    await perform(async () => {
      try { await checkCode(edits); }
      catch (error) {
        setNotice({ text: String(error).slice(0,300), error: true });
        return;
      }
      const next = await host.saveCode(edits, revision);
      setSnapshot(next);
      saved = true;
    });
    return saved;
  };
  async function addChart(which: Chart) {
    const chart = ownerChart(which, workspace.code);
    if (!chart.existing && !await saveCode(chart.edits)) return false;
    showTool({path:chart.path});
    setNotice({ text: chart.existing ? 'Opened your saved chart' : 'Owner chart added · Only you' });
    return true;
  }
  const saveSource = async (source: string) => {
    let saved = false;
    await perform(async () => {
      const next = await host.saveSource(source, revision);
      setSnapshot(next); setActive(''); setCode(false); setPage('home'); setPanel(null);
      setNotice({ text: 'Workspace.jsx · v' + next.revision + ' · Only you' });
      saved = true;
    });
    return saved;
  };
  function switchProfile(next: string) {
    if (pending.current) return;
    if (next !== profile) {
      setLiveInput(''); openEditor(false); setCode(false); setReady(false); setSurface(null); selectShortcut(''); setProfile(next); setActive(''); setQuery(''); setTool(undefined); setData(undefined);
      setSnapshot({ workspace: defaultWorkspace(), revision: 0 }); setDraft(null);
    }
    setPanel(null); setNotice(undefined);
  }
  function refresh(issueKey = key, tool = active) {
    return perform(async () => {
      const [fresh, state] = await Promise.all([host.read(issueKey), host.load()]);
      setSnapshot(state.snapshot); setDraft(state.draft); setData(fresh); setActive(tool);
      setPage('home'); setPanel(null);
    });
  }
  const preview = (next: Workspace) => perform(async () => {
    const personal = !hosted && (page === 'bench' || JSON.stringify(next.tools) !== JSON.stringify(workspace.tools));
    if (!personal && !key) { setPanel('issue'); throw Error('Choose an issue to preview your change.'); }
    const fresh = personal ? data : await host.read(key);
    const proposal = await host.preview(next, revision);
    setDraft(proposal); setData(fresh); setPanel('preview');
  });
  function startTool(plugin: Plugin, compact = workspace.density === 'compact', pin = true) {
    return preview(saveRule(workspace, copyForInstall(plugin, workspace.plugins), pin, compact));
  }
  function edit(plugin?: Plugin) { setEditing(plugin); setPanel('edit'); }
  const apply = () => perform(async () => {
    if (!draft) return;
    const plugin = changedRule(workspace, draft.workspace);
    const next = await host.apply(draft.id, draft.baseRevision);
    setSnapshot(next); setPanel(null); setDraft(null);
    if (plugin) { setActive(plugin.id); setPage('home'); }
    else if (!hosted && JSON.stringify(workspace.tools) !== JSON.stringify(next.workspace.tools)) setPage('bench');
    setNotice({ text: plugin ? plugin.name + ' saved to your workspace.' : 'Workspace updated.' });
    requestAnimationFrame(() => document.getElementById('results')?.focus());
  });
  const discard = () => perform(async () => {
    if (draft) await host.discard(draft.id);
    setDraft(null); setPanel(null); setNotice({ text: 'Draft discarded.' });
  });
  const undo = () => perform(async () => {
    const fresh = key ? await host.read(key) : undefined;
    const next = await host.undo(revision);
    setData(fresh); setSnapshot(next); setActive(''); setPanel(null);
    setNotice({ text: 'Previous workspace restored.' });
  });
  const ask = (prompt: string) => perform(async () => {
    await openRovo(prompt + (key ? ' Current Jira issue ' + key + '.' : ''));
    sync(); setQuery('');
    setNotice({ text: 'Rovo opened. Your workspace will update here.' });
  });
  return { discover: host.discover, addChart, requestedTool, liveInput, setLiveInput, editor, openEditor, saveCode, checkCode, code, setCode, saveSource, profile, surface, setSurface, askLocal, attach, switchProfile, workspace, revision, draft, panel, setPanel, page, setPage, query, setQuery,
    data, key, detail, setDetail, active, setActive, editing, setEditing, notice, setNotice,
    busy, ready, locked, dark, setDark, refresh, preview, startTool, edit, apply, discard, undo, ask, create, tool, configure, interfaceFirst, shortcut, selectShortcut,
    thread, newThread: () => { selectShortcut(''); setThread(n => n + 1); setPage('bench'); } };
}
export type Desk = ReturnType<typeof useDesk>;

function explain(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  if (/denied|not-found|invalid-key/.test(message)) return 'Check the issue key and your Jira access.';
  if (/stale-revision|conflict|draft-/.test(message)) return 'The draft or workspace changed. Refresh and preview again.';
  if (message.includes('invalid-workspace')) return 'Check your workspace code and tool IDs.';
  if (message.includes('nothing-to-undo')) return 'No earlier changes to undo.';
  if (message.includes('rate-limited')) return 'Jira is busy. Try again shortly.';
  if (message.includes('history-full')) return 'This workspace has reached its revision limit.';
  if (message.startsWith('Rovo') || message.startsWith('Choose')) return message;
  return 'Could not complete this request. Check your connection and try again.';
}
