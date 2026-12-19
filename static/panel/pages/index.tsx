import { Composer } from '../Composer';
import { Library } from '../Library';
import { Panels } from '../Panels';
import { Results } from '../Results';
import { Notice, Shell } from '../Shell';
import { useDesk } from '../useDesk';

export default function Dashboard() {
  const d = useDesk();
  if (!d.ready) return <div className="loading" role="status">Opening workspace…</div>;
  return <Shell d={d}>
    <div className="content">
      {d.page === 'tools' ? <Library d={d}/> : <>
        <Composer d={d}/>
        {d.data ? <Results d={d}/> : <button className="primary" onClick={() => d.setPanel('issue')}>Select issue</button>}
      </>}
    </div>
    {d.panel ? <Panels key={d.panel} d={d}/> : <Notice d={d}/>}
  </Shell>;
}
