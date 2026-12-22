import {
  calleeOf,
  collectConstants,
  collectImports,
  type ExtractorPlugin,
  evaluateString,
  hasDependency,
  type PackageJson,
  type ProjectDetector,
  type StaticString,
} from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'fw-react/http@1';
const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

export const reactDetector: ProjectDetector = {
  name: 'react',
  detect: (_root, pkg: PackageJson | undefined) =>
    hasDependency(pkg, 'react') ? ['react-app'] : [],
};

/**
 * Finds HTTP calls in frontend code: fetch(url, { method }), axios.get(url),
 * axios({ url, method }) and clients made with axios.create().
 */
export const reactHttpPlugin: ExtractorPlugin = {
  name: 'fw-react-http',
  version: '3',
  phase: 'reference',
  languages: ['typescript', 'tsx', 'javascript'],
  appliesTo: (project) => project.types.includes('react-app'),
  extract(ctx) {
    const root = ctx.file.tree.rootNode;
    const constants = collectConstants(root);
    const clients = collectHttpClients(root);
    const imports = collectImports(root);
    const wrappers = findHttpWrappers(root, clients, constants);
    for (const { fn } of wrappers.values()) {
      ctx.facts.setNodeProps(ctx.facts.enclosing(fn), { httpWrapper: true });
    }
    // The fetch inside a wrapper is not a call site of its own: its URL is the wrapper's argument.
    const insideWrapper = new Set([...wrappers.values()].flatMap((w) => w.innerCalls));

    for (const call of root.descendantsOfType('call_expression')) {
      const callee = calleeOf(call);
      const args = call.childForFieldName('arguments')?.namedChildren ?? [];
      if (!callee || insideWrapper.has(call.id)) continue;

      // apiFetch('/api/x', { method }) through a wrapper defined here or imported.
      if (
        callee.type === 'identifier' &&
        callee.text !== 'fetch' &&
        !clients.has(callee.text) &&
        args[0]
      ) {
        const local = wrappers.has(callee.text);
        const importedFrom = imports.get(callee.text);
        if (local || importedFrom?.startsWith('.')) {
          const url = evaluateString(args[0], constants);
          if (url && (url.value.startsWith('/') || url.baseHint !== undefined)) {
            const method = args[1] ? objectProperty(args[1], 'method', constants) : 'GET';
            emit(
              url,
              method,
              undefined,
              local ? undefined : { name: callee.text, importedFrom: importedFrom as string },
            );
          }
        }
        continue;
      }

      // fetch(url, { method })
      if (callee.type === 'identifier' && callee.text === 'fetch' && args[0]) {
        const url = evaluateString(args[0], constants);
        if (url) {
          const method = args[1] ? objectProperty(args[1], 'method', constants) : undefined;
          emit(url, method ?? 'GET');
        }
        continue;
      }

      // axios({ url, method }) or client({ ... })
      if (callee.type === 'identifier' && clients.has(callee.text) && args[0]?.type === 'object') {
        const urlNode = objectPropertyNode(args[0], 'url');
        const url = urlNode ? evaluateString(urlNode, constants) : undefined;
        if (url)
          emit(
            url,
            objectProperty(args[0], 'method', constants) ?? 'GET',
            clients.get(callee.text),
          );
        continue;
      }

      // axios.get(url) / api.post(url, body)
      if (callee.type === 'member_expression') {
        const object = callee.childForFieldName('object');
        const method = callee.childForFieldName('property')?.text;
        if (!object || !method || !HTTP_METHODS.has(method) || !args[0]) continue;
        const known = clients.has(object.text);
        const url = evaluateString(args[0], constants);
        // Unknown objects (e.g. an imported `api`) only count when the argument looks like a path.
        if (url && (known || url.value.startsWith('/') || url.baseHint !== undefined)) {
          emit(url, method, clients.get(object.text));
        }
      }

      function emit(
        url: StaticString,
        method: string | undefined,
        clientBase?: StaticString,
        via?: { name: string; importedFrom: string },
      ) {
        let path = url.value;
        let baseHint = url.baseHint;
        if (clientBase && !/^https?:/.test(path)) {
          path = clientBase.value + path;
          baseHint ??= clientBase.baseHint;
        }
        ctx.facts.httpCall(call, PRODUCER, {
          ...(method ? { method } : {}),
          url: path,
          ...(baseHint !== undefined ? { baseHint } : {}),
          ...(via ? { via } : {}),
        });
      }
    }
  },
};

const FUNCTION_TYPES = [
  'function_declaration',
  'arrow_function',
  'function_expression',
  'function',
];

interface HttpWrapper {
  fn: Parser.SyntaxNode;
  /** The fetch/axios/wrapper calls whose URL is built from the wrapper's own parameter. */
  innerCalls: number[];
}

