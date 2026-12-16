// The sample week the demo starts with: four weeks of finished tasks with
// logged time, and a week of open work. Generated, not real: each category has
// a made-up bias, the same way as backend/scripts/seed-sample.js.
import { mulberry32, normal } from '@kairos/engine/rng.js';

const DAY = 86_400_000;
const MIN = 60_000;

const CATEGORIES = {
  assignment: {
    bias: 0.45,
    titles: ['Algorithms assignment', 'Probability problem set', 'Networks homework', 'Compiler design assignment', 'DBMS assignment', 'Statistics worksheet', 'OS problem set', 'Discrete maths homework'],
  },
  reading: {
    bias: -0.1,
    titles: ['Read chapter on graphs', 'Read paper on transformers', 'Skim lecture slides', 'Read chapter on hashing', 'Revise sorting notes', 'Read case study', 'Skim seminar paper', 'Read chapter on trees'],
  },
  coding: {
    bias: 0.3,
    titles: ['Fix login bug', 'Write API tests', 'Refactor parser', 'Add dark mode', 'Set up CI', 'Fix pagination', 'Write README', 'Add form validation'],
  },
  lab: {
    bias: 0.2,
    titles: ['Lab record write-up', 'Lab pre-read', 'Lab viva prep', 'Plot lab results', 'Calibrate sensor readings', 'Write lab conclusion', 'Lab circuit sketch', 'Lab error analysis'],
  },
};

export const DEFAULT_AVAILABILITY = [
  { day: 1, start: '18:00', end: '21:00' },
  { day: 2, start: '18:00', end: '21:00' },
  { day: 3, start: '18:00', end: '21:00' },
  { day: 4, start: '18:00', end: '21:00' },
  { day: 5, start: '18:00', end: '21:00' },
  { day: 6, start: '10:00', end: '13:00' },
  { day: 6, start: '15:00', end: '18:00' },
  { day: 0, start: '15:00', end: '18:00' },
];

/** A fresh demo state, built around `now`, in the visitor's own timezone. */
export function sampleState(now, timeZone) {
  const rng = mulberry32(7);
  const names = Object.keys(CATEGORIES);
  const used = Object.fromEntries(names.map((n) => [n, 0]));
  const tasks = [];
  const sessions = [];
  let seq = 0;
  const id = () => `t${++seq}`;

  const add = (fields, createdAt) => {
    const task = {
      id: id(),
      seq,
      title: fields.title,
      description: fields.description ?? '',
      category: fields.category,
      estimateMinutes: fields.estimateMinutes ?? null,
      deadline: fields.deadline ?? null,
      dependsOn: fields.dependsOn ?? [],
      status: fields.status ?? 'Open',
      completedAt: fields.completedAt ?? null,
      createdAt,
      updatedAt: createdAt,
    };
    tasks.push(task);
    return task;
  };

  for (let i = 0; i < 28; i += 1) {
    const category = names[Math.floor(rng() * names.length)];
    const { bias, titles } = CATEGORIES[category];
    const estimate = [20, 30, 45, 60, 90, 120][Math.floor(rng() * 6)];
    const actual = Math.max(5, Math.round(estimate * Math.exp(bias + 0.25 * normal(rng))));
    const finishedAt = now - (28 - i) * DAY + Math.floor(rng() * 6) * 3_600_000;
    // Same draws as the backend's seed script, so the history matches it; the
    // title skips ahead to one this category hasn't used yet.
    const pick = Math.floor(rng() * titles.length);
    const title = titles[(pick + used[category]) % titles.length];
    used[category] += 1;
    const task = add({ title, category, estimateMinutes: estimate, status: 'Done', completedAt: finishedAt }, finishedAt - actual * MIN - DAY);
    sessions.push({ id: `s${sessions.length + 1}`, task: task.id, start: finishedAt - actual * MIN, end: finishedAt, source: 'timer' });
  }

  const at = (days, hour) => {
    const d = new Date(now + days * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.getTime();
  };
  const made = now - 3_600_000;
  const readings = add({ title: 'Collect lab readings', category: 'lab', estimateMinutes: 45, deadline: at(1, 20) }, made);
  add({ title: 'Write lab record', category: 'lab', estimateMinutes: 60, deadline: at(1, 22), dependsOn: [readings.id] }, made);
  const outline = add({ title: 'Outline mini-project report', category: 'assignment', estimateMinutes: 40 }, made);
  add({ title: 'Mini-project report', description: 'Results, discussion and the demo screenshots.', category: 'assignment', estimateMinutes: 150, deadline: at(2, 21), dependsOn: [outline.id] }, made);
  add({ title: 'Read chapter on dynamic programming', category: 'reading', estimateMinutes: 50, deadline: at(2, 19) }, made);
  add({ title: 'Add search filter to portfolio', category: 'coding', estimateMinutes: 90 }, made);
  add({ title: 'Plan next week', category: 'admin' }, made);

  return {
    version: 1,
    seededAt: now,
    touched: false,
    nextSeq: seq,
    nextSession: sessions.length,
    tasks,
    sessions,
    settings: { timezone: timeZone, availability: DEFAULT_AVAILABILITY.map((w) => ({ ...w })), horizonDays: 14, minBlockMinutes: 25 },
    snapshot: null,
  };
}
