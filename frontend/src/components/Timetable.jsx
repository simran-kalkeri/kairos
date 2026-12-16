import { useCategoryClass } from '../categories.js';
import { dayKey, formatTime, minuteOfDay, riskLevel } from '../format.js';
import Icon from './Icon.jsx';

// Hour height adapts so a week fits in about 620 px: a few evening hours get
// room for titles and times, a long day still fits on screen.
const GRID_PX = 620;
const MIN_HOUR_PX = 44;
const MAX_HOUR_PX = 72;
const LINE_PX = 15;
const DAY_MS = 86_400_000;

/** The calendar days covered by the plan, in order, as { key, at }. */
export function planDays(from, days, timeZone) {
  const seen = new Map();
  for (let t = from; t <= from + days * DAY_MS; t += DAY_MS / 4) {
    const key = dayKey(t, timeZone);
    if (!seen.has(key)) seen.set(key, { key, at: t });
  }
  return [...seen.values()].slice(0, days);
}

function endMinute(start, end, timeZone) {
  // A block or window that ends at midnight ends at minute 1440 of its own day.
  return dayKey(end, timeZone) === dayKey(start, timeZone) ? minuteOfDay(end, timeZone) : 1440;
}

/**
 * One week of the plan as a timetable: free time is clear, the rest is hatched,
 * work blocks sit inside the free time and deadlines are flagged where they fall.
 * Visual only (aria-hidden); the agenda list next to it carries the same plan for
 * screen readers and small screens.
 */
export default function Timetable({ days, freeIntervals, blocks, tasks, timeZone, now, activeTask, onActivate }) {
  const keys = new Set(days.map((d) => d.key));
  const inWeek = (t) => keys.has(dayKey(t, timeZone));

  const windows = freeIntervals.filter((i) => inWeek(i.start));
  const weekBlocks = blocks.filter((b) => inWeek(b.start));
  const deadlines = tasks.filter((t) => t.deadline && inWeek(t.deadline));

  // Show the hours that hold free time or work, rounded out to whole hours.
  let lo = Infinity;
  let hi = -Infinity;
  for (const i of [...windows, ...weekBlocks]) {
    lo = Math.min(lo, minuteOfDay(i.start, timeZone));
    hi = Math.max(hi, endMinute(i.start, i.end, timeZone));
  }
  if (lo === Infinity) {
    lo = 9 * 60;
    hi = 17 * 60;
  }
  lo = Math.floor(lo / 60) * 60;
  hi = Math.ceil(hi / 60) * 60;
  const span = hi - lo;
  const HOUR_PX = Math.round(Math.min(MAX_HOUR_PX, Math.max(MIN_HOUR_PX, GRID_PX / (span / 60))));
  const y = (minute) => ((Math.min(Math.max(minute, lo), hi) - lo) / 60) * HOUR_PX;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => lo + i * 60);
  const today = dayKey(now, timeZone);
  const nowMinute = minuteOfDay(now, timeZone);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const catClass = useCategoryClass();
  const part = (value, options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(new Date(value));

  return (
    <div className="timetable" aria-hidden="true" style={{ '--hours': span / 60, '--hour': `${HOUR_PX}px` }}>
      <div className="tt-axis">
        {hours.map((m) => (
          <span key={m} className="tt-hour" style={{ top: y(m) }}>
            {String(Math.floor(m / 60) % 24).padStart(2, '0')}:00
          </span>
        ))}
      </div>
      {days.map((d) => {
        const isToday = d.key === today;
        return (
          <div key={d.key} className={`tt-day${isToday ? ' is-today' : ''}`}>
            <div className="tt-head">
              <span className="tt-weekday">{isToday ? 'Today' : part(d.at, { weekday: 'short' })}</span>
              <span className="tt-date">{part(d.at, { day: 'numeric' })}</span>
            </div>
            <div className="tt-body">
              {windows
                .filter((i) => dayKey(i.start, timeZone) === d.key)
                .map((i) => (
                  <div
                    key={i.start}
                    className="tt-free"
                    style={{ top: y(minuteOfDay(i.start, timeZone)), height: y(endMinute(i.start, i.end, timeZone)) - y(minuteOfDay(i.start, timeZone)) }}
                  />
                ))}
              {weekBlocks
                .filter((b) => dayKey(b.start, timeZone) === d.key)
                .map((b) => {
                  const task = byId.get(b.taskId);
                  const top = y(minuteOfDay(b.start, timeZone));
                  // 1px inset each side leaves a visible gap between back-to-back blocks.
                  const height = Math.max(y(endMinute(b.start, b.end, timeZone)) - top - 2, 16);
                  const state = activeTask ? (activeTask === b.taskId ? ' is-active' : ' is-dimmed') : '';
                  // The title gets the lines first; the time shows once two title
                  // lines and the time all fit (it's also in the tooltip and the table).
                  const fit = Math.max(1, Math.floor((height - 10) / LINE_PX));
                  const showTime = fit >= 3;
                  const lines = showTime ? fit - 1 : fit;
                  return (
                    <div
                      key={`${b.taskId}-${b.start}`}
                      className={`tt-block ${catClass(task?.category)}${fit > 1 ? '' : ' is-short'}${state}`}
                      style={{ top: top + 1, height, '--lines': lines }}
                      title={`${b.title}, ${formatTime(b.start, timeZone)}–${formatTime(b.end, timeZone)}`}
                      onMouseEnter={() => onActivate(b.taskId)}
                      onMouseLeave={() => onActivate(null)}
                    >
                      <span className="tt-block-title">
                        <span className="tt-order">{task?.order}</span>
                        {b.title}
                      </span>
                      {showTime && (
                        <span className="tt-block-time">
                          {formatTime(b.start, timeZone)}–{formatTime(b.end, timeZone)}
                        </span>
                      )}
                    </div>
                  );
                })}
              {deadlines
                .filter((t) => dayKey(t.deadline, timeZone) === d.key)
                .map((t) => {
                  const level = t.fitsInHorizon ? riskLevel(t.risk?.probabilityLate)?.key ?? 'none' : 'critical';
                  return (
                    <div
                      key={t.id}
                      className={`tt-due tt-due-${level}${activeTask === t.id ? ' is-active' : ''}`}
                      style={{ top: y(minuteOfDay(t.deadline, timeZone)) }}
                      title={`${t.title} is due ${formatTime(t.deadline, timeZone)}`}
                      onMouseEnter={() => onActivate(t.id)}
                      onMouseLeave={() => onActivate(null)}
                    >
                      <span className="tt-due-flag">
                        <Icon name="flag" size={12} />
                        {t.order}
                      </span>
                    </div>
                  );
                })}
              {isToday && nowMinute >= lo && nowMinute <= hi && (
                <div className="tt-now" style={{ top: y(nowMinute) }}>
                  <span className="tt-now-label">{formatTime(now, timeZone)}</span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
