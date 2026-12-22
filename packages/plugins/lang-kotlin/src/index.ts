import { type ExtractorPlugin, ktAnnotation, ktAnnotations } from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'lang-kotlin@1';

/**
 * Declares Kotlin classes, interfaces and functions; `@Composable` functions become components.
 * Calls are resolved within the file first, then to the only function of that name in the
 * project, because Kotlin does not import names from its own package.
 */
export const kotlinPlugin: ExtractorPlugin = {
  name: 'lang-kotlin',
  version: '1',
  phase: 'declare',
  languages: ['kotlin'],
  appliesTo: () => true,
  extract(ctx) {
    const root = ctx.file.tree.rootNode;

    for (const cls of [
      ...root.descendantsOfType('class_declaration'),
      ...root.descendantsOfType('object_declaration'),
    ]) {
      const name = cls.namedChildren.find((c) => c.type === 'type_identifier')?.text;
      if (name) ctx.facts.declare({ kind: 'class', name, qualifiedName: name, syntax: cls });
    }

    for (const fn of root.descendantsOfType('function_declaration')) {
      const name = fn.namedChildren.find((c) => c.type === 'simple_identifier')?.text;
      if (!name) continue;
      const composable = ktAnnotations(fn).some((a) => ktAnnotation(a)?.name === 'Composable');
      const owner = enclosingType(fn);
      ctx.facts.declare({
        kind: composable ? 'component' : 'function',
        name,
        qualifiedName: owner ? `${owner}.${name}` : name,
        syntax: fn,
        props: { exported: !isPrivate(fn) },
      });
    }

    const types = declaredTypes(root);
    for (const call of root.descendantsOfType('call_expression')) {
      const name = calleeName(call);
      if (!name) continue;
      const receiver = receiverName(call);
      const receiverType = receiver ? types.get(receiver) : undefined;
      ctx.facts.symbolRef(call, PRODUCER, {
        kind: 'calls',
        name,
        scope: 'project',
        ...(receiverType ? { receiverType } : {}),
      });
    }
  },
};

/** `f(...)` -> f, `a.b.f(...)` -> f. */
function calleeName(call: Parser.SyntaxNode): string | undefined {
  const callee = call.firstNamedChild;
  if (callee?.type === 'simple_identifier') return callee.text;
  if (callee?.type === 'navigation_expression') {
    const suffix = callee.lastNamedChild;
    return suffix?.type === 'navigation_suffix' ? suffix.lastNamedChild?.text : undefined;
  }
  return undefined;
}

/** `x.f()` -> x; undefined for `f()` or longer chains. */
function receiverName(call: Parser.SyntaxNode): string | undefined {
  const callee = call.firstNamedChild;
  if (callee?.type !== 'navigation_expression') return undefined;
  const head = callee.firstNamedChild;
  return head?.type === 'simple_identifier' ? head.text : undefined;
}

/**
 * Names declared with an explicit type in this file (constructor properties, parameters,
 * `val x: T`), mapped to the type's simple name. Shadowing is ignored; good enough as a hint.
 */
function declaredTypes(root: Parser.SyntaxNode): Map<string, string> {
  const types = new Map<string, string>();
  for (const decl of [
    ...root.descendantsOfType('class_parameter'),
    ...root.descendantsOfType('parameter'),
    ...root.descendantsOfType('variable_declaration'),
  ]) {
    const name = decl.namedChildren.find((c) => c.type === 'simple_identifier')?.text;
    const type = decl.namedChildren.find((c) => c.type === 'user_type');
    const simple = type?.descendantsOfType('type_identifier').at(-1)?.text;
    if (name && simple) types.set(name, simple);
  }
  return types;
}

function enclosingType(node: Parser.SyntaxNode): string | undefined {
  for (let p = node.parent; p; p = p.parent) {
    if (p.type === 'function_declaration') return undefined;
    if (p.type === 'class_declaration' || p.type === 'object_declaration')
      return p.namedChildren.find((c) => c.type === 'type_identifier')?.text;
  }
  return undefined;
}

function isPrivate(fn: Parser.SyntaxNode): boolean {
  const modifiers = fn.namedChildren.find((c) => c.type === 'modifiers');
  return (
    modifiers?.descendantsOfType('visibility_modifier').some((m) => m.text === 'private') ?? false
  );
}
