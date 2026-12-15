// Synthetic evaluation of Kairos's estimate correction and deadline risk.
//
//   npm run evaluate            (writes ../results/evaluation.json and .md)
//
// Every number this produces comes from SIMULATED users, not real people. The
// simulation deliberately breaks the model's assumptions: biases are shared
// across categories but differ per category, drift over time, and the noise is
// heavy-tailed (Student-t, 3 degrees of freedom) rather than normal.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { biasFor, learnBias, predictiveInterval } from '../src/engine/estimation.js';
import { mulberry32, normal, studentT } from '../src/engine/rng.js';
import { simulateRisk } from '../src/engine/risk.js';
import { workCalendar } from '../src/engine/availability.js';

const CONFIG = {
  seed: 2026,
  users: 300,
  tasksPerUser: 60,
  categoriesPerUser: 4,
  categoryPool: ['assignment', 'reading', 'coding', 'revision', 'admin', 'project', 'lab'],
  userBias: { mean: 0.2, sd: 0.3 }, // log scale: exp(0.2) = 1.22x slower than estimated on average
  categorySpread: 0.25,
  drift: { mean: -0.1, sd: 0.1 }, // change in log bias across the 60 tasks (people improve a little)
  noise: { scale: 0.3, df: 3 },
  risk: { checkpoints: [20, 30, 40, 50], tasksPerWeek: 4, runs: 1000, dailyFreeHours: 2 },
};

const LN125 = Math.log(1.25);
const BUCKETS = [
  [0, 4],
  [5, 14],
  [15, 29],
  [30, 59],
];

const rng = mulberry32(CONFIG.seed);
const gauss = (mean, sd) => mean + sd * normal(rng);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

function makeUser() {
  const cats = [...CONFIG.categoryPool].sort(() => rng() - 0.5).slice(0, CONFIG.categoriesPerUser);
  const weights = cats.map(() => 0.2 + rng());
  const userBias = gauss(CONFIG.userBias.mean, CONFIG.userBias.sd);
  const categories = cats.map((name, i) => ({
    name,
    weight: weights[i],
    bias: userBias + gauss(0, CONFIG.categorySpread),
    drift: gauss(CONFIG.drift.mean, CONFIG.drift.sd),
  }));
  const total = weights.reduce((a, b) => a + b, 0);
  const tasks = [];
  for (let t = 0; t < CONFIG.tasksPerUser; t += 1) {
    let r = rng() * total;
    const cat = categories.find((c) => (r -= c.weight) <= 0) ?? categories[categories.length - 1];
    // People estimate in round numbers.
    const estimate = Math.min(480, Math.max(10, Math.round(Math.exp(gauss(Math.log(60), 0.6)) / 5) * 5));
    const logBias = cat.bias + (cat.drift * t) / CONFIG.tasksPerUser;
    const noise = CONFIG.noise.scale * studentT(rng, CONFIG.noise.df);
    const actual = Math.max(1, Math.round(estimate * Math.exp(logBias + noise)));
    tasks.push({ category: cat.name, estimateMinutes: estimate, actualMinutes: actual });
  }
  return tasks;
}

const absLog = (pred, actual) => Math.abs(Math.log(pred / actual));

function summarize(errors) {
  const s = [...errors].sort((a, b) => a - b);
  const med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return {
    n: s.length,
    medianAbsLogError: round(med, 4),
    meanAbsLogError: round(s.reduce((a, b) => a + b, 0) / s.length, 4),
    within25Percent: round(s.filter((e) => e <= LN125).length / s.length, 4),
  };
}

const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

// ---- 1. Estimate correction, evaluated online (each task predicted from earlier ones only) ----

const users = Array.from({ length: CONFIG.users }, makeUser);
const methods = ['raw', 'globalMultiplier', 'kairos'];
const errors = Object.fromEntries(methods.map((m) => [m, BUCKETS.map(() => [])]));
const coverage = BUCKETS.map(() => ({ inside: 0, n: 0 }));

