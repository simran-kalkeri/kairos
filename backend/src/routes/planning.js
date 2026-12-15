import { Router } from 'express';
import { isValidTimeZone, validateAvailability } from '../engine/availability.js';
import { HttpError } from '../middleware/errors.js';
import { Settings } from '../models/settings.js';
import { buildPlan, commitPlan, getSettings, insights } from '../services/planner.js';

const router = Router();

function intParam(value, fallback, min, max, name) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} must be a whole number from ${min} to ${max}`);
  return n;
}

// The plan for your free time, with deadline risk. ?runs=2000&seed=1
router.get('/plan', async (req, res) => {
  const runs = intParam(req.query.runs, 2000, 0, 20000, 'runs');
  const seed = intParam(req.query.seed, 1, 0, 2 ** 31 - 1, 'seed');
  res.json(await buildPlan(req.app.locals.now(), { runs, seed }));
});

// Save the current projected finishes, so later plans can show what slipped.
router.post('/plan/commit', async (req, res) => {
  res.status(201).json(await commitPlan(req.app.locals.now()));
});

router.get('/insights', async (req, res) => {
  res.json(await insights(req.app.locals.now()));
});

router.get('/settings', async (req, res) => {
  res.json(await getSettings());
});

router.put('/settings', async (req, res) => {
  const body = req.body ?? {};
  const update = {};
  if (Object.hasOwn(body, 'timezone')) {
    if (typeof body.timezone !== 'string' || !isValidTimeZone(body.timezone)) throw new HttpError(400, 'timezone must be an IANA name such as Asia/Kolkata');
    update.timezone = body.timezone;
  }
  if (Object.hasOwn(body, 'availability')) {
    const errors = validateAvailability(body.availability);
    if (errors.length) throw new HttpError(400, errors.join('; '), errors);
    update.availability = body.availability.map(({ day, start, end }) => ({ day, start, end }));
  }
  if (Object.hasOwn(body, 'horizonDays')) update.horizonDays = intParam(body.horizonDays, 14, 1, 60, 'horizonDays');
  if (Object.hasOwn(body, 'minBlockMinutes')) update.minBlockMinutes = intParam(body.minBlockMinutes, 25, 0, 240, 'minBlockMinutes');

  await getSettings(); // make sure the document exists
  await Settings.updateOne({ key: 'default' }, { $set: update }, { runValidators: true });
  res.json(await getSettings());
});

export default router;
