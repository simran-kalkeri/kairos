// Earliest-deadline-first planning with modified deadlines (Lawler 1973),
// then a local search that moves single tasks to better places.
//
// Without a minimum block size, the EDF order has the smallest possible maximum
// lateness for one person working through precedence-constrained tasks. It does
// not minimise how many tasks are late, and with a minimum block size short gaps
// get skipped, so EDF alone can also miss the smallest maximum lateness.
// improveOrder() fixes much of both; it starts from EDF and only accepts strict
// improvements, so it is never worse. tests/scheduler.test.js checks both
// against brute force.

import { modifiedDeadlines, topologicalOrder } from './graph.js';

const MINUTE = 60_000;
const EPS = 1e-9;
// Above this many open tasks, the plan is plain EDF (the search is O(n^3) per pass).
export const MAX_IMPROVE_JOBS = 60;

function compareJobs(a, b, dmod) {
  const da = dmod.get(a.id);
  const db = dmod.get(b.id);
  if (da !== db) return da < db ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The planned order: always the ready job with the earliest modified deadline. */
export function edfOrder(jobs) {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const ids = jobs.map((j) => j.id);
  const deps = new Map(jobs.map((j) => [j.id, (j.dependsOn ?? []).filter((d) => byId.has(d) && d !== j.id)]));
  const topo = topologicalOrder(ids, deps);
  const dmod = modifiedDeadlines(
    topo,
    deps,
    (id) => byId.get(id).duration * MINUTE,
    (id) => byId.get(id).deadline ?? Infinity,
  );

  const waiting = new Map(ids.map((id) => [id, deps.get(id).length]));
  const dependents = new Map(ids.map((id) => [id, []]));
  for (const id of ids) for (const d of deps.get(id)) dependents.get(d).push(id);

  const ready = jobs.filter((j) => waiting.get(j.id) === 0);
  const sequence = [];
  while (ready.length) {
    ready.sort((a, b) => compareJobs(a, b, dmod));
    const job = ready.shift();
    sequence.push(job);
    for (const k of dependents.get(job.id)) {
      waiting.set(k, waiting.get(k) - 1);
      if (waiting.get(k) === 0) ready.push(byId.get(k));
    }
  }
  return { sequence, modifiedDeadline: dmod };
}

/**
 * Pours jobs, in the given order, into free intervals. A block is never shorter
 * than min(minBlockMinutes, work left on the job); shorter gaps are skipped.
 */
export function allocate(sequence, intervals, minBlockMinutes = 0, horizonEnd = null) {
  const blocks = [];
  const results = [];
  let idx = 0;
  let cursor = intervals.length ? intervals[0].start : 0;
  // End of the planning window; defaults to the end of the last free interval.
  const end = horizonEnd ?? (intervals.length ? intervals[intervals.length - 1].end : -Infinity);

  for (const job of sequence) {
    let need = job.duration;
    let firstStart = null;
    let finish = null;
    while (need > EPS && idx < intervals.length) {
      const iv = intervals[idx];
      if (cursor < iv.start) cursor = iv.start;
      const available = (iv.end - cursor) / MINUTE;
      const minChunk = Math.min(minBlockMinutes, need);
      if (available <= EPS || available + EPS < minChunk) {
        idx += 1;
        continue;
      }
      const take = Math.min(available, need);
      const end = cursor + Math.round(take * MINUTE);
      blocks.push({ taskId: job.id, start: cursor, end });
      if (firstStart === null) firstStart = cursor;
      need -= take;
      cursor = end;
      finish = end;
    }
    const fits = need <= EPS;
    const deadline = job.deadline ?? null;
    // Work that doesn't fit finishes after the last free interval: certainly late
    // if the deadline falls inside the plan, unknown (null) if it falls after it.
    let late = false;
    if (deadline !== null) late = fits ? finish > deadline : deadline <= end ? true : null;
    results.push({
      id: job.id,
      plannedStart: firstStart,
      projectedFinish: fits ? finish : null,
      fitsInHorizon: fits,
      deadline,
      latenessMinutes: fits && deadline !== null ? (finish - deadline) / MINUTE : null,
      late,
    });
  }
  return { blocks, results };
}

/**
 * How good a planned order is, compared in this order (lower is better):
 * deadline tasks that don't fit before the end of the plan, the maximum
 * lateness, the number of late tasks, and their total lateness in minutes.
 */
export function planCost(results) {
  let unfit = 0;
  let lmax = -Infinity;
  let late = 0;
  let total = 0;
  for (const r of results) {
    if (r.deadline === null) continue;
    if (r.latenessMinutes === null) {
      if (r.late) unfit += 1;
      continue;
    }
    lmax = Math.max(lmax, r.latenessMinutes);
    if (r.latenessMinutes > EPS) {
      late += 1;
      total += r.latenessMinutes;
    }
  }
  return [unfit, lmax, late, total];
}

function better(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (Math.abs(a[i] - b[i]) > 1e-6) return a[i] < b[i];
  }
  return false;
}

