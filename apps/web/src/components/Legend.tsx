import { useState } from 'react';
import { Icon } from './Icon';
import { SERVICE_COLOUR } from './MapCanvas';

const KEY = 'linkmap.legend';

type Row = { stroke: string; width: number; dash?: string; label: string; note: string };

const ROWS: Row[] = [
  {
    stroke: 'var(--text)',
    width: 3,
    label: 'Found in code',
    note: 'A call that matches one endpoint',
  },
  {
    stroke: 'var(--warn)',
    width: 3,
    dash: '6 5',
    label: 'Likely',
    note: 'A best guess; check it in Review links',
  },
  { stroke: 'var(--ok)', width: 4, label: 'Confirmed', note: 'You or an agent approved it' },
  {
    stroke: SERVICE_COLOUR,
    width: 3,
    dash: '2 4',
    label: 'Uses a service',
    note: 'A database, queue or API outside the workspace',
  },
];

/** What the lines on the map mean. Folds to a small button; the choice is remembered. */
export function Legend() {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== 'closed');
  const toggle = () => {
    localStorage.setItem(KEY, open ? 'closed' : 'open');
    setOpen(!open);
  };
  if (!open)
    return (
      <button type="button" className="legend legend-chip" onClick={toggle}>
        Map key
      </button>
    );
  return (
    <section className="legend" aria-labelledby="legend-title">
      <header>
        <h2 id="legend-title">Map key</h2>
        <button
          type="button"
          className="icon-nav"
          aria-label="Hide the map key"
          title="Hide"
          onClick={toggle}
        >
          <Icon name="close" size={14} />
        </button>
      </header>
      <ul>
        {ROWS.map((r) => (
          <li key={r.label} title={r.note}>
            <svg width="30" height="10" aria-hidden="true">
              <line
                x1="1"
                y1="5"
                x2="29"
                y2="5"
                stroke={r.stroke}
                strokeWidth={r.width}
                strokeDasharray={r.dash}
                strokeLinecap="round"
              />
            </svg>
            <span>
              <strong>{r.label}</strong>
              <span className="muted">{r.note}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted">Hover an item to trace its links. Esc clears.</p>
    </section>
  );
}
