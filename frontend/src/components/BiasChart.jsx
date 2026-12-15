import { useState } from 'react';
import { useCategoryClass } from '../categories.js';
import { formatMultiplier } from '../format.js';

const Z80 = 1.2816;

/**
 * One row per category: a bar from 1× (on estimate) to the learned multiplier,
 * on a log scale so 0.5× and 2× sit the same distance from 1×.
 */
export default function BiasChart({ categories }) {
  const [hover, setHover] = useState(null);
  const catClass = useCategoryClass();
  const rows = Object.entries(categories).map(([name, c]) => ({
    name,
    ...c,
    low: Math.exp(c.mu - Z80 * c.predictiveSigma),
    high: Math.exp(c.mu + Z80 * c.predictiveSigma),
  }));
  const extent = Math.max(2, ...rows.map((r) => Math.max(r.multiplier, 1 / r.multiplier)) ) * 1.1;
  const lo = Math.log(1 / extent);
  const hi = Math.log(extent);
  const x = (v) => ((Math.log(v) - lo) / (hi - lo)) * 100;
  const ticks = [0.5, 1, 2].filter((t) => t >= 1 / extent && t <= extent);

  return (
    <figure className="chart bias-chart">
      <div className="bias-axis" aria-hidden="true">
        {ticks.map((t) => (
          <span key={t} className="bias-tick" style={{ left: `${x(t)}%` }}>
            {t === 1 ? '1× on estimate' : `${t}×`}
          </span>
        ))}
      </div>
      <ul className="bias-rows">
        {rows.map((r) => {
          const a = x(Math.min(1, r.multiplier));
          const b = x(Math.max(1, r.multiplier));
          return (
            <li
              key={r.name}
              className={`bias-row ${catClass(r.name)}`}
              tabIndex={0}
              onMouseEnter={() => setHover(r.name)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(r.name)}
              onBlur={() => setHover(null)}
            >
              <span className="bias-name">
                <span className="cat-dot" aria-hidden="true" />
                {r.name}
              </span>
              <span className="bias-track">
                {ticks.map((t) => (
                  <span key={t} className={`bias-grid${t === 1 ? ' is-one' : ''}`} style={{ left: `${x(t)}%` }} />
                ))}
                <span className={`bias-bar ${r.multiplier >= 1 ? 'is-slow' : 'is-fast'}`} style={{ left: `${a}%`, width: `${Math.max(b - a, 0.6)}%` }} />
                {hover === r.name && (
                  <span className="tooltip" role="tooltip" style={{ left: `${Math.min(Math.max(b, 20), 80)}%` }}>
                    <strong>{r.name}</strong>: usually {formatMultiplier(r.multiplier)} your estimate, from {r.n} {r.n === 1 ? 'task' : 'tasks'}.
                    <br />8 in 10 tasks take {formatMultiplier(r.low)} to {formatMultiplier(r.high)}.
                  </span>
                )}
              </span>
              <span className="bias-value">
                {formatMultiplier(r.multiplier)} <span className="muted">from {r.n}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <figcaption className="chart-caption">
        Bars run from 1× (exactly as estimated) to your learned multiplier. Right of 1× means slower than you estimate. "From" gives how many finished tasks each
        is based on; small categories are pulled towards your overall pace.
      </figcaption>
    </figure>
  );
}
