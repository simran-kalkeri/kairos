import { beforeEach, describe, expect, it, vi } from 'vitest';

// The demo API runs the backend's engine in the browser; these check it keeps
// the API's rules and remembers changes in localStorage.
async function freshApi() {
  vi.resetModules();
  return (await import('../demo/api.js')).api;
}

const byTitle = (tasks, title) => tasks.find((t) => t.title === title);

describe('demo API', () => {
  beforeEach(() => localStorage.clear());

  it('starts from the sample week', async () => {
    const api = await freshApi();
    const tasks = await api.listTasks();
    expect(tasks).toHaveLength(35);
    expect(tasks.filter((t) => t.status === 'Done')).toHaveLength(28);

    const plan = await api.plan();
    expect(plan.tasks).toHaveLength(7);
    expect(plan.blocks.length).toBeGreaterThan(0);
    expect(plan.tasks.every((t) => typeof t.title === 'string')).toBe(true);

    const insights = await api.insights();
    expect(insights.history).toHaveLength(28);
    expect(insights.model.overall.multiplier).toBeGreaterThan(1);
  });

  it('keeps the status rules of the API', async () => {
    const api = await freshApi();
    const tasks = await api.listTasks();
    const record = byTitle(tasks, 'Write lab record');
    const readings = byTitle(tasks, 'Collect lab readings');

    await expect(api.updateTask(record.id, { status: 'In Progress' })).rejects.toThrow('Finish "Collect lab readings" first');
    await api.updateTask(readings.id, { status: 'Done' });
    await api.updateTask(record.id, { status: 'Done' });
    await expect(api.updateTask(readings.id, { status: 'Open' })).rejects.toThrow('reopen it first');
  });

  it('refuses a dependency cycle and leaves the data as it was', async () => {
    const api = await freshApi();
    const tasks = await api.listTasks();
    const outline = byTitle(tasks, 'Outline mini-project report');
    const report = byTitle(tasks, 'Mini-project report');

    await expect(api.updateTask(outline.id, { title: 'Changed', dependsOn: [report.id] })).rejects.toThrow('cycle');
    const after = byTitle(await api.listTasks(), 'Outline mini-project report');
    expect(after.dependsOn).toEqual([]);
  });

  it('times a task and stops the timer when the task is finished', async () => {
    const api = await freshApi();
    const plan = byTitle(await api.listTasks(), 'Plan next week');

    const started = await api.startTimer(plan.id);
    expect(started).toMatchObject({ running: true, taskId: plan.id, title: 'Plan next week' });
    expect(byTitle(await api.listTasks(), 'Plan next week')).toMatchObject({ status: 'In Progress', timerRunning: true });

    await api.updateTask(plan.id, { status: 'Done' });
    expect(await api.timer()).toEqual({ running: false });
    await expect(api.stopTimer()).rejects.toThrow('No timer is running');
  });

  it('checks new tasks like the API does', async () => {
    const api = await freshApi();
    await expect(api.createTask({ title: '  ' })).rejects.toThrow('Title is required');
    await expect(api.createTask({ title: 'Too long', estimateMinutes: 20000 })).rejects.toThrow('at most one week');

    const made = await api.createTask({ title: 'Revise for quiz', category: ' Reading ', estimateMinutes: 30 });
    expect(made).toMatchObject({ category: 'reading', status: 'Open', estimateMinutes: 30, loggedMinutes: 0 });
    expect((await api.plan()).tasks.some((t) => t.id === made.id)).toBe(true);
  });

  it('remembers changes across visits until reset', async () => {
    let api = await freshApi();
    await api.createTask({ title: 'Kept between visits' });
    await api.saveSettings({ horizonDays: 7 });

    api = await freshApi();
    expect(byTitle(await api.listTasks(), 'Kept between visits')).toBeDefined();
    expect((await api.settings()).horizonDays).toBe(7);

    await api.resetDemo();
    expect(byTitle(await api.listTasks(), 'Kept between visits')).toBeUndefined();
    expect((await api.settings()).horizonDays).toBe(14);
  });

  it('rejects settings the API would reject', async () => {
    const api = await freshApi();
    await expect(api.saveSettings({ timezone: 'Mars/Olympus' })).rejects.toThrow('IANA');
    await expect(api.saveSettings({ availability: [{ day: 1, start: '20:00', end: '18:00' }] })).rejects.toThrow('end must be after start');
    await expect(api.saveSettings({ minBlockMinutes: 500 })).rejects.toThrow('0 to 240');
  });
});
