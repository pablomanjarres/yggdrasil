import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DiscoveryEmpty } from './DiscoveryEmpty';

const render = (sprint: boolean, failed: boolean) =>
  renderToStaticMarkup(createElement(DiscoveryEmpty, { sprint, failed, onRetry: vi.fn(), onDependencies: vi.fn() }));

describe('discovery empty state', () => {
  it('offers dependency impact as the one action when no sprint work is blocked', () => {
    const html = render(true, false);
    expect(html).toContain('<button type="button">Find dependency impact</button>');
    expect(html).not.toMatch(/try again/i);
    expect(html).toContain('Add the waiting issue to an active sprint.');
    expect(html).toContain('load the waiting issue by key');
  });

  it('explains the blocking direction and which issue to load for dependency impact', () => {
    const html = render(false, false);
    expect(html).toMatch(/<button[^>]*>.*Try again<\/button>/);
    expect(html).toContain('<strong>is blocked by</strong> and select the fix');
    expect(html).toContain('load the fix by key below');
    expect(html).not.toContain('active sprint.');
  });

  it('offers a retry instead of switching modes when the search fails', () => {
    for (const sprint of [true, false]) {
      const html = render(sprint, true);
      expect(html).toContain('Could not search Jira for blockers');
      expect(html).toMatch(/<button[^>]*>.*Try again<\/button>/);
      expect(html).not.toContain('Find dependency impact');
    }
  });

  it('keeps the setup collapsed in a native, keyboard-operable disclosure', () => {
    expect(render(false, false)).toMatch(/<details class="discovery-setup"><summary>How to link two issues in Jira<\/summary>/);
  });
});
