// API tests against the real routes and an in-memory MongoDB.
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

let mongo;
let clock;
let app;
const MIN = 60_000;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  // Tuesday 15 Dec 2026, 10:00 IST.
  clock = Date.parse('2026-12-15T04:30:00Z');
  app = createApp({ now: () => clock });
});

const create = (body) => request(app).post('/tasks').send(body);

describe('health', () => {
  it('reports the database state', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });
});

describe('tasks', () => {
  it('creates a task with only the allowed fields', async () => {
    const res = await create({
      title: '  Write report ',
      category: 'Assignment',
      estimateMinutes: 90,
      deadline: '2026-12-18T12:00:00Z',
      status: 'Done',
      _id: '000000000000000000000001',
      isAdmin: true,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: 'Write report',
      category: 'assignment',
      estimateMinutes: 90,
      deadline: '2026-12-18T12:00:00.000Z',
      status: 'Open',
      loggedMinutes: 0,
      timerRunning: false,
    });
    expect(res.body.id).not.toBe('000000000000000000000001');
    expect(res.body).not.toHaveProperty('isAdmin');
  });

  it('validates input', async () => {
    expect((await create({})).status).toBe(400);
    expect((await create({ title: 'x', estimateMinutes: 0 })).status).toBe(400);
    expect((await create({ title: 'x', estimateMinutes: 'lots' })).status).toBe(400);
    expect((await create({ title: 'x', deadline: 'someday' })).status).toBe(400);
    expect((await create({ title: 'x', dependsOn: 'abc' })).status).toBe(400);
    expect((await create({ title: 'x', dependsOn: ['abc'] })).status).toBe(400);
    expect((await create({ title: 'x', dependsOn: ['000000000000000000000001'] })).status).toBe(400);
    const bad = await request(app).post('/tasks').set('Content-Type', 'application/json').send('{not json');
    expect(bad.status).toBe(400);
  });

  it('lists newest first and filters', async () => {
    await create({ title: 'first', category: 'reading' });
    clock += MIN;
    await create({ title: 'second', category: 'coding' });
    const all = await request(app).get('/tasks');
    expect(all.body.map((t) => t.title)).toEqual(['second', 'first']);
    const reading = await request(app).get('/tasks?category=Reading');
    expect(reading.body.map((t) => t.title)).toEqual(['first']);
    expect((await request(app).get('/tasks?status=Open')).body).toHaveLength(2);
    expect((await request(app).get('/tasks?status=Banana')).status).toBe(400);
  });

  it('answers 400 for a malformed id and 404 for a missing one', async () => {
    expect((await request(app).get('/tasks/not-an-id')).status).toBe(400);
    expect((await request(app).delete('/tasks/not-an-id')).status).toBe(400);
    expect((await request(app).get('/tasks/000000000000000000000001')).status).toBe(404);
    expect((await request(app).put('/tasks/000000000000000000000001').send({ title: 'x' })).status).toBe(404);
  });

  it('edits fields with validation', async () => {
    const { body: task } = await create({ title: 'Draft', estimateMinutes: 30 });
    const ok = await request(app).put(`/tasks/${task.id}`).send({ title: 'Final draft', estimateMinutes: '', deadline: '' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ title: 'Final draft', estimateMinutes: null, deadline: null });
    expect((await request(app).put(`/tasks/${task.id}`).send({ title: '' })).status).toBe(400);
    expect((await request(app).put(`/tasks/${task.id}`).send({ status: 'Banana' })).status).toBe(400);
  });

  it('follows the status rules', async () => {
    const { body: t } = await create({ title: 'Task' });
    const put = (status) => request(app).put(`/tasks/${t.id}`).send({ status });
    expect((await put('In Progress')).body.status).toBe('In Progress');
    const done = await put('Done');
    expect(done.body.status).toBe('Done');
    expect(done.body.completedAt).toBe(new Date(clock).toISOString());
    expect((await put('In Progress')).status).toBe(409);
    const reopened = await put('Open');
    expect(reopened.body).toMatchObject({ status: 'Open', completedAt: null });
  });

  it('blocks starting or finishing a task until its dependencies are done', async () => {
    const { body: notes } = await create({ title: 'Collect notes' });
    const { body: report } = await create({ title: 'Write report', dependsOn: [notes.id] });
    const blocked = await request(app).put(`/tasks/${report.id}`).send({ status: 'Done' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toContain('Collect notes');
    expect((await request(app).post('/timer/start').send({ taskId: report.id })).status).toBe(409);
    await request(app).put(`/tasks/${notes.id}`).send({ status: 'Done' });
    expect((await request(app).put(`/tasks/${report.id}`).send({ status: 'Done' })).status).toBe(200);
  });

  it('keeps dependencies consistent when they are edited or a prerequisite is reopened', async () => {
    const { body: a } = await create({ title: 'A' });
    const { body: b } = await create({ title: 'B' });
    await request(app).put(`/tasks/${b.id}`).send({ status: 'Done' });
    // A finished task can't gain a prerequisite that isn't done...
    const add = await request(app).put(`/tasks/${b.id}`).send({ dependsOn: [a.id] });
    expect(add.status).toBe(409);
    // ...unless it is reopened in the same change.
    expect((await request(app).put(`/tasks/${b.id}`).send({ dependsOn: [a.id], status: 'Open' })).status).toBe(200);
    await request(app).put(`/tasks/${a.id}`).send({ status: 'Done' });
    await request(app).put(`/tasks/${b.id}`).send({ status: 'Done' });
    // Reopening A would leave B finished on top of unfinished work.
    const reopen = await request(app).put(`/tasks/${a.id}`).send({ status: 'Open' });
    expect(reopen.status).toBe(409);
    expect(reopen.body.error).toMatch(/"B" \(Done\)/);
  });

  it('answers 413 for an oversized body', async () => {
    const res = await create({ title: 'Big', description: 'x'.repeat(300_000) });
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/too large/);
  });

  it('rejects self-dependencies and cycles', async () => {
    const { body: a } = await create({ title: 'A' });
    const { body: b } = await create({ title: 'B', dependsOn: [a.id] });
    expect((await request(app).put(`/tasks/${a.id}`).send({ dependsOn: [a.id] })).status).toBe(400);
    const cycle = await request(app).put(`/tasks/${a.id}`).send({ dependsOn: [b.id] });
    expect(cycle.status).toBe(400);
    expect(cycle.body.error).toMatch(/cycle: A -> B -> A|cycle: B -> A -> B/);
  });

  it('deletes a task, its sessions and references to it', async () => {
    const { body: a } = await create({ title: 'A' });
    const { body: b } = await create({ title: 'B', dependsOn: [a.id] });
    await request(app).post(`/tasks/${a.id}/sessions`).send({ minutes: 20 });
    expect((await request(app).delete(`/tasks/${a.id}`)).status).toBe(200);
    expect((await request(app).get(`/tasks/${b.id}`)).body.dependsOn).toEqual([]);
    expect(await mongoose.model('WorkSession').countDocuments()).toBe(0);
  });
});

describe('time tracking', () => {
  it('times work and moves an Open task to In Progress', async () => {
    const { body: t } = await create({ title: 'Essay', estimateMinutes: 60 });
    const start = await request(app).post('/timer/start').send({ taskId: t.id });
    expect(start.status).toBe(201);
    expect(start.body).toMatchObject({ running: true, taskId: t.id, title: 'Essay' });
    clock += 30 * MIN;
    const live = await request(app).get(`/tasks/${t.id}`);
    expect(live.body).toMatchObject({ status: 'In Progress', loggedMinutes: 30, timerRunning: true });
    clock += 15 * MIN;
    const stop = await request(app).post('/timer/stop');
    expect(stop.body.running).toBe(false);
    expect((await request(app).get(`/tasks/${t.id}`)).body.loggedMinutes).toBe(45);
    expect((await request(app).post('/timer/stop')).status).toBe(409);
  });

  it('runs one timer at a time and stops it when the task is done', async () => {
    const { body: a } = await create({ title: 'A' });
    const { body: b } = await create({ title: 'B' });
    await request(app).post('/timer/start').send({ taskId: a.id });
    clock += 10 * MIN;
    await request(app).post('/timer/start').send({ taskId: b.id });
    clock += 5 * MIN;
    expect((await request(app).get('/timer')).body.taskId).toBe(b.id);
    await request(app).put(`/tasks/${b.id}`).send({ status: 'Done' });
    expect((await request(app).get('/timer')).body.running).toBe(false);
    const list = await request(app).get('/tasks');
    const logged = Object.fromEntries(list.body.map((t) => [t.title, t.loggedMinutes]));
    expect(logged).toEqual({ A: 10, B: 5 });
  });

  it('keeps one timer when two starts arrive together', async () => {
    const { body: a } = await create({ title: 'A' });
    const { body: b } = await create({ title: 'B' });
    const [one, two] = await Promise.all([
      request(app).post('/timer/start').send({ taskId: a.id }),
      request(app).post('/timer/start').send({ taskId: b.id }),
    ]);
    expect([one.status, two.status].sort()).toEqual([201, 409]);
    const same = await Promise.all([1, 2].map(() => request(app).post('/timer/start').send({ taskId: a.id })));
    expect(same.every((r) => r.status < 300)).toBe(true); // a double click on the same task is fine
    clock += 20 * MIN;
    await request(app).post('/timer/stop');
    expect((await request(app).get('/timer')).body.running).toBe(false);
    const list = await request(app).get('/tasks');
    const total = list.body.reduce((acc, t) => acc + t.loggedMinutes, 0);
    expect(total).toBe(20); // no double-counted time
  });

  it('stops the timer when a task is paused, but not when a change is rejected', async () => {
    const { body: t } = await create({ title: 'Essay' });
    await request(app).post('/timer/start').send({ taskId: t.id });
    clock += 10 * MIN;
    const bad = await request(app).put(`/tasks/${t.id}`).send({ status: 'Done', estimateMinutes: -5 });
    expect(bad.status).toBe(400);
    expect((await request(app).get('/timer')).body.running).toBe(true);
    const paused = await request(app).put(`/tasks/${t.id}`).send({ status: 'Open' });
    expect(paused.body).toMatchObject({ status: 'Open', timerRunning: false, loggedMinutes: 10 });
    clock += 60 * MIN;
    expect((await request(app).get(`/tasks/${t.id}`)).body.loggedMinutes).toBe(10);
  });

  it('logs time by hand', async () => {
    const { body: t } = await create({ title: 'Reading' });
    expect((await request(app).post(`/tasks/${t.id}/sessions`).send({ minutes: 40 })).body.loggedMinutes).toBe(40);
    expect((await request(app).post(`/tasks/${t.id}/sessions`).send({ minutes: 0 })).status).toBe(400);
    expect((await request(app).post(`/tasks/${t.id}/sessions`).send({ minutes: 10, endedAt: '2030-01-01' })).status).toBe(400);
    expect((await request(app).get(`/tasks/${t.id}/sessions`)).body).toHaveLength(1);
  });
});

describe('planning', () => {
  async function finished(title, category, estimateMinutes, actualMinutes) {
    const { body } = await create({ title, category, estimateMinutes });
    await request(app).post(`/tasks/${body.id}/sessions`).send({ minutes: actualMinutes });
    await request(app).put(`/tasks/${body.id}`).send({ status: 'Done' });
    return body;
  }

  it('learns from finished tasks and plans the rest into free time', async () => {
    for (let i = 0; i < 6; i += 1) await finished(`Old ${i}`, 'assignment', 60, 90);
    const { body: report } = await create({
      title: 'Report',
      category: 'assignment',
      estimateMinutes: 120,
      deadline: '2026-12-16T15:30:00Z',
    });
    const { body: prep } = await create({ title: 'Prep', category: 'reading', estimateMinutes: 30 });
    await request(app).put(`/tasks/${report.id}`).send({ dependsOn: [prep.id] });

    const res = await request(app).get('/plan?runs=500');
    expect(res.status).toBe(200);
    const byTitle = Object.fromEntries(res.body.tasks.map((t) => [t.title, t]));
    expect(res.body.tasks.map((t) => t.title)).toEqual(['Prep', 'Report']);
    expect(byTitle.Report.multiplier).toBeGreaterThan(1.3);
    expect(byTitle.Report.correctedMinutes).toBeGreaterThan(160);
    expect(byTitle.Report.risk.probabilityLate).toBeGreaterThanOrEqual(0);
    expect(byTitle.Report.risk.probabilityLate).toBeLessThanOrEqual(1);
    expect(res.body.blocks.length).toBeGreaterThan(0);
    expect(res.body.blocks[0].title).toBe('Prep');
    // Default availability: weekdays 18:00-21:00 IST, so the first block is at 12:30 UTC.
    expect(new Date(res.body.blocks[0].start).toISOString()).toBe('2026-12-15T12:30:00.000Z');

    const insights = await request(app).get('/insights');
    expect(insights.body.history).toHaveLength(6);
    expect(insights.body.model.categories.assignment.n).toBe(6);
  });

  it('shows what slipped since the committed plan', async () => {
    const { body: t } = await create({ title: 'Essay', estimateMinutes: 120 });
    expect((await request(app).post('/plan/commit')).status).toBe(201);
    expect((await request(app).get('/plan?runs=0')).body.slips).toEqual([]);
    // A day passes with no work done: the plan moves later.
    clock += 24 * 60 * MIN;
    const later = await request(app).get('/plan?runs=0');
    expect(later.body.slips).toHaveLength(1);
    expect(later.body.slips[0]).toMatchObject({ task: t.id, title: 'Essay' });
    expect(later.body.slips[0].minutesLater).toBeGreaterThan(0);
  });

  it('validates plan parameters', async () => {
    expect((await request(app).get('/plan?runs=-1')).status).toBe(400);
    expect((await request(app).get('/plan?seed=abc')).status).toBe(400);
  });
});

describe('settings', () => {
  it('returns defaults and validates updates', async () => {
    const defaults = await request(app).get('/settings');
    expect(defaults.body.timezone).toBe('Asia/Kolkata');
    expect(defaults.body.availability.length).toBeGreaterThan(0);

    const updated = await request(app)
      .put('/settings')
      .send({ timezone: 'Europe/London', availability: [{ day: 1, start: '09:00', end: '17:00' }], horizonDays: 7 });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ timezone: 'Europe/London', horizonDays: 7, minBlockMinutes: 25 });
    expect(updated.body.availability).toEqual([{ day: 1, start: '09:00', end: '17:00' }]);

    expect((await request(app).put('/settings').send({ timezone: 'Mars/Base' })).status).toBe(400);
    expect((await request(app).put('/settings').send({ availability: [{ day: 1, start: '17:00', end: '09:00' }] })).status).toBe(400);
    expect((await request(app).put('/settings').send({ horizonDays: 0 })).status).toBe(400);
  });
});

it('answers unknown routes with 404 JSON', async () => {
  const res = await request(app).get('/nope');
  expect(res.status).toBe(404);
  expect(res.body.error).toContain('/nope');
});
