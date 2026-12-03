import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Group, Layer, Stage } from 'react-konva';
import {
  fitContent,
  INITIAL_VIEW,
  intersects,
  toDocument,
  zoomAt,
} from './geometry';
import { record, redo, undo, type InkHistory } from './history';
import { InkInput, type PointerSample } from './input';
import { StrokeShape } from './StrokeShape';
import type { Stroke, Tool, Viewport } from './types';
import './handwriting.css';

interface Props {
  strokes: Stroke[];
  onChange(strokes: Stroke[]): void;
}

export function HandwritingCanvas({
  strokes: initialStrokes,
  onChange,
}: Props) {
  const surface = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1, height: 480 });
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#243c36');
  const [penSize, setPenSize] = useState(4);
  const [fingerDrawing, setFingerDrawing] = useState(false);
  const [view, setView] = useState<Viewport>(INITIAL_VIEW);
  const viewRef = useRef(view);
  const [history, setHistory] = useState<InkHistory>({
    past: [],
    present: initialStrokes,
    future: [],
  });
  const historyRef = useRef(history);
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [removed, setRemoved] = useState(new Set<string>());
  const frame = useRef<number | null>(null);
  const preview = useRef<{ stroke: Stroke | null; removed: Set<string> }>({
    stroke: null,
    removed: new Set(),
  });
  const latest = useRef({ tool, color, penSize, fingerDrawing, onChange });
  latest.current = { tool, color, penSize, fingerDrawing, onChange };

  function updateView(next: Viewport) {
    viewRef.current = next;
    setView(next);
  }

  function updateHistory(next: InkHistory) {
    if (next === historyRef.current) return;
    historyRef.current = next;
    setHistory(next);
    latest.current.onChange(next.present);
  }

  const [input] = useState(
    () =>
      new InkInput({
        options: () => ({
          ...latest.current,
          size: latest.current.penSize,
          strokes: historyRef.current.present,
          view: viewRef.current,
        }),
        viewport: updateView,
        commit: (strokes) => updateHistory(record(historyRef.current, strokes)),
        preview: (stroke, erased) => {
          preview.current = { stroke, removed: erased };
          // Coalesced pointer samples stay outside React; render at most once per frame.
          if (frame.current !== null) return;
          frame.current = requestAnimationFrame(() => {
            frame.current = null;
            const current = preview.current;
            setDraft(
              current.stroke
                ? { ...current.stroke, points: [...current.stroke.points] }
                : null,
            );
            setRemoved(new Set(current.removed));
          });
        },
      }),
  );

  useEffect(() => {
    const element = surface.current!;
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    observer.observe(element);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (input.active) return;
      const bounds = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        updateView(
          zoomAt(
            viewRef.current,
            { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
            viewRef.current.scale * Math.exp(-event.deltaY * 0.01),
          ),
        );
      } else {
        updateView({
          ...viewRef.current,
          x: viewRef.current.x - event.deltaX,
          y: viewRef.current.y - event.deltaY,
        });
      }
    };
    element.addEventListener('wheel', wheel, { passive: false });
    const cancel = () => input.cancel();
    window.addEventListener('blur', cancel);
    return () => {
      observer.disconnect();
      element.removeEventListener('wheel', wheel);
      window.removeEventListener('blur', cancel);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [input]);

  function sample(event: PointerEvent): PointerSample {
    const rect = surface.current!.getBoundingClientRect();
    return {
      id: event.pointerId,
      type: event.pointerType,
      pressure: event.pressure,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    if (input.down(sample(event.nativeEvent)))
      event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const point of samples.length ? samples : [event.nativeEvent])
      input.move(sample(point));
  }

  function changeTool(next: Tool) {
    input.cancel();
    setTool(next);
  }
  function travel(direction: 'undo' | 'redo') {
    input.cancel();
    updateHistory(
      direction === 'undo'
        ? undo(historyRef.current)
        : redo(historyRef.current),
    );
  }

  const topLeft = toDocument({ x: 0, y: 0 }, view);
  const bottomRight = toDocument({ x: size.width, y: size.height }, view);
  const visibleBounds = {
    minX: topLeft.x,
    minY: topLeft.y,
    maxX: bottomRight.x,
    maxY: bottomRight.y,
  };

  return (
    <section className="handwriting" aria-label="Handwriting editor">
      <div className="ink-toolbar" aria-label="Drawing tools">
        <div className="tool-group">
          {(['pen', 'eraser', 'pan'] as const).map((item) => (
            <button
              key={item}
              aria-pressed={tool === item}
              onClick={() => changeTool(item)}
            >
              {item === 'pen'
                ? 'Pen'
                : item === 'eraser'
                  ? 'Stroke eraser'
                  : 'Pan'}
            </button>
          ))}
        </div>
        <label>
          Ink
          <select
            aria-label="Ink color"
            value={color}
            onChange={(event) => setColor(event.target.value)}
          >
            <option value="#243c36">Graphite</option>
            <option value="#245cba">Blue</option>
            <option value="#b33e3e">Red</option>
          </select>
        </label>
        <label>
          Width
          <select
            aria-label="Pen width"
            value={penSize}
            onChange={(event) => setPenSize(Number(event.target.value))}
          >
            <option value="2">Fine</option>
            <option value="4">Medium</option>
            <option value="8">Bold</option>
          </select>
        </label>
        <button disabled={!history.past.length} onClick={() => travel('undo')}>
          Undo
        </button>
        <button
          disabled={!history.future.length}
          onClick={() => travel('redo')}
        >
          Redo
        </button>
        <label className="finger-toggle">
          <input
            type="checkbox"
            checked={fingerDrawing}
            onChange={(event) => {
              input.cancel();
              setFingerDrawing(event.target.checked);
            }}
          />
          Finger drawing
        </label>
      </div>
      <div
        className="ink-surface"
        ref={surface}
        tabIndex={0}
        role="group"
        aria-label="Drawing surface"
        aria-describedby="ink-help"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={(event) => input.up(sample(event.nativeEvent))}
        onPointerCancel={(event) => input.cancel(event.pointerId)}
        onLostPointerCapture={(event) => input.cancel(event.pointerId)}
        onKeyDown={(event) => {
          if (
            (event.metaKey || event.ctrlKey) &&
            event.key.toLowerCase() === 'z'
          ) {
            event.preventDefault();
            travel(event.shiftKey ? 'redo' : 'undo');
          } else if (
            (event.metaKey || event.ctrlKey) &&
            event.key.toLowerCase() === 'y'
          ) {
            event.preventDefault();
            travel('redo');
          } else if (event.key === 'Escape') input.cancel();
        }}
        style={{
          backgroundSize: `${24 * view.scale}px ${24 * view.scale}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
          cursor: tool === 'pan' ? 'grab' : 'crosshair',
        }}
      >
        <div aria-hidden="true" className="ink-stage">
          <Stage width={size.width} height={size.height}>
            <Layer listening={false}>
              <Group
                x={view.x}
                y={view.y}
                scaleX={view.scale}
                scaleY={view.scale}
              >
                {history.present
                  .filter(
                    (stroke) =>
                      !removed.has(stroke.id) &&
                      intersects(stroke.bounds, visibleBounds),
                  )
                  .map((stroke) => (
                    <StrokeShape key={stroke.id} stroke={stroke} />
                  ))}
              </Group>
            </Layer>
            <Layer listening={false}>
              <Group
                x={view.x}
                y={view.y}
                scaleX={view.scale}
                scaleY={view.scale}
              >
                {draft && <StrokeShape stroke={draft} complete={false} />}
              </Group>
            </Layer>
          </Stage>
        </div>
        {!history.present.length && !draft && (
          <div className="ink-empty">
            Room to think.
            <span>Write with your Pencil or mouse. Pan in any direction.</span>
          </div>
        )}
      </div>
      <div className="ink-footer">
        <p id="ink-help">
          {fingerDrawing
            ? 'Finger drawing on. Use two fingers to pan and zoom.'
            : 'Touch pans; two fingers zoom. Pencil and mouse draw.'}{' '}
          Ctrl/⌘ + scroll to zoom.
        </p>
        <div className="zoom-tools">
          <button
            aria-label="Zoom out"
            onClick={() => {
              input.cancel();
              updateView(
                zoomAt(
                  viewRef.current,
                  { x: size.width / 2, y: size.height / 2 },
                  viewRef.current.scale / 1.25,
                ),
              );
            }}
          >
            −
          </button>
          <output aria-label="Canvas zoom">
            {Math.round(view.scale * 100)}%
          </output>
          <button
            aria-label="Zoom in"
            onClick={() => {
              input.cancel();
              updateView(
                zoomAt(
                  viewRef.current,
                  { x: size.width / 2, y: size.height / 2 },
                  viewRef.current.scale * 1.25,
                ),
              );
            }}
          >
            +
          </button>
          <button
            onClick={() => {
              input.cancel();
              updateView(
                fitContent(historyRef.current.present, size.width, size.height),
              );
            }}
          >
            Fit content
          </button>
        </div>
      </div>
    </section>
  );
}
