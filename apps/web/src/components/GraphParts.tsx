import type { GraphNode, GraphView } from '@linkmap/api-contract';
import {
  type Edge,
  type EdgeProps,
  Handle,
  type Node,
  type NodeProps,
  Position,
  useInternalNode,
} from '@xyflow/react';
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { memo } from 'react';
import { KIND_LABEL, title } from '../format';

/** Node colours by kind, as a graph database browser colours by label. */
export const KIND_COLOUR: Record<string, string> = {
  component: '#5b7cf0',
  function: '#3fa796',
  endpoint: '#e0913a',
  class: '#a46fd6',
  project: '#64748b',
  external_service: '#3d4557',
};

export function radius(node: GraphNode): number {
  return node.kind === 'project' ? 44 : node.kind === 'function' ? 24 : 30;
}

export type BubbleData = {
  node: GraphNode;
  ring: string;
  selected: boolean;
  dimmed: boolean;
  lit: boolean;
  /** Dropped by hand: it stays put until released. */
  pinned: boolean;
};
export type BubbleNode = Node<BubbleData, 'bubble'>;

/** A round node with its short name inside, the repository colour as its ring. */
export const Bubble = memo(function Bubble({ data }: NodeProps<BubbleNode>) {
  const { node, ring, selected, dimmed, lit, pinned } = data;
  const r = radius(node);
  const label =
    node.kind === 'endpoint'
      ? String(node.props.fullPath ?? node.props.localPath ?? '')
          .split('/')
          .filter(Boolean)
          .slice(-2)
          .join('/') || '/'
      : node.name;
  const method = node.kind === 'endpoint' ? String(node.props.method ?? '') : '';
  return (
    <div
      className={['bubble', selected ? 'selected' : '', dimmed ? 'dimmed' : '', lit ? 'lit' : '']
        .filter(Boolean)
        .join(' ')}
      style={
        {
          width: r * 2,
          height: r * 2,
          '--fill': KIND_COLOUR[node.kind] ?? KIND_COLOUR.function,
          '--ring': ring,
        } as React.CSSProperties
      }
      title={`${KIND_LABEL[node.kind] ?? node.kind}: ${title(node)}`}
    >
      <Handle type="target" position={Position.Top} />
      {pinned && <span className="bubble-pin" title="Pinned where you dropped it" />}
      {method ? (
        <span className="bubble-verb">{method}</span>
      ) : (
        <span className="bubble-kind" aria-hidden="true">
          {KIND_MARK[node.kind] ?? ''}
        </span>
      )}
      <span className="bubble-caption" style={{ top: r * 2 + 6 }}>
        {breakable(label)}
      </span>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
});

/** One letter inside the circle, so the kind reads at a glance without the legend. */
const KIND_MARK: Record<string, string> = {
  component: 'C',
  function: 'ƒ',
  class: 'K',
  project: 'R',
  external_service: '↗',
};

/** Lets long names wrap between words: before capitals in camelCase and after slashes. */
function breakable(text: string): string {
  return text.replace(/([a-z0-9])([A-Z])/g, '$1\u200b$2').replace(/([/_-])/g, '$1\u200b');
}

const REL: Record<string, string> = {
  http_calls: 'HTTP',
  calls: 'CALLS',
  renders: 'RENDERS',
  imports: 'IMPORTS',
  handles: 'HANDLES',
};

export function relLabel(kind: string, count?: number): string {
  const name = REL[kind] ?? kind.toUpperCase();
  return count && count > 1 ? `${name} ×${count}` : name;
}

export type FloatingData = {
  label: string;
  colour: string;
  width: number;
  dash?: string;
  between: boolean;
};
export type FloatingEdge = Edge<FloatingData, 'floating'>;

/** A straight line from circle edge to circle edge, with its type written along it. */
export function Floating({ id, source, target, data, style }: EdgeProps<FloatingEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from || !to || !data) return null;
  const centre = (n: typeof from) => ({
    x: n.internals.positionAbsolute.x + (n.measured.width ?? 0) / 2,
    y: n.internals.positionAbsolute.y + (n.measured.height ?? 0) / 2,
    r: (n.measured.width ?? 0) / 2,
  });
  const a = centre(from);
  const b = centre(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const gap = 3;
  const x1 = a.x + ux * (a.r + gap);
  const y1 = a.y + uy * (a.r + gap);
  const x2 = b.x - ux * (b.r + gap + 6);
  const y2 = b.y - uy * (b.r + gap + 6);
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  // Keep the label upright whichever way the line runs.
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90 || angle < -90) angle += 180;
  const arrow = `${x2 + ux * 6},${y2 + uy * 6} ${x2 - uy * 4},${y2 + ux * 4} ${x2 + uy * 4},${y2 - ux * 4}`;
  const showLabel = length > a.r + b.r + 60;
  return (
    <g className="floating-edge" style={{ opacity: style?.opacity }}>
      <path
        id={id}
        d={`M ${x1} ${y1} L ${x2} ${y2}`}
        stroke={data.colour}
        strokeWidth={data.width}
        strokeDasharray={data.dash}
        fill="none"
      />
      <polygon points={arrow} fill={data.colour} />
      {showLabel && (
        <text
          x={mx}
          y={my}
          dy={-5}
          textAnchor="middle"
          transform={`rotate(${angle} ${mx} ${my})`}
          className="rel-label"
        >
          {data.label}
        </text>
      )}
    </g>
  );
}

