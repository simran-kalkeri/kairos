import { describe, expect, it } from 'vitest';
import { assignSlots } from '../categories.js';

describe('category colours', () => {
  it('gives each category its own slot, the same whatever the order', () => {
    const a = assignSlots(['lab', 'reading', 'assignment', 'lab']);
    const b = assignSlots(['assignment', 'lab', 'reading']);
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
    expect(new Set(a.values()).size).toBe(3);
    for (const slot of a.values()) expect(slot).toBeGreaterThanOrEqual(1);
  });

  it('uses grey for categories past the seventh instead of repeating a colour', () => {
    const slots = assignSlots(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
    const values = [...slots.values()];
    expect(new Set(values.filter((v) => v > 0)).size).toBe(7);
    expect(values.filter((v) => v === 0)).toHaveLength(2);
  });
});