for (const tasks of users) {
  for (let i = 0; i < tasks.length; i += 1) {
    const history = tasks.slice(0, i);
    const task = tasks[i];
    const b = BUCKETS.findIndex(([lo, hi]) => i >= lo && i <= hi);

    const meanLog = history.length
      ? history.reduce((acc, h) => acc + Math.log(h.actualMinutes / h.estimateMinutes), 0) / history.length
      : 0;
    const model = learnBias(history);
    const preds = {
      raw: task.estimateMinutes,
      globalMultiplier: task.estimateMinutes * Math.exp(meanLog),
      kairos: task.estimateMinutes * biasFor(model, task.category).multiplier,
    };
    for (const m of methods) errors[m][b].push(absLog(preds[m], task.actualMinutes));

    const { low, high } = predictiveInterval(model, task.category, task.estimateMinutes, 0.8);
    coverage[b].n += 1;
    if (task.actualMinutes >= low && task.actualMinutes <= high) coverage[b].inside += 1;
  }
}

const estimation = {
  byHistory: BUCKETS.map(([lo, hi], b) => ({
    tasksOfHistory: `${lo}-${hi}`,
    ...Object.fromEntries(methods.map((m) => [m, summarize(errors[m][b])])),
    kairosInterval80Coverage: round(coverage[b].inside / coverage[b].n, 4),
  })),
  overall: Object.fromEntries(methods.map((m) => [m, summarize(errors[m].flat())])),
};

// ---- 2. Deadline risk calibration ----
// At a few points in each user's history, take the next few tasks as a "week",
// set deadlines relative to the user's own raw estimates, forecast the chance
// of missing each one, then check against the simulated actual durations.

const H = 3_600_000;
const intervals = Array.from({ length: 60 }, (_, d) => ({ start: d * 24 * H, end: d * 24 * H + CONFIG.risk.dailyFreeHours * H }));
const calendar = workCalendar(intervals);
const forecasts = { kairos: [], noLearning: [], rawPlan: [] };
const outcomes = [];

for (const tasks of users) {
  for (const cp of CONFIG.risk.checkpoints) {
    const model = learnBias(tasks.slice(0, cp));
    const week = tasks.slice(cp, cp + CONFIG.risk.tasksPerWeek);
    // Deadlines: where the raw-estimate plan finishes each task, times a random slack.
    let rawWork = 0;
    const withDeadlines = week.map((t, j) => {
      rawWork += t.estimateMinutes;
      return { ...t, id: `t${j}`, deadline: calendar.finishAt(rawWork) * (0.9 + 0.7 * rng()) };
    });
    withDeadlines.sort((a, b) => a.deadline - b.deadline);

    const seqKairos = withDeadlines.map((t) => {
      const bias = biasFor(model, t.category);
      return { id: t.id, baseMinutes: t.estimateMinutes, mu: bias.mu, sigma: bias.predictiveSigma, deadline: t.deadline };
    });
    const seqNoLearning = withDeadlines.map((t) => ({ id: t.id, baseMinutes: t.estimateMinutes, mu: 0, sigma: 0.5, deadline: t.deadline }));
    const seed = Math.floor(rng() * 2 ** 31);
    const k = simulateRisk({ sequence: seqKairos, intervals, runs: CONFIG.risk.runs, seed });
    const n = simulateRisk({ sequence: seqNoLearning, intervals, runs: CONFIG.risk.runs, seed });

    let actualWork = 0;
    let plannedWork = 0;
    for (const t of withDeadlines) {
      actualWork += t.actualMinutes;
      plannedWork += t.estimateMinutes;
      outcomes.push(calendar.finishAt(actualWork) > t.deadline ? 1 : 0);
      forecasts.kairos.push(k.tasks[t.id].probabilityLate);
      forecasts.noLearning.push(n.tasks[t.id].probabilityLate);
      forecasts.rawPlan.push(calendar.finishAt(plannedWork) > t.deadline ? 1 : 0);
    }
  }
}

