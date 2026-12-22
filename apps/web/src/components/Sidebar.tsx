import type { WorkspaceResponse } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, workspaceApi } from '../api';
import { lineColour } from '../format';
import { navigate, useLocation } from '../router';
import { type ThemeChoice, useTheme } from '../theme';
import { FolderPicker } from './FolderPicker';
import { Icon, type IconName } from './Icon';
import { describeTypes, type View } from './Rail';
import { RepoAvatar } from './RepoAvatar';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

interface WorkspaceNav {
  workspace: WorkspaceResponse;
  view: View;
  onView(view: View): void;
  selectedProjectId: string | null;
  onSelectProject(projectId: string): void;
  onAdded(): void;
}

/** Left column: brand, workspace switcher, views, repositories, settings and theme. */
export function Sidebar(props: { nav?: WorkspaceNav }) {
  const location = useLocation();
  const { nav } = props;
  return (
    <nav className="sidebar" aria-label="Main">
      <a
        className="brand"
        href="/"
        onClick={(e) => {
          e.preventDefault();
          navigate({ page: 'home' });
        }}
      >
        <Wordmark />
        LinkMap
      </a>

      {nav ? (
        <WorkspaceSection nav={nav} />
      ) : (
        <div className="nav">
          <NavItem
            icon="home"
            label="Workspaces"
            current={location.page === 'home'}
            onClick={() => navigate({ page: 'home' })}
          />
        </div>
      )}

      <div className="sidebar-foot">
        <IconButton
          icon="settings"
          label="AI and agents"
          current={location.page === 'settings'}
          onClick={() => navigate({ page: 'settings' })}
        />
        <IconButton
          icon="shield"
          label="Audit trail"
          current={location.page === 'audit'}
          onClick={() => navigate({ page: 'audit' })}
        />
        <IconButton
          icon="user"
          label="Account"
          current={location.page === 'account'}
          onClick={() => navigate({ page: 'account' })}
        />
        <ThemeToggle />
      </div>
    </nav>
  );
}

