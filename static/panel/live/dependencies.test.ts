import { describe, expect, it } from 'vitest';
import { applyCode } from '../../../src/live/files';
import { compile } from './machine';

describe('personal dependency tools', () => {
  it('gives new tools distinct, open dependencies and the result of resolving this issue', async () => {
    const fn = await compile(`export default ({waitingOnThis, blockingThis, afterFix}) =>
      [waitingOnThis,blockingThis,afterFix.lastBlocker,afterFix.stillBlocked,afterFix.unknown].map(rows=>rows.map(row=>row.key))`);
    const row = (key: string, direction = 'blocks', statusCategory = 'new') =>
      ({ id: key, key, statusCategory, direction });
    const first = { ...row('APP-2'), otherBlockers: [] };
    const data = { issue: { key: 'APP-1', statusCategory: 'new' }, partial: false, facts: [
      first, first, { ...row('APP-3'), otherBlockers: ['API-7'] }, row('APP-4'),
      row('APP-5','blockedBy'), row('APP-6','other'), row('APP-7','blocks','done'), row('APP-8','blocks','unknown'),
    ] };
    expect(fn(data, []).tree).toEqual([['APP-2','APP-3','APP-4'], ['APP-5'], ['APP-2'], ['APP-3'], ['APP-4']]);
    for (const update of [{partial:true}, {issue:{statusCategory:'done'}}, {issue:{}}]) {
      expect(fn({...data, ...update}, []).tree).toEqual([expect.anything(), expect.anything(), [], [], ['APP-2','APP-3','APP-4']]);
    }
    expect(fn({}, []).tree).toEqual([[],[],[],[],[]]);
  });

  it('rejects unavailable popups at save time, including click handlers', () => {
    for (const name of ['prompt','confirm','alert']) {
      expect(() => applyCode({}, {'tools/Bad.tsx': 'export default () => <button onClick={() => '+name+'("update")}>Draft</button>'})).toThrow(/inline/i);
    }
    expect(() => applyCode({}, {'tools/Ok.tsx': 'export default () => <textarea placeholder="prompt()"/>'})).not.toThrow();
  });
});
