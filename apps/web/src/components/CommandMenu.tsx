import type { GraphNode } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { KIND_LABEL, title } from '../format';
import { Icon, type IconName } from './Icon';
import { Loading } from './Loading';

export interface Command {
  id: string;
  label: string;
  icon: IconName;
  hint?: string;
  run(): void;
}

/** Opens with Ctrl K or Cmd K anywhere; the caller renders the trigger button too. */
export function useCommandShortcut(open: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
}

export function CommandTrigger(props: { onOpen(): void; label?: string }) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <button type="button" className="search-trigger" onClick={props.onOpen}>
      <Icon name="search" />
      {props.label ?? 'Search or run a command'}
      <kbd>{mac ? '⌘ K' : 'Ctrl K'}</kbd>
    </button>
  );
}

type Row = { kind: 'command'; command: Command } | { kind: 'node'; node: GraphNode };

export function CommandMenu(props: {
  commands: Command[];
  search?: ((text: string) => Promise<GraphNode[]>) | undefined;
  searchKey?: readonly unknown[];
  onPickNode?(node: GraphNode): void;
  onClose(): void;
}) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(text.trim());
  const input = useRef<HTMLInputElement>(null);
  const nodes = useQuery({
    queryKey: [...(props.searchKey ?? ['search']), 'command', deferred],
    queryFn: () => props.search?.(deferred) ?? Promise.resolve([]),
    enabled: Boolean(props.search) && deferred.length >= 2,
  });

  useEffect(() => input.current?.focus(), []);

  const lower = text.trim().toLowerCase();
  const commands = props.commands.filter((c) => !lower || c.label.toLowerCase().includes(lower));
  const rows: Row[] = [
    ...(deferred.length >= 2 ? (nodes.data ?? []) : []).map(
      (node): Row => ({ kind: 'node', node }),
    ),
    ...commands.map((command): Row => ({ kind: 'command', command })),
  ];
  const current = Math.min(active, Math.max(0, rows.length - 1));

  const choose = (row: Row | undefined) => {
    if (!row) return;
    props.onClose();
    if (row.kind === 'command') row.command.run();
    else props.onPickNode?.(row.node);
  };

  const nodeCount = rows.filter((r) => r.kind === 'node').length;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a mouse click outside closes; Escape closes for keyboards
    <div
      className="command-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        className="command"
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        onKeyDown={(e) => {
          if (e.key === 'Escape') props.onClose();
          else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((current + 1) % Math.max(1, rows.length));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((current - 1 + rows.length) % Math.max(1, rows.length));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            choose(rows[current]);
          }
        }}
      >
        <input
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          placeholder={
            props.search
              ? 'Search functions, endpoints, components, or run a command'
              : 'Run a command'
          }
          aria-label="Search or command"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-list"
          aria-activedescendant={rows.length > 0 ? `command-row-${current}` : undefined}
        />
        <div id="command-list" role="listbox" aria-label="Results" className="command-list">
          {nodeCount > 0 && <div className="group">In the map</div>}
          {rows.map((row, i) => {
            const header =
              row.kind === 'command' && i === nodeCount ? (
                <div key="commands" className="group">
                  Commands
                </div>
              ) : null;
            return [
              header,
              // biome-ignore lint/a11y/useKeyWithClickEvents: arrow keys and Enter on the input choose options
              <div
                tabIndex={-1}
                key={row.kind === 'command' ? row.command.id : row.node.id}
                id={`command-row-${i}`}
                role="option"
                aria-selected={i === current}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(row)}
              >
                {row.kind === 'command' ? (
                  <>
                    <Icon name={row.command.icon} />
                    {row.command.label}
                    {row.command.hint && <span className="hint">{row.command.hint}</span>}
                  </>
                ) : (
                  <>
                    <Icon name="arrow" />
                    <span className="code">{title(row.node)}</span>
                    <span className="hint">{KIND_LABEL[row.node.kind] ?? row.node.kind}</span>
                  </>
                )}
              </div>,
            ];
          })}
          {rows.length === 0 && (
            <div className="group">
              {deferred.length >= 2 && nodes.isFetching ? (
                <Loading label="Searching" />
              ) : (
                'Nothing matches.'
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