interface SimNode extends SimulationNodeDatum {
  id: string;
  r: number;
}

/**
 * Force layout: linked nodes pull together, every node pushes the others away, and
 * nothing overlaps. Run to rest up front so the graph appears settled.
 * Returns top-left positions for React Flow.
 */
type Positions = Map<string, { x: number; y: number }>;

/**
 * A force layout that keeps running while you drag: the dragged node follows the pointer,
 * its neighbours ease after it, and it stays pinned where you drop it.
 */
export class LiveGraph {
  private readonly nodes: SimNode[];
  private readonly sim: ReturnType<typeof forceSimulation<SimNode>>;
  private frame = 0;

  constructor(view: GraphView, previous: Positions | undefined, onMove: (p: Positions) => void) {
    this.nodes = view.nodes.map((n, i) => {
      const r = radius(n);
      const old = previous?.get(n.id);
      const angle = (i / Math.max(1, view.nodes.length)) * Math.PI * 2;
      return {
        id: n.id,
        r,
        x: old ? old.x + r : Math.cos(angle) * 200,
        y: old ? old.y + r : Math.sin(angle) * 200,
        ...(n.id === view.focus ? { fx: 0, fy: 0 } : {}),
      };
    });
    const ids = new Set(this.nodes.map((n) => n.id));
    const links = view.edges
      .filter((e) => ids.has(e.src) && ids.has(e.dst) && e.src !== e.dst)
      .map((e): SimulationLinkDatum<SimNode> => ({ source: e.src, target: e.dst }));
    this.sim = forceSimulation(this.nodes)
      .force(
        'link',
        forceLink<SimNode, SimulationLinkDatum<SimNode>>(links)
          .id((d) => d.id)
          .distance((l) => (l.source as SimNode).r + (l.target as SimNode).r + 90),
      )
      .force('charge', forceManyBody().strength(-520))
      .force(
        'collide',
        forceCollide<SimNode>().radius((d) => d.r + 30),
      )
      .force('x', forceX().strength(0.04))
      .force('y', forceY().strength(0.04))
      .stop();
    const ticks = previous ? 120 : 320;
    for (let i = 0; i < ticks; i++) this.sim.tick();
    // While dragging, publish at most one update per animation frame.
    this.sim.on('tick', () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        onMove(this.positions());
      });
    });
  }

  /** Top-left corners, as React Flow wants them. */
  positions(): Positions {
    return new Map(this.nodes.map((n) => [n.id, { x: (n.x ?? 0) - n.r, y: (n.y ?? 0) - n.r }]));
  }

  drag(id: string, topLeft: { x: number; y: number }): void {
    const node = this.nodes.find((n) => n.id === id);
    if (!node) return;
    node.fx = topLeft.x + node.r;
    node.fy = topLeft.y + node.r;
    if (this.sim.alpha() < 0.1) this.sim.alpha(0.3);
    this.sim.alphaTarget(0.12).restart();
  }

  /** Dropped: stays where it is, and the rest settles. */
  release(): void {
    this.sim.alphaTarget(0);
  }

  /** Lets every node float again and settles the whole graph. */
  unpinAll(focus?: string): void {
    for (const n of this.nodes) {
      if (n.id === focus) continue;
      n.fx = null;
      n.fy = null;
    }
    this.sim.alpha(0.6).alphaTarget(0).restart();
  }

  isPinned(id: string): boolean {
    const n = this.nodes.find((x) => x.id === id);
    return n?.fx != null;
  }

  stop(): void {
    this.sim.stop();
    cancelAnimationFrame(this.frame);
  }
}
