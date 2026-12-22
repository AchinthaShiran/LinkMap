import { BaseEdge, type Edge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';

export interface Point {
  x: number;
  y: number;
}

export type RoutedData = {
  /** The route the layout engine chose: start, bends, end. It avoids other items. */
  points: Point[];
  label?: string;
  /** Where the layout engine placed the label's centre, clear of other lines. */
  labelAt?: Point;
  between?: boolean;
};

export type RoutedEdge = Edge<RoutedData, 'routed'>;

/** An orthogonal path through the points, with small rounded corners. */
export function roundedPath(points: readonly Point[], radius = 8): string {
  const [first, ...rest] = points;
  if (!first) return '';
  let d = `M ${first.x} ${first.y}`;
  for (let i = 0; i < rest.length; i++) {
    const p = rest[i] as Point;
    const prev = (i === 0 ? first : rest[i - 1]) as Point;
    const next = rest[i + 1];
    if (!next) {
      d += ` L ${p.x} ${p.y}`;
      break;
    }
    const r = Math.min(
      radius,
      Math.hypot(p.x - prev.x, p.y - prev.y) / 2,
      Math.hypot(next.x - p.x, next.y - p.y) / 2,
    );
    const inX = p.x - Math.sign(p.x - prev.x) * r;
    const inY = p.y - Math.sign(p.y - prev.y) * r;
    const outX = p.x + Math.sign(next.x - p.x) * r;
    const outY = p.y + Math.sign(next.y - p.y) * r;
    d += ` L ${inX} ${inY} Q ${p.x} ${p.y} ${outX} ${outY}`;
  }
  return d;
}

/** Draws a line along the layout engine's route instead of guessing one. */
export function Routed({ id, data, style, markerEnd, interactionWidth }: EdgeProps<RoutedEdge>) {
  const points = data?.points ?? [];
  return (
    <>
      <BaseEdge
        id={id}
        path={roundedPath(points)}
        style={style}
        {...(markerEnd ? { markerEnd } : {})}
        {...(interactionWidth ? { interactionWidth } : {})}
      />
      {data?.label && data.labelAt && (
        <EdgeLabelRenderer>
          <div
            className={`routed-label ${data.between ? 'between' : ''}`}
            style={{
              transform: `translate(-50%, -50%) translate(${data.labelAt.x}px, ${data.labelAt.y}px)`,
              opacity: style?.opacity,
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
