import { Router } from 'express';
import mongoose from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import { STATUSES, Task } from '../models/task.js';
import { WorkSession } from '../models/workSession.js';
import {
  assertValidDependencies,
  leavesWork,
  loggedMinutes,
  pickEditable,
  runningTaskId,
  serializeTask,
  statusChange,
  stopTimer,
  unfinishedDependencies,
} from '../services/tasks.js';

const router = Router();

router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, 'Invalid task id');
  next();
});

async function loadTask(id) {
  const task = await Task.findById(id);
  if (!task) throw new HttpError(404, 'Task not found');
  return task;
}

async function respond(req, res, task, status = 200) {
  const now = req.app.locals.now();
  const [logged, running] = await Promise.all([loggedMinutes(now, [task._id]), runningTaskId()]);
  res.status(status).json(serializeTask(task, logged, running));
}

// List tasks, newest first. Optional filters: ?status=Open&category=reading
router.get('/', async (req, res) => {
  const filter = {};
  if (req.query.status !== undefined) {
    if (!STATUSES.includes(req.query.status)) throw new HttpError(400, 'status must be Open, In Progress or Done');
    filter.status = req.query.status;
  }
  if (req.query.category) filter.category = String(req.query.category).trim().toLowerCase();
  const now = req.app.locals.now();
  const tasks = await Task.find(filter).sort({ createdAt: -1, _id: -1 });
  const [logged, running] = await Promise.all([loggedMinutes(now, tasks.map((t) => t._id)), runningTaskId()]);
  res.json(tasks.map((t) => serializeTask(t, logged, running)));
});

router.post('/', async (req, res) => {
  const fields = pickEditable(req.body);
  await assertValidDependencies(null, fields.dependsOn ?? []);
  const task = await Task.create(fields);
  await respond(req, res, task, 201);
});

router.get('/:id', async (req, res) => {
  await respond(req, res, await loadTask(req.params.id));
});

// Edit fields and/or change status. Status changes follow TRANSITIONS and
// can't start or finish a task while something it depends on is unfinished.
router.put('/:id', async (req, res) => {
  const task = await loadTask(req.params.id);
  const fields = pickEditable(req.body);
  const hasStatus = req.body && Object.hasOwn(req.body, 'status');
  if (hasStatus && !STATUSES.includes(req.body.status)) throw new HttpError(400, 'Status must be Open, In Progress or Done');
  const from = task.status;
  const to = hasStatus ? req.body.status : from;
  if (fields.dependsOn) {
    await assertValidDependencies(task._id, fields.dependsOn);
    // A started or finished task can't gain a prerequisite that isn't done.
    if (to !== 'Open') {
      const blocking = await unfinishedDependencies({ dependsOn: fields.dependsOn });
      if (blocking.length) {
        throw new HttpError(409, `${blocking.map((t) => `"${t.title}"`).join(', ')} isn't done, so this ${to} task can't depend on it`);
      }
    }
  }
  task.set(fields);
  const now = req.app.locals.now();
  if (hasStatus) task.set(await statusChange(task, to, now));
  await task.save();
  // Only after the change is saved: a rejected request leaves the timer alone.
  if (leavesWork(from, task.status)) await stopTimer(now, task._id);
  await respond(req, res, task);
});

router.delete('/:id', async (req, res) => {
  const task = await loadTask(req.params.id);
  await Promise.all([
    task.deleteOne(),
    WorkSession.deleteMany({ task: task._id }),
    Task.updateMany({ dependsOn: task._id }, { $pull: { dependsOn: task._id } }),
  ]);
  res.json({ message: 'Task deleted' });
});

router.get('/:id/sessions', async (req, res) => {
  await loadTask(req.params.id);
  const sessions = await WorkSession.find({ task: req.params.id }).sort({ start: 1 }).lean();
  res.json(
    sessions.map((s) => ({
      id: String(s._id),
      start: s.start.toISOString(),
      end: s.end ? s.end.toISOString() : null,
      source: s.source,
    })),
  );
});

// Log time worked without the timer: { minutes, endedAt? }
router.post('/:id/sessions', async (req, res) => {
  const task = await loadTask(req.params.id);
  const minutes = Number(req.body?.minutes);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
    throw new HttpError(400, 'minutes must be between 1 and 1440');
  }
  const now = req.app.locals.now();
  const end = req.body?.endedAt ? Date.parse(req.body.endedAt) : now;
  if (Number.isNaN(end)) throw new HttpError(400, 'endedAt must be a date');
  if (end > now) throw new HttpError(400, 'endedAt cannot be in the future');
  await WorkSession.create({ task: task._id, start: new Date(end - minutes * 60_000), end: new Date(end), source: 'manual' });
  await respond(req, res, task, 201);
});

export default router;
