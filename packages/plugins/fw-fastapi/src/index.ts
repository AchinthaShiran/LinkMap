import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  collectPyConstants,
  collectPyImports,
  type ExtractorPlugin,
  evaluatePyString,
  isTestPath,
  type ProjectDetector,
  type PyImport,
} from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const ROUTE_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

/** fastapi in requirements*.txt or pyproject.toml. */
export const fastapiDetector: ProjectDetector = {
  name: 'fastapi',
  detect(rootPath) {
    const manifests = readdirSafe(rootPath).filter(
      (f) => /^requirements.*\.txt$/i.test(f) || f === 'pyproject.toml' || f === 'Pipfile',
    );
    const types: string[] = [];
    if (manifests.length > 0 || existsSync(join(rootPath, 'setup.py'))) types.push('python');
    const usesFastapi = manifests.some((f) =>
      /(^|[\s"'[,])fastapi\b/im.test(readFileSafe(join(rootPath, f))),
    );
    if (usesFastapi) types.push('fastapi-service');
    return types;
  },
};

/** Per-file facts the linker needs to compose full paths (see composeFastapiPaths). */
export interface FastapiFileInfo {
  /** Router or app variable -> its own prefix ('' for FastAPI() apps). */
  routers: Record<string, string>;
  /** `<mountedOn>.include_router(<target>, prefix=...)`; target is the raw expression. */
  mounts: { target: string; prefix: string; mountedOn: string }[];
  imports: Record<string, PyImport>;
}

/** Declares an endpoint for each `@router.<method>("/path")` and links it to its handler. */
export const fastapiPlugin: ExtractorPlugin = {
  name: 'fw-fastapi',
  version: '2',
  phase: 'declare',
  languages: ['python'],
  appliesTo: (project) => project.types.includes('fastapi-service'),
  extract(ctx) {
    // Tests spin up throwaway apps; their routes are not part of the system.
    if (isTestPath(ctx.file.path)) return;
    const root = ctx.file.tree.rootNode;
    const constants = collectPyConstants(root);
    const info: FastapiFileInfo = {
      routers: {},
      mounts: [],
      imports: Object.fromEntries(collectPyImports(root)),
    };

    for (const assign of root.descendantsOfType('assignment')) {
      const left = assign.childForFieldName('left');
      const right = assign.childForFieldName('right');
      if (left?.type !== 'identifier' || right?.type !== 'call') continue;
      const fn = right.childForFieldName('function')?.text ?? '';
      if (!/(^|\.)(APIRouter|FastAPI)$/.test(fn)) continue;
      const prefix = keyword(right, 'prefix');
      info.routers[left.text] = prefix ? (evaluatePyString(prefix, constants) ?? '') : '';
    }

    for (const call of root.descendantsOfType('call')) {
      const callee = call.childForFieldName('function');
      if (
        callee?.type !== 'attribute' ||
        callee.childForFieldName('attribute')?.text !== 'include_router'
      )
        continue;
      const target = positional(call)[0];
      const mountedOn = callee.childForFieldName('object')?.text;
      if (!target || !mountedOn) continue;
      const prefix = keyword(call, 'prefix');
      info.mounts.push({
        target: target.text,
        prefix: prefix ? (evaluatePyString(prefix, constants) ?? '') : '',
        mountedOn,
      });
    }

    for (const decorated of root.descendantsOfType('decorated_definition')) {
      const fn = decorated.childForFieldName('definition');
      if (fn?.type !== 'function_definition') continue;
      const handlerName = fn.childForFieldName('name')?.text;
      if (!handlerName) continue;
      for (const decorator of decorated.namedChildren.filter((c) => c.type === 'decorator')) {
        const route = routeOf(decorator, constants);
        if (!route) continue;
        const endpointId = ctx.facts.declare({
          kind: 'endpoint',
          name: `${route.method} ${route.path || '/'}`,
          qualifiedName: `${route.router}.${route.verb}(${route.path})#${handlerName}`,
          syntax: decorated,
          props: {
            method: route.method,
            localPath: route.path,
            router: route.router,
            framework: 'fastapi',
          },
        });
        const handlerId = ctx.facts.declare({
          kind: 'function',
          name: handlerName,
          qualifiedName: handlerName,
          syntax: fn,
          props: { exported: true },
        });
        ctx.facts.edge(endpointId, handlerId, 'calls');
      }
    }

    ctx.facts.setFileProps({ fastapi: info });
  },
};

function routeOf(
  decorator: Parser.SyntaxNode,
  constants: Map<string, Parser.SyntaxNode>,
): { router: string; verb: string; method: string; path: string } | undefined {
  const call = decorator.namedChildren[0];
  if (call?.type !== 'call') return undefined;
  const callee = call.childForFieldName('function');
  if (callee?.type !== 'attribute') return undefined;
  const router = callee.childForFieldName('object');
  const verb = callee.childForFieldName('attribute')?.text ?? '';
  if (router?.type !== 'identifier') return undefined;
  if (!ROUTE_METHODS.has(verb) && verb !== 'api_route') return undefined;

  const pathNode = positional(call)[0] ?? keyword(call, 'path');
  const path = pathNode ? evaluatePyString(pathNode, constants) : undefined;
  if (path === undefined || (path !== '' && !path.startsWith('/'))) return undefined;

  let method = verb.toUpperCase();
  if (verb === 'api_route') {
    const methods = keyword(call, 'methods');
    const first = methods?.namedChildren.find((c) => c.type === 'string');
    method = first ? (evaluatePyString(first, constants) ?? '*').toUpperCase() : '*';
  }
  return { router: router.text, verb, method, path };
}

function positional(call: Parser.SyntaxNode): Parser.SyntaxNode[] {
  return (call.childForFieldName('arguments')?.namedChildren ?? []).filter(
    (a) => a.type !== 'keyword_argument' && a.type !== 'comment',
  );
}

function keyword(call: Parser.SyntaxNode, name: string): Parser.SyntaxNode | undefined {
  const arg = call
    .childForFieldName('arguments')
    ?.namedChildren.find(
      (a) => a.type === 'keyword_argument' && a.childForFieldName('name')?.text === name,
    );
  return arg?.childForFieldName('value') ?? undefined;
}

function readdirSafe(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function readFileSafe(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}
