import { useState } from 'react';
import { FloppyDiskIcon } from '@phosphor-icons/react';

type Draft = { base: string; text: string };
type Picker = (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
type FolderWindow = Window & { showDirectoryPicker?: Picker };

// Only a user-selected folder can receive an edit. Never create a path or overwrite
// a file whose bytes differ from the reviewed base.
export async function applyToFolder(root: FileSystemDirectoryHandle, path: string, draft: Draft) {
  const parts = path.split('/');
  if (!/^(static\/panel|src|local)\//.test(path) || parts.some(p => !p || p.startsWith('.') || p.includes('\\'))) {
    throw Error('Choose an app source file.');
  }
  const name = parts.pop()!;
  let folder = root;
  for (const part of parts) folder = await folder.getDirectoryHandle(part);
  const file = await folder.getFileHandle(name);
  const check = async () => {
    const current = new Uint8Array(await (await file.getFile()).arrayBuffer());
    const base = new TextEncoder().encode(draft.base);
    if (current.length !== base.length || !current.every((byte,i) => byte === base[i])) {
      throw Error('This file differs from the reviewed version. Nothing was written.');
    }
  };
  await check();
  const stream = await file.createWritable();
  try {
    await stream.write(draft.text);
    await check();
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

export function LocalWrite({ path, draft }: { path: string; draft: Draft }) {
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  if (!(window as FolderWindow).showDirectoryPicker || !/^(static\/panel|src|local)\//.test(path)) return null;
  async function write() {
    setBusy(true); setStatus('');
    try {
      const folder = await (window as FolderWindow).showDirectoryPicker!({ mode: 'readwrite' });
      if (!window.confirm('Replace ' + folder.name + '/' + path + ' with this draft? Changes to source can run code in this copy.')) return;
      await applyToFolder(folder,path,draft);
      setStatus('Saved to ' + folder.name + '/' + path + '. Rebuild that copy to run the change.');
    } catch (e) {
      if (e instanceof DOMException) {
        if (e.name !== 'AbortError') setStatus('Choose the project root and allow access, or save a patch.');
      } else setStatus(e instanceof Error ? e.message : 'Could not save the file.');
    } finally { setBusy(false); }
  }
  return <>
    <button className="small" disabled={busy} onClick={write}><FloppyDiskIcon/>Apply to folder</button>
    {status && <p className="project-note" role="status">{status}</p>}
  </>;
}
