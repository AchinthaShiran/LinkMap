import { collectImports, type ExtractionContext, type ExtractorPlugin } from '@linkmap/plugin-sdk';
import type Parser from 'web-tree-sitter';

const PRODUCER = 'lang-typescript@2';

const FUNCTION_VALUES = new Set(['arrow_function', 'function_expression', 'function']);
const JSX_TYPES = ['jsx_element', 'jsx_self_closing_element', 'jsx_fragment'];

/**
 * Declares functions, classes, methods and React-style components, and records
 * call and render references for the linker to resolve within the project.
 */
export const typescriptPlugin: ExtractorPlugin = {
  name: 'lang-typescript',
  version: '2',
  phase: 'declare',
  languages: ['typescript', 'tsx', 'javascript'],
  appliesTo: () => true,
  extract(ctx) {
    const root = ctx.file.tree.rootNode;
    const imports = collectImports(root);
    ctx.facts.setFileProps({ imports: Object.fromEntries(imports) });

    for (const decl of root.descendantsOfType([
      'function_declaration',
      'generator_function_declaration',
    ])) {
      const name = decl.childForFieldName('name')?.text;
      if (name) declareFunction(ctx, name, name, decl, decl);
    }

    for (const declarator of root.descendantsOfType('variable_declarator')) {
      const name = declarator.childForFieldName('name');
      const value = declarator.childForFieldName('value');
      if (name?.type !== 'identifier' || !value) continue;
      const fn = unwrapFunction(value);
      if (fn) declareFunction(ctx, name.text, name.text, declarator, fn);
    }

    for (const cls of root.descendantsOfType(['class_declaration', 'class'])) {
      const className = cls.childForFieldName('name')?.text;
      if (!className) continue;
      ctx.facts.declare({ kind: 'class', name: className, qualifiedName: className, syntax: cls });
      for (const method of cls.descendantsOfType('method_definition')) {
        const methodName = method.childForFieldName('name')?.text;
        if (methodName) {
          declareFunction(ctx, methodName, `${className}.${methodName}`, method, method);
        }
      }
    }

    for (const call of root.descendantsOfType('call_expression')) {
      const callee = call.childForFieldName('function');
      if (callee?.type !== 'identifier') continue;
      const importedFrom = imports.get(callee.text);
      ctx.facts.symbolRef(call, PRODUCER, {
        kind: 'calls',
        name: callee.text,
        ...(importedFrom ? { importedFrom } : {}),
      });
    }

    // Handlers passed to JSX (onClick={pay}) run on events: treat them as calls.
    for (const attr of root.descendantsOfType('jsx_attribute')) {
      const value = attr.namedChildren.at(-1);
      const handler = value?.type === 'jsx_expression' ? value.namedChildren[0] : undefined;
      if (handler?.type !== 'identifier' || !/^on[A-Z]/.test(attr.namedChildren[0]?.text ?? ''))
        continue;
      const importedFrom = imports.get(handler.text);
      ctx.facts.symbolRef(handler, PRODUCER, {
        kind: 'calls',
        name: handler.text,
        ...(importedFrom ? { importedFrom } : {}),
      });
    }

    for (const el of root.descendantsOfType(['jsx_opening_element', 'jsx_self_closing_element'])) {
      const tag = el.childForFieldName('name')?.text;
      if (!tag || !/^[A-Z]/.test(tag) || tag.includes('.')) continue;
      const importedFrom = imports.get(tag);
      ctx.facts.symbolRef(el, PRODUCER, {
        kind: 'renders',
        name: tag,
        ...(importedFrom ? { importedFrom } : {}),
      });
    }
  },
};

function declareFunction(
  ctx: ExtractionContext,
  name: string,
  qualifiedName: string,
  range: Parser.SyntaxNode,
  body: Parser.SyntaxNode,
): void {
  const isComponent = /^[A-Z]/.test(name) && body.descendantsOfType(JSX_TYPES).length > 0;
  ctx.facts.declare({
    kind: isComponent ? 'component' : 'function',
    name,
    qualifiedName,
    syntax: range,
    props: { exported: isExported(range) },
  });
}

/** Handles `const X = () => ...` and wrappers like `memo(() => ...)` or `forwardRef(...)`. */
function unwrapFunction(value: Parser.SyntaxNode): Parser.SyntaxNode | undefined {
  if (FUNCTION_VALUES.has(value.type)) return value;
  if (value.type === 'call_expression') {
    const first = value.childForFieldName('arguments')?.namedChildren[0];
    if (first && FUNCTION_VALUES.has(first.type)) return first;
  }
  return undefined;
}

function isExported(node: Parser.SyntaxNode): boolean {
  let current: Parser.SyntaxNode | null = node;
  for (let i = 0; i < 3 && current; i++) {
    if (current.type === 'export_statement') return true;
    current = current.parent;
  }
  return false;
}
