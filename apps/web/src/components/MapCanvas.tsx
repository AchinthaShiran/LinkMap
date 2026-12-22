import type { GraphEdge, GraphNode, GraphView, Project } from '@linkmap/api-contract';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  MiniMap,
  type Node,
  type NodeProps,
  Panel,
  Position,
  ReactFlow,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import type { ElkExtendedEdge } from 'elkjs/lib/elk-api.js';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { KIND_LABEL, lineColour, shortWhere, title } from '../format';
import {
  Bubble,
  type BubbleNode,
  Floating,
  type FloatingEdge,
  LiveGraph,
  relLabel,
} from './GraphParts';
import { Loading } from './Loading';
import { describeTypes } from './Rail';
import { type Point, Routed } from './RoutedEdge';
import '@xyflow/react/dist/base.css';

// The layout engine is large (~1.4 MB); load it only when the first map is drawn.
const elkReady = import('elkjs/lib/elk.bundled.js').then((m) => new m.default());

/** RIGHT and DOWN draw a layered map; GRAPH draws a force-directed graph you can drag. */
export type MapDirection = 'RIGHT' | 'DOWN' | 'GRAPH';

type StationData = {
  node: GraphNode;
  colour: string;
  selected: boolean;
  dimmed: boolean;
  lit: boolean;
  links: number;
  vertical: boolean;
  detail?: string;
};

type StationNode = Node<StationData, 'station'>;

const Station = memo(function Station({ data }: NodeProps<StationNode>) {
  const { node, colour, selected, dimmed, lit, links, vertical, detail } = data;
  const method = node.kind === 'endpoint' ? String(node.props.method ?? '') : '';
  const name =
    node.kind === 'endpoint'
      ? String(node.props.fullPath ?? node.props.localPath ?? '')
      : title(node);
  const classes = [
    'station',
    node.kind,
    selected ? 'selected' : '',
    dimmed ? 'dimmed' : '',
    lit ? 'lit' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={classes}
      style={{ '--line': colour } as React.CSSProperties}
      title={`${KIND_LABEL[node.kind] ?? node.kind}: ${title(node)}`}
    >
      <Handle type="target" position={vertical ? Position.Top : Position.Left} />
      <span className="dot" aria-hidden="true" />
      <span className="label">
        <span className="station-name">
          {method && (
            <span className="verb" data-method={method}>
              {method}
            </span>
          )}
          {name}
        </span>
        {detail && <span className="sub">{detail}</span>}
      </span>
      {links > 0 && node.kind !== 'project' && (
        <span className="links" title={`${links} connections on this map`}>
          {links}
        </span>
      )}
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} />
    </div>
  );
});

const nodeTypes = { station: Station, bubble: Bubble };
const edgeTypes = { floating: Floating, routed: Routed };

/**
 * Outside services belong to no repository, so they get neutral colours by kind: grey for web
 * services, slate green for data stores, and ochre for APIs whose code is not in the workspace.
 */
export const SERVICE_COLOUR = '#8b93a7';
const DATA_COLOUR = '#6f9488';
const UNKNOWN_COLOUR = '#b48a46';
const DATA_STORES = new Set(['database', 'cache', 'queue', 'search', 'storage']);

function serviceColour(node: GraphNode): string {
  const category = String(node.props.category ?? '');
  if (category === 'unknown-api') return UNKNOWN_COLOUR;
  return DATA_STORES.has(category) ? DATA_COLOUR : SERVICE_COLOUR;
}

function serviceDetail(node: GraphNode): string {
  const hosts = (node.props.hosts as string[] | undefined) ?? [];
  const uses = Number(node.props.uses ?? 0);
  if (node.props.category === 'unknown-api') {
    const found = Number(node.props.suggestions ?? 0);
    return found ? 'Not in this workspace, folder found' : 'Not in this workspace';
  }
  const host = hosts[0];
  if (host && host !== node.name) return host;
  return `Used in ${uses} ${uses === 1 ? 'place' : 'places'}`;
}

