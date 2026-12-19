import { expect, it } from 'vitest';
import { session } from '../host';
import { compile } from './machine';

it('lets personal tools pick live alternatives and draft a standup update', async () => {
  const sample = session('sample');
  const data = { ...await sample.read('PAY-42') };
  const tool = await compile(`export default function Pick({issue, recovery, blockingThis}){
    const [key, pick] = useState("");
    if(!recovery.candidates.length) return recovery.scope;
    const first = recovery.candidates[0];
    return <button onClick={()=>pick(first.key)}>{key ? issue.key+" blocked by "+blockingThis.map(i=>i.key).join(", ")+". Next: "+key : first.summary}</button>
  }`);
  expect(tool({}, []).tree).toBe('unavailable');
  expect(tool({ ...await sample.read('PAY-9') }, []).tree).toBe('unavailable');
  const out = tool(data, []);
  const node = out.tree as {attrs:{onClick:number}};
  expect(out.tree).toMatchObject({kids:['Check refund alerts']});
  const picked = tool(data, [], out.state, {id:node.attrs.onClick, target:{}});
  expect(picked.tree).toMatchObject({kids:['PAY-42 blocked by PAY-7, PAY-8. Next: PAY-14']});
  expect(tool({...data, recovery:{scope:'project', candidates:[]}}, [], picked.state).tree).toBe('project');
});
