import {
  callArguments,
  callName,
  callReceiver,
  collectUrlValues,
  type ExtractorPlugin,
  evaluateUrl,
  isTestPath,
  type UrlEnv,
  type UrlValue,
} from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'fw-jvm-http@1';
const VERBS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

/**
 * HTTP calls made without Retrofit, in Kotlin and Java:
 * - `URL(url).openConnection()` with `requestMethod = "POST"` / `setRequestMethod("POST")`
 * - OkHttp `Request.Builder().url(url).post(body)`
 * - Ktor `client.get("/path")`, `client.request(url) { method = HttpMethod.Post }`
 */
export const jvmHttpPlugin: ExtractorPlugin = {
  name: 'fw-jvm-http',
  version: '1',
  phase: 'reference',
  languages: ['kotlin', 'java'],
  appliesTo: (project) => project.types.includes('jvm'),
  extract(ctx) {
    if (isTestPath(ctx.file.path)) return;
    const language = ctx.file.language === 'java' ? 'java' : 'kotlin';
    const root = ctx.file.tree.rootNode;
    const env = collectUrlValues(root, language);
    const clients = ktorClients(root, language);
    const callType = language === 'java' ? 'method_invocation' : 'call_expression';

    for (const call of root.descendantsOfType(callType)) {
      const name = callName(call);
      if (!name) continue;
      const found =
        urlConnection(call, name, env, language) ??
        okHttp(call, name, env, language) ??
        ktor(call, name, env, language, clients);
      if (!found) continue;
      ctx.facts.httpCall(call, PRODUCER, {
        method: found.method,
        url: found.url.value,
        ...(found.url.baseHint ? { baseHint: found.url.baseHint } : {}),
      });
    }
  },
};

interface Found {
  method: string;
  url: UrlValue;
}

/** `URL(x).openConnection()` (Kotlin) or `new URL(x).openConnection()` (Java). */
function urlConnection(
  call: Parser.SyntaxNode,
  name: string,
  env: UrlEnv,
  language: 'kotlin' | 'java',
): Found | undefined {
  if (name !== 'openConnection') return undefined;
  const receiver = unwrap(callReceiver(call));
  if (!receiver) return undefined;
  let arg: Parser.SyntaxNode | undefined;
  if (receiver.type === 'object_creation_expression') {
    if (receiver.childForFieldName('type')?.text !== 'URL') return undefined;
    arg = receiver.childForFieldName('arguments')?.firstNamedChild ?? undefined;
  } else if (receiver.type === 'call_expression' && callName(receiver) === 'URL') {
    arg = callArguments(receiver)[0];
  } else if (receiver.type === 'call_expression' && callName(receiver) === 'toURL') {
    arg = callArguments(receiver)[0];
  }
  const url = arg && urlOf(arg, env, language);
  if (!url) return undefined;
  return { method: requestMethodNear(call) ?? 'GET', url };
}

