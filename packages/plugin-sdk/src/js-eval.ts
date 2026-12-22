import type Parser from 'web-tree-sitter';

/** Placeholder for any part of a string that is only known at runtime. */
export const DYNAMIC = '{}';

export interface StaticString {
  value: string;
  /**
   * When the string starts with a runtime base, e.g. `${API_URL}/orders` or
   * import.meta.env.VITE_API_URL + '/orders', the name of that base.
   */
  baseHint?: string;
}

/**
 * Collects `const NAME = <expr>` declarations at any level of a file so that
 * string expressions referring to them can be folded.
 */
export function collectConstants(root: Parser.SyntaxNode): Map<string, Parser.SyntaxNode> {
  const constants = new Map<string, Parser.SyntaxNode>();
  for (const decl of root.descendantsOfType('variable_declarator')) {
    const name = decl.childForFieldName('name');
    const value = decl.childForFieldName('value');
    if (name?.type === 'identifier' && value && decl.parent?.text.startsWith('const')) {
      constants.set(name.text, value);
    }
  }
  return constants;
}

/**
 * Best-effort static evaluation of a string expression. Unknown parts become `{}`.
 * Returns undefined when the expression is not string-like at all.
 */
export function evaluateString(
  node: Parser.SyntaxNode,
  constants: Map<string, Parser.SyntaxNode>,
  depth = 0,
): StaticString | undefined {
  if (depth > 8) return { value: DYNAMIC };
  switch (node.type) {
    case 'string':
      return { value: node.text.slice(1, -1) };
    case 'template_string': {
      let value = '';
      let baseHint: string | undefined;
      for (const child of node.namedChildren) {
        if (child.type === 'string_fragment') {
          value += child.text;
        } else if (child.type === 'template_substitution') {
          const inner = child.namedChildren[0];
          const resolved = inner ? evaluateString(inner, constants, depth + 1) : undefined;
          if (value === '' && !baseHint && resolved?.baseHint !== undefined) {
            baseHint = resolved.baseHint;
            value += resolved.value;
          } else if (
            value === '' &&
            !baseHint &&
            inner &&
            isBaseLike(inner) &&
            !resolved?.value.startsWith('/')
          ) {
            baseHint = baseName(inner);
          } else {
            value += resolved && !resolved.baseHint ? resolved.value : DYNAMIC;
          }
        } else if (child.type === 'escape_sequence') {
          value += child.text;
        }
      }
      return baseHint === undefined ? { value } : { value, baseHint };
    }
    case 'binary_expression': {
      if (node.childForFieldName('operator')?.text !== '+') return undefined;
      const left = node.childForFieldName('left');
      const right = node.childForFieldName('right');
      if (!left || !right) return undefined;
      const l = evaluateString(left, constants, depth + 1);
      const r = evaluateString(right, constants, depth + 1) ?? { value: DYNAMIC };
      if (!l) {
        return isBaseLike(left) ? { value: r.value, baseHint: baseName(left) } : undefined;
      }
      return l.baseHint === undefined
        ? { value: l.value + r.value }
        : { value: l.value + r.value, baseHint: l.baseHint };
    }
    case 'identifier': {
      const value = constants.get(node.text);
      if (!value) return isBaseLike(node) ? undefined : { value: DYNAMIC };
      const resolved = evaluateString(value, constants, depth + 1);
      if (resolved) return resolved;
      return isEnvAccess(value) ? { value: '', baseHint: baseName(value) } : { value: DYNAMIC };
    }
    case 'member_expression':
      if (isEnvAccess(node)) return { value: '', baseHint: baseName(node) };
      return { value: DYNAMIC };
    case 'parenthesized_expression': {
      const inner = node.namedChildren[0];
      return inner ? evaluateString(inner, constants, depth + 1) : undefined;
    }
    case 'ternary_expression': {
      // `${fresh ? '?fresh=true' : ''}` only changes the query string, not the path.
      const branches = ['consequence', 'alternative'].map((f) => {
        const branch = node.childForFieldName(f);
        return branch ? evaluateString(branch, constants, depth + 1) : undefined;
      });
      const queryOnly = branches.every(
        (b) => b !== undefined && b.baseHint === undefined && /^([?#]|$)/.test(b.value),
      );
      return { value: queryOnly ? '' : DYNAMIC };
    }
    case 'call_expression':
    case 'subscript_expression':
    case 'number':
      return { value: DYNAMIC };
    default:
      return undefined;
  }
}

/** process.env.X or import.meta.env.X */
export function isEnvAccess(node: Parser.SyntaxNode): boolean {
  return /^(process\.env|import\.meta\.env)\.\w+$/.test(node.text);
}

/** Identifiers named like a base URL, e.g. API_URL, baseUrl, apiBase. */
function isBaseLike(node: Parser.SyntaxNode): boolean {
  return isEnvAccess(node) || /(url|base|host|origin|endpoint)/i.test(node.text);
}

function baseName(node: Parser.SyntaxNode): string {
  return node.text.split('.').pop() ?? node.text;
}

/** Local name -> module specifier, for `import X from 'm'` and `import { X as Y } from 'm'`. */
export function collectImports(root: Parser.SyntaxNode): Map<string, string> {
  const imports = new Map<string, string>();
  for (const stmt of root.descendantsOfType('import_statement')) {
    const source = stmt.childForFieldName('source')?.text.slice(1, -1);
    if (!source) continue;
    for (const id of stmt.descendantsOfType('identifier')) {
      if (
        id.parent?.type === 'import_specifier' &&
        id.parent.childForFieldName('alias') &&
        id.parent.childForFieldName('name')?.id === id.id
      ) {
        continue;
      }
      imports.set(id.text, source);
    }
  }
  // CommonJS: const x = require('m') and const { a, b: c } = require('m')
  for (const decl of root.descendantsOfType('variable_declarator')) {
    const value = decl.childForFieldName('value');
    const name = decl.childForFieldName('name');
    if (
      value?.type !== 'call_expression' ||
      value.childForFieldName('function')?.text !== 'require'
    )
      continue;
    const arg = value.childForFieldName('arguments')?.namedChildren[0];
    if (arg?.type !== 'string' || !name) continue;
    const source = arg.text.slice(1, -1);
    if (name.type === 'identifier') imports.set(name.text, source);
    for (const id of name.descendantsOfType([
      'shorthand_property_identifier_pattern',
      'identifier',
    ])) {
      if (id.parent?.type === 'pair_pattern' && id.parent.childForFieldName('key')?.id === id.id)
        continue;
      imports.set(id.text, source);
    }
  }
  return imports;
}

/**
 * The function being called. tree-sitter parses `await api.post<T>(url)` with the await around
 * the callee (`(await api.post)<T>(url)`), so unwrap it.
 */
export function calleeOf(call: Parser.SyntaxNode): Parser.SyntaxNode | null {
  const fn = call.childForFieldName('function');
  if (fn?.type === 'await_expression' && call.childForFieldName('type_arguments')) {
    return fn.namedChildren[0] ?? null;
  }
  return fn;
}
