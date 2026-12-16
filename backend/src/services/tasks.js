import mongoose from 'mongoose';
import { findCycle } from '../engine/graph.js';
import { HttpError } from '../middleware/errors.js';
import { Task } from '../models/task.js';
import { WorkSession } from '../models/workSession.js';

export const TRANSITIONS = Object.freeze({
  Open: ['In Progress', 'Done'],
  'In Progress': ['Open', 'Done'],
  Done: ['Open'],
});

const EDITABLE = ['title', 'description', 'category', 'estimateMinutes', 'deadline', 'dependsOn'];

/** Only the fields a client may set; everything else in the body is ignored. */
export function pickEditable(body) {
  const out = {};
  for (const key of EDITABLE) if (body && Object.hasOwn(body, key)) out[key] = body[key];
  if (Object.hasOwn(out, 'estimateMinutes') && (out.estimateMinutes === '' || out.estimateMinutes === undefined)) {
    out.estimateMinutes = null;
  }
  if (Object.hasOwn(out, 'deadline') && (out.deadline === '' || out.deadline === undefined)) out.deadline = null;
  if (Object.hasOwn(out, 'dependsOn')) {
    if (!Array.isArray(out.dependsOn)) throw new HttpError(400, 'dependsOn must be a list of task ids');
    out.dependsOn = [...new Set(out.dependsOn.map(String))];
  }
  if (Object.hasOwn(out, 'deadline') && out.deadline !== null && Number.isNaN(Date.parse(out.deadline))) {
    throw new HttpError(400, 'deadline must be a date');
  }
  return out;
}

/** Dependencies must exist, can't include the task itself and can't form a cycle. */
export async function assertValidDependencies(taskId, dependsOn) {
  if (!dependsOn.length) return;
  for (const id of dependsOn) {
    if (!mongoose.isValidObjectId(id)) throw new HttpError(400, `dependsOn contains an invalid id: ${id}`);
    if (taskId && id === String(taskId)) throw new HttpError(400, 'A task cannot depend on itself');
  }
  const found = await Task.countDocuments({ _id: { $in: dependsOn } });
  if (found !== dependsOn.length) throw new HttpError(400, 'dependsOn contains a task that does not exist');
  if (!taskId) return; // a new task has no dependents yet, so it can't close a cycle

  const all = await Task.find({}, { dependsOn: 1 }).lean();
  const deps = new Map(all.map((t) => [String(t._id), t.dependsOn.map(String)]));
  deps.set(String(taskId), dependsOn);
  const cycle = findCycle([...deps.keys()], deps);
  if (cycle) {
    const titles = new Map((await Task.find({ _id: { $in: cycle } }, { title: 1 }).lean()).map((t) => [String(t._id), t.title]));
    throw new HttpError(400, `Dependencies would form a cycle: ${cycle.map((id) => titles.get(id) ?? id).join(' -> ')}`);
  }
}

export async function unfinishedDependencies(task) {
  if (!task.dependsOn?.length) return [];
  return Task.find({ _id: { $in: task.dependsOn }, status: { $ne: 'Done' } }, { title: 1 }).lean();
}

/**
 * Checks a status change against the rules and returns the fields to set.
 * Doesn't touch the timer: call stopTimer once the change is saved, if the task
 * left In Progress (see leavesWork).
 */
export async function statusChange(task, to, now) {
  if (to === task.status) return {};
  const allowed = TRANSITIONS[task.status] ?? [];
  if (!allowed.includes(to)) {
    throw new HttpError(409, `Can't move a task from ${task.status} to ${to}`);
  }
  if (to === 'In Progress' || to === 'Done') {
    const blocking = await unfinishedDependencies(task);
    if (blocking.length) {
      throw new HttpError(409, `Finish ${blocking.map((t) => `"${t.title}"`).join(', ')} first`);
    }
  }
  if (task.status === 'Done') {
    // Reopening: tasks that depend on this one must not stay started or finished.
    const started = await Task.find({ dependsOn: task._id, status: { $ne: 'Open' } }, { title: 1, status: 1 }).lean();
    if (started.length) {
      const list = started.map((t) => `"${t.title}" (${t.status})`).join(', ');
      throw new HttpError(409, `${list} ${started.length > 1 ? 'depend' : 'depends'} on this task; reopen ${started.length > 1 ? 'them' : 'it'} first`);
    }
  }
  if (to === 'Done') return { status: to, completedAt: new Date(now) };
  return { status: to, completedAt: null };
}

/** True when a status change takes a task out of In Progress, so its timer should stop. */
export function leavesWork(from, to) {
  return from !== to && to !== 'In Progress';
}

export async function stopTimer(now, taskId) {
  const filter = { end: null };
  if (taskId) filter.task = taskId;
  const running = await WorkSession.findOne(filter);
  if (!running) return null;
  running.end = new Date(Math.max(now, running.start.getTime()));
  running.running = undefined;
  await running.save();
  return running;
}

/** Minutes logged per task id, counting a running timer up to `now`. */
export async function loggedMinutes(now, taskIds) {
  const filter = taskIds ? { task: { $in: taskIds } } : {};
  const sessions = await WorkSession.find(filter, { task: 1, start: 1, end: 1 }).lean();
  const out = new Map();
  for (const s of sessions) {
    const end = s.end ? s.end.getTime() : now;
    const minutes = Math.max(0, (end - s.start.getTime()) / 60_000);
    const key = String(s.task);
    out.set(key, (out.get(key) ?? 0) + minutes);
  }
  return out;
}

export function serializeTask(task, logged, runningTaskId) {
  const t = typeof task.toObject === 'function' ? task.toObject() : task;
  const id = String(t._id);
  return {
    id,
    title: t.title,
    description: t.description ?? '',
    category: t.category,
    estimateMinutes: t.estimateMinutes ?? null,
    deadline: t.deadline ? new Date(t.deadline).toISOString() : null,
    dependsOn: (t.dependsOn ?? []).map(String),
    status: t.status,
    completedAt: t.completedAt ? new Date(t.completedAt).toISOString() : null,
    createdAt: new Date(t.createdAt).toISOString(),
    updatedAt: new Date(t.updatedAt).toISOString(),
    loggedMinutes: Math.round((logged.get(id) ?? 0) * 10) / 10,
    timerRunning: runningTaskId === id,
  };
}

export async function runningTaskId() {
  const running = await WorkSession.findOne({ end: null }, { task: 1 }).lean();
  return running ? String(running.task) : null;
}
