import type { ExtractorPlugin } from '@linkmap/plugin-sdk';
import { collectPyImports } from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'lang-python@1';

/**
 * Declares Python functions, classes and methods, and records calls to names
 * declared in the same file. Cross-module Python calls are not resolved yet.
 */
export const pythonPlugin: ExtractorPlugin = {
  name: 'lang-python',
  version: '1',
  phase: 'declare',
  languages: ['python'],
  appliesTo: () => true,
  extract(ctx) {
    const root = ctx.file.tree.rootNode;
    const imports = collectPyImports(root);

    for (const fn of root.descendantsOfType('function_definition')) {
      const name = fn.childForFieldName('name')?.text;
      if (!name) continue;
      const owner = enclosingClass(fn);
      ctx.facts.declare({
        kind: 'function',
        name,
        qualifiedName: owner ? `${owner}.${name}` : name,
        syntax: fn,
        props: { exported: !name.startsWith('_') },
      });
    }
    for (const cls of root.descendantsOfType('class_definition')) {
      const name = cls.childForFieldName('name')?.text;
      if (name) ctx.facts.declare({ kind: 'class', name, qualifiedName: name, syntax: cls });
    }

    for (const call of root.descendantsOfType('call')) {
      const callee = call.childForFieldName('function');
      // Imported names live in other modules, which the linker cannot resolve for Python yet.
      if (callee?.type !== 'identifier' || imports.has(callee.text)) continue;
      ctx.facts.symbolRef(call, PRODUCER, { kind: 'calls', name: callee.text });
    }
  },
};

function enclosingClass(node: Parser.SyntaxNode): string | undefined {
  for (let p = node.parent; p; p = p.parent) {
    if (p.type === 'function_definition') return undefined;
    if (p.type === 'class_definition') return p.childForFieldName('name')?.text;
  }
  return undefined;
}
