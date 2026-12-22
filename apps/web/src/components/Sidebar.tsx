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
        <NavItem
          icon="settings"
          label="AI and agents"
          current={location.page === 'settings'}
          onClick={() => navigate({ page: 'settings' })}
        />
        <NavItem
          icon="shield"
          label="Audit trail"
          current={location.page === 'audit'}
          onClick={() => navigate({ page: 'audit' })}
        />
        <NavItem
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
  const views: { view: View; icon: IconName; label: string }[] = [
    { view: 'map', icon: 'map', label: 'Map' },
    { view: 'review', icon: 'review', label: 'Review links' },
    { view: 'approvals', icon: 'shield', label: 'Approvals' },
    { view: 'services', icon: 'globe', label: 'Outside services' },
    { view: 'memory', icon: 'memory', label: 'Memory' },
    { view: 'trace', icon: 'trace', label: 'Trace a change' },
    { view: 'ask', icon: 'ask', label: 'Ask' },
  ];
  return (
    <>
      <label className="switcher">
        <span className="visually-hidden">Workspace</span>
        <select
          value={workspace.id}
          onChange={(e) =>
            navigate(
              e.target.value === '' ? { page: 'home' } : { page: 'workspace', id: e.target.value },
            )
          }
        >
          {(workspaces.data ?? [])
            .filter((w) => !w.missing)
            .map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          {!workspaces.data?.some((w) => w.id === workspace.id) && (
            <option value={workspace.id}>{workspace.name}</option>
          )}
          <option value="">All workspaces</option>
        </select>
      </label>

      <div className="nav">
        {views.map((v) => (
          <NavItem
            key={v.view}
            icon={v.icon}
            label={v.label}
            current={nav.view === v.view}
            onClick={() => nav.onView(v.view)}
            count={v.view === 'review' ? toCheck : v.view === 'approvals' ? waiting : undefined}
          />
        ))}
      </div>

      <section className="sidebar-section" aria-labelledby="repos-heading">
        <h2 id="repos-heading">Repositories</h2>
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
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="button quiet small add-repo"
          onClick={() => setAdding(true)}
        >
          <Icon name="plus" size={14} />
          Add a repository
        </button>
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
  return (
    <button
      type="button"
      className="nav-item"
      onClick={() => setChoice(NEXT[choice])}
      title="Switch between system, light and dark"
    >
      <Icon name={THEME_ICON[choice]} />
      {THEME_LABEL[choice]}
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
