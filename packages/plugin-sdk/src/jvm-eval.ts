import type Parser from 'web-tree-sitter';

/**
 * A URL worked out from Kotlin or Java source. `{}` marks a dynamic part; `baseHint` names an
 * unknown base the path is appended to, e.g. `baseUrl` or `BuildConfig.API_BASE_URL`.
 */
export interface UrlValue {
  value: string;
  baseHint?: string;
}

export type UrlEnv = ReadonlyMap<string, UrlValue>;

type Language = 'kotlin' | 'java';

/** String-like values a file declares: constants, properties, fields and locals. */
export function collectUrlValues(
  root: Parser.SyntaxNode,
  language: Language,
): Map<string, UrlValue> {
  const env = new Map<string, UrlValue>();
  const declarations =
    language === 'kotlin'
      ? root.descendantsOfType('property_declaration').flatMap((p) => {
          const name = p.descendantsOfType('variable_declaration')[0]?.firstNamedChild?.text;
          const value = p.lastNamedChild;
          return name && value && value.type !== 'variable_declaration' ? [{ name, value }] : [];
        })
      : root.descendantsOfType('variable_declarator').flatMap((d) => {
          const name = d.childForFieldName('name')?.text;
          const value = d.childForFieldName('value');
          return name && value ? [{ name, value }] : [];
        });
  // Two passes, so a value may use a constant declared further down (companion objects).
  for (let pass = 0; pass < 2; pass++) {
    for (const { name, value } of declarations) {
      const result = evaluateUrl(value, env, language);
      if (result) env.set(name, result);
    }
  }
  return env;
}

/** The URL an expression evaluates to, or undefined when nothing about it is known. */
export function evaluateUrl(
  node: Parser.SyntaxNode,
  env: UrlEnv,
  language: Language,
  depth = 0,
): UrlValue | undefined {
  if (depth > 10) return undefined;
  const next = (n: Parser.SyntaxNode) => evaluateUrl(n, env, language, depth + 1);
  switch (node.type) {
    case 'string_literal':
      return language === 'kotlin' ? kotlinTemplate(node, env) : { value: javaString(node) };
    case 'simple_identifier':
    case 'identifier':
      return env.get(node.text);
    case 'navigation_expression':
    case 'field_access': {
      // Obj.CONSTANT or Companion.PATH: the last segment names the value.
      const last =
        node.type === 'field_access'
          ? node.childForFieldName('field')
          : node.lastNamedChild?.lastNamedChild;
      return last ? env.get(last.text) : undefined;
    }
    case 'parenthesized_expression':
    case 'value_argument':
      return node.lastNamedChild ? next(node.lastNamedChild) : undefined;
    case 'additive_expression':
    case 'binary_expression': {
      const left =
        node.type === 'binary_expression' ? node.childForFieldName('left') : node.firstNamedChild;
      const right =
        node.type === 'binary_expression' ? node.childForFieldName('right') : node.lastNamedChild;
      if (!left || !right || left.id === right.id) return undefined;
      const l = next(left);
      const r = next(right);
      if (!l)
        return r && isBaseLike(left) ? { value: r.value, baseHint: baseName(left) } : undefined;
      return {
        value: l.value + (r ? r.value : '{}'),
        ...(l.baseHint ? { baseHint: l.baseHint } : {}),
      };
    }
    case 'call_expression':
    case 'method_invocation': {
      // base.trimEnd('/'), path.removeSuffix("/"), url.toString(): same value.
      const name = callName(node);
      const receiver = callReceiver(node);
      if (
        receiver &&
        name &&
        /^(trimEnd|trimStart|trim|removeSuffix|removePrefix|toString)$/.test(name)
      )
        return next(receiver);
      return undefined;
    }
    default:
      return undefined;
  }
}

function kotlinTemplate(node: Parser.SyntaxNode, env: UrlEnv): UrlValue {
  let value = '';
  let baseHint: string | undefined;
  for (const part of node.namedChildren) {
    if (part.type === 'string_content') value += part.text;
    else if (part.type === 'character_escape_seq') value += part.text.slice(1);
    else if (part.type === 'interpolated_identifier' || part.type === 'interpolated_expression') {
      const inner = part.type === 'interpolated_identifier' ? part : part.firstNamedChild;
      const name = part.text.replace(/^\$\{?|\}$/g, '');
      const known =
        inner?.type === 'interpolated_identifier'
          ? env.get(name)
          : inner && evaluateUrl(inner, env, 'kotlin', 1);
      if (known && !known.baseHint) value += known.value;
      else if (value === '' && baseHint === undefined) baseHint = known?.baseHint ?? name;
      else value += '{}';
    }
  }
  return baseHint === undefined ? { value } : { value, baseHint };
}

function javaString(node: Parser.SyntaxNode): string {
  return node.namedChildren
    .map((c) =>
      c.type === 'string_fragment' ? c.text : c.type === 'escape_sequence' ? c.text.slice(1) : '',
    )
    .join('');
}

function isBaseLike(node: Parser.SyntaxNode): boolean {
  return /^(simple_identifier|identifier|navigation_expression|field_access|call_expression|method_invocation)$/.test(
    node.type,
  );
}

function baseName(node: Parser.SyntaxNode): string {
  const text = node.text.replace(/\s+/g, '');
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

/** Method name of `x.f(...)` / `f(...)` in either language. */
export function callName(call: Parser.SyntaxNode): string | undefined {
  if (call.type === 'method_invocation') return call.childForFieldName('name')?.text;
  const callee = call.firstNamedChild;
  if (callee?.type === 'simple_identifier') return callee.text;
  if (callee?.type === 'navigation_expression') {
    const suffix = callee.lastNamedChild;
    return suffix?.type === 'navigation_suffix' ? suffix.lastNamedChild?.text : undefined;
  }
  return undefined;
}

/** The `x` in `x.f(...)`, or undefined for a plain call. */
export function callReceiver(call: Parser.SyntaxNode): Parser.SyntaxNode | undefined {
  if (call.type === 'method_invocation') return call.childForFieldName('object') ?? undefined;
  const callee = call.firstNamedChild;
  return callee?.type === 'navigation_expression'
    ? (callee.firstNamedChild ?? undefined)
    : undefined;
}

/** Argument expressions of a call in either language. */
export function callArguments(call: Parser.SyntaxNode): Parser.SyntaxNode[] {
  if (call.type === 'method_invocation')
    return call.childForFieldName('arguments')?.namedChildren ?? [];
  const suffix = call.namedChildren.find((c) => c.type === 'call_suffix');
  const args = suffix?.namedChildren.find((c) => c.type === 'value_arguments');
  return (args?.namedChildren ?? []).flatMap((a) => (a.lastNamedChild ? [a.lastNamedChild] : []));
}