function WorkspaceSection({ nav }: { nav: WorkspaceNav }) {
  const { workspace } = nav;
  const workspaces = useQuery({ queryKey: ['workspaces'], queryFn: api.workspaces });
  const review = useQuery({
    queryKey: ['ws', workspace.id, 'review'],
    queryFn: workspaceApi(workspace.id).review,
  });
  const toCheck = review.data?.length ?? 0;
  const approvals = useQuery({
    queryKey: ['ws', workspace.id, 'approvals'],
    queryFn: workspaceApi(workspace.id).approvals,
  });
  const waiting = approvals.data?.length ?? 0;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  /** Takes the repository out of the workspace's map; its files on disk are not touched. */
  const remove = async (pid: string) => {
    setBusy(true);
    setRemoveError(null);
    try {
      await workspaceApi(workspace.id).removeProject(pid);
      setRemoving(null);
      nav.onAdded();
    } catch (error) {
      setRemoveError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  /** What you look at, then what waits for you. */
  const explore: { view: View; icon: IconName; label: string }[] = [
    { view: 'map', icon: 'map', label: 'Map' },
    { view: 'trace', icon: 'trace', label: 'Trace a change' },
    { view: 'memory', icon: 'memory', label: 'Memory' },
    { view: 'services', icon: 'globe', label: 'Outside services' },
  ];
  const inbox: { view: View; icon: IconName; label: string; count: number }[] = [
    { view: 'review', icon: 'review', label: 'Review links', count: toCheck },
    { view: 'approvals', icon: 'shield', label: 'Approvals', count: waiting },
  ];
  return (
    <>
      <div className="ws-row">
        <WorkspaceSwitcher workspace={workspace} workspaces={workspaces.data ?? []} />
        <IconButton
          icon="settings"
          label="Workspace settings"
          current={nav.view === 'workspace-settings'}
          onClick={() => nav.onView('workspace-settings')}
        />
      </div>

      <div className="nav">
        {explore.map((v) => (
          <NavItem
            key={v.view}
            icon={v.icon}
            label={v.label}
            current={nav.view === v.view}
            onClick={() => nav.onView(v.view)}
          />
        ))}
      </div>
      <div className="nav nav-inbox">
        {inbox.map((v) => (
          <NavItem
            key={v.view}
            icon={v.icon}
            label={v.label}
            current={nav.view === v.view}
            onClick={() => nav.onView(v.view)}
            count={v.count}
          />
        ))}
      </div>

      <section className="sidebar-section" aria-labelledby="repos-heading">
        <div className="sidebar-section-head">
          <h2 id="repos-heading">Repositories</h2>
          <IconButton
            icon="plus"
            label="Add a repository"
            current={false}
            onClick={() => setAdding(true)}
          />
        </div>
        {removeError && <p className="form-error">{removeError}</p>}
        {workspace.projects.length === 0 ? (
          <p className="muted" style={{ padding: '0 0.6rem' }}>
            None yet.
          </p>
        ) : (
          <ul className="lines">
            {workspace.projects.map((p) => (
              <li
                key={p.id}
                className="line"
                style={{ '--line': lineColour(p.id, workspace.projects) } as React.CSSProperties}
              >
                <button
                  type="button"
                  className="line-button"
                  aria-current={nav.selectedProjectId === p.id ? 'true' : undefined}
                  onClick={() => nav.onSelectProject(p.id)}
                >
                  <RepoAvatar name={p.name} colour={lineColour(p.id, workspace.projects)} />
                  <span className="repo-text">
                    <span className="repo-name">{p.name}</span>
                    <span className="meta">{describeTypes(p.types)}</span>
                  </span>
                </button>
                {removing === p.id ? (
                  <span className="line-confirm">
                    <button
                      type="button"
                      className="button small danger"
                      disabled={busy}
                      onClick={() => void remove(p.id)}
                    >
                      {busy ? 'Removing…' : 'Remove'}
                    </button>
                    <button
                      type="button"
                      className="button small quiet"
                      onClick={() => setRemoving(null)}
                    >
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="icon-nav line-remove"
                    aria-label={`Remove ${p.name} from this workspace`}
                    title="Remove from workspace (files stay on disk)"
                    onClick={() => setRemoving(p.id)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {adding && (
        <FolderPicker
          workspaceName={workspace.name}
          existing={workspace.projects.map((p) => p.rootPath)}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            nav.onAdded();
          }}
        />
      )}
    </>
  );
}

/** A square icon button; its name shows as a tooltip and is read by screen readers. */
function IconButton(props: { icon: IconName; label: string; current: boolean; onClick(): void }) {
  return (
    <button
      type="button"
      className="icon-nav"
      aria-label={props.label}
      title={props.label}
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onClick}
    >
      <Icon name={props.icon} size={17} />
    </button>
  );
}

function NavItem(props: {
  icon: IconName;
  label: string;
  current: boolean;
  count?: number | undefined;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      className="nav-item"
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      {props.label}
      {props.count !== undefined && props.count > 0 && (
        <span className="count attention">{props.count}</span>
      )}
    </button>
  );
}

const NEXT: Record<ThemeChoice, ThemeChoice> = { system: 'light', light: 'dark', dark: 'system' };
const THEME_LABEL: Record<ThemeChoice, string> = {
  system: 'Theme: system',
  light: 'Theme: light',
  dark: 'Theme: dark',
};
const THEME_ICON: Record<ThemeChoice, IconName> = { system: 'system', light: 'sun', dark: 'moon' };

function ThemeToggle() {
  const [choice, setChoice] = useTheme();
  const label = `${THEME_LABEL[choice]}. Switch between system, light and dark`;
  return (
    <button
      type="button"
      className="icon-nav"
      aria-label={label}
      title={label}
      onClick={() => setChoice(NEXT[choice])}
    >
      <Icon name={THEME_ICON[choice]} size={17} />
    </button>
  );
}

export function Wordmark() {
  return (
    <svg width="24" height="18" viewBox="0 0 26 18" aria-hidden="true">
      <path
        d="M1 14 H9 L17 4 H25"
        fill="none"
        stroke="#2F62E0"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M1 4 H9 L17 14 H25"
        fill="none"
        stroke="#E69F00"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="13" cy="9" r="3.5" fill="var(--surface)" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
