// Puts the pieces together: learned bias -> durations -> schedule -> risk.
// Pure functions only; the API layer loads the data and calls makePlan().

import { freeIntervals } from './availability.js';
import { biasFor, learnBias, normalizeCategory } from './estimation.js';
import { simulateRisk } from './risk.js';
import { scheduleJobs } from './scheduler.js';

export const DEFAULT_MINUTES = 60;

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Training samples from finished tasks that have both an estimate and logged time. */
export function trainingSamples(tasks) {
  return tasks
    .filter((t) => t.status === 'Done' && t.estimateMinutes > 0 && t.loggedMinutes > 0)
    .map((t) => ({ category: t.category, estimateMinutes: t.estimateMinutes, actualMinutes: t.loggedMinutes }));
}

/**
 * How much work is left on each unfinished task, after correcting your estimate.
 * Tasks with no estimate get the median corrected estimate of those that have one.
 */
export function buildJobs({ tasks, model, minBlockMinutes = 25 }) {
  const open = tasks.filter((t) => t.status !== 'Done');
  const openIds = new Set(open.map((t) => t.id));

  const withEstimate = open
    .filter((t) => t.estimateMinutes > 0)
    .map((t) => t.estimateMinutes * biasFor(model, t.category).multiplier);
  const fallback = withEstimate.length ? median(withEstimate) : DEFAULT_MINUTES;
  const fallbackSource = withEstimate.length ? 'median' : 'default';
  const floor = Math.max(minBlockMinutes, 1);

  return open.map((t) => {
    const bias = biasFor(model, t.category);
    const hasEstimate = t.estimateMinutes > 0;
    const corrected = hasEstimate ? t.estimateMinutes * bias.multiplier : fallback;
    const logged = t.loggedMinutes ?? 0;
    return {
      id: t.id,
      createdAt: t.createdAt ?? 0,
      deadline: t.deadline ?? null,
      dependsOn: (t.dependsOn ?? []).filter((d) => openIds.has(d)),
      duration: Math.max(Math.ceil(corrected - logged), floor),
      category: normalizeCategory(t.category),
      estimateMinutes: hasEstimate ? t.estimateMinutes : null,
      correctedMinutes: corrected,
      loggedMinutes: logged,
      durationSource: hasEstimate ? 'estimate' : fallbackSource,
      // Inputs for the risk simulation.
      baseMinutes: hasEstimate ? t.estimateMinutes : fallback,
      mu: hasEstimate ? bias.mu : 0,
      sigma: bias.predictiveSigma,
      multiplier: bias.multiplier,
      biasSource: bias.source,
    };
  });
}

/**
 * @param {object} input
 * @param {{id, category, estimateMinutes, loggedMinutes, deadline, dependsOn, createdAt, status}[]} input.tasks
 *   times in epoch ms, minutes as numbers
 * @param {{timezone, availability, horizonDays, minBlockMinutes}} input.settings
 * @param {number} input.now epoch ms
 */
export function makePlan({ tasks, settings, now, runs = 2000, seed = 1 }) {
  const model = learnBias(trainingSamples(tasks));
  const intervals = freeIntervals({
    availability: settings.availability,
    from: now,
    horizonDays: settings.horizonDays,
    timeZone: settings.timezone,
  });
  const jobs = buildJobs({ tasks, model, minBlockMinutes: settings.minBlockMinutes });
  const horizonEnd = now + settings.horizonDays * 86_400_000;
  const schedule = scheduleJobs({ jobs, intervals, minBlockMinutes: settings.minBlockMinutes, horizonEnd });

  const byId = new Map(jobs.map((j) => [j.id, j]));
  const sequence = schedule.order.map((id) => byId.get(id));
  const risk = runs > 0 ? simulateRisk({ sequence, intervals, runs, seed, horizonEnd }) : null;

  const freeMinutes = intervals.reduce((acc, iv) => acc + (iv.end - iv.start) / 60_000, 0);
  return {
    generatedAt: now,
    horizon: { from: now, days: settings.horizonDays, freeMinutes },
    freeIntervals: intervals,
    model,
    blocks: schedule.blocks,
    maxLatenessMinutes: schedule.maxLatenessMinutes,
    tasks: schedule.jobs.map((s) => {
      const j = byId.get(s.id);
      return {
        ...s,
        category: j.category,
        estimateMinutes: j.estimateMinutes,
        // Rounded up, like the planned duration, so the two agree when nothing is logged.
        correctedMinutes: Math.ceil(j.correctedMinutes - 1e-9),
        remainingMinutes: j.duration,
        loggedMinutes: j.loggedMinutes,
        durationSource: j.durationSource,
        multiplier: j.multiplier,
        biasSource: j.biasSource,
        risk: risk ? risk.tasks[s.id] : null,
      };
    }),
    risk: risk ? { runs: risk.runs, seed: risk.seed } : null,
  };
}

/** Tasks whose projected finish moved later than in the committed plan. */
export function findSlips(plan, snapshot, toleranceMinutes = 1) {
  if (!snapshot) return [];
  const before = new Map(snapshot.map((s) => [s.task, s.projectedFinish]));
  const slips = [];
  for (const t of plan.tasks) {
    if (!before.has(t.id)) continue;
    const was = before.get(t.id);
    const now = t.projectedFinish;
    if (was === null) continue;
    if (now === null) slips.push({ task: t.id, was, now: null, minutesLater: null });
    else if (now - was > toleranceMinutes * 60_000) slips.push({ task: t.id, was, now, minutesLater: Math.round((now - was) / 60_000) });
  }
  return slips;
}
