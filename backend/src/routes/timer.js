import { Router } from 'express';
import mongoose from 'mongoose';
import { HttpError } from '../middleware/errors.js';
import { Task } from '../models/task.js';
import { WorkSession } from '../models/workSession.js';
import { statusChange, stopTimer } from '../services/tasks.js';

const router = Router();

function describe(session, task) {
  if (!session) return { running: false };
  return {
    running: !session.end,
    sessionId: String(session._id),
    taskId: String(session.task),
    title: task?.title ?? null,
    start: session.start.toISOString(),
    end: session.end ? session.end.toISOString() : null,
  };
}

router.get('/', async (req, res) => {
  const session = await WorkSession.findOne({ end: null }).lean();
  const task = session ? await Task.findById(session.task, { title: 1 }).lean() : null;
  res.json(describe(session, task));
});

// Start timing a task. Stops any other running timer, and moves an Open task to In Progress.
router.post('/start', async (req, res) => {
  const taskId = req.body?.taskId;
  if (!mongoose.isValidObjectId(taskId)) throw new HttpError(400, 'taskId is required');
  const task = await Task.findById(taskId);
  if (!task) throw new HttpError(404, 'Task not found');
  if (task.status === 'Done') throw new HttpError(409, 'Reopen the task before timing it');

  const now = req.app.locals.now();
  if (task.status === 'Open') {
    task.set(await statusChange(task, 'In Progress', now));
    await task.save();
  }
  await stopTimer(now);
  let session;
  try {
    session = await WorkSession.create({ task: task._id, start: new Date(now), source: 'timer', running: true });
  } catch (err) {
    if (err?.code !== 11000) throw err;
    // Another start arrived at the same moment and won (a double click, two tabs).
    const winner = await WorkSession.findOne({ running: true }).lean();
    if (winner && String(winner.task) === String(task._id)) return res.json(describe(winner, task));
    throw new HttpError(409, 'Another timer was started at the same moment. Stop it first.');
  }
  res.status(201).json(describe(session.toObject(), task));
});

router.post('/stop', async (req, res) => {
  const stopped = await stopTimer(req.app.locals.now());
  if (!stopped) throw new HttpError(409, 'No timer is running');
  const task = await Task.findById(stopped.task, { title: 1 }).lean();
  res.json(describe(stopped.toObject(), task));
});

export default router;
