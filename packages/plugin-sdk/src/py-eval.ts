import type Parser from 'web-tree-sitter';
import { DYNAMIC } from './js-eval.js';

/** Module-level `NAME = <expr>` assignments, for folding string constants. */
export function collectPyConstants(root: Parser.SyntaxNode): Map<string, Parser.SyntaxNode> {
  const constants = new Map<string, Parser.SyntaxNode>();
  for (const stmt of root.namedChildren) {
    const assign = stmt.type === 'expression_statement' ? stmt.namedChildren[0] : undefined;
    if (assign?.type !== 'assignment') continue;
    const left = assign.childForFieldName('left');
    const right = assign.childForFieldName('right');
    if (left?.type === 'identifier' && right) constants.set(left.text, right);
  }
  return constants;
}

/**
 * Static value of a Python string expression: literals, implicit and `+` concatenation,
 * constants. f-string interpolations become `{}`. Undefined when not string-like.
 */
export function evaluatePyString(
  node: Parser.SyntaxNode,
  constants: Map<string, Parser.SyntaxNode>,
  depth = 0,
): string | undefined {
  if (depth > 8) return DYNAMIC;
  switch (node.type) {
    case 'string': {
      let value = '';
      for (const child of node.namedChildren) {
        if (child.type === 'string_content') value += child.text;
        else if (child.type === 'interpolation') value += DYNAMIC;
      }
      return value;
    }
    case 'concatenated_string':
      return node.namedChildren
        .map((c) => evaluatePyString(c, constants, depth + 1) ?? DYNAMIC)
        .join('');
    case 'binary_operator': {
      if (node.childForFieldName('operator')?.text !== '+') return undefined;
      const left = node.childForFieldName('left');
      const right = node.childForFieldName('right');
      if (!left || !right) return undefined;
      const l = evaluatePyString(left, constants, depth + 1);
      if (l === undefined) return undefined;
      return l + (evaluatePyString(right, constants, depth + 1) ?? DYNAMIC);
    }
    case 'identifier': {
      const value = constants.get(node.text);
      return value ? (evaluatePyString(value, constants, depth + 1) ?? DYNAMIC) : DYNAMIC;
    }
    case 'parenthesized_expression': {
      const inner = node.namedChildren[0];
      return inner ? evaluatePyString(inner, constants, depth + 1) : undefined;
    }
    default:
      return undefined;
  }
}

export interface PyImport {
  /** Dotted module, '' for `from . import x`. */
  module: string;
  /** Leading dots of a relative import; 0 for absolute. */
  level: number;
  /** Imported name for `from m import name`; absent for `import m`. */
  name?: string;
}

/** Local name -> where it was imported from. */
export function collectPyImports(root: Parser.SyntaxNode): Map<string, PyImport> {
  const imports = new Map<string, PyImport>();
  for (const stmt of root.descendantsOfType('import_from_statement')) {
    const moduleNode = stmt.childForFieldName('module_name');
    if (!moduleNode) continue;
    let module = moduleNode.text;
    let level = 0;
    if (moduleNode.type === 'relative_import') {
      const prefix = moduleNode.namedChildren.find((c) => c.type === 'import_prefix')?.text ?? '';
      level = prefix.length;
      module = moduleNode.namedChildren.find((c) => c.type === 'dotted_name')?.text ?? '';
    }
    for (const nameNode of stmt.childrenForFieldName('name')) {
      const [name, local] =
        nameNode.type === 'aliased_import'
          ? [nameNode.childForFieldName('name')?.text, nameNode.childForFieldName('alias')?.text]
          : [nameNode.text, nameNode.text];
      if (name && local) imports.set(local, { module, level, name });
    }
  }
  for (const stmt of root.descendantsOfType('import_statement')) {
    for (const nameNode of stmt.childrenForFieldName('name')) {
      if (nameNode.type === 'aliased_import') {
        const module = nameNode.childForFieldName('name')?.text;
        const alias = nameNode.childForFieldName('alias')?.text;
        if (module && alias) imports.set(alias, { module, level: 0 });
      } else {
        imports.set(nameNode.text, { module: nameNode.text, level: 0 });
      }
    }
  }
  return imports;
}