const brier = (ps) => round(ps.reduce((acc, p, i) => acc + (p - outcomes[i]) ** 2, 0) / ps.length, 4);
const bins = Array.from({ length: 5 }, (_, i) => ({ from: i / 5, to: (i + 1) / 5, forecast: 0, observed: 0, n: 0 }));
forecasts.kairos.forEach((p, i) => {
  const bin = bins[Math.min(4, Math.floor(p * 5))];
  bin.forecast += p;
  bin.observed += outcomes[i];
  bin.n += 1;
});

const risk = {
  forecasts: outcomes.length,
  observedLateRate: round(outcomes.reduce((a, b) => a + b, 0) / outcomes.length, 4),
  brierScore: {
    kairos: brier(forecasts.kairos),
    noLearning: brier(forecasts.noLearning),
    rawPlan: brier(forecasts.rawPlan),
  },
  kairosCalibration: bins.map((b) => ({
    forecastRange: `${b.from.toFixed(1)}-${b.to.toFixed(1)}`,
    n: b.n,
    meanForecast: b.n ? round(b.forecast / b.n, 3) : null,
    observedLateRate: b.n ? round(b.observed / b.n, 3) : null,
  })),
};

// ---- Write results ----

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', '..', 'results');
mkdirSync(outDir, { recursive: true });
const result = { note: 'Synthetic data: simulated users, not real people. See backend/scripts/evaluate.js.', config: CONFIG, estimation, risk };
writeFileSync(join(outDir, 'evaluation.json'), `${JSON.stringify(result, null, 2)}\n`);

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const md = [];
md.push('# Kairos evaluation (synthetic)');
md.push('');
md.push(`Generated by \`npm run evaluate\` in \`backend/\` (seed ${CONFIG.seed}). **All data is simulated:** ${CONFIG.users} synthetic users with ${CONFIG.tasksPerUser} tasks each. Their true biases differ by category, drift over time and have heavy-tailed noise, so the data does not match the model's own assumptions.`);
md.push('');
md.push('## Estimate correction');
md.push('');
md.push('Each task is predicted using only the tasks before it. Error is |ln(predicted / actual)|; "within 25%" means the actual time was between 0.8x and 1.25x the prediction.');
md.push('');
md.push('| Tasks of history | Method | Median error | Within 25% |');
md.push('|---|---|---|---|');
for (const row of estimation.byHistory) {
  for (const m of methods) {
    md.push(`| ${row.tasksOfHistory} | ${m} | ${row[m].medianAbsLogError.toFixed(3)} | ${pct(row[m].within25Percent)} |`);
  }
}
md.push('');
md.push('| Method (all tasks) | Median error | Within 25% |');
md.push('|---|---|---|');
for (const m of methods) md.push(`| ${m} | ${estimation.overall[m].medianAbsLogError.toFixed(3)} | ${pct(estimation.overall[m].within25Percent)} |`);
md.push('');
md.push('Coverage of Kairos\'s 80% interval for the real duration: ' + estimation.byHistory.map((r) => `${r.tasksOfHistory} tasks of history: ${pct(r.kairosInterval80Coverage)}`).join('; ') + '.');
md.push('');
md.push('## Deadline risk');
md.push('');
md.push(`${risk.forecasts} forecasts; ${pct(risk.observedLateRate)} of the tasks were actually late. Brier score (lower is better): Kairos ${risk.brierScore.kairos}, same simulation without learning ${risk.brierScore.noLearning}, a plain plan from raw estimates (late or not) ${risk.brierScore.rawPlan}.`);
md.push('');
md.push('| Kairos forecast | Tasks | Mean forecast | Actually late |');
md.push('|---|---|---|---|');
for (const b of risk.kairosCalibration) md.push(`| ${b.forecastRange} | ${b.n} | ${b.meanForecast ?? '-'} | ${b.observedLateRate ?? '-'} |`);
md.push('');
writeFileSync(join(outDir, 'evaluation.md'), md.join('\n'));

console.log(md.join('\n'));
