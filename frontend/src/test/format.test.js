import { describe, expect, it } from 'vitest';
import { formatMinutes, fromInputValue, minuteOfDay, parseHHMM, riskLevel, toInputValue } from '../format.js';
import { planDays } from '../components/Timetable.jsx';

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

describe('timetable helpers', () => {
  const tz = 'Asia/Kolkata';

  it('reads the minute of the day in the plan timezone', () => {
    // 12:30 UTC is 18:00 in Kolkata.
    expect(minuteOfDay(Date.parse('2026-12-15T12:30:00Z'), tz)).toBe(18 * 60);
    expect(parseHHMM('24:00')).toBe(1440);
    expect(parseHHMM('09:15')).toBe(555);
  });

  it('lists each calendar day of the horizon once, starting today', () => {
    const from = Date.parse('2026-12-15T09:17:00Z'); // 14:47 on 15 Dec in Kolkata
    const days = planDays(from, 14, tz);
    expect(days).toHaveLength(14);
    expect(days[0].key).toBe('2026-12-15');
    expect(days[13].key).toBe('2026-12-28');
    expect(new Set(days.map((d) => d.key)).size).toBe(14);
  });
});
