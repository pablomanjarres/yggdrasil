import { ColumnsIcon, ChatCircleIcon } from '@phosphor-icons/react';
import { ProductMark } from '../ProductMark';
import { Editor, type StudioProps } from './Editor';
import { Meters } from './Meters';
import type { Studio } from './useStudio';

export function StudioView(props: StudioProps) {
  const { studio, busy } = props;
  return <>
    <Editor {...props}/>
    <button className="return-chat small" disabled={busy} onClick={() => studio.patch({ open: false })}>
      <ChatCircleIcon/>Chat</button>
    {!!studio.meters.length && <Meters key={studio.canvas?.corner} {...props}/>}
  </>;
}

export function CanvasButton({ studio, busy }: StudioProps) {
  const label = studio.open ? 'Close writing canvas' : 'Open writing canvas';
  return <button className="icon" title={label} aria-label={label} aria-pressed={studio.open} disabled={busy}
    onClick={() => studio.open ? studio.patch({ open: false }) : studio.reveal()}>
    <ColumnsIcon weight={studio.open ? 'duotone' : 'regular'}/>
  </button>;
}

export function Disclosure({ studio, connected }: { studio: Studio; connected: boolean }) {
  const { scan, pangram } = studio;
  return <><ProductMark product="claude"/>Claude · Chat{studio.canvas && ' + draft + tab titles'} + Workspace.jsx
    {connected && pangram && !pangram.ui?.standalone && <> · <label title="When the agent adds Pangram, send generated draft text for scoring. Scans may use credits.">
      <input type="checkbox" checked={scan.auto} onChange={e => scan.setAuto(e.target.checked)}/> Pangram on drafts
    </label></>}
  </>;
}
