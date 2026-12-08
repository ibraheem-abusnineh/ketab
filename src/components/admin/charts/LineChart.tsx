import React from 'react';
import {
  axisDay,
  formatNumber,
  fullDay,
  labelIndexes,
  niceScale,
  SeriesPoint,
} from './chartUtils';

interface LineChartProps {
  data: SeriesPoint[];
  color?: string;
  height?: number;
  area?: boolean;
  valueLabel?: string;
  emptyLabel?: string;
  /** Optional axis titles. */
  xLabel?: string;
  yLabel?: string;
}

const WIDTH = 720;

const LineChart: React.FC<LineChartProps> = ({
  data,
  color = 'var(--admin-maroon)',
  height = 240,
  area = true,
  valueLabel = 'logins',
  emptyLabel = 'لا توجد بيانات في هذه الفترة',
  xLabel,
  yLabel,
}) => {
  // Which point the pointer is nearest to. -1 means nothing is hovered.
  const [active, setActive] = React.useState(-1);

  const PAD = {
    top: 16,
    right: 18,
    bottom: xLabel ? 46 : 34,
    left: yLabel ? 66 : 46,
  };

  if (data.length === 0) {
    return <div className="chart-empty">{emptyLabel}</div>;
  }

  const maxValue = Math.max(...data.map((point) => point.value), 1);
  const { max, ticks } = niceScale(maxValue);
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = height - PAD.top - PAD.bottom;
  const xFor = (index: number) =>
    PAD.left + (data.length === 1 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth);
  const yFor = (value: number) => PAD.top + plotHeight - (value / max) * plotHeight;

  const line = data.map((point, index) => `${xFor(index)},${yFor(point.value)}`).join(' ');
  const areaPath = `M ${xFor(0)},${PAD.top + plotHeight} L ${line
    .split(' ')
    .join(' L ')} L ${xFor(data.length - 1)},${PAD.top + plotHeight} Z`;

  // For date series, label at a constant day step (anchored at the last day)
  // so the gaps between labels are equal instead of arbitrary indexes.
  const isDateSeries = /^\d{4}-\d{2}-\d{2}$/.test(data[0].label);
  let xLabels: number[];
  if (isDateSeries) {
    const candidates = [1, 2, 3, 5, 7, 10, 14, 21, 30, 60, 90];
    const step = candidates.find((value) => Math.ceil(data.length / value) <= 5) || 90;
    const indexes: number[] = [];
    for (let i = data.length - 1; i >= 0; i -= step) indexes.unshift(i);
    xLabels = indexes;
  } else {
    xLabels = labelIndexes(data.length, 5);
  }

  const pointLabel = (index: number) =>
    isDateSeries ? fullDay(data[index].label) : data[index].label;

  /* Hover handling: a full-width transparent band per point means the reader
     gets the value wherever the pointer is, not only exactly on a 3px dot. */
  const bandWidth = data.length > 1 ? plotWidth / (data.length - 1) : plotWidth;
  const handleMove = (event: React.MouseEvent<SVGRectElement>) => {
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;
    // Map the pointer through the SVG's own coordinate matrix rather than
    // assuming the rendered box keeps the viewBox aspect ratio — a caller
    // that pins a height would otherwise snap the crosshair to the wrong point.
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    const ratio = (local.x - PAD.left) / (plotWidth || 1);
    const index = Math.round(ratio * (data.length - 1));
    setActive(Math.min(data.length - 1, Math.max(0, index)));
  };

  const activePoint = active >= 0 && active < data.length ? data[active] : null;
  const activeX = active >= 0 ? xFor(active) : 0;
  const activeY = activePoint ? yFor(activePoint.value) : 0;
  // Keep the tooltip inside the plot.
  const tipWidth = 150;
  const tipX = Math.min(Math.max(activeX - tipWidth / 2, PAD.left), WIDTH - PAD.right - tipWidth);

  return (
    <svg
      className="line-chart"
      viewBox={`0 0 ${WIDTH} ${height}`}
      role="img"
      aria-label={`مخطط خطي لـ${valueLabel} عبر الزمن`}
      onMouseLeave={() => setActive(-1)}
    >
      {ticks.map((tick) => {
        const y = yFor(tick);
        return (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y}
              y2={y}
              stroke="var(--admin-line)"
              strokeWidth="1"
            />
            <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" className="chart-axis-text">
              {formatNumber(tick)}
            </text>
          </g>
        );
      })}

      {area && <path d={areaPath} fill={color} opacity="0.09" stroke="none" />}
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* crosshair for the hovered point */}
      {activePoint && (
        <line
          x1={activeX}
          x2={activeX}
          y1={PAD.top}
          y2={PAD.top + plotHeight}
          stroke="var(--admin-line)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      )}

      {data.map((point, index) => (
        <circle
          key={`${point.label}-${index}`}
          cx={xFor(index)}
          cy={yFor(point.value)}
          r={index === active ? 4.6 : 3.2}
          fill={color}
        />
      ))}

      {/* hover bands — one per point, widths abut so there are no dead zones */}
      {data.map((point, index) => (
        <rect
          key={`band-${point.label}-${index}`}
          x={xFor(index) - bandWidth / 2}
          y={PAD.top}
          width={bandWidth}
          height={plotHeight}
          fill="transparent"
          style={{ cursor: 'pointer' }}
          onMouseEnter={() => setActive(index)}
          onMouseMove={handleMove}
          aria-label={`${pointLabel(index)}: ${formatNumber(point.value)} ${valueLabel}`}
        />
      ))}

      {activePoint && (
        <g pointerEvents="none">
          <rect
            x={tipX}
            y={Math.max(PAD.top, activeY - 46)}
            width={tipWidth}
            height={38}
            rx="6"
            fill="var(--admin-ink)"
            opacity="0.92"
          />
          <text
            x={tipX + tipWidth / 2}
            y={Math.max(PAD.top, activeY - 46) + 16}
            textAnchor="middle"
            className="chart-tooltip-text"
            fill="#fff"
          >
            {pointLabel(active)}
          </text>
          <text
            x={tipX + tipWidth / 2}
            y={Math.max(PAD.top, activeY - 46) + 31}
            textAnchor="middle"
            className="chart-tooltip-text"
            fill="#fff"
            fontWeight="700"
          >
            {`${formatNumber(activePoint.value)} ${valueLabel}`}
          </text>
        </g>
      )}

      {xLabels.map((index) => (
        <text
          key={`x-${index}`}
          x={xFor(index)}
          y={height - (xLabel ? 24 : 10)}
          textAnchor={index === 0 ? 'start' : index === data.length - 1 ? 'end' : 'middle'}
          className="chart-axis-text"
        >
          {axisDay(data[index].label)}
        </text>
      ))}

      {xLabel && (
        <text
          x={PAD.left + plotWidth / 2}
          y={height - 4}
          textAnchor="middle"
          className="chart-axis-title"
        >
          {xLabel}
        </text>
      )}

      {yLabel && (
        <text
          transform={`rotate(-90 14 ${PAD.top + plotHeight / 2})`}
          x={14}
          y={PAD.top + plotHeight / 2}
          textAnchor="middle"
          className="chart-axis-title"
        >
          {yLabel}
        </text>
      )}
    </svg>
  );
};

export default LineChart;
