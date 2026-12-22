import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import Parser from 'web-tree-sitter';
import type { SourceLanguage } from './plugin.js';

const require = createRequire(import.meta.url);

const GRAMMAR_FILES: Record<SourceLanguage, string> = {
  typescript: 'tree-sitter-wasms/out/tree-sitter-typescript.wasm',
  // The TSX grammar is a superset of JavaScript with JSX, so it parses .js/.jsx too.
  tsx: 'tree-sitter-wasms/out/tree-sitter-tsx.wasm',
  javascript: 'tree-sitter-wasms/out/tree-sitter-tsx.wasm',
  python: 'tree-sitter-wasms/out/tree-sitter-python.wasm',
  kotlin: 'tree-sitter-wasms/out/tree-sitter-kotlin.wasm',
  java: 'tree-sitter-wasms/out/tree-sitter-java.wasm',
};

/** In the distributed bundle the WASM files sit in ./wasm next to it (ADR-0005). */
const BUNDLED_WASM = fileURLToPath(new URL('./wasm/', import.meta.url));
const bundled = existsSync(BUNDLED_WASM);

function wasmPath(packagePath: string): string {
  return bundled ? BUNDLED_WASM + packagePath.split('/').pop() : require.resolve(packagePath);
}

let initialized: Promise<void> | undefined;
const grammars = new Map<SourceLanguage, Promise<Parser.Language>>();

export function loadGrammar(language: SourceLanguage): Promise<Parser.Language> {
  initialized ??= Parser.init(
    bundled ? { locateFile: (name: string) => BUNDLED_WASM + name } : undefined,
  );
  let grammar = grammars.get(language);
  if (!grammar) {
    grammar = initialized.then(() => Parser.Language.load(wasmPath(GRAMMAR_FILES[language])));
    grammars.set(language, grammar);
  }
  return grammar;
}

export async function parseSource(
  language: SourceLanguage,
  content: string,
): Promise<{ tree: Parser.Tree; grammar: Parser.Language }> {
  const grammar = await loadGrammar(language);
  const parser = new Parser();
  parser.setLanguage(grammar);
  const tree = parser.parse(content);
  parser.delete();
  return { tree, grammar };
}
