/** A small spinning ring. Decorative: pair it with text that says what is happening. */
export function Spinner({ size = 14 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

/** A spinner with a line saying what LinkMap is waiting for, announced to screen readers. */
export function Loading({ label, className }: { label: string; className?: string }) {
  return (
    <div className={`loading ${className ?? ''}`} role="status">
      <Spinner />
      <span>{label}…</span>
    </div>
  );
}
