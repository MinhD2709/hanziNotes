import type { Bounds, Point, Stroke, Viewport } from './types';

export const INITIAL_VIEW: Viewport = { x: 40, y: 40, scale: 1 };

export function toDocument(point: Point, view: Viewport): Point {
  return {
    x: (point.x - view.x) / view.scale,
    y: (point.y - view.y) / view.scale,
  };
}

export function zoomAt(view: Viewport, anchor: Point, scale: number): Viewport {
  const clamped = Math.max(0.2, Math.min(4, scale));
  const documentPoint = toDocument(anchor, view);
  return {
    x: anchor.x - documentPoint.x * clamped,
    y: anchor.y - documentPoint.y * clamped,
    scale: clamped,
  };
}

export function strokeBounds(points: Point[], size: number): Bounds {
  const bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  for (const point of points) {
    bounds.minX = Math.min(bounds.minX, point.x - size);
    bounds.minY = Math.min(bounds.minY, point.y - size);
    bounds.maxX = Math.max(bounds.maxX, point.x + size);
    bounds.maxY = Math.max(bounds.maxY, point.y + size);
  }
  return bounds;
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
  );
}

function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared),
        );
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function segmentDistance(a: Point, b: Point, c: Point, d: Point): number {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const cross = rx * sy - ry * sx;
  if (cross !== 0) {
    const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / cross;
    const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / cross;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

export function hitsStroke(
  stroke: Stroke,
  from: Point,
  to: Point,
  radius: number,
): boolean {
  const reach = radius + stroke.size;
  if (!intersects(stroke.bounds, strokeBounds([from, to], radius)))
    return false;
  if (stroke.points.length === 1)
    return pointSegmentDistance(stroke.points[0], from, to) <= reach;
  // Check the swept eraser path, so fast pointer moves cannot skip thin strokes.
  return stroke.points.some(
    (point, index) =>
      index > 0 &&
      segmentDistance(from, to, stroke.points[index - 1], point) <= reach,
  );
}

export function fitContent(
  strokes: Stroke[],
  width: number,
  height: number,
): Viewport {
  if (!strokes.length) return INITIAL_VIEW;
  const bounds = strokes.reduce(
    (result, stroke) => ({
      minX: Math.min(result.minX, stroke.bounds.minX),
      minY: Math.min(result.minY, stroke.bounds.minY),
      maxX: Math.max(result.maxX, stroke.bounds.maxX),
      maxY: Math.max(result.maxY, stroke.bounds.maxY),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
  const scale = Math.max(
    0.2,
    Math.min(
      2,
      (width - 80) / Math.max(1, bounds.maxX - bounds.minX),
      (height - 80) / Math.max(1, bounds.maxY - bounds.minY),
    ),
  );
  return {
    scale,
    x: width / 2 - ((bounds.minX + bounds.maxX) / 2) * scale,
    y: height / 2 - ((bounds.minY + bounds.maxY) / 2) * scale,
  };
}
