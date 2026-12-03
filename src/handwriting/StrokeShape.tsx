import { memo, useMemo } from 'react';
import { Path } from 'react-konva';
import { getStroke } from 'perfect-freehand';
import type { Stroke } from './types';

export const StrokeShape = memo(function StrokeShape({
  stroke,
  complete = true,
}: {
  stroke: Stroke;
  complete?: boolean;
}) {
  const path = useMemo(() => {
    const outline = getStroke(
      stroke.points.map((p) => [p.x, p.y, p.pressure]),
      {
        size: stroke.size,
        thinning: 0.5,
        smoothing: 0.5,
        streamline: 0.3,
        simulatePressure: stroke.simulatePressure,
        last: complete,
      },
    );
    if (!outline.length) return '';
    return `M ${outline.map((point) => point.join(' ')).join(' L ')} Z`;
  }, [stroke, complete]);
  return (
    <Path
      data={path}
      fill={stroke.color}
      listening={false}
      perfectDrawEnabled={false}
    />
  );
});
