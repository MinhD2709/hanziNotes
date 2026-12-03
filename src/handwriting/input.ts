import { hitsStroke, strokeBounds, toDocument, zoomAt } from './geometry';
import type { Point, Stroke, Tool, Viewport } from './types';

export interface PointerSample extends Point {
  id: number;
  type: string;
  pressure: number;
}

interface InputOptions {
  tool: Tool;
  fingerDrawing: boolean;
  color: string;
  size: number;
  strokes: Stroke[];
  view: Viewport;
}

interface Callbacks {
  options(): InputOptions;
  preview(stroke: Stroke | null, removed: Set<string>): void;
  commit(strokes: Stroke[]): void;
  viewport(view: Viewport): void;
}

type Gesture =
  | { kind: 'draw'; id: number; type: string; stroke: Stroke }
  | {
      kind: 'erase';
      id: number;
      type: string;
      last: Point;
      removed: Set<string>;
    }
  | { kind: 'pan'; id: number; type: string; last: Point };

function center(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export class InkInput {
  private gesture: Gesture | null = null;
  private touches = new Map<number, PointerSample>();

  constructor(private callbacks: Callbacks) {}

  get active() {
    return this.gesture !== null || this.touches.size > 0;
  }

  down(sample: PointerSample): boolean {
    const options = this.callbacks.options();
    if (this.gesture?.type === 'pen') return false;
    if (sample.type === 'touch') {
      this.touches.set(sample.id, sample);
      if (this.touches.size >= 2) {
        // A second finger converts an unfinished finger stroke into navigation.
        this.gesture = null;
        this.callbacks.preview(null, new Set());
        return true;
      }
    } else if (sample.type === 'pen') {
      this.cancel();
    } else if (this.gesture) {
      return false;
    }

    const point = toDocument(sample, options.view);
    if (
      options.tool === 'pan' ||
      (sample.type === 'touch' && !options.fingerDrawing)
    ) {
      this.gesture = {
        kind: 'pan',
        id: sample.id,
        type: sample.type,
        last: sample,
      };
    } else if (options.tool === 'eraser') {
      this.gesture = {
        kind: 'erase',
        id: sample.id,
        type: sample.type,
        last: point,
        removed: new Set(),
      };
      this.move(sample);
    } else {
      const stroke: Stroke = {
        id: crypto.randomUUID(),
        color: options.color,
        size: options.size,
        simulatePressure: sample.type !== 'pen',
        points: [{ ...point, pressure: this.pressure(sample) }],
        bounds: strokeBounds([point], options.size),
      };
      this.gesture = { kind: 'draw', id: sample.id, type: sample.type, stroke };
      this.callbacks.preview(stroke, new Set());
    }
    return true;
  }

  move(sample: PointerSample): void {
    const options = this.callbacks.options();
    if (sample.type === 'touch' && this.touches.has(sample.id)) {
      const before = [...this.touches.values()];
      this.touches.set(sample.id, sample);
      if (before.length >= 2) {
        const after = [...this.touches.values()];
        const oldCenter = center(before[0], before[1]);
        const newCenter = center(after[0], after[1]);
        const oldDistance = Math.hypot(
          before[0].x - before[1].x,
          before[0].y - before[1].y,
        );
        const newDistance = Math.hypot(
          after[0].x - after[1].x,
          after[0].y - after[1].y,
        );
        const view = zoomAt(
          options.view,
          oldCenter,
          (options.view.scale * newDistance) / Math.max(1, oldDistance),
        );
        this.callbacks.viewport({
          ...view,
          x: view.x + newCenter.x - oldCenter.x,
          y: view.y + newCenter.y - oldCenter.y,
        });
        return;
      }
    }
    const gesture = this.gesture;
    if (!gesture || gesture.id !== sample.id) return;
    const point = toDocument(sample, options.view);
    if (gesture.kind === 'pan') {
      this.callbacks.viewport({
        ...options.view,
        x: options.view.x + sample.x - gesture.last.x,
        y: options.view.y + sample.y - gesture.last.y,
      });
      gesture.last = sample;
    } else if (gesture.kind === 'draw') {
      gesture.stroke.points.push({ ...point, pressure: this.pressure(sample) });
      this.callbacks.preview(gesture.stroke, new Set());
    } else {
      const radius = 10 / options.view.scale;
      for (const stroke of options.strokes) {
        if (
          !gesture.removed.has(stroke.id) &&
          hitsStroke(stroke, gesture.last, point, radius)
        )
          gesture.removed.add(stroke.id);
      }
      gesture.last = point;
      this.callbacks.preview(null, gesture.removed);
    }
  }

  up(sample: PointerSample): void {
    this.move(sample);
    const gesture = this.gesture;
    if (gesture?.id === sample.id) {
      if (gesture.kind === 'draw') {
        const stroke = {
          ...gesture.stroke,
          bounds: strokeBounds(gesture.stroke.points, gesture.stroke.size),
        };
        this.callbacks.commit([...this.callbacks.options().strokes, stroke]);
      } else if (gesture.kind === 'erase' && gesture.removed.size) {
        this.callbacks.commit(
          this.callbacks
            .options()
            .strokes.filter((stroke) => !gesture.removed.has(stroke.id)),
        );
      }
      this.gesture = null;
      this.callbacks.preview(null, new Set());
    }
    this.touches.delete(sample.id);
    if (sample.type === 'touch' && this.touches.size === 1) {
      const remaining = [...this.touches.values()][0];
      this.gesture = {
        kind: 'pan',
        id: remaining.id,
        type: 'touch',
        last: remaining,
      };
    }
  }

  cancel(pointerId?: number): void {
    if (
      pointerId !== undefined &&
      this.gesture?.id !== pointerId &&
      !this.touches.has(pointerId)
    )
      return;
    this.gesture = null;
    this.touches.clear();
    this.callbacks.preview(null, new Set());
  }

  private pressure(sample: PointerSample): number {
    if (sample.pressure > 0) return Math.min(1, sample.pressure);
    // Pointer-up commonly reports zero even though it ends the last ink sample.
    if (this.gesture?.kind === 'draw')
      return this.gesture.stroke.points.at(-1)?.pressure ?? 0.5;
    return 0.5;
  }
}
