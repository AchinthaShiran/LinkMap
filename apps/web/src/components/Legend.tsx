export function Legend() {
  const line = (stroke: string, width: number, dash?: string) => (
    <svg width="28" height="8" aria-hidden="true">
      <line
        x1="0"
        y1="4"
        x2="28"
        y2="4"
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
      />
    </svg>
  );
  return (
    <div className="legend">
      <span>
        {line('var(--text)', 3)}
        Found in code
      </span>
      <span>
        {line('var(--warn)', 3, '6 5')}
        Likely, needs a check
      </span>
      <span>
        {line('var(--ok)', 4)}
        Confirmed
      </span>
      <span className="muted">Hover an item to trace its links. Esc clears.</span>
    </div>
  );
}
