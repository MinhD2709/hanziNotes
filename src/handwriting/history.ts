import type { Stroke } from './types';

export interface InkHistory {
  past: Stroke[][];
  present: Stroke[];
  future: Stroke[][];
}

export function record(history: InkHistory, next: Stroke[]): InkHistory {
  return {
    past: [...history.past.slice(-49), history.present],
    present: next,
    future: [],
  };
}

export function undo(history: InkHistory): InkHistory {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

export function redo(history: InkHistory): InkHistory {
  if (!history.future.length) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}
