// node:sqlite prints an ExperimentalWarning on first use. It is expected (ADR-0002) and
// only confuses CLI users, so drop that one warning. Must be imported before anything else.
const emit = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const text = typeof warning === 'string' ? warning : warning.message;
  if (text.includes('SQLite is an experimental feature')) return;
  (emit as (...args: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;
