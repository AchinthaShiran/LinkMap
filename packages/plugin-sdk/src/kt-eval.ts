import type Parser from 'web-tree-sitter';

/** Top-level and object `const val NAME = "..."` string constants in a Kotlin file. */
export function collectKtConstants(root: Parser.SyntaxNode): Map<string, string> {
  const constants = new Map<string, string>();
  for (const prop of root.descendantsOfType('property_declaration')) {
    const name = prop.descendantsOfType('variable_declaration')[0]?.firstNamedChild?.text;
    const value = prop.namedChildren.find((c) => c.type === 'string_literal');
    if (!name || !value) continue;
    const text = evaluateKtString(value, constants);
    if (text !== undefined) constants.set(name, text);
  }
  return constants;
}

/**
 * The value of a Kotlin string expression. Template parts (`$id`, `${x.y}`) become `{}`;
 * names resolve through `constants`. Undefined when the value cannot be known.
 */
export function evaluateKtString(
  node: Parser.SyntaxNode,
  constants: ReadonlyMap<string, string>,
): string | undefined {
  switch (node.type) {
    case 'string_literal': {
      let out = '';
      for (const part of node.namedChildren) {
        if (part.type === 'string_content') out += part.text;
        else if (part.type === 'interpolated_identifier')
          out += constants.get(part.text.replace(/^\$/, '')) ?? '{}';
        else if (part.type === 'interpolated_expression') out += '{}';
        else if (part.type === 'character_escape_seq') out += part.text.slice(1);
      }
      return out;
    }
    case 'simple_identifier':
      return constants.get(node.text);
    case 'navigation_expression': {
      // Object.CONSTANT: the last segment names the constant.
      const last = node.lastNamedChild?.lastNamedChild;
      return last ? constants.get(last.text) : undefined;
    }
    case 'additive_expression': {
      const [a, b] = [node.firstNamedChild, node.lastNamedChild];
      if (!a || !b) return undefined;
      const left = evaluateKtString(a, constants);
      const right = evaluateKtString(b, constants);
      return left !== undefined && right !== undefined ? left + right : undefined;
    }
    case 'parenthesized_expression':
      return node.firstNamedChild ? evaluateKtString(node.firstNamedChild, constants) : undefined;
    default:
      return undefined;
  }
}

/** Annotation name and its constructor arguments, e.g. `@GET("x")` -> { name: 'GET', args }. */
export function ktAnnotation(
  annotation: Parser.SyntaxNode,
): { name: string; args: Parser.SyntaxNode[] } | undefined {
  const invocation = annotation.namedChildren.find((c) => c.type === 'constructor_invocation');
  const type = (invocation ?? annotation).descendantsOfType('type_identifier');
  const name = type[type.length - 1]?.text;
  if (!name) return undefined;
  const args = invocation
    ? (invocation.namedChildren.find((c) => c.type === 'value_arguments')?.namedChildren ?? [])
    : [];
  return { name, args };
}

/** Annotations on a declaration (from its `modifiers` child). */
export function ktAnnotations(declaration: Parser.SyntaxNode): Parser.SyntaxNode[] {
  const modifiers = declaration.namedChildren.find((c) => c.type === 'modifiers');
  return modifiers?.namedChildren.filter((c) => c.type === 'annotation') ?? [];
}
