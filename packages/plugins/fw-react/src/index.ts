import {
  collectConstants,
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
  version: '1',
  phase: 'reference',
  languages: ['typescript', 'tsx', 'javascript'],
  appliesTo: (project) => project.types.includes('react-app'),
  extract(ctx) {
    const root = ctx.file.tree.rootNode;
    const constants = collectConstants(root);
    const clients = collectHttpClients(root);

    for (const call of root.descendantsOfType('call_expression')) {
      const callee = call.childForFieldName('function');
      const args = call.childForFieldName('arguments')?.namedChildren ?? [];
      if (!callee) continue;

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

      function emit(url: StaticString, method: string, clientBase?: StaticString) {
        let path = url.value;
        let baseHint = url.baseHint;
        if (clientBase && !/^https?:/.test(path)) {
          path = clientBase.value + path;
          baseHint ??= clientBase.baseHint;
        }
        ctx.facts.httpCall(call, PRODUCER, {
          method,
          url: path,
          ...(baseHint !== undefined ? { baseHint } : {}),
        });
      }
    }
  },
};

/** axios plus any `const x = axios.create({ baseURL })`, mapped to its base. */
function collectHttpClients(root: Parser.SyntaxNode): Map<string, StaticString | undefined> {
  const clients = new Map<string, StaticString | undefined>([['axios', undefined]]);
  const constants = collectConstants(root);
  for (const decl of root.descendantsOfType('variable_declarator')) {
    const value = decl.childForFieldName('value');
    const name = decl.childForFieldName('name')?.text;
    if (!name || value?.type !== 'call_expression') continue;
    if (value.childForFieldName('function')?.text !== 'axios.create') continue;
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
