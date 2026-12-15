import { useId, useState } from 'react';
import { fromInputValue, toInputValue } from '../format.js';

const EMPTY = { title: '', description: '', category: '', estimateMinutes: '', deadline: '', dependsOn: [] };

function fromTask(task) {
  if (!task) return EMPTY;
  return {
    title: task.title,
    description: task.description ?? '',
    category: task.category === 'general' ? '' : task.category,
    estimateMinutes: task.estimateMinutes ?? '',
    deadline: toInputValue(task.deadline),
    dependsOn: task.dependsOn ?? [],
  };
}

/**
 * Create or edit a task. `candidates` are the tasks this one may depend on.
 */
export default function TaskForm({ task, candidates, categories, onSubmit, onCancel, submitLabel = 'Add task' }) {
  const [form, setForm] = useState(() => fromTask(task));
  const [busy, setBusy] = useState(false);
  const id = useId();
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggleDep = (depId) =>
    setForm((f) => ({
      ...f,
      dependsOn: f.dependsOn.includes(depId) ? f.dependsOn.filter((d) => d !== depId) : [...f.dependsOn, depId],
    }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const ok = await onSubmit({
        title: form.title,
        description: form.description,
        category: form.category,
        estimateMinutes: form.estimateMinutes === '' ? null : Number(form.estimateMinutes),
        deadline: fromInputValue(form.deadline),
        dependsOn: form.dependsOn,
      });
      if (ok && !task) setForm(EMPTY);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="task-form" onSubmit={submit} aria-label={task ? `Edit ${task.title}` : 'New task'}>
      <div className="field field-title">
        <label htmlFor={`${id}-title`}>Task</label>
        <input id={`${id}-title`} value={form.title} onChange={set('title')} required maxLength={200} placeholder="What needs doing?" />
      </div>
      <div className="field">
        <label htmlFor={`${id}-category`}>Category</label>
        <input id={`${id}-category`} value={form.category} onChange={set('category')} list={`${id}-categories`} maxLength={40} placeholder="e.g. lab" />
        <datalist id={`${id}-categories`}>
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <div className="field">
        <label htmlFor={`${id}-estimate`}>Your estimate (minutes)</label>
        <input id={`${id}-estimate`} type="number" min={1} max={10080} step={1} value={form.estimateMinutes} onChange={set('estimateMinutes')} placeholder="60" />
      </div>
      <div className="field field-deadline">
        <label htmlFor={`${id}-deadline`}>Deadline</label>
        <input id={`${id}-deadline`} type="datetime-local" value={form.deadline} onChange={set('deadline')} />
      </div>
      <div className="field field-wide">
        <label htmlFor={`${id}-description`}>Notes</label>
        <textarea id={`${id}-description`} value={form.description} onChange={set('description')} rows={2} maxLength={2000} />
      </div>
      {candidates.length > 0 && (
        <fieldset className="field field-wide deps">
          <legend>Needs these done first</legend>
          <div className="dep-options">
            {candidates.map((c) => (
              <label key={c.id} className="check">
                <input type="checkbox" checked={form.dependsOn.includes(c.id)} onChange={() => toggleDep(c.id)} />
                <span>{c.title}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="form-actions field-wide">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
