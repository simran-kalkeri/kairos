// The demo's stand-in for the Kairos API: the same calls and the same answers,
// worked out in the browser. Planning, risk and learning use the backend's own
// engine (backend/src/engine); the rules for tasks, the timer and settings are
// ported from backend/src/routes and backend/src/services. Data is kept in
// localStorage, so it stays on the visitor's machine.
import { isValidTimeZone, validateAvailability } from '@kairos/engine/availability.js';
import { learnBias, normalizeCategory } from '@kairos/engine/estimation.js';
import { findCycle } from '@kairos/engine/graph.js';
import { findSlips, makePlan, trainingSamples } from '@kairos/engine/plan.js';
import { sampleState } from './sample.js';

const KEY = 'kairos-demo-v1';
// Untouched sample data is rebuilt after this long, so its deadlines stay ahead.
const STALE_MS = 6 * 3_600_000;
const STATUSES = ['Open', 'In Progress', 'Done'];
const TRANSITIONS = { Open: ['In Progress', 'Done'], 'In Progress': ['Open', 'Done'], Done: ['Open'] };
const EDITABLE = ['title', 'description', 'category', 'estimateMinutes', 'deadline', 'dependsOn'];

export class DemoError extends Error {}
const fail = (message) => {
  throw new DemoError(message);
};

function visitorTimeZone() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isValidTimeZone(tz) ? tz : 'Asia/Kolkata';
}

let state = null;
let memoryOnly = false;

function read(now) {
  if (state) return state;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.version === 1 && (saved.touched || now - saved.seededAt < STALE_MS)) state = saved;
  } catch {
    memoryOnly = true;
  }
  if (!state) {
    state = sampleState(now, visitorTimeZone());
    write();
  }
  return state;
}

function write() {
  if (memoryOnly) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    memoryOnly = true; // private mode or full storage: keep working for this visit
  }
}

/** Runs a change against the state and saves it, or leaves it untouched if the change fails. */
function change(fn) {
  const now = Date.now();
  const before = JSON.stringify(read(now));
  try {
    const out = fn(state, now);
    state.touched = true;
    write();
    return out;
  } catch (err) {
    state = JSON.parse(before);
    throw err;
  }
}

const findTask = (s, id) => s.tasks.find((t) => t.id === id) ?? fail('Task not found');

function logged(s, now) {
  const out = new Map();
  for (const x of s.sessions) {
    const minutes = Math.max(0, ((x.end ?? now) - x.start) / 60_000);
    out.set(x.task, (out.get(x.task) ?? 0) + minutes);
  }
  return out;
}

const runningSession = (s) => s.sessions.find((x) => x.end === null) ?? null;

function serialize(s, task, now) {
  const minutes = logged(s, now);
  const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    category: task.category,
    estimateMinutes: task.estimateMinutes,
    deadline: iso(task.deadline),
    dependsOn: [...task.dependsOn],
    status: task.status,
    completedAt: iso(task.completedAt),
    createdAt: iso(task.createdAt),
    updatedAt: iso(task.updatedAt),
    loggedMinutes: Math.round((minutes.get(task.id) ?? 0) * 10) / 10,
    timerRunning: runningSession(s)?.task === task.id,
  };
}

/** The editable fields of a request, checked the way the API's model checks them. */
function pickEditable(body) {
  const out = {};
  for (const key of EDITABLE) if (body && Object.hasOwn(body, key)) out[key] = body[key];
  const problems = [];
  if (Object.hasOwn(out, 'title')) {
    out.title = String(out.title ?? '').trim();
    if (!out.title) problems.push('Title is required');
    else if (out.title.length > 200) problems.push('Title must be at most 200 characters');
  }
  if (Object.hasOwn(out, 'description')) {
    out.description = String(out.description ?? '').trim();
    if (out.description.length > 2000) problems.push('Description is too long');
  }
  if (Object.hasOwn(out, 'category')) {
    out.category = normalizeCategory(out.category);
    if (out.category.length > 40) problems.push('Category must be at most 40 characters');
  }
  if (Object.hasOwn(out, 'estimateMinutes')) {
    const v = out.estimateMinutes;
    if (v === '' || v === undefined || v === null) out.estimateMinutes = null;
    else {
      out.estimateMinutes = Number(v);
      if (!Number.isFinite(out.estimateMinutes)) problems.push('estimateMinutes has an invalid value');
      else if (out.estimateMinutes < 1) problems.push('Estimate must be at least 1 minute');
      else if (out.estimateMinutes > 10080) problems.push('Estimate must be at most one week (10080 minutes)');
    }
  }
  if (Object.hasOwn(out, 'deadline')) {
    const v = out.deadline;
    if (v === '' || v === undefined || v === null) out.deadline = null;
    else {
      out.deadline = Date.parse(v);
      if (Number.isNaN(out.deadline)) fail('deadline must be a date');
    }
  }
  if (Object.hasOwn(out, 'dependsOn')) {
    if (!Array.isArray(out.dependsOn)) fail('dependsOn must be a list of task ids');
    out.dependsOn = [...new Set(out.dependsOn.map(String))];
  }
  if (problems.length) fail(problems.join('; '));
  return out;
}

