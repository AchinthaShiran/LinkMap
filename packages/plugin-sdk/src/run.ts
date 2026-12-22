import { contentHash, type FileFacts } from '@linkmap/domain';
import { FactsBuilder } from './facts-builder.js';
import { parseSource } from './parser.js';
import type { ExtractorPlugin, ParsedFile, ProjectInfo, SourceLanguage } from './plugin.js';

export function languageFor(path: string): SourceLanguage | undefined {
  if (/\.d\.ts$/.test(path)) return undefined;
  if (/\.(ts|mts|cts)$/.test(path)) return 'typescript';
  if (/\.tsx$/.test(path)) return 'tsx';
  if (/\.(js|jsx|mjs|cjs)$/.test(path)) return 'javascript';
  if (/\.py$/.test(path)) return 'python';
  if (/\.kt$/.test(path)) return 'kotlin';
  if (/\.java$/.test(path)) return 'java';
  return undefined;
}

/**
 * Parses one file and runs the applicable plugins, declare phase first.
 * Used by the indexer, and by plugin tests through `extractSource`.
 */
export async function extractFile(
  project: ProjectInfo,
  path: string,
  content: string,
  plugins: readonly ExtractorPlugin[],
  options: { docs?: boolean } = {},
): Promise<FileFacts | undefined> {
  const language = languageFor(path);
  if (!language) return undefined;
  const applicable = plugins
    .filter((p) => p.languages.includes(language) && p.appliesTo(project))
    .sort((a, b) => (a.phase === b.phase ? 0 : a.phase === 'declare' ? -1 : 1));
  if (applicable.length === 0) return undefined;

  const { tree, grammar } = await parseSource(language, content);
  try {
    const file: ParsedFile = { project, path, content, language, tree, grammar };
    const facts = new FactsBuilder(project.id, path, contentHash(content), options.docs ?? true);
    const queries = new Map<string, ReturnType<typeof grammar.query>>();
    for (const plugin of applicable) {
      plugin.extract({
        file,
        facts,
        query(source) {
          let q = queries.get(source);
          if (!q) {
            q = grammar.query(source);
            queries.set(source, q);
          }
          return q;
        },
      });
    }
    // Tree-sitter recovers from syntax errors, so partial facts are still useful; flag the file.
    if (tree.rootNode.hasError) facts.setFileProps({ syntaxErrors: true });
    return facts.build();
  } finally {
    tree.delete();
  }
}

/** Test helper: extract facts from an in-memory source string. */
export async function extractSource(input: {
  source: string;
  path?: string;
  types?: string[];
  plugins: readonly ExtractorPlugin[];
  docs?: boolean;
}): Promise<FileFacts> {
  const project: ProjectInfo = {
    id: 'test',
    name: 'test',
    rootPath: '/test',
    types: input.types ?? [],
  };
  const facts = await extractFile(
    project,
    input.path ?? 'src/file.tsx',
    input.source,
    input.plugins,
    { docs: input.docs ?? true },
  );
  if (!facts) throw new Error('No plugin applied to the source');
  return facts;
}
