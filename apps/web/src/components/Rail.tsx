import { SUPPORTED_FRAMEWORKS } from '@linkmap/api-contract';

export type View =
  'map' | 'review' | 'approvals' | 'services' | 'memory' | 'trace' | 'ask' | 'workspace-settings';

/** "React frontend", "FastAPI backend", or a plain note when nothing was recognised. */
export function describeTypes(types: readonly string[]): string {
  // An Android app is described once, however it makes its calls.
  const android = types.includes('android-app');
  const known = SUPPORTED_FRAMEWORKS.filter(
    (f) =>
      types.includes(f.type) && !(f.type === 'jvm' || (android && f.type === 'retrofit-client')),
  ).map((f) => `${f.label.replace(/ \(.*\)$/, '')} ${f.role}`);
  if (android) known.unshift('Android app');
  // Gradle files next to a web app (e.g. a Capacitor shell) do not make it a JVM client.
  else if (types.includes('jvm') && known.length === 0) known.push('Kotlin or Java client');
  if (known.length > 0) return known.join(', ');
  if (types.includes('python')) return 'Python, no web framework found';
  if (types.includes('node')) return 'Node.js, no web framework found';
  return 'No supported framework found';
}