function assertValidDependencies(s, taskId, dependsOn) {
  if (!dependsOn.length) return;
  for (const id of dependsOn) {
    if (taskId && id === taskId) fail('A task cannot depend on itself');
    if (!s.tasks.some((t) => t.id === id)) fail('dependsOn contains a task that does not exist');
  }
  if (!taskId) return;
  const deps = new Map(s.tasks.map((t) => [t.id, t.dependsOn]));
  deps.set(taskId, dependsOn);
  const cycle = findCycle([...deps.keys()], deps);
  if (cycle) {
    const titles = new Map(s.tasks.map((t) => [t.id, t.title]));
    fail(`Dependencies would form a cycle: ${cycle.map((id) => titles.get(id) ?? id).join(' -> ')}`);
  }
}

const unfinished = (s, dependsOn) => s.tasks.filter((t) => dependsOn.includes(t.id) && t.status !== 'Done');

function statusChange(s, task, to, now) {
  if (to === task.status) return {};
  if (!(TRANSITIONS[task.status] ?? []).includes(to)) fail(`Can't move a task from ${task.status} to ${to}`);
  if (to === 'In Progress' || to === 'Done') {
    const blocking = unfinished(s, task.dependsOn);
    if (blocking.length) fail(`Finish ${blocking.map((t) => `"${t.title}"`).join(', ')} first`);
  }
  if (task.status === 'Done') {
    const started = s.tasks.filter((t) => t.dependsOn.includes(task.id) && t.status !== 'Open');
    if (started.length) {
      const list = started.map((t) => `"${t.title}" (${t.status})`).join(', ');
      fail(`${list} ${started.length > 1 ? 'depend' : 'depends'} on this task; reopen ${started.length > 1 ? 'them' : 'it'} first`);
    }
  }
  return { status: to, completedAt: to === 'Done' ? now : null };
}

function stopTimer(s, now, taskId) {
  const running = runningSession(s);
  if (!running || (taskId && running.task !== taskId)) return null;
  running.end = Math.max(now, running.start);
  return running;
}

function describeTimer(s, session) {
  if (!session) return { running: false };
  return {
    running: session.end === null,
    sessionId: session.id,
    taskId: session.task,
    title: s.tasks.find((t) => t.id === session.task)?.title ?? null,
    start: new Date(session.start).toISOString(),
    end: session.end === null ? null : new Date(session.end).toISOString(),
  };
}

function engineTasks(s, now) {
  const minutes = logged(s, now);
  return s.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    category: t.category,
    estimateMinutes: t.estimateMinutes,
    loggedMinutes: minutes.get(t.id) ?? 0,
    deadline: t.deadline,
    dependsOn: t.dependsOn,
    createdAt: t.createdAt,
    completedAt: t.completedAt,
    status: t.status,
  }));
}

function buildPlan(s, now, runs) {
  const tasks = engineTasks(s, now);
  const plan = makePlan({ tasks, settings: s.settings, now, runs, seed: 1 });
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  return {
    ...plan,
    settings: structuredClone(s.settings),
    tasks: plan.tasks.map((t) => ({ ...t, title: titles.get(t.id) })),
    blocks: plan.blocks.map((b) => ({ ...b, title: titles.get(b.taskId) })),
    committedAt: s.snapshot ? s.snapshot.committedAt : null,
    slips: findSlips(plan, s.snapshot?.tasks ?? null).map((x) => ({ ...x, title: titles.get(x.task) })),
  };
}

function intParam(value, min, max, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) fail(`${name} must be a whole number from ${min} to ${max}`);
  return n;
}

const now = () => Date.now();
// Every call answers asynchronously, like the real API.
const answer = (fn) => new Promise((resolve, reject) => {
  try {
    resolve(fn());
  } catch (err) {
    reject(err);
  }
});

