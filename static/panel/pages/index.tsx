import { Project } from '../project/Project';
import { Scene } from '../surface/Scene';
import { SourceEditor } from '../surface/SourceEditor';
import { Library } from '../Library';
import { Panels } from '../Panels';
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
    {d.page === 'tools' && <div className="content"><Library d={d}/></div>}
    {d.page === 'home' && <Scene d={d}/>}
    {d.code && <SourceEditor d={d}/>}
    {d.panel ? <Panels key={d.panel === 'configure' ? d.tool?.id : d.panel} d={d}/> : <Notice d={d}/>}
  </Shell>;
}
