import { ApiFailure } from '../api';
import { navigate } from '../router';
import { Frame } from './Frame';

export function Unavailable({ error }: { error: Error }) {
  const status = error instanceof ApiFailure ? error.status : 0;
  const [heading, body] =
    status === 401
      ? [
          'Open LinkMap from your terminal',
          'This page needs the link printed by `linkmap serve`. It carries a key that keeps other sites and programs out of your workspaces.',
        ]
      : status === 404
        ? ['This workspace no longer exists', 'It was removed from your list of workspaces.']
        : status === 410
          ? ['The folder of this workspace is gone', error.message]
          : [
              'LinkMap is not responding',
              `Check that \`linkmap serve\` is still running, then reload. (${error.message})`,
            ];
  return (
    <Frame>
      <div className="state">
        <h1>{heading}</h1>
        <p>{body}</p>
        {status !== 401 && status !== 0 && (
          <p>
            <button type="button" className="button" onClick={() => navigate({ page: 'home' })}>
              Go to your workspaces
            </button>
          </p>
        )}
      </div>
    </Frame>
  );
}
