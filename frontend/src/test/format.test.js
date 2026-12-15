import { describe, expect, it } from 'vitest';
import { formatMinutes, fromInputValue, riskLevel, toInputValue } from '../format.js';

describe('format', () => {
  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(60)).toBe('1 h');
    expect(formatMinutes(95.4)).toBe('1 h 35 min');
    expect(formatMinutes(null)).toBe('-');
  });

  it('maps a probability of lateness to a labelled level', () => {
    expect(riskLevel(null)).toBeNull();
    expect(riskLevel(0.05).label).toBe('On track');
    expect(riskLevel(0.2).label).toBe('Watch');
    expect(riskLevel(0.5).label).toBe('At risk');
    expect(riskLevel(0.9).label).toBe('Likely late');
  });

  it('round-trips datetime-local values', () => {
    const iso = new Date(2026, 11, 18, 21, 30).toISOString();
    expect(toInputValue(iso)).toBe('2026-12-18T21:30');
    expect(fromInputValue('2026-12-18T21:30')).toBe(iso);
    expect(fromInputValue('')).toBeNull();
  });
});
