import { createElement, Fragment, type ReactNode, type SyntheticEvent } from 'react';
import { checkStyle } from '../../../src/live/styles';
import type { Action, Data } from './machine';

const tags = new Set(('div span section article aside nav main header footer h1 h2 h3 h4 h5 h6 p strong small b i em pre code blockquote ' +
  'label button input textarea select option form fieldset legend output details summary meter progress ul ol li dl dt dd br hr ' +
  'table thead tbody tr td th tfoot caption figure figcaption time mark sup sub svg g path circle line rect text polyline polygon ellipse title').split(' '));
const attr = /^(?:className|title|role|aria-[\w-]+|data-[\w-]+|placeholder|value|defaultValue|disabled|checked|defaultChecked|readOnly|min|max|step|rows|cols|multiple|maxLength|open|hidden|colSpan|rowSpan|viewBox|d|fill|stroke|strokeWidth|strokeLinecap|strokeLinejoin|points|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|width|height|transform|textAnchor|opacity)$/;
const listeners = new Set(['onClick', 'onChange', 'onInput', 'onSubmit', 'onKeyDown']);
const primitive = (v: unknown) => ['string','number','boolean'].includes(typeof v);
const record = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v);

function attributes(tag: string, source: Data, dispatch: (event: Action) => void) {
  const out: Data = {};
  if (tag === 'form') out.onSubmit = (e: SyntheticEvent) => e.preventDefault();
  if (tag === 'button') out.type = source.type === 'submit' ? 'submit' : 'button';
  if (tag === 'input') out.type = typeof source.type === 'string' &&
    /^(number|text|range|color|checkbox|radio|date|time|search)$/.test(source.type) ? source.type : 'text';
  for (const [k,v] of Object.entries(source)) {
    if (attr.test(k) && primitive(v)) {
      if (k === 'fill' || k === 'stroke') checkStyle(String(v));
      out[k] = v;
    } else if (k === 'style' && record(v)) {
      const style: Data = {};
      for (const [key, val] of Object.entries(v)) {
        if (!/^([a-zA-Z]|--)[a-zA-Z0-9-]*$/.test(key) || !primitive(val)) continue;
        checkStyle(String(val));
        style[key] = val;
      }
      out.style = style;
    } else if (listeners.has(k) && typeof v === 'number') {
      out[k] = (event: SyntheticEvent<HTMLInputElement> & {key?: string}) => {
        if (k === 'onSubmit') event.preventDefault();
        const { value, checked } = event.currentTarget;
        dispatch({ id: v, key: event.key, target: { value, checked } });
      };
    }
  }
  return out;
}

export type Parts = Record<string, ReactNode>;
export function render(tree: unknown, parts: Parts, dispatch: (event: Action) => void): ReactNode {
  let count = 0;
  const missing = new Set(Object.keys(parts));
  function node(value: unknown, depth: number, index: number): ReactNode {
    if (++count > 3000 || depth > 40) throw Error('Use fewer elements.');
    if (value == null || typeof value === 'boolean') return null;
    if (typeof value === 'string' || typeof value === 'number') return value;
    if (Array.isArray(value)) return value.map((v,i) => node(v, depth+1, i));
    if (!record(value)) throw Error('Expected JSX.');
    const { slot, tag, attrs, kids } = value;
    if (typeof slot === 'string' && missing.delete(slot))
      return createElement(Fragment, { key: slot }, parts[slot]);
    if (typeof tag !== 'string' || !tags.has(tag) || !record(attrs) || !Array.isArray(kids))
      throw Error('Unsupported element ' + (typeof tag === 'string' ? tag : 'or duplicated slot'));
    const key = typeof attrs.key === 'string' || typeof attrs.key === 'number' ? attrs.key : index;
    return createElement(tag, { ...attributes(tag, attrs, dispatch), key }, ...kids.map((v,i) => node(v, depth+1,i)));
  }
  const output = node(tree,0,0);
  if (missing.size) throw Error('Keep these slots once each: ' + [...missing].join(', '));
  return output;
}
