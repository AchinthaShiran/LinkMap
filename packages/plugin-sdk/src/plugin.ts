import type Parser from 'web-tree-sitter';
import type { FactsBuilder } from './facts-builder.js';

export type SourceLanguage = 'typescript' | 'tsx' | 'javascript' | 'python' | 'kotlin' | 'java';

export interface ProjectInfo {
  id: string;
  name: string;
  rootPath: string;
  types: string[];
}

export interface ParsedFile {
  project: ProjectInfo;
  /** Relative to the project root, forward slashes. */
  path: string;
  content: string;
  language: SourceLanguage;
  tree: Parser.Tree;
  grammar: Parser.Language;
}

export interface ExtractionContext {
  file: ParsedFile;
  facts: FactsBuilder;
  /** Compiles a tree-sitter query once per grammar and caches it. */
  query(source: string): Parser.Query;
}

/**
 * Extractors run in two phases. 'declare' plugins register functions, classes and
 * components first, so 'reference' plugins can attribute calls to their enclosing node.
 */
export type ExtractorPhase = 'declare' | 'reference';

export interface ExtractorPlugin {
  /** e.g. "fw-express". */
  readonly name: string;
  /** Bump when output changes, so files are re-extracted. */
  readonly version: string;
  readonly phase: ExtractorPhase;
  readonly languages: readonly SourceLanguage[];
  appliesTo(project: ProjectInfo): boolean;
  extract(ctx: ExtractionContext): void;
}

/** Detects project types from manifests, e.g. "react-app". */
export interface ProjectDetector {
  readonly name: string;
  detect(rootPath: string, packageJson: PackageJson | undefined): string[];
}

export interface PackageJson {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export function hasDependency(pkg: PackageJson | undefined, name: string): boolean {
  return Boolean(pkg?.dependencies?.[name] ?? pkg?.devDependencies?.[name]);
}

/** Test code declares throwaway apps and routes that are not part of the real system. */
export function isTestPath(path: string): boolean {
  return /(^|\/)(tests?|__tests__|spec|androidTest)\/|(^|\/)test_[^/]*\.py$|_test\.py$|\.(test|spec)\.[cm]?[jt]sx?$/.test(
    path,
  );
}
