import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  collectKtConstants,
  type ExtractorPlugin,
  evaluateKtString,
  isTestPath,
  ktAnnotation,
  ktAnnotations,
  type ProjectDetector,
} from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'fw-retrofit@1';
const HTTP_ANNOTATIONS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

/** Gradle build files in the root and one level down (Android apps keep them in app/). */
function gradleFiles(rootPath: string): string[] {
  const files: string[] = [];
  const add = (dir: string) => {
    for (const name of ['build.gradle', 'build.gradle.kts']) {
      const path = join(dir, name);
      if (existsSync(path)) files.push(path);
    }
  };
  add(rootPath);
  for (const entry of readdirSafe(rootPath)) {
    if (!entry.startsWith('.') && entry !== 'build') add(join(rootPath, entry));
  }
  const catalog = join(rootPath, 'gradle', 'libs.versions.toml');
  if (existsSync(catalog)) files.push(catalog);
  return files;
}

/** `com.android.*` Gradle plugin gives android-app; a Retrofit dependency adds retrofit-client. */
export const androidDetector: ProjectDetector = {
  name: 'android',
  detect(rootPath) {
    const text = gradleFiles(rootPath).map(readFileSafe).join('\n');
    if (!text) return [];
    const types = ['kotlin'];
    if (/com\.android\.(application|library)|android\s*\{/.test(text)) types.push('android-app');
    if (/com\.squareup\.retrofit2|retrofit/i.test(text)) types.push('retrofit-client');
    return types;
  },
};

/**
 * Each Retrofit interface method annotated with `@GET("path")` (or POST, PUT, PATCH, DELETE,
 * `@HTTP(method = "...", path = "...")`) is an HTTP call made by that method.
 */
export const retrofitPlugin: ExtractorPlugin = {
  name: 'fw-retrofit',
  version: '1',
  phase: 'reference',
  languages: ['kotlin'],
  appliesTo: (project) => project.types.includes('retrofit-client'),
  extract(ctx) {
    if (isTestPath(ctx.file.path)) return;
    const root = ctx.file.tree.rootNode;
    const constants = collectKtConstants(root);

    for (const fn of root.descendantsOfType('function_declaration')) {
      for (const annotation of ktAnnotations(fn)) {
        const call = httpCallOf(annotation, constants);
        if (!call) continue;
        ctx.facts.httpCall(annotation, PRODUCER, {
          method: call.method,
          url: call.url,
          ...(call.url.startsWith('/') ? { baseHint: 'Retrofit baseUrl' } : {}),
        });
      }
    }
  },
};

function httpCallOf(
  annotation: Parser.SyntaxNode,
  constants: ReadonlyMap<string, string>,
): { method: string; url: string } | undefined {
  const parsed = ktAnnotation(annotation);
  if (!parsed) return undefined;
  let method: string | undefined;
  let pathArg: Parser.SyntaxNode | undefined;
  if (HTTP_ANNOTATIONS.has(parsed.name)) {
    method = parsed.name;
    pathArg = parsed.args[0]?.lastNamedChild ?? undefined;
  } else if (parsed.name === 'HTTP') {
    for (const arg of parsed.args) {
      const label = arg.namedChildren.find((c) => c.type === 'simple_identifier')?.text;
      const value = arg.lastNamedChild;
      if (!value) continue;
      if (label === 'method') method = value && evaluateKtString(value, constants);
      if (label === 'path') pathArg = value;
    }
  }
  if (!method) return undefined;
  // `@GET` with no path uses a dynamic @Url parameter: nothing to match.
  const path = pathArg ? evaluateKtString(pathArg, constants) : undefined;
  if (path === undefined) return undefined;
  const url = /^https?:\/\//.test(path) ? path : `/${path.replace(/^\/+/, '')}`;
  return { method: method.toUpperCase(), url };
}

function readdirSafe(path: string): string[] {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

function readFileSafe(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}
