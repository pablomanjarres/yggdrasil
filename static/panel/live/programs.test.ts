import { describe, expect, it } from 'vitest';
import { defaults, applyCode } from '../../../src/live/files';
import { checkEdits, prepare } from './programs';
import { compile } from './machine';
import { render } from './render';

const data = { issue: { key: 'ENG-42' }, facts: [{ status: 'Done' }], input: 'deploy' };
const calc = `import React, { useState } from 'react';
export default function Estimate({ issue, facts }) {
  const [n,setN] = useState(3);
  return <button onClick={()=>setN(x=>x+1)}>{issue.key} {n * facts.length * 7}</button>
}`;

describe('personal app code', () => {
  it('runs every shipped layout as a personal edit', async () => {
    const files = Object.fromEntries(Object.entries(defaults).filter(([p]) => p.endsWith('.tsx')));
    expect(Object.keys(await prepare(files, data))).toEqual(Object.keys(files));
  });

  it('computes from issue data and input, with isolated state for each rendering', async () => {
    const fn = await compile(calc);
    const first = fn(data, []);
    const next = fn(data, [], first.state, { id: 0, target: {} });
    expect(first.tree).toMatchObject({ tag: 'button', kids: ['ENG-42',' ',21] });
    expect(next.tree).toMatchObject({ kids: ['ENG-42',' ',28] });
    expect(fn(data, [])).toEqual(first);
    const upper = await compile('export default ({input}) => <b>{input.toUpperCase()}</b>');
    expect(upper(data, []).tree).toMatchObject({ kids: ['DEPLOY'] });
  });

  it('rejects missing slots, unavailable imports and unsafe JSX or CSS before local save', async () => {
    const bad = (text: string) => checkEdits({}, { 'tools/Test.tsx': text }, data);
    await expect(checkEdits({}, { 'App.tsx':'export default () => <main/>' }, data)).rejects.toThrow(/Keep these slots/);
    await expect(bad('import x from "fs"; export default () => x')).rejects.toThrow(/Only React/);
    await expect(bad('export default () => <iframe/>')).rejects.toThrow(/Unsupported element/);
    await expect(bad('export default () => <div style={{background:"url(x)"}}/>')).rejects.toThrow(/local CSS/);
    for (const css of ['@import "foo"', 'div{background:u/**/rl(x)}', 'p{background:image-set("x" 2x)}', 'a{color:red']) {
      expect(() => applyCode({}, { 'theme.css': css })).toThrow();
    }
    expect(() => applyCode({}, { '../secret.tsx': null })).toThrow();
    expect(() => applyCode({}, { 'theme.css': 'x'.repeat(40001) })).toThrow();
  });

  it('interrupts loops, isolates globals and allows a fresh invocation afterwards', async () => {
    const loop = await compile('export default () => {while(true){} }');
    expect(() => loop({}, [])).toThrow(/Execution stopped/);
    const fn = await compile('export default () => [typeof process,typeof window,typeof fetch,typeof document]');
    expect(fn({},[]).tree).toEqual(Array(4).fill('undefined'));
  });

  it('ignores native HTML injection and event strings', () => {
    const props = { dangerouslySetInnerHTML: {__html:'x'}, onClick:'x', href:'x', ref:'x' };
    const node = render({ tag: 'div', attrs: props, kids: [] }, {}, () => {});
    expect(node).toMatchObject({ type: 'div', props: {} });
    expect(Object.keys((node as {props: object}).props)).toEqual([]);
  });
});
