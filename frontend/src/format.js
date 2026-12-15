export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '-';
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

export function formatDateTime(value, timeZone) {
  if (value === null || value === undefined) return '-';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(value));
}

export function formatTime(value, timeZone) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(value));
}

export function formatDay(value, timeZone) {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone }).format(new Date(value));
}

export function dayKey(value, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(new Date(value));
}

export const formatMultiplier = (x) => `${x.toFixed(2)}×`;
export const formatPercent = (p) => `${Math.round(p * 100)}%`;

/** ISO string -> value for <input type="datetime-local"> in the browser's timezone. */
export function toInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromInputValue(value) {
  return value ? new Date(value).toISOString() : null;
}

/** Risk level for a probability of missing a deadline. Always shown with its label. */
export function riskLevel(p) {
  if (p === null || p === undefined) return null;
  if (p < 0.1) return { key: 'good', label: 'On track' };
  if (p < 0.4) return { key: 'warning', label: 'Watch' };
  if (p < 0.7) return { key: 'serious', label: 'At risk' };
  return { key: 'critical', label: 'Likely late' };
}

/** Minutes after local midnight of an instant, in a timezone. */
export function minuteOfDay(value, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).formatToParts(new Date(value));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return get('hour') * 60 + get('minute');
}

export function parseHHMM(value) {
  if (value === '24:00') return 1440;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function formatShortDay(value, timeZone) {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', timeZone }).format(new Date(value));
}

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
