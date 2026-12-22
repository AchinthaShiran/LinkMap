import type { WorkspaceResponse, WorkspaceSummary } from '@linkmap/api-contract';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../router';
import { Icon } from './Icon';

const repoCount = (n: number) => `${n} ${n === 1 ? 'repository' : 'repositories'}`;

function Monogram({ name }: { name: string }) {
  return (
    <span className="ws-mono" aria-hidden="true">
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

/** The sidebar's workspace picker: the current workspace, and a menu of the others. */
export function WorkspaceSwitcher(props: {
  workspace: WorkspaceResponse;
  workspaces: readonly WorkspaceSummary[];
}) {
  const { workspace } = props;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list: Pick<WorkspaceSummary, 'id' | 'name' | 'projects'>[] = props.workspaces.filter(
    (w) => !w.missing,
  );
  if (!list.some((w) => w.id === workspace.id)) list.unshift(workspace);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-current="true"], .ws-option')?.focus();
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    /** Up and down move between options; Escape closes and returns to the button. */
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        root.current?.querySelector<HTMLElement>('.ws-current')?.focus();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const items = [...(root.current?.querySelectorAll<HTMLElement>('.ws-option') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? at + 1 : at - 1;
      items[(next + items.length) % items.length]?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', keys);
    };
  }, [open]);

  const go = (id: string | null) => {
    setOpen(false);
    navigate(id ? { page: 'workspace', id } : { page: 'home' });
  };

  return (
    <div className="ws-switch" ref={root}>
      <button
        type="button"
        className="ws-current"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Monogram name={workspace.name} />
        <span className="ws-text">
          <span className="ws-name">{workspace.name}</span>
          <span className="ws-sub">{repoCount(workspace.projects.length)}</span>
        </span>
        <svg className="ws-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      {open && (
        <div className="ws-menu">
          <p className="ws-menu-label">Switch workspace</p>
          <ul>
            {list.map((w) => {
              const current = w.id === workspace.id;
              return (
                <li key={w.id}>
                  <button
                    type="button"
                    className="ws-option"
                    aria-current={current ? 'true' : undefined}
                    onClick={() => go(w.id)}
                  >
                    <Monogram name={w.name} />
                    <span className="ws-text">
                      <span className="ws-name">{w.name}</span>
                      <span className="ws-sub">{repoCount(w.projects.length)}</span>
                    </span>
                    {current && <Icon name="check" size={14} />}
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="ws-option ws-all" onClick={() => go(null)}>
            <Icon name="home" size={15} />
            <span className="ws-name">All workspaces</span>
          </button>
        </div>
      )}
    </div>
  );
}
