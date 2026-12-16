import { describe, expect, it } from 'vitest';
import {
  freeIntervals,
  isValidTimeZone,
  parseHHMM,
  validateAvailability,
  workCalendar,
  zonedParts,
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

  it('handles the days the clocks change', () => {
    // New York, Sunday 8 March 2026: 02:00-03:00 doesn't exist. 02:30 becomes 03:00 EDT.
    expect(iso(zonedToUtc(2026, 2, 8, 150, 'America/New_York'))).toBe('2026-03-08T07:00:00.000Z');
    expect(iso(zonedToUtc(2026, 2, 8, 60, 'America/New_York'))).toBe('2026-03-08T06:00:00.000Z');
    expect(iso(zonedToUtc(2026, 2, 8, 4 * 60, 'America/New_York'))).toBe('2026-03-08T08:00:00.000Z');
    // Sunday 1 November 2026: 01:30 happens twice; the first time (EDT) is used.
    expect(iso(zonedToUtc(2026, 10, 1, 90, 'America/New_York'))).toBe('2026-11-01T05:30:00.000Z');
    // Berlin, 29 March 2026: 02:30 doesn't exist and becomes 03:00 CEST; 25 October: 02:30 is first in CEST.
    expect(iso(zonedToUtc(2026, 2, 29, 150, 'Europe/Berlin'))).toBe('2026-03-29T01:00:00.000Z');
    expect(iso(zonedToUtc(2026, 9, 25, 150, 'Europe/Berlin'))).toBe('2026-10-25T00:30:00.000Z');
    // A window 02:30-04:00 on that New York day holds one hour (it used to give 90 minutes).
    const day = Date.parse('2026-03-08T05:00:00Z'); // midnight EST
    const ivs = freeIntervals({ availability: [{ day: 0, start: '02:30', end: '04:00' }], from: day, horizonDays: 1, timeZone: 'America/New_York' });
    expect(ivs.map((iv) => (iv.end - iv.start) / 60_000)).toEqual([60]);
    expect(iso(ivs[0].start)).toBe('2026-03-08T07:00:00.000Z');
  });

  it('gives back the wall-clock time asked for whenever it exists, all year', () => {
    const zones = ['America/New_York', 'Europe/Berlin', 'Australia/Sydney', 'Asia/Kolkata', 'America/Santiago'];
    for (const tz of zones) {
      for (let d = 0; d < 365; d += 1) {
        const date = new Date(Date.UTC(2026, 0, 1 + d));
        for (const minute of [0, 30, 90, 150, 210, 1410]) {
          const ms = zonedToUtc(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), minute, tz);
          const p = zonedParts(ms, tz);
          const got = Date.UTC(p.year, p.month, p.day) + (p.hour * 60 + p.minute) * 60_000;
          const want = date.getTime() + minute * 60_000;
          // Equal, or the time was skipped and we landed just after the jump.
          if (got !== want) {
            expect(got).toBeGreaterThan(want);
            expect(got - want).toBeLessThanOrEqual(60 * 60_000);
          }
        }
      }
    }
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
