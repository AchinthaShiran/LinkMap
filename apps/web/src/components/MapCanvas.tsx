import type { GraphNode, GraphView, Project } from '@linkmap/api-contract';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  useReactFlow,
  useStore,
} from '@xyflow/react';
import { memo, useEffect, useMemo, useState } from 'react';
import { KIND_LABEL, lineColour, shortWhere, title } from '../format';
import { describeTypes } from './Rail';
import '@xyflow/react/dist/base.css';

// The layout engine is large (~1.4 MB); load it only when the first map is drawn.
const elkReady = import('elkjs/lib/elk.bundled.js').then((m) => new m.default());

type StationData = {
  node: GraphNode;
  colour: string;
  selected: boolean;
  dimmed: boolean;
  detail?: string;
};

type StationNode = Node<StationData, 'station'>;

const Station = memo(function Station({ data }: NodeProps<StationNode>) {
  const { node, colour, selected, dimmed, detail } = data;
  const classes = ['station', node.kind, selected ? 'selected' : '', dimmed ? 'dimmed' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={classes}
      style={{ '--line': colour } as React.CSSProperties}
      title={`${KIND_LABEL[node.kind] ?? node.kind}: ${title(node)}`}
    >
      <Handle type="target" position={Position.Left} />
      <span className="dot" aria-hidden="true" />
      <span className="label">
        <span className="station-name">{title(node)}</span>
        {detail && <span className="sub">{detail}</span>}
      </span>
      <Handle type="source" position={Position.Right} />
    </div>
  );
});

const nodeTypes = { station: Station };

const measureContext = document.createElement('canvas').getContext('2d');
function textWidth(text: string, font: string): number {
  if (!measureContext) return text.length * 8;
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

/** Station size from its text, matching the .station CSS (dot, gap, padding, 260px cap). */
function stationSize(node: GraphNode): { width: number; height: number } {
  const project = node.kind === 'project';
  const name = textWidth(title(node), `700 ${project ? 15 : 13}px "Atkinson Hyperlegible"`);
  const sub = textWidth(
    project ? 'express-service' : (node.location?.path ?? ''),
    '11px "JetBrains Mono"',
  );
  const chrome = project
    ? 20 + 8 + 8 + 14 + 4
    : (node.kind === 'endpoint' ? 22 : 14) + 8 + 5 + 10 + 2;
  return {
    width: Math.min(project ? 320 : 260, Math.ceil(Math.max(name, sub) + chrome)),
    height: project ? 56 : 44,
  };
}

interface MapCanvasProps {
  view: GraphView;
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
  projects,
  selectedId,
  highlight,
  onSelect,
  onSelectLink,
}: MapCanvasProps) {
  const [positions, setPositions] = useState<Map<string, { x: number; y: number }> | null>(null);
  const flow = useReactFlow();

  // Layered layout, left to right: frontends on the left, handlers on the right.
  useEffect(() => {
    let cancelled = false;
    setPositions(null);
    document.fonts.ready
      .then(() => elkReady)
      .then((elk) =>
        elk.layout({
          id: 'root',
          layoutOptions: {
            'elk.algorithm': 'layered',
            'elk.direction': 'RIGHT',
            'elk.edgeRouting': 'ORTHOGONAL',
            'elk.layered.spacing.nodeNodeBetweenLayers': view.nodes.length <= 6 ? '140' : '44',
            'elk.spacing.nodeNode': '18',
            'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
          },
          children: view.nodes.map((n) => ({ id: n.id, ...stationSize(n) })),
          edges: view.edges.map((e) => ({ id: e.id, sources: [e.src], targets: [e.dst] })),
        }),
      )
      .then((laid) => {
        if (cancelled) return;
        setPositions(
          new Map((laid.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }])),
        );
        requestAnimationFrame(() => flow.fitView(fitOptions(view)));
      });
    return () => {
      cancelled = true;
    };
  }, [view, flow]);

  // Fit again when the canvas changes width, e.g. when a side panel opens or closes.
  const width = useStore((s) => s.width);
  useEffect(() => {
    if (width > 0 && positions) {
      const frame = requestAnimationFrame(() => flow.fitView(fitOptions(view)));
      return () => cancelAnimationFrame(frame);
    }
  }, [width, positions, flow, view]);

  const connected = useMemo(() => new Set(view.edges.flatMap((e) => [e.src, e.dst])), [view.edges]);
  const nodes = useMemo<StationNode[]>(
    () =>
      view.nodes.map((n) => ({
        id: n.id,
        type: 'station',
        position: positions?.get(n.id) ?? { x: 0, y: 0 },
        style: positions ? undefined : { visibility: 'hidden' as const },
        data: {
          node: n,
          colour: lineColour(n.projectId, projects),
          selected: n.id === selectedId,
          dimmed: highlight !== null && !highlight.nodes.has(n.id),
          detail:
            n.kind === 'project'
              ? connected.has(n.id)
                ? describeTypes((n.props.types as string[] | undefined) ?? [])
                : 'No links to other repositories'
              : n.location && shortWhere(n).replace(/:\d+$/, ''),
        },
        draggable: false,
        connectable: false,
      })),
    [view, positions, projects, selectedId, highlight, connected],
  );

  const edges = useMemo<Edge[]>(() => {
    const byId = new Map(view.nodes.map((n) => [n.id, n]));
    return view.edges.map((e) => {
      const crossesLines = byId.get(e.src)?.projectId !== byId.get(e.dst)?.projectId;
      const colour = crossesLines
        ? 'var(--text)'
        : lineColour(byId.get(e.src)?.projectId ?? '', projects);
      const dimmed = highlight !== null && !highlight.edges.has(e.id);
      const count = 'count' in e ? e.count : undefined;
      const between = byId.get(e.src)?.kind === 'project' && byId.get(e.dst)?.kind === 'project';
      return {
        id: e.id,
        source: e.src,
        target: e.dst,
        type: 'smoothstep',
        ...(count ? { label: edgeLabel(count, e.kind) } : {}),
        markerEnd: { type: MarkerType.ArrowClosed, color: colour, width: 14, height: 14 },
        style: {
          stroke: colour,
          strokeWidth: e.confidence === 'confirmed' ? 4 : crossesLines ? 3 : 2,
          strokeDasharray: e.confidence === 'inferred' ? '6 5' : undefined,
          opacity: dimmed ? 0.15 : 1,
        },
        labelStyle: { fontFamily: 'var(--font-ui)', fontSize: 12, fill: 'var(--text)' },
        labelBgStyle: { fill: 'var(--bg)' },
        focusable: between,
        interactionWidth: between ? 28 : 10,
        data: { between },
        ...(between
          ? {
              className: 'between',
              ariaLabel: `Show the links behind ${edgeLabel(count ?? 0, e.kind)}`,
            }
          : {}),
      };
    });
  }, [view, projects, highlight]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={(_e, n) => onSelect((n as StationNode).data.node)}
      onEdgeClick={(_e, edge) => {
        if (edge.data?.between) onSelectLink?.(edge.source, edge.target);
      }}
      nodesDraggable={false}
      nodesConnectable={false}
      minZoom={0.2}
      maxZoom={2}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border-strong)" />
      <Controls showInteractive={false} position="bottom-left" />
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

function edgeLabel(count: number, kind: string): string {
  const [one, many] = EDGE_NOUN[kind] ?? [kind, kind];
  return `${count} ${count === 1 ? one : many}`;
}
