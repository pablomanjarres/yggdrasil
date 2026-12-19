import { useState } from 'react';
import type { Desk } from '../useDesk';
import { deck } from './engine';
import { Layout } from './Widgets';

export function Customize({ d }: { d: Desk }) {
  const original = deck(d.workspace);
  const [tools, update] = useState(original);
  const changed = JSON.stringify(tools) !== JSON.stringify(original);
  return <>
    <Layout tools={tools} update={update} edit={t => {
      if (!changed) d.configure(t, true);
      else d.setNotice({ text: 'Preview or reset your layout before editing a plugin.' });
    }}/>
    <footer>
      {changed ? <button onClick={() => update(original)}>Reset layout</button> :
        <button onClick={d.create}>Add plugin</button>}
      <button className="primary" onClick={() => d.preview({ ...d.workspace, tools })}
        disabled={!changed || d.busy}>Preview layout</button>
    </footer>
  </>;
}