/** The method set on the connection in the same function: `requestMethod = "X"` or `setRequestMethod("X")`. */
function requestMethodNear(call: Parser.SyntaxNode): string | undefined {
  const scope = enclosingFunction(call) ?? call;
  const match = /(?:requestMethod\s*=\s*|setRequestMethod\(\s*)"([A-Za-z]+)"/.exec(scope.text);
  return match?.[1]?.toUpperCase();
}

/** OkHttp: `Request.Builder().url(x)...post(body)`. */
function okHttp(
  call: Parser.SyntaxNode,
  name: string,
  env: UrlEnv,
  language: 'kotlin' | 'java',
): Found | undefined {
  if (name !== 'url') return undefined;
  const receiver = callReceiver(call);
  if (!receiver || !/Builder\s*\(/.test(receiver.text) || !/Request/.test(receiver.text))
    return undefined;
  const arg = callArguments(call)[0];
  const url = arg && urlOf(arg, env, language);
  if (!url) return undefined;
  // The method is set further along the same builder chain.
  let method = 'GET';
  for (let link = chainParent(call); link; link = chainParent(link)) {
    const next = callName(link);
    if (next && VERBS.includes(next)) {
      method = next.toUpperCase();
      break;
    }
    if (next === 'method') {
      const verb = callArguments(link)[0];
      const value = verb && evaluateUrl(verb, env, language);
      if (value) method = value.value.toUpperCase();
      break;
    }
  }
  return { method, url };
}

/** Ktor: `client.get(url)`, `client.post(url) { ... }`, `client.request(url) { method = HttpMethod.Put }`. */
function ktor(
  call: Parser.SyntaxNode,
  name: string,
  env: UrlEnv,
  language: 'kotlin' | 'java',
  clients: ReadonlySet<string>,
): Found | undefined {
  if (language !== 'kotlin' || (!VERBS.includes(name) && name !== 'request')) return undefined;
  const receiver = callReceiver(call);
  if (!receiver || !(clients.has(receiver.text) || /^(http)?client$/i.test(receiver.text)))
    return undefined;
  const arg = callArguments(call)[0];
  const url = arg && urlOf(arg, env, language);
  if (!url) return undefined;
  if (name !== 'request') return { method: name.toUpperCase(), url };
  const scope = call.parent?.type === 'call_expression' ? call.parent : call;
  const verb = /HttpMethod\.(\w+)/.exec(scope.text)?.[1];
  return { method: (verb ?? 'GET').toUpperCase(), url };
}

/** Names declared as `HttpClient` in this file. */
function ktorClients(root: Parser.SyntaxNode, language: 'kotlin' | 'java'): Set<string> {
  const names = new Set<string>();
  if (language !== 'kotlin') return names;
  for (const decl of [
    ...root.descendantsOfType('class_parameter'),
    ...root.descendantsOfType('parameter'),
    ...root.descendantsOfType('property_declaration'),
  ]) {
    const name =
      decl.type === 'property_declaration'
        ? decl.descendantsOfType('variable_declaration')[0]?.firstNamedChild?.text
        : decl.namedChildren.find((c) => c.type === 'simple_identifier')?.text;
    if (name && /\bHttpClient\b/.test(decl.text)) names.add(name);
  }
  return names;
}

/** A URL worth matching: it has a path, or it is absolute. */
function urlOf(
  node: Parser.SyntaxNode,
  env: UrlEnv,
  language: 'kotlin' | 'java',
): UrlValue | undefined {
  const url = evaluateUrl(node, env, language);
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url.value)) return url;
  if (!url.value.startsWith('/')) return undefined;
  // Something other than placeholders must be known.
  return url.value.split('/').some((s) => s && s !== '{}') ? url : undefined;
}

function unwrap(node: Parser.SyntaxNode | undefined): Parser.SyntaxNode | undefined {
  let n = node;
  while (
    n &&
    (n.type === 'parenthesized_expression' ||
      n.type === 'as_expression' ||
      n.type === 'cast_expression')
  )
    n =
      n.type === 'cast_expression'
        ? (n.childForFieldName('value') ?? undefined)
        : (n.firstNamedChild ?? undefined);
  return n;
}

/** The next call in a builder chain: `a.url(x)` -> `a.url(x).post(b)`. */
function chainParent(call: Parser.SyntaxNode): Parser.SyntaxNode | undefined {
  const parent = call.parent;
  if (!parent) return undefined;
  if (parent.type === 'method_invocation' && parent.childForFieldName('object')?.id === call.id)
    return parent;
  if (parent.type === 'navigation_expression' && parent.parent?.type === 'call_expression')
    return parent.parent;
  return undefined;
}

function enclosingFunction(node: Parser.SyntaxNode): Parser.SyntaxNode | undefined {
  for (let p = node.parent; p; p = p.parent) {
    if (
      p.type === 'function_declaration' ||
      p.type === 'method_declaration' ||
      p.type === 'constructor_declaration'
    )
      return p;
  }
  return undefined;
}