export const api = {
  listTasks: () =>
    answer(() => {
      const s = read(now());
      return [...s.tasks].sort((a, b) => b.createdAt - a.createdAt || b.seq - a.seq).map((t) => serialize(s, t, now()));
    }),

  createTask: (body) =>
    answer(() =>
      change((s, at) => {
        const fields = pickEditable({ title: '', ...body });
        assertValidDependencies(s, null, fields.dependsOn ?? []);
        s.nextSeq += 1;
        const task = {
          id: `t${s.nextSeq}`,
          seq: s.nextSeq,
          description: '',
          category: 'general',
          estimateMinutes: null,
          deadline: null,
          dependsOn: [],
          ...fields,
          status: 'Open',
          completedAt: null,
          createdAt: at,
          updatedAt: at,
        };
        s.tasks.push(task);
        return serialize(s, task, at);
      }),
    ),

  updateTask: (id, body) =>
    answer(() =>
      change((s, at) => {
        const task = findTask(s, id);
        const fields = pickEditable(body);
        const hasStatus = body && Object.hasOwn(body, 'status');
        if (hasStatus && !STATUSES.includes(body.status)) fail('Status must be Open, In Progress or Done');
        const from = task.status;
        const to = hasStatus ? body.status : from;
        if (fields.dependsOn) {
          assertValidDependencies(s, task.id, fields.dependsOn);
          if (to !== 'Open') {
            const blocking = unfinished(s, fields.dependsOn);
            if (blocking.length) fail(`${blocking.map((t) => `"${t.title}"`).join(', ')} isn't done, so this ${to} task can't depend on it`);
          }
        }
        Object.assign(task, fields);
        if (hasStatus) Object.assign(task, statusChange(s, task, to, at));
        task.updatedAt = at;
        if (from !== task.status && task.status !== 'In Progress') stopTimer(s, at, task.id);
        return serialize(s, task, at);
      }),
    ),

  deleteTask: (id) =>
    answer(() =>
      change((s) => {
        findTask(s, id);
        s.tasks = s.tasks.filter((t) => t.id !== id);
        s.sessions = s.sessions.filter((x) => x.task !== id);
        for (const t of s.tasks) t.dependsOn = t.dependsOn.filter((d) => d !== id);
        return { message: 'Task deleted' };
      }),
    ),

  logTime: (id, minutes) =>
    answer(() =>
      change((s, at) => {
        const task = findTask(s, id);
        const m = Number(minutes);
        if (!Number.isFinite(m) || m < 1 || m > 1440) fail('minutes must be between 1 and 1440');
        s.nextSession += 1;
        s.sessions.push({ id: `s${s.nextSession}`, task: task.id, start: at - m * 60_000, end: at, source: 'manual' });
        return serialize(s, task, at);
      }),
    ),

  timer: () =>
    answer(() => {
      const s = read(now());
      return describeTimer(s, runningSession(s));
    }),

  startTimer: (taskId) =>
    answer(() =>
      change((s, at) => {
        const task = findTask(s, taskId);
        if (task.status === 'Done') fail('Reopen the task before timing it');
        if (task.status === 'Open') Object.assign(task, statusChange(s, task, 'In Progress', at), { updatedAt: at });
        stopTimer(s, at);
        s.nextSession += 1;
        const session = { id: `s${s.nextSession}`, task: task.id, start: at, end: null, source: 'timer' };
        s.sessions.push(session);
        return describeTimer(s, session);
      }),
    ),

  stopTimer: () =>
    answer(() =>
      change((s, at) => {
        const stopped = stopTimer(s, at);
        if (!stopped) fail('No timer is running');
        return describeTimer(s, stopped);
      }),
    ),

  plan: () => answer(() => buildPlan(read(now()), now(), 2000)),

  commitPlan: () =>
    answer(() =>
      change((s, at) => {
        const plan = buildPlan(s, at, 0);
        s.snapshot = { committedAt: at, tasks: plan.tasks.map((t) => ({ task: t.id, projectedFinish: t.projectedFinish ?? null })) };
        return { committedAt: at, tasks: plan.tasks.length };
      }),
    ),

  insights: () =>
    answer(() => {
      const tasks = engineTasks(read(now()), now());
      const model = learnBias(trainingSamples(tasks));
      const history = tasks
        .filter((t) => t.status === 'Done' && t.estimateMinutes > 0 && t.loggedMinutes > 0)
        .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0))
        .map((t) => ({
          id: t.id,
          title: t.title,
          category: t.category,
          estimateMinutes: t.estimateMinutes,
          actualMinutes: Math.round(t.loggedMinutes * 10) / 10,
          ratio: t.loggedMinutes / t.estimateMinutes,
          completedAt: t.completedAt,
        }));
      const doneWithoutData = tasks.filter((t) => t.status === 'Done' && !(t.estimateMinutes > 0 && t.loggedMinutes > 0)).length;
      return { model, history, doneWithoutData };
    }),

  settings: () => answer(() => structuredClone(read(now()).settings)),

  saveSettings: (body = {}) =>
    answer(() =>
      change((s) => {
        const next = { ...s.settings };
        if (Object.hasOwn(body, 'timezone')) {
          if (typeof body.timezone !== 'string' || !isValidTimeZone(body.timezone)) fail('timezone must be an IANA name such as Asia/Kolkata');
          next.timezone = body.timezone;
        }
        if (Object.hasOwn(body, 'availability')) {
          const errors = validateAvailability(body.availability);
          if (errors.length) fail(errors.join('; '));
          next.availability = body.availability.map(({ day, start, end }) => ({ day, start, end }));
        }
        if (Object.hasOwn(body, 'horizonDays')) next.horizonDays = intParam(body.horizonDays, 1, 60, 'horizonDays');
        if (Object.hasOwn(body, 'minBlockMinutes')) next.minBlockMinutes = intParam(body.minBlockMinutes, 0, 240, 'minBlockMinutes');
        s.settings = next;
        return structuredClone(next);
      }),
    ),

  /** Demo only: throws away every change and starts again from the sample week. */
  resetDemo: () =>
    answer(() => {
      state = sampleState(now(), visitorTimeZone());
      write();
      return { reset: true };
    }),
};
