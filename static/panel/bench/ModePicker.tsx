import { useEffect, useRef, useState } from 'react';
import { RocketLaunchIcon, CheckIcon, CaretDownIcon, CodeIcon, CompassIcon, PenNibIcon, PencilIcon, PlusIcon, SlidersHorizontalIcon, XIcon } from '@phosphor-icons/react';
import type { Tool } from '../../../src/core/tools';
import { Badge } from './Appearance';
import { focused, presets, type Mode } from './modes';

type Props = {
  selected: Mode; choose: (mode: Mode) => void; custom: Mode[]; tools: Tool[];
  save: (modes: Mode[], mode: Mode) => void; disabled: boolean;
};

export function Modes({ selected, choose, custom, tools, save, disabled }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Mode>();
  const [editing, setEditing] = useState<Mode>();
  const all = [...presets,...custom];
  const icons = [CompassIcon,CodeIcon,PenNibIcon,RocketLaunchIcon];
  const Icon = icons[presets.indexOf(selected)] ?? SlidersHorizontalIcon;
  const [confirm, setConfirm] = useState(false);
  function close() { modal.current?.close(); setDraft(undefined); setEditing(undefined); setConfirm(false); }
  const exists = all.some(m => m !== editing && m.name.toLowerCase() === draft?.name.trim().toLowerCase());
  useEffect(() => { if (disabled) modal.current?.close(); }, [disabled]);
  return <>
    <button type="button" disabled={disabled} className="mode" aria-label={'Mode: ' + selected.name}
      onClick={() => modal.current?.showModal()}><Icon/><span>{selected.name}</span><CaretDownIcon/></button>
    <dialog ref={modal} aria-label="Modes" onCancel={close} onClick={e => { if (e.target === modal.current) close(); }}>
      <div className="panel mode-panel">
        <div className="section-heading"><h2>{draft ? editing ? 'Edit mode' : 'New mode' : 'Choose a mode'}</h2>
          <button type="button" aria-label="Close modes" className="icon" onClick={close}><XIcon/></button></div>
        {!draft ? <>
          {all.map((m,i) => {
            const Symbol = icons[i] ?? SlidersHorizontalIcon;
            return <div key={m.name} className="face">
              <button type="button" className="option" aria-label={'Switch to ' + m.name} onClick={() => { choose(m); close(); }}>
                <Symbol size={22} weight="duotone"/><span><strong>{m.name}</strong>
                  <small>{m.instruction || 'Open conversation with all your plugins.'}</small></span>
                {m === selected && <CheckIcon/>}</button>
              {m.ids && <button className="icon" type="button" aria-label={'Edit ' + m.name}
                onClick={() => { setEditing(m); setDraft(m); }}><PencilIcon/></button>}
            </div>;
          })}
          <footer><button className="primary" type="button" onClick={() =>
            setDraft({ name: '', instruction: '', ids: focused(tools,selected).filter(t=>t.enabled).map(t=>t.id) })}>
            <PlusIcon/>New mode</button></footer>
        </> : <>
          <label>Mode name<input maxLength={32} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
          {exists && <p role="alert">Choose a unique name.</p>}
          <label>Instructions<textarea maxLength={600} value={draft.instruction}
            placeholder="Review each change for deployment risks and missing tests."
            onChange={e => setDraft({ ...draft, instruction: e.target.value })}/></label>
          <fieldset><legend>Tools in this mode</legend>
            {tools.filter(t => t.enabled).map(t => <label className="mode-tool" key={t.id}>
              <input type="checkbox" checked={draft.ids?.includes(t.id)} onChange={e =>
                setDraft({ ...draft, ids: e.target.checked ? [...draft.ids!,t.id] : draft.ids!.filter(id=>id!==t.id) })}/>
              <Badge t={t}/>{t.name}</label>)}
          </fieldset>
          <p>Saved in this profile. Claude receives the instructions when you chat.</p>
          <footer>
            {editing && <button type="button" onClick={() => {
              if (!confirm) return setConfirm(true);
              save(custom.filter(m=>m!==editing), selected === editing ? presets[0] : selected); close();
            }}>{confirm ? 'Confirm removal' : 'Remove mode'}</button>}
            <button type="button" disabled={exists || !draft.name.trim() || !draft.instruction.trim()} className="primary" onClick={() => {
              const next = { ...draft, name: draft.name.trim(), instruction: draft.instruction.trim() };
              save([...custom.filter(m=>m!==editing),next], next); close();
            }}>Save mode</button>
          </footer>
        </>}
      </div>
    </dialog>
  </>;
}
