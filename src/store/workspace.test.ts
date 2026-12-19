import { describe, expect, it } from 'vitest';
import { blockerOwners, unassignedHandoffs, workspaceWith } from './fixtures';
import { defaultWorkspace, enabledPlugins, runnablePlugin, validateWorkspace, visiblePlugins } from './workspace';

const errorsOf = (input: unknown) => {
  const result = validateWorkspace(input);
  return result.ok ? [] : result.errors;
};

describe('validateWorkspace', () => {
  it('accepts the empty default and both fixtures', () => {
    expect(defaultWorkspace()).toEqual({
      plugins: [], disabled: [], hidden: [], order: [], density: 'comfortable', accent: 'pine',
    });
    expect(validateWorkspace(defaultWorkspace())).toEqual({ ok: true, workspace: defaultWorkspace() });
    expect(validateWorkspace(workspaceWith(blockerOwners, unassignedHandoffs)).ok).toBe(true);
  });

  it('returns a rebuilt copy, not the caller object', () => {
    const input = workspaceWith(blockerOwners);
    const result = validateWorkspace(input);
    if (!result.ok) throw new Error('expected valid');
    expect(result.workspace).toEqual(input);
    expect(result.workspace.plugins[0]).not.toBe(input.plugins[0]);
  });

  it('rejects extra properties, including raw issue data', () => {
    expect(errorsOf({ ...defaultWorkspace(), issues: [{ key: 'PAY-7' }] })).toContain('unexpected property issues');
    const leaky = { ...workspaceWith(), plugins: [{ ...blockerOwners, cachedRows: ['PAY-7'] }] };
    expect(errorsOf(leaky).length).toBeGreaterThan(0);
  });

  it('rejects invalid plugins and duplicate plugin ids', () => {
    expect(errorsOf({ ...workspaceWith(), plugins: [{ ...blockerOwners, schemaVersion: 2 }] }).length).toBeGreaterThan(0);
    expect(errorsOf({ ...workspaceWith(), plugins: [{ ...blockerOwners, capability: 'jira.write' }] }).length)
      .toBeGreaterThan(0);
    const renamed = { ...blockerOwners, name: 'Other name' };
    expect(errorsOf(workspaceWith(blockerOwners, renamed))).toContain('duplicate plugin id blocker-owners');
  });

  it('rejects unknown or repeated ids in hidden, disabled and order', () => {
    const base = workspaceWith(blockerOwners);
    expect(errorsOf({ ...base, hidden: ['missing'] })).toContain('hidden names an unknown plugin');
    expect(errorsOf({ ...base, disabled: ['blocker-owners', 'blocker-owners'] })).toContain('disabled repeats blocker-owners');
    expect(errorsOf({ ...base, order: 'blocker-owners' })).toContain('order must be an array');
  });

  it('accepts only named density and accent options', () => {
    expect(errorsOf({ ...defaultWorkspace(), density: 'tiny' })).toContain('density must be compact or comfortable');
    expect(errorsOf({ ...defaultWorkspace(), accent: '#ff0000' })).toContain('accent must be pine, blue or plum');
    expect(errorsOf(null)).toEqual(['workspace must be an object']);
  });
});

describe('hidden versus disabled', () => {
  const both = { ...workspaceWith(blockerOwners, unassignedHandoffs), order: ['unassigned-handoffs'] };

  it('orders listed plugins first, then the rest as installed', () => {
    expect(visiblePlugins(both).map((p) => p.id)).toEqual(['unassigned-handoffs', 'blocker-owners']);
  });

  it('hiding changes layout only and keeps the tool runnable', () => {
    const hidden = { ...both, hidden: ['blocker-owners'] };
    expect(visiblePlugins(hidden).map((p) => p.id)).toEqual(['unassigned-handoffs']);
    expect(enabledPlugins(hidden)).toHaveLength(2);
    expect(runnablePlugin(hidden, 'blocker-owners')?.id).toBe('blocker-owners');
  });

  it('disabling removes the tool from discovery and execution but keeps its card', () => {
    const disabled = { ...both, disabled: ['blocker-owners'] };
    expect(visiblePlugins(disabled)).toHaveLength(2);
    expect(enabledPlugins(disabled).map((p) => p.id)).toEqual(['unassigned-handoffs']);
    expect(runnablePlugin(disabled, 'blocker-owners')).toBeNull();
    expect(runnablePlugin(disabled, 'not-installed')).toBeNull();
  });
});
