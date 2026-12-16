// Monte Carlo deadline risk. Each run draws every task's real duration from its
// learned distribution and works through the planned order in free time.
//
// Simplifications, stated in the README: the order stays fixed within a run
// (no re-planning), and the minimum block size is ignored.

import { workCalendar } from './availability.js';
import { mulberry32, normal } from './rng.js';

function quantile(sorted, q) {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}

/**
 * @param {{id: string, baseMinutes: number, mu: number, sigma: number,
 *          loggedMinutes?: number, deadline?: number|null}[]} sequence in planned order.
 *   A run's duration is baseMinutes * exp(mu + sigma * z), minus time already logged.
 */
export function simulateRisk({ sequence, intervals, runs = 2000, seed = 1, horizonEnd }) {
  const calendar = workCalendar(intervals);
  const end = horizonEnd ?? (intervals.length ? intervals[intervals.length - 1].end : -Infinity);
  const rng = mulberry32(seed);
  const finishes = sequence.map(() => new Float64Array(runs));

  for (let r = 0; r < runs; r += 1) {
    let work = 0;
    sequence.forEach((job, j) => {
      const total = job.baseMinutes * Math.exp(job.mu + job.sigma * normal(rng));
      work += Math.max(total - (job.loggedMinutes ?? 0), 1);
      finishes[j][r] = calendar.finishAt(work);
    });
  }

  const out = {};
  sequence.forEach((job, j) => {
    const sorted = Array.from(finishes[j]).sort((a, b) => a - b);
    const deadline = job.deadline ?? null;
    // A run that doesn't finish inside the plan is late only if the deadline is
    // inside it too; if the deadline is later, that run's outcome is unknown.
    const overflow = sorted.filter((f) => !Number.isFinite(f)).length;
    const unknown = deadline !== null && deadline > end ? overflow : 0;
    const late = deadline === null || unknown === runs ? null : sorted.filter((f) => f > deadline).length - unknown;
    const p50 = quantile(sorted, 0.5);
    const p90 = quantile(sorted, 0.9);
    out[job.id] = {
      probabilityLate: late === null ? null : late / runs,
      probabilityUnknown: deadline === null ? null : unknown / runs,
      p50Finish: Number.isFinite(p50) ? p50 : null,
      p90Finish: Number.isFinite(p90) ? p90 : null,
      probabilityBeyondHorizon: sorted.filter((f) => !Number.isFinite(f)).length / runs,
    };
  });
  return { runs, seed, tasks: out };
}
