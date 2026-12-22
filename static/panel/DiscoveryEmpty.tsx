type Props = {
  /** Sprint recovery when true, Dependency impact otherwise. */
  sprint: boolean;
  /** The search itself failed, as opposed to finding nothing. */
  failed: boolean;
  busy?: boolean;
  onRetry: () => void;
  onDependencies: () => void;
};

/** What a new site needs before discovery can find anything. Instructions only: nothing is created in Jira. */
function Setup({ sprint }: { sprint: boolean }) {
  return <details className="discovery-setup">
    <summary>How to link two issues in Jira</summary>
    <ol>
      <li>Create a fix and a task that needs it. Leave both issues open.</li>
      <li>Open the waiting issue, choose <strong>Link issue</strong>, pick <strong>is blocked by</strong> and select the fix.</li>
      {sprint && <li>Add the waiting issue to an active sprint.</li>}
      <li>{sprint
        ? 'Use the field below to load the waiting issue by key.'
        : 'Use the field below to load the fix by key and see what depends on it.'}</li>
    </ol>
  </details>;
}

export function DiscoveryEmpty({ sprint, failed, busy, onRetry, onDependencies }: Props) {
  const message = failed ? 'Could not search Jira for blockers. You can still load an issue by key.'
    : sprint ? 'No blocked work found in recent sprint issues. Look for blockers across projects.'
    : 'No open blockers found in recent work. Link two open issues with Blocks.';
  const switchMode = sprint && !failed;
  return <>
    <p className="hint"><span role="status">{message}</span>{' '}
      <button type="button" disabled={busy} onClick={switchMode ? onDependencies : onRetry}>
        {switchMode ? 'Find dependency impact' : 'Try again'}
      </button>
    </p>
    <Setup sprint={sprint}/>
  </>;
}
