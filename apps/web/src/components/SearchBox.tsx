import type { GraphNode } from '@linkmap/api-contract';
import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { api } from '../api';
import { KIND_LABEL, title } from '../format';

/** Combobox: type, arrow through results, Enter to open. "/" focuses it from anywhere. */
export function SearchBox(props: { onSelect(node: GraphNode): void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(text.trim());
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const results = useQuery({
    queryKey: ['search', deferred],
    queryFn: () => api.search(deferred),
    enabled: deferred.length > 0,
    placeholderData: (prev) => prev,
  });
  const items = deferred ? (results.data ?? []) : [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === '/' && !typing) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const choose = (node: GraphNode) => {
    props.onSelect(node);
    setOpen(false);
    setText('');
    input.current?.blur();
  };

  return (
    <div className="search">
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={open && deferred.length > 0}
        aria-controls={listId}
        aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
        aria-label="Search components, functions and endpoints"
        placeholder="Search components, functions, endpoints  ( / )"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && items[active]) {
            choose(items[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && deferred.length > 0 && (
        <div className="search-results" id={listId} role="listbox">
          {items.length === 0 && !results.isFetching && (
            <div className="search-empty">Nothing matches “{deferred}”.</div>
          )}
          {items.map((node, i) => (
            <div
              key={node.id}
              id={`${listId}-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              className="link-button search-option"
              onMouseDown={(e) => {
                e.preventDefault();
                choose(node);
              }}
            >
              <span className="station-name">{title(node)}</span>
              <span className="muted">{KIND_LABEL[node.kind] ?? node.kind}</span>
              <span className="muted code">{node.location?.path}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
