import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/engine/rng.js';
import { allocate, edfOrder, planCost, scheduleJobs } from '../src/engine/scheduler.js';

const H = 3_600_000;
const M = 60_000;

describe('scheduleJobs', () => {
  const day = [{ start: 0, end: 8 * H }];

  it('does the earliest deadline first', () => {
    const plan = scheduleJobs({
      jobs: [
        { id: 'late', duration: 60, deadline: 6 * H },
        { id: 'soon', duration: 60, deadline: 2 * H },
        { id: 'none', duration: 60 },
      ],
      intervals: day,
    });
    expect(plan.order).toEqual(['soon', 'late', 'none']);
    expect(plan.blocks[0]).toEqual({ taskId: 'soon', start: 0, end: H });
    expect(plan.jobs.every((j) => j.late === false)).toBe(true);
  });

  it('runs prerequisites first, even when their own deadline is later', () => {
    const plan = scheduleJobs({
      jobs: [
        { id: 'quiz', duration: 60, deadline: 3 * H },
        { id: 'report', duration: 60, deadline: 2 * H, dependsOn: ['research'] },
        { id: 'research', duration: 60, deadline: 5 * H },
      ],
      intervals: day,
    });
    expect(plan.order).toEqual(['research', 'report', 'quiz']);
    const research = plan.jobs.find((j) => j.id === 'research');
    expect(research.modifiedDeadline).toBe(H);
  });

  it('splits work across free intervals', () => {
    const plan = scheduleJobs({
      jobs: [{ id: 'essay', duration: 150 }],
      intervals: [
        { start: 0, end: 2 * H },
        { start: 5 * H, end: 6 * H },
      ],
    });
    expect(plan.blocks).toEqual([
      { taskId: 'essay', start: 0, end: 2 * H },
      { taskId: 'essay', start: 5 * H, end: 5.5 * H },
    ]);
    expect(plan.jobs[0].projectedFinish).toBe(5.5 * H);
  });

  it('skips gaps shorter than the minimum block', () => {
    const { blocks } = allocate(
      [{ id: 'a', duration: 50 }, { id: 'b', duration: 60 }],
      [
        { start: 0, end: 60 * M },
        { start: 2 * H, end: 4 * H },
      ],
      25,
    );
    // After `a` there are 10 free minutes, too short for a 25-minute block.
    expect(blocks).toEqual([
      { taskId: 'a', start: 0, end: 50 * M },
      { taskId: 'b', start: 2 * H, end: 3 * H },
    ]);
  });

  it('flags work that does not fit before its deadline or the horizon', () => {
    const plan = scheduleJobs({
      jobs: [
        { id: 'big', duration: 600, deadline: 4 * H },
        { id: 'later', duration: 60, deadline: 100 * H },
        { id: 'free', duration: 60 },
      ],
      intervals: day,
    });
    const byId = Object.fromEntries(plan.jobs.map((j) => [j.id, j]));
    expect(byId.big.fitsInHorizon).toBe(false);
    expect(byId.big.late).toBe(true);
    expect(byId.later.late).toBeNull();
    expect(byId.free.late).toBe(false);
  });

  it('fills a gap with a task that fits instead of leaving it too short to use', () => {
    // An evening of 3 h, then the next evening. 'outline' has no deadline but
    // must come before 'report'; EDF puts it before 'read', leaving 15 minutes
    // free (under the 25-minute minimum block) and making 'read' late.
    const evening = (d) => ({ start: d * 24 * H, end: d * 24 * H + 3 * H });
    const jobs = [
      { id: 'lab', duration: 107, deadline: 2 * H },
      { id: 'outline', duration: 58 },
      { id: 'read', duration: 61, deadline: 24 * H + H },
      { id: 'report', duration: 214, deadline: 24 * H + 3 * H, dependsOn: ['outline'] },
    ];
    const edf = scheduleJobs({ jobs, intervals: [evening(0), evening(1), evening(2)], minBlockMinutes: 25, improve: false });
    expect(edf.order).toEqual(['lab', 'outline', 'read', 'report']);
    expect(edf.jobs.find((j) => j.id === 'read').late).toBe(true);

    const plan = scheduleJobs({ jobs, intervals: [evening(0), evening(1), evening(2)], minBlockMinutes: 25 });
    expect(plan.order).toEqual(['lab', 'read', 'outline', 'report']);
    expect(plan.jobs.find((j) => j.id === 'read').late).toBe(false);
    expect(plan.maxLatenessMinutes).toBeLessThan(edf.maxLatenessMinutes);
  });

  it('rejects dependency cycles', () => {
    expect(() =>
      scheduleJobs({
        jobs: [
          { id: 'a', duration: 10, dependsOn: ['b'] },
          { id: 'b', duration: 10, dependsOn: ['a'] },
        ],
        intervals: day,
      }),
    ).toThrow(/cycle/);
  });
});

// ---- Optimality: compare with brute force over every valid order ----

