export { cleanDoc, docComment } from './doc-comment.js';
export { FactsBuilder } from './facts-builder.js';
export * from './js-eval.js';
export { loadGrammar, parseSource } from './parser.js';
export * from './plugin.js';
export { REDACTED, redactSecrets } from './redact.js';
export { extractFile, extractSource, languageFor } from './run.js';

/** Bump when shared extraction behaviour changes (e.g. snippet redaction) to force re-extraction. */
export const SDK_VERSION = '5';
export * from './jvm-eval.js';
export * from './kt-eval.js';
export * from './py-eval.js';
