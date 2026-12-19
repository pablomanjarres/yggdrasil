import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { transform } from 'sucrase';
import variant from './generated/variant.mjs';
import { dependencies } from '../../../src/core/dependencies';

const engine = newQuickJSWASMModuleFromVariant(variant);

// This entire adapter runs inside the guest. Only JSON crosses the boundary.
// Handlers are recreated against the previous render, never passed to the host.
const adapter = `
const { props, slots, state, event } = payload;
let cursor = 0, actions = [];
function useState(initial) {
  const i = cursor++;
  if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
  return [state[i], value => state[i] = typeof value === "function" ? value(state[i]) : value];
}
const useMemo = fn => fn();
const React = {
  Fragment: null, useState, useMemo,
  createElement(tag, attributes, ...kids) {
    const attrs = {...attributes};
    if (typeof tag === 'function') return tag({...attrs, children: kids.length === 1 ? kids[0] : kids});
    if (!tag) return kids;
    for (const name of Object.keys(attrs)) {
      if (typeof attrs[name] === "function") attrs[name] = actions.push(attrs[name]) - 1;
    }
    return { tag, attrs, kids };
  }
};
for (const slot of slots) props[slot] = () => ({slot});
const exports = {}, module = {exports};
const require = name => { if (name === 'react') return React; throw Error('Unavailable module'); };
`;
const finish = `
function draw() {
  actions = [];
  cursor = 0;
  return module.exports.default(props);
}
let tree = draw();
if (event) {
  const run = actions[event.id];
  if (!run) throw Error("Control unavailable");
  run({...event, currentTarget:event.target, preventDefault(){}, stopPropagation(){}});
  tree = draw();
}
return JSON.stringify({tree,state});
`;

export type Data = Record<string, unknown>;
export type Action = { id: number; key?: string; target: { value?: string; checked?: boolean } };
export type Output = { tree: unknown; state: unknown[] };
export type Program = (props: Data, slots: string[], state?: unknown[], event?: Action) => Output;

export async function compile(text: string): Promise<Program> {
  const q = await engine;
  const { code } = transform(text, { transforms: ['typescript', 'jsx', 'imports'], production: true,
    jsxPragma: 'React.createElement', jsxFragmentPragma: 'React.Fragment', disableESTransforms: true });
  const script = `(function(payload){ "use strict"; try { ${adapter}\n${code}\n${finish}
    } catch(error) {return JSON.stringify({error:String(error).slice(0,180)});} })`;
  return (props, slots, state = [], event) => {
    const ctx = q.newContext();
    try {
      ctx.runtime.setMemoryLimit(8 * 1024 * 1024);
      ctx.runtime.setMaxStackSize(320 * 1024);
      const deadline = Date.now() + 100;
      ctx.runtime.setInterruptHandler(() => Date.now() > deadline);
      const recovery = props.recovery ?? {scope:'unavailable', label:'', partial:true, candidates:[]};
      const input = JSON.stringify({ props: { ...props, recovery, ...dependencies(props) }, slots, state, event });
      const res = ctx.evalCode(script + '(JSON.parse(' + JSON.stringify(input) + '))');
      if (res.error) {
        res.error.dispose();
        throw Error('Execution stopped. Check for a loop, large data or invalid syntax.');
      }
      try {
        if (ctx.typeof(res.value) !== 'string') throw Error('Return JSX from your component.');
        const value = ctx.getString(res.value);
        if (value.length > 200000) throw Error('Reduce the size of the rendered output.');
        const result = JSON.parse(value);
        if (typeof result?.error === 'string') throw Error(result.error);
        if (!Array.isArray(result?.state)) throw Error('Expected component state.');
        return result;
      } finally { res.value.dispose(); }
    } finally { ctx.dispose(); }
  };
}