/**
 * Functions whose first parameter becomes the URL of fetch, an axios client or another
 * wrapper in this file, e.g. `apiFetch(path) { return fetch(`${BASE}${path}`) }`.
 * Repeats until stable so chains (request -> apiFetch -> fetch) are found.
 */
function findHttpWrappers(
  root: Parser.SyntaxNode,
  clients: Map<string, StaticString | undefined>,
  constants: Map<string, Parser.SyntaxNode>,
): Map<string, HttpWrapper> {
  const candidates = root.descendantsOfType(FUNCTION_TYPES).flatMap((fn) => {
    const name = functionName(fn);
    const params = fn.childForFieldName('parameters') ?? fn.childForFieldName('parameter');
    const first = params?.type === 'identifier' ? params : params?.namedChildren[0];
    const param = first?.type === 'identifier' ? first : first?.childForFieldName('pattern');
    return name && param?.type === 'identifier' ? [{ fn, name, param: param.text }] : [];
  });

  const wrappers = new Map<string, HttpWrapper>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const { fn, name, param } of candidates) {
      if (wrappers.has(name)) continue;
      const inner = fn.descendantsOfType('call_expression').filter((call) => {
        const callee = calleeOf(call);
        const urlArg = call.childForFieldName('arguments')?.namedChildren[0];
        if (!callee || !urlArg || !usesIdentifier(urlArg, param)) return false;
        // `${BASE}${path}` is a wrapper; '/api/orders/' + id is an ordinary call with a parameter.
        if (hasFixedPath(urlArg, constants)) return false;
        if (callee.type === 'identifier') {
          return callee.text === 'fetch' || clients.has(callee.text) || wrappers.has(callee.text);
        }
        if (callee.type === 'member_expression') {
          const object = callee.childForFieldName('object')?.text ?? '';
          const method = callee.childForFieldName('property')?.text ?? '';
          return clients.has(object) && HTTP_METHODS.has(method);
        }
        return false;
      });
      if (inner.length > 0) {
        wrappers.set(name, { fn, innerCalls: inner.map((c) => c.id) });
        changed = true;
      }
    }
  }
  return wrappers;
}

function functionName(fn: Parser.SyntaxNode): string | undefined {
  const own = fn.childForFieldName('name')?.text;
  if (own) return own;
  const declarator = fn.parent?.type === 'variable_declarator' ? fn.parent : undefined;
  const name = declarator?.childForFieldName('name');
  return name?.type === 'identifier' ? name.text : undefined;
}

function hasFixedPath(node: Parser.SyntaxNode, constants: Map<string, Parser.SyntaxNode>): boolean {
  const value = evaluateString(node, constants)?.value ?? '{}';
  return /[A-Za-z0-9]/.test(value.replace(/\{\}/g, '').replace(/^https?:\/\/[^/]*/, ''));
}

function usesIdentifier(node: Parser.SyntaxNode, name: string): boolean {
  if (node.type === 'identifier') return node.text === name;
  return node.descendantsOfType('identifier').some((id) => id.text === name);
}

/** axios plus any `const x = axios.create({ baseURL })`, mapped to its base. */
function collectHttpClients(root: Parser.SyntaxNode): Map<string, StaticString | undefined> {
  const clients = new Map<string, StaticString | undefined>([['axios', undefined]]);
  const constants = collectConstants(root);
  for (const decl of root.descendantsOfType('variable_declarator')) {
    const value = decl.childForFieldName('value');
    const name = decl.childForFieldName('name')?.text;
    if (!name || value?.type !== 'call_expression') continue;
    if (calleeOf(value)?.text !== 'axios.create') continue;
    const config = value.childForFieldName('arguments')?.namedChildren[0];
    const baseNode = config?.type === 'object' ? objectPropertyNode(config, 'baseURL') : undefined;
    clients.set(name, baseNode ? evaluateString(baseNode, constants) : undefined);
  }
  return clients;
}

function objectPropertyNode(obj: Parser.SyntaxNode, key: string): Parser.SyntaxNode | undefined {
  for (const pair of obj.namedChildren) {
    if (pair.type === 'pair' && pair.childForFieldName('key')?.text.replace(/['"]/g, '') === key) {
      return pair.childForFieldName('value') ?? undefined;
    }
    if (pair.type === 'shorthand_property_identifier' && pair.text === key) return pair;
  }
  return undefined;
}

function objectProperty(
  obj: Parser.SyntaxNode,
  key: string,
  constants: Map<string, Parser.SyntaxNode>,
): string | undefined {
  if (obj.type !== 'object') return undefined;
  const node = objectPropertyNode(obj, key);
  const value = node ? evaluateString(node, constants)?.value : undefined;
  return value && value !== '{}' ? value : undefined;
}
