import type Parser from 'web-tree-sitter';
import { redactSecrets } from './redact.js';

/** Long docs are cut here; the code is one click away. */
const MAX_DOC = 1200;

/** Wrappers whose leading comment documents the declaration inside them. */
const WRAPPERS = new Set([
  'export_statement',
  'decorated_definition',
  'lexical_declaration',
  'variable_declaration',
  'variable_declarator',
  'expression_statement',
  'public_field_definition',
  'field_definition',
  'property_declaration',
]);

/** Tool directives, not documentation. */
const DIRECTIVE =
  /^\s*(eslint|biome-ignore|@ts-|prettier-ignore|noinspection|#?region|#?endregion|istanbul|c8|type:|noqa|pylint|TODO\b|FIXME\b)/i;

const isComment = (node: Parser.SyntaxNode | null): boolean => !!node && /comment/.test(node.type);

/**
 * The comment lines right above a node, joined; consecutive line comments count as one.
 * Tree-sitter sometimes attaches a comment to the end of the node before (in Kotlin, the
 * package header), so the last thing inside the previous sibling counts too.
 */
function leadingComment(node: Parser.SyntaxNode): string | undefined {
  let prev = node.previousNamedSibling;
  while (prev && !isComment(prev) && prev.lastNamedChild) prev = prev.lastNamedChild;
  const parts: string[] = [];
  let next = node;
  while (prev && isComment(prev) && prev.endPosition.row >= next.startPosition.row - 1) {
    parts.unshift(prev.text);
    next = prev;
    prev = prev.previousNamedSibling;
  }
  return parts.length ? parts.join('\n') : undefined;
}

/** A Python docstring: the string that opens a function's or class's body. */
function pythonDocstring(node: Parser.SyntaxNode): string | undefined {
  const def = node.type === 'decorated_definition' ? node.childForFieldName('definition') : node;
  if (!def || !/^(function|class)_definition$/.test(def.type)) return undefined;
  const first = def.childForFieldName('body')?.namedChild(0);
  const value = first?.type === 'expression_statement' ? first.namedChild(0) : null;
  return value?.type === 'string' ? value.text : undefined;
}

/** Comment and string syntax removed, lines trimmed, blank runs collapsed. */
export function cleanDoc(raw: string): string {
  const text = raw
    .replace(/^[rRuUbBfF]*("""|''')/, '')
    .replace(/("""|''')$/, '')
    .replace(/^\/\*+!?/, '')
    .replace(/\*+\/$/, '')
    .split('\n')
    .map((line) => line.replace(/^\s*(\*(?!\/)|\/\/\/?!?|#+)\s?/, '').trimEnd())
    .filter((line) => !DIRECTIVE.test(line));
  return finish(dedent(text).join('\n'));
}

/** Removes the indentation all lines after the first share, as in Python docstrings. */
function dedent(lines: string[]): string[] {
  const indents = lines
    .slice(1)
    .filter((l) => l.trim())
    .map((l) => /^\s*/.exec(l)?.[0].length ?? 0);
  const common = indents.length ? Math.min(...indents) : 0;
  return lines.map((l, i) => (i === 0 ? l.trim() : l.slice(common)));
}

function finish(joined: string): string {
  const text = joined.replace(/\n{3,}/g, '\n\n').trim();
  return text.length > MAX_DOC ? `${text.slice(0, MAX_DOC - 1).trimEnd()}…` : text;
}

/**
 * The documentation written for a declaration: a Python docstring, or the comment directly
 * above it (JSDoc, KDoc, Javadoc, or plain line comments), looking through wrappers such as
 * `export` and decorators. Secrets are redacted. Undefined when there is none.
 */
export function docComment(syntax: Parser.SyntaxNode): string | undefined {
  const raw = pythonDocstring(syntax) ?? findLeading(syntax);
  if (!raw) return undefined;
  const doc = redactSecrets(cleanDoc(raw));
  return doc || undefined;
}

function findLeading(syntax: Parser.SyntaxNode): string | undefined {
  let node: Parser.SyntaxNode | null = syntax;
  for (let depth = 0; node && depth < 4; depth++) {
    const found = leadingComment(node);
    if (found) return found;
    const parent: Parser.SyntaxNode | null = node.parent;
    if (!parent || !WRAPPERS.has(parent.type)) return undefined;
    node = parent;
  }
  return undefined;
}