function* permutations(items) {
  if (items.length <= 1) {
    yield items;
    return;
  }
  for (let i = 0; i < items.length; i += 1) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const p of permutations(rest)) yield [items[i], ...p];
  }
}

function respectsDependencies(order) {
  const seen = new Set();
  for (const job of order) {
    if ((job.dependsOn ?? []).some((d) => !seen.has(d))) return false;
    seen.add(job.id);
  }
  return true;
}

function maxLateness(order, intervals) {
  const { results } = allocate(order, intervals, 0);
  return Math.max(...results.filter((r) => r.deadline !== null).map((r) => (r.projectedFinish - r.deadline) / M));
}

function randomInstance(rng) {
  const n = 2 + Math.floor(rng() * 5); // 2..6 jobs
  const jobs = [];
  for (let i = 0; i < n; i += 1) {
    const dependsOn = [];
    for (let j = 0; j < i; j += 1) if (rng() < 0.25) dependsOn.push(`j${j}`);
    jobs.push({
      id: `j${i}`,
      duration: 15 + Math.floor(rng() * 12) * 15,
      deadline: rng() < 0.85 ? Math.floor(rng() * 40) * H : null,
      dependsOn,
      createdAt: Math.floor(rng() * 1000),
    });
  }
  // Shuffle so ids don't line up with the dependency order.
  for (let i = jobs.length - 1; i > 0; i -= 1) {
    const k = Math.floor(rng() * (i + 1));
    [jobs[i], jobs[k]] = [jobs[k], jobs[i]];
  }
  const intervals = [];
  let t = Math.floor(rng() * 4) * H;
  for (let i = 0; i < 20; i += 1) {
    const len = (1 + Math.floor(rng() * 4)) * H;
    intervals.push({ start: t, end: t + len });
    t += len + (1 + Math.floor(rng() * 10)) * H;
  }
  return { jobs, intervals };
}

describe('optimality', () => {
  it('matches the brute-force minimum of maximum lateness on 500 random instances', () => {
    const rng = mulberry32(2026);
    let compared = 0;
    for (let trial = 0; trial < 500; trial += 1) {
      const { jobs, intervals } = randomInstance(rng);
      if (!jobs.some((j) => j.deadline !== null)) continue;
      const plan = scheduleJobs({ jobs, intervals, minBlockMinutes: 0 });
      const ours = plan.maxLatenessMinutes;
      let best = Infinity;
      for (const order of permutations(jobs)) {
        if (respectsDependencies(order)) best = Math.min(best, maxLateness(order, intervals));
      }
      expect(ours).toBeCloseTo(best, 6);
      expect(respectsDependencies(plan.order.map((id) => jobs.find((j) => j.id === id)))).toBe(true);
      compared += 1;
    }
    expect(compared).toBeGreaterThan(400);
  });
});

function bestCost(jobs, intervals, minBlock) {
  let best = null;
  for (const order of permutations(jobs)) {
    if (!respectsDependencies(order)) continue;
    const c = planCost(allocate(order, intervals, minBlock).results);
    if (!best || lexLess(c, best)) best = c;
  }
  return best;
}

function lexLess(a, b) {
  for (let i = 0; i < a.length; i += 1) if (Math.abs(a[i] - b[i]) > 1e-6) return a[i] < b[i];
  return false;
}

describe('improving the EDF order', () => {
  const normalize = (jobs) => jobs.map((j) => ({ createdAt: 0, deadline: null, dependsOn: [], ...j }));
  const costOf = (plan, jobs, intervals, minBlock) =>
    planCost(allocate(plan.order.map((id) => jobs.find((j) => j.id === id)), intervals, minBlock).results);

  for (const minBlock of [0, 25]) {
    it(`is never worse than EDF and usually optimal (minimum block ${minBlock} min)`, () => {
      const rng = mulberry32(31 + minBlock);
      let compared = 0;
      let edfOptimal = 0;
      let ourOptimal = 0;
      for (let trial = 0; trial < 300; trial += 1) {
        const { jobs: raw, intervals } = randomInstance(rng);
        if (!raw.some((j) => j.deadline !== null)) continue;
        const jobs = normalize(raw);
        const ours = costOf(scheduleJobs({ jobs, intervals, minBlockMinutes: minBlock }), jobs, intervals, minBlock);
        const edf = planCost(allocate(edfOrder(jobs).sequence, intervals, minBlock).results);
        const best = bestCost(jobs, intervals, minBlock);
        expect(lexLess(edf, ours)).toBe(false); // never worse than EDF
        if (!lexLess(best, edf)) edfOptimal += 1;
        if (!lexLess(best, ours)) ourOptimal += 1;
        compared += 1;
      }
      // Measured on these instances: see the README's scheduler results.
      expect(ourOptimal).toBeGreaterThanOrEqual(edfOptimal);
      expect(ourOptimal / compared).toBeGreaterThan(0.97);
      console.log(`min block ${minBlock}: optimal plans EDF ${edfOptimal}/${compared}, improved ${ourOptimal}/${compared}`);
    });
  }
});

