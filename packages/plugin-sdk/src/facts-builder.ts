import {
  type EdgeKind,
  type FileFacts,
  type GraphNode,
  type HttpCallReference,
  type LocalEdge,
  type NodeKind,
  type Reference,
  type SourceLocation,
  type SymbolReference,
  stableId,
} from '@linkmap/domain';
import type Parser from 'web-tree-sitter';
import { docComment } from './doc-comment.js';
import { redactSecrets } from './redact.js';

interface Declared {
  id: string;
  start: number;
  end: number;
}

const MAX_SNIPPET = 160;

/** Collects the facts for one file and hands out stable ids. */
export class FactsBuilder {
  readonly fileNodeId: string;
  private readonly nodes = new Map<string, GraphNode>();
  private readonly edges: LocalEdge[] = [];
  /** References with the syntax range used to find their enclosing node at build time. */
  private readonly references: {
    ref: Reference;
    range?: { startIndex: number; endIndex: number };
  }[] = [];
  private readonly declared: Declared[] = [];

  constructor(
    private readonly projectId: string,
    private readonly path: string,
    private readonly contentHash: string,
    /** Whether to keep each declaration's doc comment in its props, as `doc`. */
    private readonly docs = true,
  ) {
    this.fileNodeId = stableId(projectId, 'file', path);
    this.nodes.set(this.fileNodeId, {
      id: this.fileNodeId,
      projectId,
      kind: 'file',
      name: path.split('/').pop() ?? path,
      qualifiedName: path,
      location: { projectId, path, startLine: 1, endLine: 1 },
      props: {},
    });
  }

  location(node: Parser.SyntaxNode): SourceLocation {
    return {
      projectId: this.projectId,
      path: this.path,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
    };
  }

  /**
   * Declares a node for a syntax range. The file "contains" it, and later
   * references inside the range are attributed to it.
   */
  declare(input: {
    kind: NodeKind;
    name: string;
    qualifiedName: string;
    syntax: Parser.SyntaxNode;
    props?: Record<string, unknown>;
  }): string {
    const id = stableId(this.projectId, input.kind, this.path, input.qualifiedName);
    if (!this.nodes.has(id)) {
      this.nodes.set(id, {
        id,
        projectId: this.projectId,
        kind: input.kind,
        name: input.name,
        qualifiedName: `${this.path}#${input.qualifiedName}`,
        location: this.location(input.syntax),
        props: { ...input.props },
      });
      if (this.docs) {
        const doc = docComment(input.syntax);
        if (doc) this.setNodeProps(id, { doc });
      }
      this.edges.push({ src: this.fileNodeId, dst: id, kind: 'contains' });
      this.declared.push({ id, start: input.syntax.startIndex, end: input.syntax.endIndex });
    }
    return id;
  }

  /** Smallest declared node that contains the syntax node, or the file. */
  enclosing(node: { startIndex: number; endIndex: number }): string {
    let best: Declared | undefined;
    for (const d of this.declared) {
      if (d.start <= node.startIndex && node.endIndex <= d.end) {
        if (!best || d.end - d.start < best.end - best.start) best = d;
      }
    }
    return best?.id ?? this.fileNodeId;
  }

  edge(src: string, dst: string, kind: EdgeKind): void {
    this.edges.push({ src, dst, kind });
  }

  /** Adds props to a node this file declared, e.g. marking a function as an HTTP wrapper. */
  setNodeProps(id: string, props: Record<string, unknown>): void {
    const node = this.nodes.get(id);
    if (node) Object.assign(node.props, props);
  }

  setFileProps(props: Record<string, unknown>): void {
    const file = this.nodes.get(this.fileNodeId);
    if (file) Object.assign(file.props, props);
  }

  httpCall(
    syntax: Parser.SyntaxNode,
    producer: string,
    call: {
      method?: string;
      url: string;
      baseHint?: string;
      via?: { name: string; importedFrom?: string };
    },
  ): void {
    const location = this.location(syntax);
    const ref: HttpCallReference = {
      type: 'http',
      id: stableId('ref', this.projectId, this.path, producer, String(syntax.startIndex)),
      fromNodeId: '',
      location,
      snippet: snippet(syntax.text),
      producer,
      url: redactSecrets(call.url),
    };
    if (call.method) ref.method = call.method.toUpperCase();
    if (call.baseHint) ref.baseHint = call.baseHint;
    if (call.via) ref.via = call.via;
    this.references.push({ ref, range: rangeOf(syntax) });
  }

  symbolRef(
    syntax: Parser.SyntaxNode,
    producer: string,
    ref: {
      kind: 'calls' | 'renders';
      name: string;
      importedFrom?: string;
      fromNodeId?: string;
      scope?: 'project';
      receiverType?: string;
    },
  ): void {
    const value: SymbolReference = {
      type: 'symbol',
      id: stableId('ref', this.projectId, this.path, producer, ref.kind, String(syntax.startIndex)),
      fromNodeId: ref.fromNodeId ?? '',
      location: this.location(syntax),
      snippet: snippet(syntax.text),
      producer,
      kind: ref.kind,
      name: ref.name,
    };
    if (ref.importedFrom) value.importedFrom = ref.importedFrom;
    if (ref.scope) value.scope = ref.scope;
    if (ref.receiverType) value.receiverType = ref.receiverType;
    this.references.push(ref.fromNodeId ? { ref: value } : { ref: value, range: rangeOf(syntax) });
  }

  build(): FileFacts {
    return {
      projectId: this.projectId,
      path: this.path,
      contentHash: this.contentHash,
      nodes: [...this.nodes.values()],
      localEdges: this.edges,
      references: this.references.map(({ ref, range }) =>
        range ? { ...ref, fromNodeId: this.enclosing(range) } : ref,
      ),
    };
  }
}

function snippet(text: string): string {
  const oneLine = redactSecrets(text.replace(/\s+/g, ' ').trim());
  return oneLine.length > MAX_SNIPPET ? `${oneLine.slice(0, MAX_SNIPPET - 1)}…` : oneLine;
}

function rangeOf(node: Parser.SyntaxNode): { startIndex: number; endIndex: number } {
  return { startIndex: node.startIndex, endIndex: node.endIndex };
}
