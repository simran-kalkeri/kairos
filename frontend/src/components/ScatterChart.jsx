import { useRef, useState } from 'react';
import { formatMinutes, formatMultiplier } from '../format.js';

const W = 640;
const H = 340;
const PAD = { top: 16, right: 20, bottom: 44, left: 56 };
const TICKS = [5, 10, 15, 30, 60, 120, 240, 480, 960, 1920];

/** Estimate vs actual time for finished tasks, both on log scales. */
export default function ScatterChart({ points }) {
  const svgRef = useRef(null);
  const [hover, setHover] = useState(null);
  const values = points.flatMap((p) => [p.estimateMinutes, p.actualMinutes]);
  const min = Math.max(1, Math.min(...values) / 1.3);
  const max = Math.max(...values) * 1.3;
  const ticks = TICKS.filter((t) => t >= min && t <= max);
  const sx = (v) => PAD.left + ((Math.log(v) - Math.log(min)) / (Math.log(max) - Math.log(min))) * (W - PAD.left - PAD.right);
  const sy = (v) => H - PAD.bottom - ((Math.log(v) - Math.log(min)) / (Math.log(max) - Math.log(min))) * (H - PAD.top - PAD.bottom);

  const onMove = (e) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    let best = null;
    let bestD = 24 ** 2;
    for (const p of points) {
      const d = (sx(p.estimateMinutes) - mx) ** 2 + (sy(p.actualMinutes) - my) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    setHover(best);
  };

  return (
    <figure className="chart scatter-chart">
      <div className="scatter-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Estimated against actual time for ${points.length} finished tasks`}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t} className="grid">
              <line x1={sx(t)} x2={sx(t)} y1={PAD.top} y2={H - PAD.bottom} />
              <line x1={PAD.left} x2={W - PAD.right} y1={sy(t)} y2={sy(t)} />
              <text x={sx(t)} y={H - PAD.bottom + 18} textAnchor="middle">
                {formatMinutes(t)}
              </text>
              <text x={PAD.left - 8} y={sy(t) + 4} textAnchor="end">
                {formatMinutes(t)}
              </text>
            </g>
          ))}
          <line className="diagonal" x1={sx(min)} y1={sy(min)} x2={sx(max)} y2={sy(max)} />
          <text className="diagonal-label" x={sx(Math.sqrt(min * max) * 1.6) + 10} y={sy(Math.sqrt(min * max) * 1.6) + 16}>
            on estimate
          </text>
          <text className="axis-title" x={(W + PAD.left - PAD.right) / 2} y={H - 6} textAnchor="middle">
            Your estimate
          </text>
          <text className="axis-title" transform={`translate(14 ${(H - PAD.bottom + PAD.top) / 2}) rotate(-90)`} textAnchor="middle">
            Actual time
          </text>
          {points.map((p) => (
            <circle key={p.id} className={`dot${hover?.id === p.id ? ' is-hover' : ''}`} cx={sx(p.estimateMinutes)} cy={sy(p.actualMinutes)} r={hover?.id === p.id ? 6 : 4.5} />
          ))}
        </svg>
        {hover && (
          <div
            className="tooltip scatter-tooltip"
            role="tooltip"
            style={{ left: `${(sx(hover.estimateMinutes) / W) * 100}%`, top: `${(sy(hover.actualMinutes) / H) * 100}%` }}
          >
            <strong>{hover.title}</strong>
            <br />
            {hover.category}: estimated {formatMinutes(hover.estimateMinutes)}, took {formatMinutes(hover.actualMinutes)} ({formatMultiplier(hover.ratio)})
          </div>
        )}
      </div>
      <figcaption className="chart-caption">Each dot is a finished task. Dots above the line took longer than you estimated.</figcaption>
    </figure>
  );
}
