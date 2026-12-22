import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  callArguments,
  callName,
  collectUrlValues,
  type ExtractorPlugin,
  evaluateUrl,
  isTestPath,
  ktAnnotation,
  ktAnnotations,
  type ProjectDetector,
  type UrlEnv,
} from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'fw-retrofit@2';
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

/**
 * Gradle or Maven build files give `jvm`; the `com.android.*` Gradle plugin adds android-app and
 * a Retrofit dependency adds retrofit-client.
 */
export const androidDetector: ProjectDetector = {
  name: 'jvm',
  detect(rootPath) {
    const files = gradleFiles(rootPath);
    const pom = join(rootPath, 'pom.xml');
    if (existsSync(pom)) files.push(pom);
    const text = files.map(readFileSafe).join('\n');
    if (!text) return [];
    const types = ['jvm'];
    if (/com\.android\.(application|library)|android\s*\{/.test(text)) types.push('android-app');
    if (/com\.squareup\.retrofit2|retrofit/i.test(text)) types.push('retrofit-client');
    return types;
  },
};

/** Retrofit's base path, from `.baseUrl("https://host/api/v1/")`; stored on the file node. */
export const RETROFIT_BASE_PROP = 'retrofitBasePaths';
/** Set on calls whose path is relative to the Retrofit base URL. */
export const RETROFIT_RELATIVE = 'Retrofit baseUrl';

/**
 * Each Retrofit interface method annotated with `@GET("path")` (or POST, PUT, PATCH, DELETE,
 * `@HTTP(method = "...", path = "...")`) is an HTTP call made by that method. Kotlin and Java.
 */
export const retrofitPlugin: ExtractorPlugin = {
  name: 'fw-retrofit',
  version: '2',
  phase: 'reference',
  languages: ['kotlin', 'java'],
  appliesTo: (project) => project.types.includes('retrofit-client'),
  extract(ctx) {
    if (isTestPath(ctx.file.path)) return;
    const language = ctx.file.language === 'java' ? 'java' : 'kotlin';
    const root = ctx.file.tree.rootNode;
    const env = collectUrlValues(root, language);

    const methods = root.descendantsOfType(
      language === 'java' ? 'method_declaration' : 'function_declaration',
    );
    for (const fn of methods) {
      for (const annotation of annotationsOf(fn, language)) {
        const call = httpCallOf(annotation, env, language);
        if (!call) continue;
        ctx.facts.httpCall(annotation.node, PRODUCER, {
          method: call.method,
          url: call.url,
          ...(call.relative ? { baseHint: RETROFIT_RELATIVE } : {}),
        });
      }
    }

    const bases: string[] = [];
    for (const call of root.descendantsOfType(
      language === 'java' ? 'method_invocation' : 'call_expression',
    )) {
      if (callName(call) !== 'baseUrl') continue;
      const arg = callArguments(call)[0];
      const value = arg && evaluateUrl(arg, env, language);
      const path = value && /^https?:\/\/[^/]+(\/.*)?$/i.exec(value.value)?.[1];
      if (path && path.replace(/\/+$/, '') !== '') bases.push(path);
    }
    if (bases.length > 0) ctx.facts.setFileProps({ [RETROFIT_BASE_PROP]: bases });
  },
};

interface Annotation {
  name: string;
  args: { label?: string; value: Parser.SyntaxNode }[];
  node: Parser.SyntaxNode;
}

/** Annotations on a Kotlin function or a Java method, as name + argument expressions. */
function annotationsOf(fn: Parser.SyntaxNode, language: 'kotlin' | 'java'): Annotation[] {
  if (language === 'kotlin') {
    return ktAnnotations(fn).flatMap((a) => {
      const parsed = ktAnnotation(a);
      if (!parsed) return [];
      const args = parsed.args.flatMap((arg) => {
        const value = arg.lastNamedChild;
        if (!value) return [];
        const label = arg.namedChildren.find(
          (c) => c.type === 'simple_identifier' && c.id !== value.id,
        )?.text;
        return [label ? { label, value } : { value }];
      });
      return [{ name: parsed.name, args, node: a }];
    });
  }
  const modifiers = fn.namedChildren.find((c) => c.type === 'modifiers');
  return (modifiers?.namedChildren ?? []).flatMap((a) => {
    if (a.type !== 'annotation' && a.type !== 'marker_annotation') return [];
    const name = a.childForFieldName('name')?.text.split('.').pop();
    if (!name) return [];
    const list = a.childForFieldName('arguments')?.namedChildren ?? [];
    const args = list.flatMap((arg) => {
      if (arg.type !== 'element_value_pair') return [{ value: arg }];
      const label = arg.childForFieldName('key')?.text;
      const value = arg.childForFieldName('value');
      return value ? [label ? { label, value } : { value }] : [];
    });
    return [{ name, args, node: a }];
  });
}

function httpCallOf(
  annotation: Annotation,
  env: UrlEnv,
  language: 'kotlin' | 'java',
): { method: string; url: string; relative: boolean } | undefined {
  let method: string | undefined;
  let pathArg: Parser.SyntaxNode | undefined;
  if (HTTP_ANNOTATIONS.has(annotation.name)) {
    method = annotation.name;
    pathArg = annotation.args.find((a) => !a.label || a.label === 'value')?.value;
  } else if (annotation.name === 'HTTP') {
    const m = annotation.args.find((a) => a.label === 'method')?.value;
    method = m && evaluateUrl(m, env, language)?.value;
    pathArg = annotation.args.find((a) => a.label === 'path')?.value;
  }
  if (!method) return undefined;
  // `@GET` with no path uses a dynamic @Url parameter: nothing to match.
  const path = pathArg ? evaluateUrl(pathArg, env, language) : undefined;
  if (!path || path.baseHint) return undefined;
  if (/^https?:\/\//i.test(path.value))
    return { method: method.toUpperCase(), url: path.value, relative: false };
  // Retrofit resolves "orders" against the base URL's path, but "/orders" against its host.
  return {
    method: method.toUpperCase(),
    url: `/${path.value.replace(/^\/+/, '')}`,
    relative: !path.value.startsWith('/'),
  };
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
