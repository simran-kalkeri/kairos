import { describe, expect, it } from 'vitest';
import {
  freeIntervals,
  isValidTimeZone,
  parseHHMM,
  validateAvailability,
  workCalendar,
  zonedToUtc,
} from '../src/engine/availability.js';

const iso = (ms) => new Date(ms).toISOString();

describe('time helpers', () => {
  it('parses HH:MM', () => {
    expect(parseHHMM('00:00')).toBe(0);
    expect(parseHHMM('18:30')).toBe(1110);
    expect(parseHHMM('24:00')).toBe(1440);
    expect(() => parseHHMM('25:00')).toThrow();
    expect(() => parseHHMM('9:00')).toThrow();
  });

  it('converts local wall-clock time to UTC', () => {
    // India is UTC+5:30 all year.
    expect(iso(zonedToUtc(2026, 11, 15, 18 * 60, 'Asia/Kolkata'))).toBe('2026-12-15T12:30:00.000Z');
    // New York: UTC-4 in summer, UTC-5 in winter.
    expect(iso(zonedToUtc(2026, 6, 1, 9 * 60, 'America/New_York'))).toBe('2026-07-01T13:00:00.000Z');
    expect(iso(zonedToUtc(2026, 11, 1, 9 * 60, 'America/New_York'))).toBe('2026-12-01T14:00:00.000Z');
  });

  it('validates timezones and windows', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(validateAvailability([{ day: 1, start: '18:00', end: '22:00' }])).toEqual([]);
    expect(validateAvailability([{ day: 7, start: '18:00', end: '22:00' }])).toHaveLength(1);
    expect(validateAvailability([{ day: 1, start: '22:00', end: '18:00' }])).toHaveLength(1);
    expect(validateAvailability([{ day: 1, start: 'soon', end: '18:00' }])).toHaveLength(1);
    expect(validateAvailability('nope')).toHaveLength(1);
  });
});

describe('freeIntervals', () => {
  const tz = 'Asia/Kolkata';
  // Tuesday 15 Dec 2026, 10:00 IST.
  const from = Date.parse('2026-12-15T04:30:00Z');

  it('expands weekly windows into dated intervals', () => {
    const intervals = freeIntervals({
      availability: [{ day: 2, start: '18:00', end: '20:00' }],
      from,
      horizonDays: 14,
      timeZone: tz,
    });
    expect(intervals.map((iv) => iso(iv.start))).toEqual(['2026-12-15T12:30:00.000Z', '2026-12-22T12:30:00.000Z']);
    expect(intervals[0].end - intervals[0].start).toBe(2 * 3_600_000);
  });

  it('clips a window that has already started and merges overlaps', () => {
    const intervals = freeIntervals({
      availability: [
        { day: 2, start: '09:00', end: '12:00' },
        { day: 2, start: '11:00', end: '13:00' },
      ],
      from,
      horizonDays: 1,
      timeZone: tz,
    });
    expect(intervals).toHaveLength(1);
    expect(iso(intervals[0].start)).toBe('2026-12-15T04:30:00.000Z');
    expect(iso(intervals[0].end)).toBe('2026-12-15T07:30:00.000Z');
  });

  it('stops at the horizon', () => {
    const intervals = freeIntervals({
      availability: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '00:00', end: '24:00' })),
      from,
      horizonDays: 2,
      timeZone: tz,
    });
    const total = intervals.reduce((acc, iv) => acc + iv.end - iv.start, 0);
    expect(total).toBe(2 * 86_400_000);
  });
});

describe('workCalendar', () => {
  const h = 3_600_000;
  const cal = workCalendar([
    { start: 0, end: 2 * h },
    { start: 10 * h, end: 11 * h },
  ]);

  it('maps cumulative work onto free time', () => {
    expect(cal.totalMinutes).toBe(180);
    expect(cal.finishAt(60)).toBe(h);
    expect(cal.finishAt(120)).toBe(2 * h);
    expect(cal.finishAt(150)).toBe(10.5 * h);
    expect(cal.finishAt(181)).toBe(Infinity);
  });
});
