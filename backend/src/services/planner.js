import { learnBias } from '../engine/estimation.js';
import { findSlips, makePlan, trainingSamples } from '../engine/plan.js';
import { DEFAULT_SETTINGS, PlanSnapshot, Settings } from '../models/settings.js';
import { Task } from '../models/task.js';
import { loggedMinutes } from './tasks.js';

export async function getSettings() {
  const doc = await Settings.findOneAndUpdate(
    { key: 'default' },
    { $setOnInsert: { key: 'default' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();
  return {
    timezone: doc.timezone ?? DEFAULT_SETTINGS.timezone,
    availability: (doc.availability ?? []).map(({ day, start, end }) => ({ day, start, end })),
    horizonDays: doc.horizonDays,
    minBlockMinutes: doc.minBlockMinutes,
  };
}

/** Every task in the shape the engine expects (ids as strings, times in ms). */
export async function engineTasks(now) {
  const [tasks, logged] = await Promise.all([Task.find().lean(), loggedMinutes(now)]);
  return tasks.map((t) => ({
    id: String(t._id),
    title: t.title,
    category: t.category,
    estimateMinutes: t.estimateMinutes ?? null,
    loggedMinutes: logged.get(String(t._id)) ?? 0,
    deadline: t.deadline ? t.deadline.getTime() : null,
    dependsOn: (t.dependsOn ?? []).map(String),
    createdAt: t.createdAt.getTime(),
    completedAt: t.completedAt ? t.completedAt.getTime() : null,
    status: t.status,
  }));
}

export async function buildPlan(now, { runs, seed }) {
  const [tasks, settings, snapshot] = await Promise.all([engineTasks(now), getSettings(), PlanSnapshot.findOne({ key: 'current' }).lean()]);
  const plan = makePlan({ tasks, settings, now, runs, seed });
  const titles = new Map(tasks.map((t) => [t.id, t.title]));
  const committed = snapshot
    ? snapshot.tasks.map((s) => ({ task: String(s.task), projectedFinish: s.projectedFinish ? s.projectedFinish.getTime() : null }))
    : null;
  return {
    ...plan,
    settings,
    tasks: plan.tasks.map((t) => ({ ...t, title: titles.get(t.id) })),
    blocks: plan.blocks.map((b) => ({ ...b, title: titles.get(b.taskId) })),
    committedAt: snapshot ? snapshot.committedAt.getTime() : null,
    slips: findSlips(plan, committed).map((s) => ({ ...s, title: titles.get(s.task) })),
  };
}

export async function commitPlan(now) {
  const plan = await buildPlan(now, { runs: 0 });
  await PlanSnapshot.findOneAndUpdate(
    { key: 'current' },
    {
      key: 'current',
      committedAt: new Date(now),
      tasks: plan.tasks.map((t) => ({ task: t.id, projectedFinish: t.projectedFinish ? new Date(t.projectedFinish) : null })),
    },
    { upsert: true },
  );
  return { committedAt: now, tasks: plan.tasks.length };
}

export async function insights(now) {
  const tasks = await engineTasks(now);
  const samples = trainingSamples(tasks);
  const model = learnBias(samples);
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
}
