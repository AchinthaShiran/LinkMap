import { createRequire } from 'node:module';
import Parser from 'web-tree-sitter';
import type { SourceLanguage } from './plugin.js';

const require = createRequire(import.meta.url);

const GRAMMAR_FILES: Record<SourceLanguage, string> = {
  typescript: 'tree-sitter-wasms/out/tree-sitter-typescript.wasm',
  // The TSX grammar is a superset of JavaScript with JSX, so it parses .js/.jsx too.
  tsx: 'tree-sitter-wasms/out/tree-sitter-tsx.wasm',
  javascript: 'tree-sitter-wasms/out/tree-sitter-tsx.wasm',
};

let initialized: Promise<void> | undefined;
const grammars = new Map<SourceLanguage, Promise<Parser.Language>>();

export function loadGrammar(language: SourceLanguage): Promise<Parser.Language> {
  initialized ??= Parser.init();
  let grammar = grammars.get(language);
  if (!grammar) {
    grammar = initialized.then(() =>
      Parser.Language.load(require.resolve(GRAMMAR_FILES[language])),
    );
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
