import { describe, expect, it } from 'vitest';
import { findSlips, makePlan } from '../src/engine/plan.js';
import { simulateRisk } from '../src/engine/risk.js';

const H = 3_600_000;

describe('simulateRisk', () => {
  const intervals = [{ start: 0, end: 10 * H }];

  it('is certain when there is no uncertainty', () => {
    const out = simulateRisk({
      sequence: [
        { id: 'a', baseMinutes: 120, mu: 0, sigma: 0, deadline: 3 * H },
        { id: 'b', baseMinutes: 120, mu: 0, sigma: 0, deadline: 3 * H },
      ],
      intervals,
      runs: 50,
    });
    expect(out.tasks.a.probabilityLate).toBe(0);
    expect(out.tasks.b.probabilityLate).toBe(1);
    expect(out.tasks.a.p50Finish).toBe(2 * H);
  });

  it('is reproducible for a seed and sensible in between', () => {
    const sequence = [{ id: 'a', baseMinutes: 120, mu: 0, sigma: 0.5, deadline: 2 * H }];
    const one = simulateRisk({ sequence, intervals, runs: 4000, seed: 7 });
    const two = simulateRisk({ sequence, intervals, runs: 4000, seed: 7 });
    expect(one).toEqual(two);
    // Deadline equals the median duration, so about half the runs are late.
    expect(one.tasks.a.probabilityLate).toBeGreaterThan(0.45);
    expect(one.tasks.a.probabilityLate).toBeLessThan(0.55);
    expect(one.tasks.a.p90Finish).toBeGreaterThan(one.tasks.a.p50Finish);
  });

  it('subtracts time already logged', () => {
    const out = simulateRisk({
      sequence: [{ id: 'a', baseMinutes: 120, mu: 0, sigma: 0, loggedMinutes: 90, deadline: H }],
      intervals,
      runs: 10,
    });
    expect(out.tasks.a.p50Finish).toBe(0.5 * H);
    expect(out.tasks.a.probabilityLate).toBe(0);
  });

  it("doesn't call work that runs past the plan late when the deadline is after it", () => {
    const sequence = [{ id: 'a', baseMinutes: 600, mu: 0, sigma: 0, deadline: 30 * 24 * H }];
    const out = simulateRisk({ sequence, intervals: [{ start: 0, end: H }], runs: 10, horizonEnd: 7 * 24 * H });
    expect(out.tasks.a.probabilityLate).toBeNull();
    expect(out.tasks.a.probabilityUnknown).toBe(1);
    // The same work with a deadline inside the plan is certainly late.
    const inside = simulateRisk({ sequence: [{ ...sequence[0], deadline: 5 * 24 * H }], intervals: [{ start: 0, end: H }], runs: 10, horizonEnd: 7 * 24 * H });
    expect(inside.tasks.a.probabilityLate).toBe(1);
  });
});

describe('makePlan', () => {
  // Tuesday 15 Dec 2026, 10:00 IST.
  const now = Date.parse('2026-12-15T04:30:00Z');
  const settings = {
    timezone: 'Asia/Kolkata',
    availability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '18:00', end: '21:00' })),
    horizonDays: 14,
    minBlockMinutes: 25,
  };
  const history = Array.from({ length: 12 }, (_, i) => ({
    id: `done${i}`,
    status: 'Done',
    category: 'assignment',
    estimateMinutes: 60,
    loggedMinutes: 90,
    dependsOn: [],
  }));

  it('corrects estimates with your history and plans around deadlines', () => {
    const plan = makePlan({
      tasks: [
        ...history,
        { id: 'essay', status: 'Open', category: 'assignment', estimateMinutes: 120, loggedMinutes: 0, deadline: now + 2 * 86_400_000, dependsOn: [] },
        { id: 'read', status: 'Open', category: 'reading', estimateMinutes: 60, loggedMinutes: 0, deadline: null, dependsOn: [] },
        { id: 'misc', status: 'In Progress', category: 'admin', estimateMinutes: null, loggedMinutes: 10, deadline: null, dependsOn: ['read'] },
      ],
      settings,
      now,
      runs: 500,
    });
    const essay = plan.tasks.find((t) => t.id === 'essay');
    expect(essay.order).toBe(1);
    expect(essay.multiplier).toBeGreaterThan(1.3);
    expect(essay.correctedMinutes).toBeGreaterThan(160);
    expect(essay.risk.probabilityLate).toBeGreaterThanOrEqual(0);
    expect(plan.tasks.map((t) => t.id)).toEqual(['essay', 'read', 'misc']);
    const misc = plan.tasks.find((t) => t.id === 'misc');
    expect(misc.durationSource).toBe('median');
    expect(misc.risk.probabilityLate).toBeNull();
    // Blocks fall inside 18:00-21:00 IST = 12:30-15:30 UTC.
    for (const b of plan.blocks) {
      const start = new Date(b.start);
      const minutes = start.getUTCHours() * 60 + start.getUTCMinutes();
      expect(minutes).toBeGreaterThanOrEqual(12 * 60 + 30);
      expect(b.end).toBeGreaterThan(b.start);
    }
    expect(plan.horizon.freeMinutes).toBe(14 * 180);
    expect(plan.freeIntervals).toHaveLength(14);
    expect(plan.freeIntervals[0]).toEqual({ start: Date.parse('2026-12-15T12:30:00Z'), end: Date.parse('2026-12-15T15:30:00Z') });
  });

  it('reports what slipped since the committed plan', () => {
    const plan = { tasks: [{ id: 'a', projectedFinish: 5 * H }, { id: 'b', projectedFinish: null }, { id: 'c', projectedFinish: H }] };
    const slips = findSlips(plan, [
      { task: 'a', projectedFinish: 3 * H },
      { task: 'b', projectedFinish: 2 * H },
      { task: 'c', projectedFinish: 2 * H },
    ]);
    expect(slips).toEqual([
      { task: 'a', was: 3 * H, now: 5 * H, minutesLater: 120 },
      { task: 'b', was: 2 * H, now: null, minutesLater: null },
    ]);
    expect(findSlips(plan, null)).toEqual([]);
  });
});
