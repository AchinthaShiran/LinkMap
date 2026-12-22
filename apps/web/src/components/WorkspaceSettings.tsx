import type { WorkspacePermissions } from '@linkmap/api-contract';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useWorkspace } from '../api';
import { navigate } from '../router';
import { Switch } from './SettingsFields';

const ROWS: { key: keyof WorkspacePermissions; title: string; detail: string }[] = [
  {
    key: 'changeFiles',
    title: 'Agents may change files',
    detail:
      'In Ask, each change is shown first and written only when you apply it. Agents connected over MCP ask you before each edit. Secrets such as .env files, and folders such as .git and node_modules, stay out of reach either way.',
  },
  {
    key: 'aiChecks',
    title: 'AI may check uncertain links',
    detail:
      'A model, or Claude Code over MCP, picks the endpoint for unmatched and ambiguous calls in the review queue. Only those calls are sent, within the limits set under AI and agents.',
  },
  {
    key: 'docComments',
    title: 'Read doc comments when scanning',
    detail:
      'Keeps the docstring or doc comment above each function, endpoint and component. They show in its details, count in search, and give agents more context. Applies from the next scan.',
  },
  {
    key: 'agentsMayWrite',
    title: 'Agents may save to memory',
    detail: 'Agents add and correct memory entries as they learn. Off, they can still read memory.',
  },
  {
    key: 'remindAgents',
    title: 'Remind agents to save',
    detail:
      'Before a Claude Code session that changed files ends, LinkMap asks Claude once to save what it learned.',
  },
];

/** What agents and LinkMap's AI may do in this workspace. Each switch saves at once. */
export function WorkspaceSettings(props: { name: string }) {
  const ws = useWorkspace();
  const client = useQueryClient();
  const key = ws.key('permissions');
  const perms = useQuery({ queryKey: key, queryFn: ws.api.permissions });
  const change = useMutation({
    mutationFn: ws.api.setPermissions,
    onMutate: async (patch) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<WorkspacePermissions>(key);
      if (before) client.setQueryData(key, { ...before, ...patch });
      return { before };
    },
    onError: (_e, _patch, context) => client.setQueryData(key, context?.before),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ws.key('memory') });
      void client.invalidateQueries({ queryKey: ['assistant'] });
    },
  });

  return (
    <div className="page workspace-settings">
      <div className="page-inner">
        <header className="page-head">
          <h1>Workspace settings</h1>
          <p>What agents and LinkMap's AI may do in {props.name}. Changes save as you make them.</p>
        </header>
        {perms.isPending ? (
          <div className="skeleton" style={{ height: '12rem' }} />
        ) : perms.isError ? (
          <p className="notice error">These settings didn't load: {perms.error.message}</p>
        ) : (
          <ul className="perm-list">
            {ROWS.map((r) => {
              const blocked = r.key === 'remindAgents' && !perms.data.agentsMayWrite;
              return (
                <li key={r.key} className={blocked ? 'blocked' : undefined}>
                  <div>
                    <h2 id={`perm-${r.key}`}>{r.title}</h2>
                    <p>{blocked ? 'Turn on saving to memory first.' : r.detail}</p>
                  </div>
                  <Switch
                    labelledBy={`perm-${r.key}`}
                    on={perms.data[r.key] && !blocked}
                    disabled={blocked}
                    onChange={(on) => change.mutate({ [r.key]: on })}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {change.isError && <p className="notice error">{change.error.message}</p>}
        <p className="muted">
          The model, check limits and agent connections apply to every workspace. They are under{' '}
          <button
            type="button"
            className="link-button accent"
            onClick={() => navigate({ page: 'settings' })}
          >
            AI and agents
          </button>
          .
        </p>
      </div>
    </div>
  );
}
