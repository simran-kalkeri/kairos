// Fills an empty database with SAMPLE data so the app has something to show:
// four weeks of finished tasks with logged time, and a week of open work.
//
//   npm run seed:sample            (refuses if there are already tasks)
//   npm run seed:sample -- --reset (deletes all tasks, sessions and the committed plan first)
//
// The history is generated, not real: each category has a made-up bias.

import 'dotenv/config';
import mongoose from 'mongoose';
import { mulberry32, normal } from '../src/engine/rng.js';
import { PlanSnapshot } from '../src/models/settings.js';
import { Task } from '../src/models/task.js';
import { WorkSession } from '../src/models/workSession.js';

const NOTE = 'Sample data from npm run seed:sample';
const DAY = 86_400_000;
const MIN = 60_000;

const CATEGORIES = {
  assignment: { bias: 0.45, titles: ['Algorithms assignment', 'Probability problem set', 'Networks homework', 'Compiler design assignment'] },
  reading: { bias: -0.1, titles: ['Read chapter', 'Read paper notes', 'Skim lecture slides'] },
  coding: { bias: 0.3, titles: ['Fix login bug', 'Write API tests', 'Refactor parser', 'Add search filter'] },
  lab: { bias: 0.2, titles: ['Lab record write-up', 'Lab pre-read', 'Lab viva prep'] },
};

async function main() {
  const reset = process.argv.includes('--reset');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await mongoose.connect(process.env.MONGO_URI);

  if ((await Task.countDocuments()) > 0) {
    if (!reset) throw new Error('The database already has tasks. Run with --reset to replace them with sample data.');
    await Promise.all([Task.deleteMany({}), WorkSession.deleteMany({}), PlanSnapshot.deleteMany({})]);
  }

  const rng = mulberry32(7);
  const now = Date.now();
  const names = Object.keys(CATEGORIES);
  let done = 0;

  for (let i = 0; i < 28; i += 1) {
    const category = names[Math.floor(rng() * names.length)];
    const { bias, titles } = CATEGORIES[category];
    const estimate = [20, 30, 45, 60, 90, 120][Math.floor(rng() * 6)];
    const actual = Math.max(5, Math.round(estimate * Math.exp(bias + 0.25 * normal(rng))));
    const finishedAt = now - (28 - i) * DAY + Math.floor(rng() * 6) * 3_600_000;
    const task = await Task.create({
      title: `${titles[Math.floor(rng() * titles.length)]} ${i + 1}`,
      description: NOTE,
      category,
      estimateMinutes: estimate,
      status: 'Done',
      completedAt: new Date(finishedAt),
    });
    await WorkSession.create({ task: task._id, start: new Date(finishedAt - actual * MIN), end: new Date(finishedAt), source: 'timer' });
    done += 1;
  }

  const at = (days, hour) => {
    const d = new Date(now + days * DAY);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const readings = await Task.create({ title: 'Collect lab readings', description: NOTE, category: 'lab', estimateMinutes: 45, deadline: at(1, 20) });
  await Task.create({ title: 'Write lab record', description: NOTE, category: 'lab', estimateMinutes: 60, deadline: at(1, 22), dependsOn: [readings._id] });
  const outline = await Task.create({ title: 'Outline mini-project report', description: NOTE, category: 'assignment', estimateMinutes: 40 });
  await Task.create({ title: 'Mini-project report', description: NOTE, category: 'assignment', estimateMinutes: 150, deadline: at(2, 21), dependsOn: [outline._id] });
  await Task.create({ title: 'Read chapter on dynamic programming', description: NOTE, category: 'reading', estimateMinutes: 50, deadline: at(2, 19) });
  await Task.create({ title: 'Add search filter to portfolio', description: NOTE, category: 'coding', estimateMinutes: 90 });
  await Task.create({ title: 'Plan next week', description: NOTE, category: 'admin' });

  console.log(`Sample data added: ${done} finished tasks with logged time and 7 open tasks.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err.message);
  await mongoose.disconnect();
  process.exit(1);
});
