import { describe, expect, it } from 'vitest';
import { CycleError, findCycle, modifiedDeadlines, topologicalOrder } from '../src/engine/graph.js';

const deps = (obj) => new Map(Object.entries(obj));

describe('dependency graph', () => {
  it('orders prerequisites first', () => {
    const order = topologicalOrder(['report', 'notes', 'outline'], deps({ report: ['outline'], outline: ['notes'] }));
    expect(order).toEqual(['notes', 'outline', 'report']);
  });

  it('finds cycles', () => {
    const d = deps({ a: ['b'], b: ['c'], c: ['a'] });
    expect(findCycle(['a', 'b', 'c'], d)).toEqual(['a', 'b', 'c', 'a']);
    expect(() => topologicalOrder(['a', 'b', 'c'], d)).toThrow(CycleError);
    expect(findCycle(['a', 'b'], deps({ a: ['b'] }))).toBeNull();
  });

  it('ignores dependencies outside the set', () => {
    expect(topologicalOrder(['a'], deps({ a: ['gone'] }))).toEqual(['a']);
  });

  it('pulls a prerequisite deadline forward by the dependent work', () => {
    const h = 3_600_000;
    const d = deps({ report: ['research'] });
    const dur = { research: 3 * h, report: 2 * h };
    const deadline = { research: Infinity, report: 10 * h };
    const out = modifiedDeadlines(['research', 'report'], d, (id) => dur[id], (id) => deadline[id]);
    expect(out.get('report')).toBe(10 * h);
    expect(out.get('research')).toBe(8 * h);
  });
});
