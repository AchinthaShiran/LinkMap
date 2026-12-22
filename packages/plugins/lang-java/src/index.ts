import type { ExtractorPlugin } from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'lang-java@1';
const TYPES = [
  'class_declaration',
  'interface_declaration',
  'enum_declaration',
  'record_declaration',
];

/**
 * Declares Java classes, interfaces and methods (`Class.method`) and records method calls.
 * Calls resolve within the file first, then to the only method of that name in the project,
 * using the receiver's declared type to choose between same-named methods.
 */
export const javaPlugin: ExtractorPlugin = {
  name: 'lang-java',
  version: '1',
  phase: 'declare',
  languages: ['java'],
  appliesTo: () => true,
  extract(ctx) {
    const root = ctx.file.tree.rootNode;

    for (const type of root.descendantsOfType(TYPES)) {
      const name = type.childForFieldName('name')?.text;
      if (name) ctx.facts.declare({ kind: 'class', name, qualifiedName: name, syntax: type });
    }

    for (const method of root.descendantsOfType('method_declaration')) {
      const name = method.childForFieldName('name')?.text;
      if (!name) continue;
      const owner = enclosingType(method);
      ctx.facts.declare({
        kind: 'function',
        name,
        qualifiedName: owner ? `${owner}.${name}` : name,
        syntax: method,
        props: { exported: !/\bprivate\b/.test(modifiersOf(method)) },
      });
    }

    const types = declaredTypes(root);
    for (const call of root.descendantsOfType('method_invocation')) {
      const name = call.childForFieldName('name')?.text;
      if (!name) continue;
      const receiver = call.childForFieldName('object');
      const receiverName =
        receiver?.type === 'identifier'
          ? receiver.text
          : receiver?.type === 'field_access' && receiver.firstNamedChild?.type === 'this'
            ? receiver.childForFieldName('field')?.text
            : undefined;
      const receiverType = receiverName ? types.get(receiverName) : undefined;
      ctx.facts.symbolRef(call, PRODUCER, {
        kind: 'calls',
        name,
        scope: 'project',
        ...(receiverType ? { receiverType } : {}),
      });
    }
  },
};

/** Fields, parameters and locals with their declared type's simple name. */
function declaredTypes(root: Parser.SyntaxNode): Map<string, string> {
  const types = new Map<string, string>();
  for (const decl of root.descendantsOfType([
    'field_declaration',
    'local_variable_declaration',
    'formal_parameter',
  ])) {
    const type = decl.childForFieldName('type');
    const simple = type?.text.replace(/<.*$/, '').split('.').pop();
    if (!simple) continue;
    const names =
      decl.type === 'formal_parameter'
        ? [decl.childForFieldName('name')?.text]
        : decl
            .descendantsOfType('variable_declarator')
            .map((d) => d.childForFieldName('name')?.text);
    for (const name of names) if (name) types.set(name, simple);
  }
  return types;
}

function enclosingType(node: Parser.SyntaxNode): string | undefined {
  for (let p = node.parent; p; p = p.parent) {
    if (TYPES.includes(p.type)) return p.childForFieldName('name')?.text;
  }
  return undefined;
}

function modifiersOf(node: Parser.SyntaxNode): string {
  return node.namedChildren.find((c) => c.type === 'modifiers')?.text ?? '';
}
