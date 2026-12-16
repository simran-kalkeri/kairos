// Turns weekly free-time windows (e.g. Monday 18:00-22:00) into concrete free
// intervals, in the user's timezone, and maps an amount of work onto them.

const MINUTE = 60_000;
const DAY = 86_400_000;

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function parseHHMM(value) {
  if (value === '24:00') return 1440;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value));
  if (!m) throw new Error(`Invalid time "${value}", expected HH:MM`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Returns a list of problems; empty when the windows are valid. */
export function validateAvailability(windows) {
  if (!Array.isArray(windows)) return ['Availability must be a list of windows'];
  const errors = [];
  windows.forEach((w, i) => {
    if (!w || !Number.isInteger(w.day) || w.day < 0 || w.day > 6) {
      errors.push(`Window ${i + 1}: day must be 0 (Sunday) to 6 (Saturday)`);
      return;
    }
    try {
      if (parseHHMM(w.end) <= parseHHMM(w.start)) errors.push(`Window ${i + 1}: end must be after start`);
    } catch (err) {
      errors.push(`Window ${i + 1}: ${err.message}`);
    }
  });
  return errors;
}

const partsFormatters = new Map();
function partsFormatter(timeZone) {
  if (!partsFormatters.has(timeZone)) {
    partsFormatters.set(
      timeZone,
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }
  return partsFormatters.get(timeZone);
}

/** Wall-clock parts of an instant in a timezone. */
export function zonedParts(ms, timeZone) {
  const p = Object.fromEntries(
    partsFormatter(timeZone)
      .formatToParts(new Date(ms))
      .map((x) => [x.type, x.value]),
  );
  return {
    year: Number(p.year),
    month: Number(p.month) - 1,
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

function offsetMinutes(ms, timeZone) {
  const p = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month, p.day, p.hour, p.minute, p.second);
  return (asUtc - (ms - (ms % 1000))) / MINUTE;
}

/**
 * UTC instant of a wall-clock time (minutes after midnight) on a local date.
 * On the days the clocks change: a time that happens twice (clocks going back)
 * is its first occurrence, and a time that doesn't exist (clocks going forward)
 * is the moment of the change, so a window 02:30-04:00 on a day that skips
 * 02:00-03:00 holds the hour 03:00-04:00.
 */
export function zonedToUtc(year, month, day, minuteOfDay, timeZone) {
  const wall = Date.UTC(year, month, day) + minuteOfDay * MINUTE;
  const before = offsetMinutes(wall - DAY, timeZone);
  const after = offsetMinutes(wall + DAY, timeZone);
  if (before === after) return wall - before * MINUTE;
  const early = wall - before * MINUTE;
  const late = wall - after * MINUTE;
  const earlyOk = offsetMinutes(early, timeZone) === before;
  const lateOk = offsetMinutes(late, timeZone) === after;
  if (earlyOk && lateOk) return Math.min(early, late);
  if (earlyOk) return early;
  if (lateOk) return late;
  // In the gap: find the first minute on the new offset.
  let lo = Math.min(early, late);
  let hi = Math.max(early, late);
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
    if (offsetMinutes(mid, timeZone) === after) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Free intervals from `from` until `from + horizonDays`, sorted and merged.
 * @returns {{start: number, end: number}[]} epoch milliseconds
 */
export function freeIntervals({ availability, from, horizonDays, timeZone }) {
  const limit = from + horizonDays * DAY;
  const today = zonedParts(from, timeZone);
  const raw = [];
  for (let i = 0; i <= horizonDays; i += 1) {
    const date = new Date(Date.UTC(today.year, today.month, today.day + i));
    const [y, m, d, weekday] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCDay()];
    for (const w of availability) {
      if (w.day !== weekday) continue;
      const start = Math.max(zonedToUtc(y, m, d, parseHHMM(w.start), timeZone), from);
      const end = Math.min(zonedToUtc(y, m, d, parseHHMM(w.end), timeZone), limit);
      if (end > start) raw.push({ start, end });
    }
  }
  raw.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const iv of raw) {
    const last = merged[merged.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else merged.push({ ...iv });
  }
  return merged;
}

/**
 * Maps cumulative work (minutes) onto free time. `finishAt(w)` is the instant at
 * which `w` minutes of work are done if you work through every free interval in order.
 */
export function workCalendar(intervals) {
  const cumulative = [];
  let total = 0;
  for (const iv of intervals) {
    total += (iv.end - iv.start) / MINUTE;
    cumulative.push(total);
  }
  return {
    totalMinutes: total,
    finishAt(work) {
      if (intervals.length === 0 || work > total + 1e-9) return Infinity;
      if (work <= 0) return intervals[0].start;
      let lo = 0;
      let hi = cumulative.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumulative[mid] >= work) hi = mid;
        else lo = mid + 1;
      }
      const before = lo === 0 ? 0 : cumulative[lo - 1];
      return intervals[lo].start + (work - before) * MINUTE;
    },
  };
}
