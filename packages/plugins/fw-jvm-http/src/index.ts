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
  version: '2',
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
      for (const site of resolveSites(call, found, env, root, language)) {
        ctx.facts.httpCall(site.at, PRODUCER, {
          ...(site.method ? { method: site.method } : {}),
          url: site.url.value,
          ...(site.url.baseHint ? { baseHint: site.url.baseHint } : {}),
        });
      }
    }
  },
};

/**
 * Where a call's URL and method come from. `methodName` is a variable (often a parameter)
 * holding the method; `method` is a literal found in the code.
 */
interface Found {
  urlNode: Parser.SyntaxNode;
  method?: string;
  methodName?: string;
}

interface Site {
  at: Parser.SyntaxNode;
  url: UrlValue;
  method?: string;
}

/**
 * When the URL or method comes from a parameter of the enclosing function, each call of that
 * function in this file supplies its own values: `send(POST, /api/x)`. Otherwise the call
 * is reported where it is, and a method held in an unknown variable stays unknown.
 */
function resolveSites(
  call: Parser.SyntaxNode,
  found: Found,
  env: UrlEnv,
  root: Parser.SyntaxNode,
  language: 'kotlin' | 'java',
): Site[] {
  const fn = enclosingFunction(call);
  const params = fn ? parameterNames(fn) : [];
  const local = new Map(env);
  for (const p of params) local.delete(p);
  const evaluate = (scope: UrlEnv, at: Parser.SyntaxNode): Site | undefined => {
    const url = urlOf(found.urlNode, scope, language);
    if (!url) return undefined;
    const method =
      found.method ?? (found.methodName ? toVerb(scope.get(found.methodName)?.value) : 'GET');
    return { at, url, ...(method ? { method } : {}) };
  };

  const dependsOnParams =
    params.includes(found.methodName ?? '') || params.some((p) => usesName(found.urlNode, p));
  const name = fn && dependsOnParams ? functionNameOf(fn) : undefined;
  if (fn && name) {
    const callType = language === 'java' ? 'method_invocation' : 'call_expression';
    const callers = root
      .descendantsOfType(callType)
      .filter((c) => callName(c) === name && !callReceiver(c) && !isInside(c, fn));
    const sites = callers.flatMap((caller) => {
      const scope = new Map(local);
      const args = argumentsByParameter(caller, params, language);
      for (const [param, arg] of args) {
        const value = evaluateUrl(arg, env, language);
        if (value) scope.set(param, value);
      }
      return evaluate(scope, caller) ?? [];
    });
    if (sites.length > 0) return sites;
  }
  const own = evaluate(local, call);
  return own ? [own] : [];
}

function toVerb(value: string | undefined): string | undefined {
  const lower = value?.toLowerCase();
  return lower && VERBS.includes(lower) ? lower.toUpperCase() : undefined;
}

/** Parameter names of a Kotlin or Java function, in order. */
function parameterNames(fn: Parser.SyntaxNode): string[] {
  if (fn.type === 'function_declaration') {
    const list = fn.namedChildren.find((c) => c.type === 'function_value_parameters');
    return (list?.namedChildren ?? [])
      .filter((p) => p.type === 'parameter')
      .map((p) => p.namedChildren.find((c) => c.type === 'simple_identifier')?.text ?? '');
  }
  const list = fn.childForFieldName('parameters');
  return (list?.namedChildren ?? [])
    .filter((p) => p.type === 'formal_parameter')
    .map((p) => p.childForFieldName('name')?.text ?? '');
}

function functionNameOf(fn: Parser.SyntaxNode): string | undefined {
  if (fn.type === 'function_declaration')
    return fn.namedChildren.find((c) => c.type === 'simple_identifier')?.text;
  if (fn.type === 'method_declaration') return fn.childForFieldName('name')?.text;
  return undefined;
}

