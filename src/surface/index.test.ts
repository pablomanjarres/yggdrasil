import { describe, expect, it } from 'vitest';
import { compileSource, defaultSource, visible } from './index';
import { evaluate, type Fact } from '../core';

const tool = '<Tool id="owners" name="Owners" fields="key,assignee" relation="blockedBy" />';
const workspace = (inside: string) => '<Workspace>' + inside + '</Workspace>';

describe('personal workspace source', () => {
  it('loads the built-in view and compiles ordered tabs with a conditional tool', () => {
    expect(compileSource(defaultSource).root.children.map(n => n.tag)).toContain('Links');
    const source = workspace('<Canvas title="A"><Check>Ship it</Check></Canvas><Canvas title="B" />' +
      '<Float corner="bottom-left">{blockers > 0 && ' + tool + '}</Float>');
    const { root, tools } = compileSource(source);
    expect(root.children[0].children[0].props.text).toBe('Ship it');
    const condition = root.children[2].children[0];
    expect(visible(condition,{ blockers: 0 })).toBe(false);
    expect(visible(condition,{ blockers: 1 })).toBe(true);
    const input = { id: '7', direction: 'blockedBy', key: 'PAY-7', statusCategory: 'new', assignee: 'Ada' } as Fact;
    const result = evaluate(tools[0],[input,{ ...input, key: 'PAY-8', statusCategory: 'done' }]);
    expect(result.rows).toEqual([{ key: 'PAY-7', assignee: 'Ada' }]);
  });
  it.each([
    '<script />', '<constructor/>', '<Note text="Hi" onClick="bad" />',
    '<Note text="x" text="y" />', '<Note {...input} />', '<Note text={read()} />',
    '{run() && <Links/>}', '{linked > 1 || <Links/>}', '{accountId === 1 && <Links/>}',
    '<Tool id="bad" name="Invalid" fields="key,secrets" />', tool + tool,
    '<Float/><Float/>', '<Canvas/>'.repeat(9), '<Row><Canvas/></Row>', '<Workspace/>',
    '<Row>'.repeat(6) + '</Row>'.repeat(6), '<Check text="ok"/>'.repeat(80),
    '<Note>' + 'x'.repeat(3001) + '</Note>', '<Row></Check>', '<Prompt label="Run" />',
  ])('rejects invalid JSX case %#', inside => {
    expect(() => compileSource(workspace(inside))).toThrow();
  });
  it('rejects scripts, foreign roots, and oversized programs', () => {
    for (const value of ['<Links/>','alert(1)','<Workspace/>;run()',workspace(' '.repeat(12000))]) {
      expect(() => compileSource(value)).toThrow();
    }
  });
});
