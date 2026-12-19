import { useEffect, useState } from 'react';
import { hosted, type session } from '../host';

type Host = ReturnType<typeof session>;
type State = Awaited<ReturnType<Host['load']>>;

// Rovo runs outside the iframe. Read the signed-in person's state while its chat is active.
export function useSync(host: Host, enabled: boolean, revision: number, draftId: string | undefined, receive: (state: State) => void) {
  const [until, watch] = useState(0);
  useEffect(() => {
    if (!hosted || !enabled) return;
    let cancelled = false, loading = false;
    const read = async () => {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const state = await host.load();
        if (cancelled || state.snapshot.revision < revision) return;
        if (state.snapshot.revision !== revision || state.draft?.id !== draftId) {
          watch(0);
          receive(state);
        }
      } catch { /* A manual refresh shows any connection error. */ }
      finally { loading = false; }
    };
    let timer: number;
    function schedule() {
      timer = window.setTimeout(async () => {
        await read();
        if (!cancelled) schedule();
      }, Date.now() < until ? 3200 : 45000);
    }
    // Closing Rovo changes the Jira iframe width even when focus stays outside it.
    let resized: number | undefined;
    function onResize() {
      if (!until) return;
      clearTimeout(resized);
      resized = window.setTimeout(read, 250);
    }
    schedule();
    window.addEventListener('resize', onResize);
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(resized);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [host, enabled, revision, draftId, until]);
  return () => watch(Date.now() + 300000);
}
