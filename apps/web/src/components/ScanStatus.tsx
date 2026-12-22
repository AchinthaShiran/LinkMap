import type { LiveStatus, ScanResponse } from '@linkmap/api-contract';
import { plural, timeAgo } from '../format';

/** While scanning: progress. After: what the scan found. Otherwise: how fresh the map is. */
export function ScanStatus(props: {
  running: boolean;
  result: ScanResponse | null;
  error: Error | null;
  lastIndexedAt: string | undefined;
  toCheck: number;
  live?: LiveStatus;
  onDismiss(): void;
}) {
  let text: React.ReactNode;
  if (props.running) text = 'Reading changed files and linking…';
  else if (props.error)
    text = <span className="form-error">Scan failed: {props.error.message}</span>;
  else if (props.result) {
    const r = props.result;
    const problems = r.errors.length + r.syntaxErrors.length;
    text = (
      <>
        Scan finished: {plural(r.indexed, 'file')} read
        {r.removed > 0 ? `, ${r.removed} removed` : ''}.{' '}
        {props.toCheck > 0 ? `${plural(props.toCheck, 'link')} to check.` : 'Nothing to check.'}
        {problems > 0 && (
          <span className="form-error"> {plural(problems, 'file')} could not be read fully.</span>
        )}{' '}
        <button type="button" className="link-button" onClick={props.onDismiss}>
          Dismiss
        </button>
      </>
    );
  } else {
    text = props.lastIndexedAt ? `Scanned ${timeAgo(props.lastIndexedAt)}` : 'Not scanned yet';
  }
  const live = props.live;
  return (
    <span className="scan-status muted" aria-live="polite">
      {live?.watching && !props.running && (
        <span
          className={`live-badge${live.lastError ? ' failed' : ''}`}
          title={
            live.lastError
              ? `The last automatic update failed: ${live.lastError}`
              : `Watching ${plural(live.repositories, 'repository', 'repositories')}. The map updates a moment after you save a file.`
          }
        >
          <span className="live-dot" aria-hidden="true" />
          {live.lastError ? 'Live, update failed' : 'Live'}
        </span>
      )}
      {text}
    </span>
  );
}
