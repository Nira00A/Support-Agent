import { BaseEdge, getBezierPath, Position, useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react';

/** Joins two items at the sides that face each other, wherever they are dragged. */
export function NearestEdge({ id, source, target, selected = false, label, markerEnd }: EdgeProps) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  if (!from?.measured.width || !to?.measured.width) return null;
  const box = (n: InternalNode) => ({ x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width!, h: n.measured.height! });
  const [a, b] = [box(from), box(to)];
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const sideways = Math.abs(dx) / (a.w + b.w) > Math.abs(dy) / (a.h + b.h);
  const end = (n: typeof a, forward: boolean) => (sideways
    ? { x: forward ? n.x + n.w : n.x, y: n.y + n.h / 2, position: forward ? Position.Right : Position.Left }
    : { x: n.x + n.w / 2, y: forward ? n.y + n.h : n.y, position: forward ? Position.Bottom : Position.Top });
  const start = end(a, sideways ? dx > 0 : dy > 0);
  const finish = end(b, sideways ? dx < 0 : dy < 0);
  const [path, labelX, labelY] = getBezierPath({ sourceX: start.x, sourceY: start.y, sourcePosition: start.position, targetX: finish.x, targetY: finish.y, targetPosition: finish.position });
  return (
    <BaseEdge id={id} path={path} {...(selected ? { style: { stroke: 'var(--blue)' } } : {})} {...(markerEnd ? { markerEnd } : {})}
      {...(label ? { label, labelX, labelY, labelStyle: { fill: 'var(--text)', fontSize: 13 }, labelBgStyle: { fill: 'var(--ground)' }, labelBgPadding: [6, 3] as [number, number], labelBgBorderRadius: 5 } : {})} />
  );
}