/**
 * Local search from a valid order: repeatedly makes the single move of one
 * task to another position that most improves planCost, keeping every task
 * after the tasks it depends on. Stops when no move helps (or after maxPasses).
 */
export function improveOrder(sequence, intervals, minBlockMinutes = 0, { maxPasses = 50, horizonEnd = null } = {}) {
  let order = [...sequence];
  let cost = planCost(allocate(order, intervals, minBlockMinutes, horizonEnd).results);
  if (order.length > MAX_IMPROVE_JOBS) return order; // keeps planning under ~0.3 s
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let best = null;
    for (let i = 0; i < order.length; i += 1) {
      const job = order[i];
      const deps = new Set(job.dependsOn ?? []);
      // Earliest and latest positions that keep dependencies in order.
      let lo = 0;
      for (let k = i - 1; k >= 0; k -= 1) if (deps.has(order[k].id)) { lo = k + 1; break; }
      let hi = order.length - 1;
      for (let k = i + 1; k < order.length; k += 1) if ((order[k].dependsOn ?? []).includes(job.id)) { hi = k - 1; break; }
      for (let j = lo; j <= hi; j += 1) {
        if (j === i) continue;
        const moved = [...order];
        moved.splice(i, 1);
        moved.splice(j, 0, job);
        const c = planCost(allocate(moved, intervals, minBlockMinutes, horizonEnd).results);
        if (better(c, best ? best.cost : cost)) best = { order: moved, cost: c };
      }
    }
    if (!best) break;
    order = best.order;
    cost = best.cost;
  }
  return order;
}

/**
 * @param {{id: string, duration: number, deadline?: number|null, dependsOn?: string[], createdAt?: number}[]} jobs
 *   duration in work minutes, deadline in epoch ms
 * @param {{start: number, end: number}[]} intervals sorted, non-overlapping free time
 * @param {boolean} improve run improveOrder() after EDF (default true)
 * @param {number|null} horizonEnd end of the planning window (epoch ms); work
 *   that doesn't fit is late for deadlines before it, unknown for later ones
 */
export function scheduleJobs({ jobs, intervals, minBlockMinutes = 0, improve = true, horizonEnd = null }) {
  const normalized = jobs.map((j) => ({ createdAt: 0, deadline: null, dependsOn: [], ...j }));
  const edf = edfOrder(normalized);
  const sequence = improve ? improveOrder(edf.sequence, intervals, minBlockMinutes, { horizonEnd }) : edf.sequence;
  const modifiedDeadline = edf.modifiedDeadline;
  const { blocks, results } = allocate(sequence, intervals, minBlockMinutes, horizonEnd);
  const scheduled = results.filter((r) => r.latenessMinutes !== null);
  return {
    order: sequence.map((j) => j.id),
    blocks,
    jobs: results.map((r, i) => ({
      ...r,
      order: i + 1,
      modifiedDeadline: Number.isFinite(modifiedDeadline.get(r.id)) ? modifiedDeadline.get(r.id) : null,
    })),
    maxLatenessMinutes: scheduled.length ? Math.max(...scheduled.map((r) => r.latenessMinutes)) : null,
  };
}
