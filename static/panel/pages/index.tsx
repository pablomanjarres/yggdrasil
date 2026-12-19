import { Project } from '../project/Project';
import { Release } from '../Release';
import { Composer } from '../Composer';
import { Library } from '../Library';
import { Panels } from '../Panels';
import { Results } from '../Results';
import { Notice, Shell } from '../Shell';
import { useDesk } from '../useDesk';
import { hosted } from '../host';
import { Workbench } from '../bench/Workbench';

export default function Dashboard() {
  const d = useDesk();
  if (!d.ready) return <div className="loading" role="status">Opening workspace…</div>;
  return <Shell d={d}>
    {!hosted && <div className={d.surface ? 'bench-wrap split' : 'bench-wrap'} hidden={d.page !== 'bench'}>
      <Workbench d={d} key={d.profile + d.thread}/>
      <Project d={d} key={d.profile}/>
    </div>}
    {d.page !== 'bench' && <div className="content">
      {d.page === 'tools' ? <Library d={d}/> : <>
        <Composer d={d}/>
        <Release d={d}/>
        {d.data ? <Results d={d}/> : <button className="primary" onClick={() => d.setPanel('issue')}>Select issue</button>}
      </>}
    </div>}
    {d.panel ? <Panels key={d.panel === 'configure' ? d.tool?.id : d.panel} d={d}/> : <Notice d={d}/>}
  </Shell>;
}
