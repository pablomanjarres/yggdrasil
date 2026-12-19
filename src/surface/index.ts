import { parseExpression } from '@babel/parser';
import { validatePlugin, type Plugin } from '../core';
export { defaultSource, sourceGuide } from './default';

import type { Expression as Expr, JSXElement as Element } from '@babel/types';
type Test = { counter: string; op: string; value: number };
export type Component = {
  tag: string; props: Record<string, string>; children: Component[]; tool?: Plugin; when?: Test;
};

const attrs: Record<string, Record<string,string>> = {
  Workspace: { title:'', side:'left|right', width:'compact|regular|wide', accent:'pine|blue|plum' },
  Canvas: { title:'' }, Float: { corner:'top-right|bottom-right|top-left|bottom-left' },
  Note: { text:'' }, Heading: { text:'' }, Quote: { text:'' }, Check: { text:'' }, Image: { brief:'' },
  Prompt: { label:'', text:'' }, Row: {}, Release: {}, Links: {},
  Tool: { id:'', name:'', relation:'', status:'', assignee:'', fields:'', view:'', icon:'people|flag|branch|check|clock|warning|list' },
};

function guard(valid: unknown, message: string): asserts valid {
  if (!valid) throw Error(message);
}

function readTest(test: Expr): Test {
  guard(test.type === 'BinaryExpression' && test.left.type === 'Identifier' &&
    ['blockers','waiting','unassigned','linked','done'].includes(test.left.name) &&
    ['>','>=','<','<=','===','!=='].includes(test.operator) && test.right.type === 'NumericLiteral' &&
    Number.isSafeInteger(test.right.value), 'Use a comparison such as blockers > 0.');
  return { counter: test.left.name, op: test.operator, value: test.right.value };
}

export function visible(node: Component, counts: Record<string,number>) {
  if (!node.when) return true;
  const { counter, op, value } = node.when;
  const n = counts[counter];
  return ({ '>': n > value, '>=': n >= value, '<': n < value, '<=': n <= value,
    '===': n === value, '!==': n !== value } as Record<string,boolean>)[op];
}

function attributes(node: Element, tag: string) {
  const props: Record<string, string> = {};
  for (const attr of node.openingElement.attributes) {
    guard(attr.type === 'JSXAttribute' && attr.name.type === 'JSXIdentifier', 'Use named attributes.');
    const key = attr.name.name;
    guard(attr.value?.type === 'StringLiteral', 'Use a quoted string on ' + tag + ' for ' + key + '.');
    guard(Object.hasOwn(attrs[tag],key) && !Object.hasOwn(props,key), 'Unsupported or repeated attribute on ' + tag);
    const value = attr.value.value.trim();
    const choices = attrs[tag][key];
    guard(!choices || choices.split('|').includes(value), 'Invalid ' + key + ' on ' + tag);
    guard(value.length > 0 && value.length <= (key === 'text' ? 3000 : 240), 'Check the length of ' + key);
    props[key] = value;
  }
  return props;
}

function tool(p: Record<string,string>) {
  const result = validatePlugin({
    schemaVersion: 1, version: 1, capability: 'jira.links.read', id: p.id, name: p.name,
    relation: p.relation ?? 'any', status: p.status ?? 'open', assignee: p.assignee ?? 'any',
    fields: (p.fields ?? 'key,summary,status').split(',').map(x => x.trim()), view: p.view ?? 'list',
  });
  guard(result.ok, 'Invalid Tool. Check id, name, filters, fields and view.');
  return result.plugin;
}

export function compileSource(source: string) {
  guard(typeof source === 'string' && source.length <= 12000, 'Workspace.jsx must fit in 12,000 characters.');
  let ast: Expr;
  try { ast = parseExpression(source, { plugins: ['jsx'] }); }
  catch { throw Error('Check the JSX syntax in Workspace.jsx.'); }
  const tools: Plugin[] = [];
  let size = 0, tabs = 0, floats = 0;
  function build(el: Element, depth: number): Component {
    guard(depth <= 5 && ++size <= 80, 'Use at most 80 components and 5 nested levels.');
    const name = el.openingElement.name;
    guard(name.type === 'JSXIdentifier' && Object.hasOwn(attrs, name.name), 'Unknown workspace component.');
    const tag = name.name;
    guard((depth === 0) === (tag === 'Workspace'), 'Use one Workspace root.');
    if (tag === 'Canvas') guard(depth === 1 && ++tabs <= 8, 'Use up to eight Canvas tabs directly inside Workspace.');
    if (tag === 'Float') guard(depth === 1 && ++floats <= 1, 'Use one Float directly inside Workspace.');
    const props = attributes(el, tag);
    const item: Component = { tag, props, children: [] };
    if (tag === 'Tool') {
      const plugin = tool(props);
      guard(tools.length < 20 && !tools.some(t => t.id === plugin.id), 'Use up to 20 tools with unique IDs.');
      tools.push(plugin);
      item.tool = plugin;
    }
    for (const child of el.children) {
      if (child.type === 'JSXText' && !child.value.trim()) continue;
      if (child.type === 'JSXText' && ['Note','Heading','Check','Quote'].includes(tag) && !props.text) {
        guard(child.value.trim().length <= 3000, 'Use at most 3,000 characters of text.');
        props.text = child.value.trim();
        continue;
      }
      guard(['Workspace','Canvas','Row','Float'].includes(tag), tag + ' cannot contain components.');
      if (child.type === 'JSXElement') item.children.push(build(child, depth+1));
      else {
        guard(child.type === 'JSXExpressionContainer' && child.expression.type === 'LogicalExpression' &&
          child.expression.operator === '&&' && child.expression.right.type === 'JSXElement', 'Only conditional components are supported.');
        item.children.push({ ...build(child.expression.right, depth+1), when: readTest(child.expression.left) });
      }
    }
    if (['Note','Heading','Quote','Check','Prompt'].includes(tag)) guard(props.text, tag + ' needs text.');
    return item;
  }
  guard(ast.type === 'JSXElement', 'Provide a JSX workspace.');
  return { root: build(ast, 0), tools };
}
