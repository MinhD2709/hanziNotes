export interface Point {
  x: number;
  y: number;
}

export interface InkPoint extends Point {
  pressure: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Stroke {
  id: string;
  points: InkPoint[];
  color: string;
  size: number;
  simulatePressure: boolean;
  bounds: Bounds;
}

export interface Viewport extends Point {
  scale: number;
}

export type Tool = 'pen' | 'eraser' | 'pan';
