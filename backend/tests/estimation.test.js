import { describe, expect, it } from 'vitest';
import { biasFor, correctedEstimate, learnBias, normalizeCategory, predictiveInterval } from '../src/engine/estimation.js';

const repeat = (n, row) => Array.from({ length: n }, () => ({ ...row }));

describe('learnBias', () => {
  it('trusts your estimates when there is no history', () => {
    const model = learnBias([]);
    expect(model.overall.n).toBe(0);
    expect(model.overall.multiplier).toBe(1);
    expect(model.overall.sigma).toBeCloseTo(0.5);
    expect(correctedEstimate(model, 'anything', 90)).toBe(90);
  });

  it('learns a consistent bias and approaches it as data grows', () => {
    const few = learnBias(repeat(2, { category: 'assignment', estimateMinutes: 60, actualMinutes: 120 }));
    const many = learnBias(repeat(60, { category: 'assignment', estimateMinutes: 60, actualMinutes: 120 }));
    const fewMult = biasFor(few, 'assignment').multiplier;
    const manyMult = biasFor(many, 'assignment').multiplier;
    expect(fewMult).toBeGreaterThan(1);
    expect(fewMult).toBeLessThan(manyMult);
    expect(manyMult).toBeGreaterThan(1.9);
    expect(manyMult).toBeLessThanOrEqual(2);
  });

  it('keeps categories apart', () => {
    const model = learnBias([
      ...repeat(20, { category: 'Assignment', estimateMinutes: 60, actualMinutes: 90 }),
      ...repeat(20, { category: 'reading', estimateMinutes: 60, actualMinutes: 45 }),
    ]);
    expect(biasFor(model, 'assignment').multiplier).toBeGreaterThan(1.3);
    expect(biasFor(model, 'reading').multiplier).toBeLessThan(0.85);
    expect(Object.keys(model.categories)).toEqual(['assignment', 'reading']);
  });

  it('shrinks a small category towards the overall bias', () => {
    const model = learnBias([
      ...repeat(30, { category: 'coding', estimateMinutes: 60, actualMinutes: 90 }),
      { category: 'admin', estimateMinutes: 60, actualMinutes: 30 },
    ]);
    const admin = biasFor(model, 'admin');
    // One fast admin task should not flip a person who is usually 1.5x slow.
    expect(admin.multiplier).toBeGreaterThan(0.5);
    expect(admin.multiplier).toBeGreaterThan(1);
  });

  it('falls back to the overall bias for a new category, with wider uncertainty', () => {
    const model = learnBias(repeat(10, { category: 'coding', estimateMinutes: 30, actualMinutes: 45 }));
    const unseen = biasFor(model, 'gardening');
    expect(unseen.source).toBe('overall');
    expect(unseen.multiplier).toBeCloseTo(model.overall.multiplier);
    expect(unseen.predictiveSigma).toBeGreaterThan(model.overall.sigma);
  });

  it('ignores samples without a positive estimate and actual time', () => {
    const model = learnBias([
      { category: 'x', estimateMinutes: 0, actualMinutes: 30 },
      { category: 'x', estimateMinutes: 30, actualMinutes: 0 },
      { category: 'x', estimateMinutes: null, actualMinutes: 30 },
      { category: 'x', estimateMinutes: 'abc', actualMinutes: 30 },
    ]);
    expect(model.overall.n).toBe(0);
  });

  it('normalises category names', () => {
    expect(normalizeCategory('  Reading ')).toBe('reading');
    expect(normalizeCategory('')).toBe('general');
    expect(normalizeCategory(undefined)).toBe('general');
  });

  it('gives an ordered predictive interval', () => {
    const model = learnBias(repeat(10, { category: 'coding', estimateMinutes: 30, actualMinutes: 45 }));
    const { low, mid, high } = predictiveInterval(model, 'coding', 60, 0.8);
    expect(low).toBeLessThan(mid);
    expect(mid).toBeLessThan(high);
    expect(() => predictiveInterval(model, 'coding', 60, 0.7)).toThrow();
  });
});
