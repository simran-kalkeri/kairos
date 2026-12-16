import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import Notice from '../components/Notice.jsx';
import TaskCard from '../components/TaskCard.jsx';
import TaskForm from '../components/TaskForm.jsx';
import Skeleton from '../components/Skeleton.jsx';

const FILTERS = ['All', 'Open', 'In Progress', 'Done'];

export default function TasksView({ version, onChange }) {
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All');
  const [category, setCategory] = useState('');
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setTasks(await api.listTasks());
    } catch (err) {
      setError(err.message);
      setTasks((t) => t ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  // Runs an API call, reports failures and refreshes everything on success.
  const run = async (fn) => {
    setError('');
    try {
      await fn();
      onChange();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const all = tasks ?? [];
  const titles = useMemo(() => new Map(all.map((t) => [t.id, t.title])), [all]);
  const statusOf = useMemo(() => new Map(all.map((t) => [t.id, t.status])), [all]);
  const categories = useMemo(() => [...new Set(all.map((t) => t.category))].sort(), [all]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f, f === 'All' ? all.length : all.filter((t) => t.status === f).length])),
    [all],
  );
  const shown = all.filter((t) => (filter === 'All' || t.status === filter) && (!category || t.category === category));
  const blockedBy = (t) => t.dependsOn.filter((d) => statusOf.get(d) && statusOf.get(d) !== 'Done').map((d) => titles.get(d));
  const candidatesFor = (t) => all.filter((c) => c.id !== t?.id && c.status !== 'Done');

  const handlers = {
    onStatus: (t, to) => run(() => api.updateTask(t.id, { status: to })),
    onTimer: (t) => run(() => (t.timerRunning ? api.stopTimer() : api.startTimer(t.id))),
    onLog: (t, minutes) => run(() => api.logTime(t.id, minutes)),
    onEdit: (t) => setEditing(t.id),
    onDelete: (t) => {
      if (window.confirm(`Delete "${t.title}" and its logged time? This can't be undone.`)) run(() => api.deleteTask(t.id));
    },
  };

  return (
    <section className="view" aria-labelledby="tasks-heading">
      <div className="view-head">
        <h1 id="tasks-heading">Tasks</h1>
        <p className="lede">Give each task your honest estimate and time it as you work. Kairos learns from the gap.</p>
      </div>
      <Notice error={error} onDismiss={() => setError('')} />

      <div className="tasks-layout">
        <button
          type="button"
          className="btn btn-primary add-toggle"
          aria-expanded={adding}
          aria-controls="add-task-panel"
          onClick={() => setAdding((v) => !v)}
        >
          <Icon name={adding ? 'cross' : 'plus'} size={14} />
          {adding ? 'Close the form' : 'Add a task'}
        </button>
        <aside id="add-task-panel" className={`panel add-panel${adding ? '' : ' is-folded'}`} aria-labelledby="add-task-heading">
          <h2 id="add-task-heading" className="panel-title">
            Add a task
          </h2>
          <TaskForm
            candidates={candidatesFor(null)}
            categories={categories}
            onSubmit={async (fields) => {
              const ok = await run(() => api.createTask(fields));
              if (ok) setAdding(false);
              return ok;
            }}
          />
        </aside>

        <div className="tasks-main">
          <div className="toolbar" role="toolbar" aria-label="Filter tasks">
            <div className="segmented">
              {FILTERS.map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f} <span className="count">{counts[f]}</span>
                </button>
              ))}
            </div>
            <label className="inline-field">
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {tasks === null && <Skeleton rows={5} label="Loading tasks" />}
          {tasks !== null && shown.length === 0 && (
            <p className="empty">{all.length ? 'No tasks match these filters.' : 'No tasks yet. Add your first one with the form.'}</p>
          )}
          <div className="task-list">
            {shown.map((t) =>
              editing === t.id ? (
                <div className="task-row is-editing" key={t.id}>
                  <TaskForm
                    task={t}
                    candidates={candidatesFor(t)}
                    categories={categories}
                    submitLabel="Save changes"
                    onCancel={() => setEditing(null)}
                    onSubmit={async (fields) => {
                      const ok = await run(() => api.updateTask(t.id, fields));
                      if (ok) setEditing(null);
                      return ok;
                    }}
                  />
                </div>
              ) : (
                <TaskCard key={t.id} task={t} titles={titles} blockedBy={blockedBy(t)} {...handlers} />
              ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