/** Arguments matched to parameter names, honouring Kotlin named arguments. */
function argumentsByParameter(
  call: Parser.SyntaxNode,
  params: string[],
  language: 'kotlin' | 'java',
): Map<string, Parser.SyntaxNode> {
  const out = new Map<string, Parser.SyntaxNode>();
  if (language === 'java') {
    callArguments(call).forEach((arg, i) => {
      const p = params[i];
      if (p) out.set(p, arg);
    });
    return out;
  }
  const suffix = call.namedChildren.find((c) => c.type === 'call_suffix');
  const list = suffix?.namedChildren.find((c) => c.type === 'value_arguments');
  let position = 0;
  for (const arg of list?.namedChildren ?? []) {
    const value = arg.lastNamedChild;
    if (!value) continue;
    const named = arg.children.some((c) => c.type === '=') ? arg.firstNamedChild?.text : undefined;
    const p = named ?? params[position++];
    if (p) out.set(p, value);
  }
  return out;
}

function usesName(node: Parser.SyntaxNode, name: string): boolean {
  if ((node.type === 'simple_identifier' || node.type === 'identifier') && node.text === name)
    return true;
  return [
    ...node.descendantsOfType('simple_identifier'),
    ...node.descendantsOfType('identifier'),
  ].some((n) => n.text === name);
}

function isInside(node: Parser.SyntaxNode, ancestor: Parser.SyntaxNode): boolean {
  for (let p = node.parent; p; p = p.parent) if (p.id === ancestor.id) return true;
  return false;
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
  if (!arg || !looksLikeUrl(arg, env, language)) return undefined;
  return { urlNode: arg, ...requestMethodNear(call) };
}

/** The method set on the connection in the same function: `requestMethod = "X"` or `setRequestMethod("X")`. */
function requestMethodNear(call: Parser.SyntaxNode): { method?: string; methodName?: string } {
  const scope = enclosingFunction(call) ?? call;
  const match =
    /(?:requestMethod\s*=\s*|setRequestMethod\(\s*)(?:"([A-Za-z]+)"|([A-Za-z_][\w.]*))/.exec(
      scope.text,
    );
  if (match?.[1]) return { method: match[1].toUpperCase() };
  // A variable or constant: `requestMethod = method`, `setRequestMethod(Methods.POST)`.
  if (match?.[2]) return { methodName: match[2].split('.').at(-1) as string };
  return {};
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
  if (!arg || !looksLikeUrl(arg, env, language)) return undefined;
  // The method is set further along the same builder chain; none means GET.
  for (let link = chainParent(call); link; link = chainParent(link)) {
    const next = callName(link);
    if (next && VERBS.includes(next)) return { urlNode: arg, method: next.toUpperCase() };
    if (next === 'method') {
      const verb = callArguments(link)[0];
      const value = verb && evaluateUrl(verb, env, language);
      if (value) return { urlNode: arg, ...methodFrom(value.value) };
      return { urlNode: arg, ...(verb ? { methodName: lastName(verb) } : {}) };
    }
  }
  return { urlNode: arg };
}

function methodFrom(value: string): { method?: string } {
  const verb = toVerb(value);
  return verb ? { method: verb } : {};
}

/** `method`, `Methods.POST` -> the name to look up. */
function lastName(node: Parser.SyntaxNode): string {
  return node.text.split('.').at(-1)?.trim() ?? node.text;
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
  if (!arg || !looksLikeUrl(arg, env, language)) return undefined;
  if (name !== 'request') return { urlNode: arg, method: name.toUpperCase() };
  const scope = call.parent?.type === 'call_expression' ? call.parent : call;
  // HttpMethod.parse(m) or HttpMethod(m): the method is in a variable.
  const variable = /HttpMethod(?:\.parse)?\(\s*(\w+)\s*\)/.exec(scope.text)?.[1];
  if (variable) return { urlNode: arg, methodName: variable };
  const verb = /HttpMethod\.(\w+)/.exec(scope.text)?.[1];
  return { urlNode: arg, method: (verb ?? 'GET').toUpperCase() };
}

/**
 * Whether an argument can be a URL here: it evaluates to one, or it is built from a parameter
 * of the enclosing function and may get its value at the function's call sites.
 */
function looksLikeUrl(node: Parser.SyntaxNode, env: UrlEnv, language: 'kotlin' | 'java'): boolean {
  if (urlOf(node, env, language)) return true;
  const fn = enclosingFunction(node);
  return fn !== undefined && parameterNames(fn).some((p) => p && usesName(node, p));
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