const measureContext = document.createElement('canvas').getContext('2d');
function textWidth(text: string, font: string): number {
  if (!measureContext) return text.length * 8;
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

/** Station size from its text, matching the .station CSS (dot, gap, padding, 260px cap). */
function stationSize(node: GraphNode): { width: number; height: number } {
  const project = node.kind === 'project';
  const name = textWidth(title(node), `700 ${project ? 15 : 13}px "Inter"`);
  const sub = textWidth(
    project
      ? 'express-service'
      : node.kind === 'external_service'
        ? serviceDetail(node)
        : (node.location?.path ?? ''),
    '11px "JetBrains Mono"',
  );
  const chrome = project
    ? 20 + 8 + 8 + 14 + 4
    : (node.kind === 'endpoint' ? 22 + 12 : 14) + 8 + 5 + 10 + 2 + 26;
  return {
    width: Math.min(project ? 320 : 260, Math.ceil(Math.max(name, sub) + chrome)),
    height: project ? 56 : 44,
  };
}

interface MapCanvasProps {
  view: GraphView;
  direction?: MapDirection;
  /** Escape on the map. */
  onClear?(): void;
  /** Double-click in the graph layout: add this item's neighbours. */
  onExpand?(node: GraphNode): void;
  projects: readonly Project[];
  selectedId: string | null;
  /** When set, only these nodes and edges are drawn at full strength (a traced route). */
  highlight: { nodes: Set<string>; edges: Set<string> } | null;
  onSelect(node: GraphNode): void;
  /** Clicking the line between two repositories on the overview. */
  onSelectLink?(from: string, to: string): void;
}

export function MapCanvas({
  view,
  direction = 'RIGHT',
  onClear,
  onExpand,
  projects,
  selectedId,
  highlight,
  onSelect,
  onSelectLink,
}: MapCanvasProps) {
  const [positions, setPositions] = useState<Map<string, { x: number; y: number }> | null>(null);
  const [routes, setRoutes] = useState<Map<string, { points: Point[]; labelAt?: Point }>>(
    new Map(),
  );
  const [hovered, setHovered] = useState<string | null>(null);
  // Hover changes wait a moment, so moving across gaps and edges doesn't flash the whole map.
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hoverTo = (id: string | null, delay: number) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHovered(id), delay);
  };
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const flow = useReactFlow();
  const vertical = direction === 'DOWN';
  const graphMode = direction === 'GRAPH';
  const liveRef = useRef<LiveGraph | null>(null);
  const [pinned, setPinned] = useState(0);
  const placed = useRef<Map<string, { x: number; y: number }> | undefined>(undefined);
  useEffect(() => {
    placed.current = positions ?? placed.current;
  }, [positions]);

  // Layered layout, left to right: frontends on the left, handlers on the right.
  useEffect(() => {
    let cancelled = false;
    if (graphMode) {
      // Keep where things were, so expanding a node doesn't reshuffle the graph.
      const live = new LiveGraph(view, placed.current, setPositions);
      liveRef.current = live;
      setPositions(live.positions());
      requestAnimationFrame(() => flow.fitView({ padding: 0.28, maxZoom: 1.2 }));
      return () => {
        live.stop();
        liveRef.current = null;
      };
    }
    placed.current = undefined;
    setPositions(null);
    document.fonts.ready
      .then(() => elkReady)
      .then((elk) =>
        elk.layout({
          id: 'root',
          layoutOptions: {
            'elk.algorithm': 'layered',
            'elk.direction': direction,
            'elk.edgeRouting': 'ORTHOGONAL',
            'elk.edgeLabels.placement': 'CENTER',
            'elk.layered.mergeEdges': 'false',
            'elk.layered.spacing.edgeNodeBetweenLayers': '24',
            'elk.layered.spacing.nodeNodeBetweenLayers': view.nodes.length <= 6 ? '140' : '44',
            'elk.spacing.nodeNode': '24',
            'elk.spacing.edgeEdge': '14',
            'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
            'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
          },
          children: view.nodes.map((n) => ({
            id: n.id,
            ...stationSize(n),
            // Outside services get their own column at the far end.
            ...(n.kind === 'external_service' && !view.focus
              ? { layoutOptions: { 'elk.layered.layering.layerConstraint': 'LAST' } }
              : {}),
          })),
          edges: view.edges.map((e) => {
            const text = layeredLabel(e, view);
            return {
              id: e.id,
              sources: [e.src],
              targets: [e.dst],
              labels: text
                ? [
                    {
                      id: `${e.id}:label`,
                      text,
                      width: textWidth(text, '12px "Inter"') + 12,
                      height: 18,
                    },
                  ]
                : [],
            };
          }),
        }),
      )
      .then((laid) => {
        if (cancelled) return;
        setRoutes(
          new Map(
            ((laid.edges ?? []) as ElkExtendedEdge[]).flatMap((e) => {
              const section = e.sections?.[0];
              if (!section) return [];
              const label = e.labels?.[0];
              return [
                [
                  e.id,
                  {
                    points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint],
                    ...(label?.x !== undefined && label.y !== undefined
                      ? {
                          labelAt: {
                            x: label.x + (label.width ?? 0) / 2,
                            y: label.y + (label.height ?? 0) / 2,
                          },
                        }
                      : {}),
                  },
                ],
              ];
            }),
          ),
        );
        setPositions(
          new Map((laid.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }])),
        );
        requestAnimationFrame(() => flow.fitView(fitOptions(view)));
      });
    return () => {
      cancelled = true;
    };
  }, [view, flow, direction, graphMode]);

  // Fit again when the canvas changes width, e.g. when a side panel opens or closes.
  const width = useStore((s) => s.width);
  // Only the width matters here: refitting on every position change made dragging jump.
  const laidOut = positions !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: refit only when the width changes
  useEffect(() => {
    if (width > 0 && laidOut) {
      const frame = requestAnimationFrame(() => flow.fitView(fitOptions(view)));
      return () => cancelAnimationFrame(frame);
    }
  }, [width]);

  const connected = useMemo(() => new Set(view.edges.flatMap((e) => [e.src, e.dst])), [view.edges]);
  const degree = useMemo(() => {
    const count = new Map<string, number>();
    for (const e of view.edges)
      for (const id of [e.src, e.dst]) count.set(id, (count.get(id) ?? 0) + 1);
    return count;
  }, [view.edges]);

  // Hovering an item lights it, its neighbours and the lines between; a traced route wins.
  const focusSet = useMemo(() => {
    if (highlight) return highlight;
    if (!hovered) return null;
    const nodes = new Set([hovered]);
    const edges = new Set<string>();
    for (const e of view.edges) {
      if (e.src === hovered || e.dst === hovered) {
        nodes.add(e.src);
        nodes.add(e.dst);
        edges.add(e.id);
      }
    }
    return { nodes, edges };
  }, [highlight, hovered, view.edges]);
  // `pinned` counts drops, so the memo reads the live graph again after each one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  const nodes = useMemo<(StationNode | BubbleNode)[]>(
    () =>
      view.nodes.map((n): StationNode | BubbleNode =>
        graphMode
          ? {
              id: n.id,
              type: 'bubble',
              position: positions?.get(n.id) ?? { x: 0, y: 0 },
              style: positions ? undefined : { visibility: 'hidden' as const },
              data: {
                node: n,
                ring:
                  n.kind === 'external_service'
                    ? serviceColour(n)
                    : lineColour(n.projectId, projects),
                selected: n.id === selectedId,
                dimmed: focusSet !== null && !focusSet.nodes.has(n.id),
                lit: hovered !== null && (focusSet?.nodes.has(n.id) ?? false),
                pinned: n.id !== view.focus && (liveRef.current?.isPinned(n.id) ?? false),
              },
              draggable: true,
              connectable: false,
            }
          : {
              id: n.id,
              type: 'station',
              position: positions?.get(n.id) ?? { x: 0, y: 0 },
              // The width the layout used, so lines meet the item's edge exactly.
              style: positions
                ? { width: stationSize(n).width }
                : { visibility: 'hidden' as const, width: stationSize(n).width },
              data: {
                node: n,
                colour:
                  n.kind === 'external_service'
                    ? serviceColour(n)
                    : lineColour(n.projectId, projects),
                selected: n.id === selectedId,
                dimmed: focusSet !== null && !focusSet.nodes.has(n.id),
                lit: hovered !== null && (focusSet?.nodes.has(n.id) ?? false),
                links: degree.get(n.id) ?? 0,
                vertical,
                detail:
                  n.kind === 'project'
                    ? connected.has(n.id)
                      ? describeTypes((n.props.types as string[] | undefined) ?? [])
                      : 'No links to other repositories'
                    : n.kind === 'external_service'
                      ? serviceDetail(n)
                      : n.location && shortWhere(n).replace(/:\d+$/, ''),
              },
              draggable: false,
              connectable: false,
            },
      ),
    [
      view,
      positions,
      projects,
      selectedId,
      focusSet,
      hovered,
      connected,
      degree,
      vertical,
      graphMode,
      pinned,
    ],
  );

  const edges = useMemo<Edge[]>(() => {
    const byId = new Map(view.nodes.map((n) => [n.id, n]));
    return view.edges.map((e) => {
      const outside = byId.get(e.dst)?.kind === 'external_service';
      const crossesLines = byId.get(e.src)?.projectId !== byId.get(e.dst)?.projectId;
      // Lines between repositories show the link's state; lines inside one keep its colour.
      const colour = outside
        ? SERVICE_COLOUR
        : e.confidence === 'confirmed'
          ? 'var(--ok)'
          : e.confidence === 'inferred'
            ? 'var(--warn)'
            : crossesLines
              ? 'var(--text)'
              : lineColour(byId.get(e.src)?.projectId ?? '', projects);
      const dimmed = focusSet !== null && !focusSet.edges.has(e.id);
      const lit = hovered !== null && (focusSet?.edges.has(e.id) ?? false);
      const count = 'count' in e ? e.count : undefined;
      const between = byId.get(e.src)?.kind === 'project' && byId.get(e.dst)?.kind === 'project';
      const width = (e.confidence === 'confirmed' ? 4 : crossesLines ? 3 : 2) + (lit ? 1 : 0);
      if (graphMode) {
        const floating: FloatingEdge = {
          id: e.id,
          source: e.src,
          target: e.dst,
          type: 'floating',
          style: { opacity: dimmed ? 0.12 : 1 },
          focusable: between,
          ...(between ? { className: 'between' } : {}),
          interactionWidth: between ? 28 : 12,
          data: {
            label: outside ? 'USES' : relLabel(e.kind, count),
            colour,
            width: Math.max(1.5, width - 0.5),
            between,
            ...(e.confidence === 'inferred' ? { dash: '6 5' } : outside ? { dash: '2 4' } : {}),
          },
        };
        return floating as Edge;
      }
      const routed = routes.get(e.id);
      const label = layeredLabel(e, view);
      return {
        id: e.id,
        source: e.src,
        target: e.dst,
        ...(routed
          ? {
              type: 'routed',
              data: {
                points: routed.points,
                between,
                ...(label && routed.labelAt ? { label, labelAt: routed.labelAt } : {}),
              },
            }
          : { type: 'smoothstep', data: { between } }),
        markerEnd: { type: MarkerType.ArrowClosed, color: colour, width: 14, height: 14 },
        style: {
          stroke: colour,
          strokeWidth: width,
          strokeDasharray: e.confidence === 'inferred' ? '6 5' : outside ? '2 4' : undefined,
          opacity: dimmed ? 0.12 : 1,
          transition: 'opacity 120ms ease',
        },
        focusable: between,
        interactionWidth: between ? 28 : 10,
        ...(between
          ? {
              className: 'between',
              ariaLabel: `Show the links behind ${edgeLabel(count ?? 0, e.kind)}`,
            }
          : {}),
      } as Edge;
    });
  }, [view, projects, focusSet, hovered, graphMode, routes]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodeClick={(_e, n) => onSelect((n as StationNode).data.node)}
      onNodeDoubleClick={(_e, n) => graphMode && onExpand?.((n as BubbleNode).data.node)}
      onNodesChange={(changes) => {
        if (!graphMode) return;
        for (const c of changes) {
          if (c.type !== 'position') continue;
          if (c.position) {
            liveRef.current?.drag(c.id, c.position);
            setPositions((old) =>
              new Map(old ?? []).set(c.id, c.position as { x: number; y: number }),
            );
          }
          if (c.dragging === false) {
            liveRef.current?.release();
            setPinned((n) => n + 1);
          }
        }
      }}
      zoomOnDoubleClick={!graphMode}
      onNodeMouseEnter={(_e, n) => hoverTo(n.id, 60)}
      onNodeMouseLeave={() => hoverTo(null, 140)}
      onNodeDragStart={() => hoverTo(null, 0)}
      onPaneClick={() => onClear?.()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClear?.();
      }}
      onEdgeClick={(_e, edge) => {
        if (edge.data?.between) onSelectLink?.(edge.source, edge.target);
      }}
      nodesDraggable={graphMode}
      nodesConnectable={false}
      minZoom={0.2}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border-strong)" />
      {!positions && (
        <Panel position="top-center" className="map-loading-panel">
          <Loading label="Laying out the map" />
        </Panel>
      )}
      <Controls showInteractive={false} position="bottom-left" />
      {graphMode && pinned > 0 && (
        <Panel position="bottom-center" className="graph-hint">
          <button
            type="button"
            className="button quiet small"
            onClick={() => {
              liveRef.current?.unpinAll(view.focus);
              setPinned(0);
            }}
          >
            Release pinned items
          </button>
        </Panel>
      )}
      {view.nodes.length > 12 && (
        <MiniMap
          position="top-right"
          pannable
          zoomable
          ariaLabel="Overview of the whole map"
          nodeColor={(n) =>
            n.type === 'bubble' ? (n as BubbleNode).data.ring : (n as StationNode).data.colour
          }
          nodeStrokeWidth={0}
          maskColor="color-mix(in srgb, var(--bg) 70%, transparent)"
          style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        />
      )}
    </ReactFlow>
  );
}

