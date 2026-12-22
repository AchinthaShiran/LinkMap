import type { EdgeKind, GraphNode, SourceLocation } from './model.js';

/**
 * Facts are what extractors produce for one file. They are stored per file and
 * replaced wholesale when the file changes. The linker turns references into edges.
 */
export interface FileFacts {
  projectId: string;
  path: string;
  contentHash: string;
  nodes: GraphNode[];
  /** Edges an extractor can resolve on its own, e.g. file contains function. */
  localEdges: LocalEdge[];
  references: Reference[];
}

export interface LocalEdge {
  src: string;
  dst: string;
  kind: EdgeKind;
}

/** A reference whose target is not known yet. */
export type Reference = HttpCallReference | SymbolReference;

interface ReferenceBase {
  id: string;
  /** Node making the reference, e.g. the component that calls fetch. */
  fromNodeId: string;
  location: SourceLocation;
  snippet: string;
  producer: string;
}

export interface HttpCallReference extends ReferenceBase {
  type: 'http';
  /** Upper-case method, or undefined when it cannot be determined statically. */
  method?: string;
  /** URL as reconstructed from source; dynamic parts are `{}`. */
  url: string;
  /** Set when the URL is built from a configured base such as an env variable. */
  baseHint?: string;
  /**
   * Set when the call goes through a function such as `apiFetch(path)`. It only counts as an
   * HTTP call if that function turns out to be an HTTP wrapper (props.httpWrapper).
   */
  via?: { name: string; importedFrom?: string };
}

/** A call or render of a named symbol, resolved later within the project. */
export interface SymbolReference extends ReferenceBase {
  type: 'symbol';
  kind: 'calls' | 'renders';
  name: string;
  /** Module specifier when the name was imported, e.g. "./OrderList". */
  importedFrom?: string;
  /**
   * 'project': when the name is not declared in the same file, link to the only callable with
   * this name in the project. Used for languages without per-file imports, such as Kotlin.
   */
  scope?: 'project';
  /** Declared type of the receiver in `x.f()`, used to choose between same-named methods. */
  receiverType?: string;
}
