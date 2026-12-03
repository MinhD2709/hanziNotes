import { describe, expect, it } from 'vitest';
import { InkInput, type PointerSample } from './input';
import { toDocument, zoomAt, hitsStroke, strokeBounds } from './geometry';
import { record, redo, undo, type InkHistory } from './history';
import type { Stroke, Tool, Viewport } from './types';

function pointer(
  id: number,
  type: string,
  x: number,
  y: number,
  pressure = 0.5,
): PointerSample {
  return { id, type, x, y, pressure };
}

function setup() {
  const state = {
    strokes: [] as Stroke[],
    view: { x: 0, y: 0, scale: 1 } as Viewport,
    tool: 'pen' as Tool,
    fingerDrawing: false,
    color: '#000',
    size: 4,
    draft: null as Stroke | null,
    removed: new Set<string>(),
    commits: 0,
  };
  const input = new InkInput({
    options: () => state,
    preview: (stroke, removed) => {
      state.draft = stroke;
      state.removed = removed;
    },
    commit: (strokes) => {
      state.strokes = strokes;
      state.commits++;
    },
    viewport: (view) => {
      state.view = view;
    },
  });
  return { state, input };
}

describe('handwriting input', () => {
  it('keeps actual pen pressure and document coordinates across a zoomed viewport', () => {
    const { state, input } = setup();
    state.view = { x: 100, y: 50, scale: 2 };
    input.down(pointer(1, 'pen', 120, 90, 0.2));
    input.move(pointer(1, 'pen', 140, 110, 0.8));
    expect(state.commits).toBe(0);
    input.up(pointer(1, 'pen', 140, 110, 0));
    expect(state.strokes[0].points).toEqual([
      { x: 10, y: 20, pressure: 0.2 },
      { x: 20, y: 30, pressure: 0.8 },
      { x: 20, y: 30, pressure: 0.8 },
    ]);
    expect(state.strokes[0].simulatePressure).toBe(false);
    expect(state.commits).toBe(1);
  });
  it('pans with touch by default without creating ink', () => {
    const { state, input } = setup();
    input.down(pointer(1, 'touch', 10, 20));
    input.up(pointer(1, 'touch', 40, 70));
    expect(state.view).toEqual({ x: 30, y: 50, scale: 1 });
    expect(state.strokes).toEqual([]);
  });
  it('ignores palm movement and cancellation during pen writing', () => {
    const { state, input } = setup();
    input.down(pointer(1, 'pen', 10, 10));
    expect(input.down(pointer(2, 'touch', 100, 100))).toBe(false);
    input.move(pointer(2, 'touch', 200, 200));
    input.cancel(2);
    input.up(pointer(1, 'pen', 20, 20));
    expect(state.strokes).toHaveLength(1);
    expect(state.view).toEqual({ x: 0, y: 0, scale: 1 });
  });
  it('discards unfinished finger ink when a pinch starts', () => {
    const { state, input } = setup();
    state.fingerDrawing = true;
    input.down(pointer(1, 'touch', 0, 0));
    input.move(pointer(1, 'touch', 20, 0));
    input.down(pointer(2, 'touch', 100, 0));
    input.move(pointer(2, 'touch', 180, 0));
    expect(state.view.scale).toBe(2);
    expect(state.draft).toBeNull();
    input.up(pointer(2, 'touch', 180, 0));
    input.up(pointer(1, 'touch', 20, 0));
    expect(state.strokes).toEqual([]);
  });
  it('cancels ink without committing, and allows a new gesture', () => {
    const { state, input } = setup();
    input.down(pointer(1, 'mouse', 10, 10));
    input.cancel(1);
    expect(state.draft).toBeNull();
    expect(state.commits).toBe(0);
    input.down(pointer(2, 'mouse', 20, 20));
    input.up(pointer(2, 'mouse', 20, 20));
    expect(state.strokes).toHaveLength(1);
    expect(state.strokes[0].simulatePressure).toBe(true);
  });
  it('erases a whole stroke with one undoable commit and restores cancelled erasing', () => {
    const { state, input } = setup();
    input.down(pointer(1, 'pen', 10, 10));
    input.up(pointer(1, 'pen', 100, 10));
    state.tool = 'eraser';
    input.down(pointer(2, 'mouse', 50, -100));
    input.move(pointer(2, 'mouse', 50, 100));
    expect(state.removed.size).toBe(1);
    expect(state.strokes).toHaveLength(1);
    input.cancel(2);
    expect(state.removed.size).toBe(0);
    input.down(pointer(3, 'mouse', 50, -100));
    input.up(pointer(3, 'mouse', 50, 100));
    expect(state.strokes).toEqual([]);
    expect(state.commits).toBe(2);
  });
});

describe('viewport and history', () => {
  it('keeps the document point under the zoom anchor fixed and clamps zoom', () => {
    const view = { x: -230, y: 70, scale: 0.8 };
    const anchor = { x: 400, y: 300 };
    expect(toDocument(anchor, zoomAt(view, anchor, 100))).toEqual(
      toDocument(anchor, view),
    );
    expect(zoomAt(view, anchor, 100).scale).toBe(4);
    expect(zoomAt(view, anchor, 0).scale).toBe(0.2);
  });
  it('hits crossing segments and isolated dots, but not distant strokes', () => {
    const points = [
      { x: 0, y: -50, pressure: 0.5 },
      { x: 0, y: 50, pressure: 0.5 },
    ];
    const stroke: Stroke = {
      id: 'a',
      points,
      color: '#000',
      size: 4,
      simulatePressure: false,
      bounds: strokeBounds(points, 4),
    };
    expect(hitsStroke(stroke, { x: -50, y: 0 }, { x: 50, y: 0 }, 5)).toBe(true);
    expect(hitsStroke(stroke, { x: 50, y: 100 }, { x: 100, y: 100 }, 5)).toBe(
      false,
    );
    expect(
      hitsStroke(
        { ...stroke, points: [points[0]] },
        { x: 0, y: -50 },
        { x: 0, y: -50 },
        5,
      ),
    ).toBe(true);
  });
  it('undoes and redoes edits, and discards redo after a new edit', () => {
    const { state, input } = setup();
    input.down(pointer(1, 'pen', 10, 10));
    input.up(pointer(1, 'pen', 20, 20));
    const initial: InkHistory = { past: [], present: [], future: [] };
    const drawn = record(initial, state.strokes);
    const erased = record(drawn, []);
    expect(undo(erased).present).toEqual(state.strokes);
    expect(redo(undo(erased)).present).toEqual([]);
    expect(record(undo(erased), state.strokes).future).toEqual([]);
    expect(undo(initial)).toBe(initial);
  });
});