/**
 * The overview fits everything. A focus view fits the centre and its direct neighbours, so
 * labels stay readable on long chains; the rest is a pan away.
 */
function fitOptions(view: GraphView) {
  const base = { padding: 0.12, maxZoom: 1.4, minZoom: 0.5 };
  if (!view.focus) return base;
  const near = new Set([view.focus]);
  for (const e of view.edges) {
    if (e.src === view.focus) near.add(e.dst);
    if (e.dst === view.focus) near.add(e.src);
  }
  return { ...base, nodes: [...near].map((id) => ({ id })) };
}

const EDGE_NOUN: Record<string, [string, string]> = {
  http_calls: ['request', 'requests'],
  calls: ['call', 'calls'],
  renders: ['render', 'renders'],
  imports: ['import', 'imports'],
};

/** The count label on the layered map; lines to outside services carry none. */
function layeredLabel(e: GraphEdge, view: GraphView): string | undefined {
  const count = 'count' in e ? (e as GraphEdge & { count: number }).count : undefined;
  if (!count) return undefined;
  if (view.nodes.find((n) => n.id === e.dst)?.kind === 'external_service') return undefined;
  return edgeLabel(count, e.kind);
}

function edgeLabel(count: number, kind: string): string {
  const [one, many] = EDGE_NOUN[kind] ?? [kind, kind];
  return `${count} ${count === 1 ? one : many}`;
}
