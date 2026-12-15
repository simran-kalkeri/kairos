// Earliest-deadline-first planning with modified deadlines (Lawler 1973).
//
// Without a minimum block size, the order this produces has the smallest possible
// maximum lateness for one person working through precedence-constrained tasks.
// tests/scheduler.test.js checks that against brute force.

import { modifiedDeadlines, topologicalOrder } from './graph.js';

const MINUTE = 60_000;
const EPS = 1e-9;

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
export function allocate(sequence, intervals, minBlockMinutes = 0) {
  const blocks = [];
  const results = [];
  let idx = 0;
  let cursor = intervals.length ? intervals[0].start : 0;
  const horizonEnd = intervals.length ? intervals[intervals.length - 1].end : -Infinity;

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
    if (deadline !== null) late = fits ? finish > deadline : deadline <= horizonEnd ? true : null;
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
 * @param {{id: string, duration: number, deadline?: number|null, dependsOn?: string[], createdAt?: number}[]} jobs
 *   duration in work minutes, deadline in epoch ms
 * @param {{start: number, end: number}[]} intervals sorted, non-overlapping free time
 */
export function scheduleJobs({ jobs, intervals, minBlockMinutes = 0 }) {
  const normalized = jobs.map((j) => ({ createdAt: 0, deadline: null, dependsOn: [], ...j }));
  const { sequence, modifiedDeadline } = edfOrder(normalized);
  const { blocks, results } = allocate(sequence, intervals, minBlockMinutes);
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
