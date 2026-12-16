import { useId, useState } from 'react';
import { useCategoryClass } from '../categories.js';
import { formatDateTime, formatMinutes } from '../format.js';
import Icon from './Icon.jsx';

// Mirrors the backend's status rules (backend/src/services/tasks.js).
const ACTIONS = {
  Open: [{ to: 'In Progress', label: 'Mark started' }, { to: 'Done', label: 'Mark done' }],
  'In Progress': [{ to: 'Open', label: 'Pause' }, { to: 'Done', label: 'Mark done' }],
  Done: [{ to: 'Open', label: 'Reopen' }],
};

const STATUS_CLASS = { Open: 'status-open', 'In Progress': 'status-progress', Done: 'status-done' };

export default function TaskCard({ task, titles, blockedBy, onStatus, onTimer, onLog, onEdit, onDelete }) {
  const [logging, setLogging] = useState(false);
  const [minutes, setMinutes] = useState('');
  const id = useId();
  const done = task.status === 'Done';
  const catClass = useCategoryClass();

  const submitLog = async (e) => {
    e.preventDefault();
    if (await onLog(task, Number(minutes))) {
      setLogging(false);
      setMinutes('');
    }
  };

  return (
    <article className={`task-row${done ? ' is-done' : ''}${task.timerRunning ? ' is-timing' : ''}`} aria-labelledby={`${id}-title`}>
      <div className="task-main">
        <div className="task-head">
          <h3 id={`${id}-title`} className="task-title">
            {task.title}
          </h3>
          <span className={`cat-pill ${catClass(task.category)}`}>
            <span className="cat-dot" aria-hidden="true" />
            {task.category}
          </span>
          <span className={`status ${STATUS_CLASS[task.status]}`}>{task.status}</span>
        </div>
        {task.description && <p className="task-notes">{task.description}</p>}
        <dl className="task-meta">
          <div>
            <dt>Estimate</dt>
            <dd>{task.estimateMinutes ? formatMinutes(task.estimateMinutes) : 'None'}</dd>
          </div>
          <div>
            <dt>Logged</dt>
            <dd>
              {formatMinutes(task.loggedMinutes)}
              {task.timerRunning && <span className="live">, timing now</span>}
            </dd>
          </div>
          {task.deadline && (
            <div>
              <dt>Due</dt>
              <dd>{formatDateTime(task.deadline)}</dd>
            </div>
          )}
          {task.dependsOn.length > 0 && (
            <div>
              <dt>Needs first</dt>
              <dd>{task.dependsOn.map((d) => titles.get(d) ?? 'Deleted task').join(', ')}</dd>
            </div>
          )}
        </dl>
        {blockedBy.length > 0 && !done && <p className="hint">Waiting on {blockedBy.join(', ')}.</p>}
      </div>
      <div className="task-actions">
        {!done && (
          <button
            type="button"
            className={`btn ${task.timerRunning ? 'btn-timing' : 'btn-primary'}`}
            onClick={() => onTimer(task)}
            disabled={!task.timerRunning && blockedBy.length > 0}
          >
            <Icon name={task.timerRunning ? 'stop' : 'play'} size={14} />
            {task.timerRunning ? 'Stop timer' : 'Start timer'}
          </button>
        )}
        {ACTIONS[task.status].map((a) => (
          <button
            key={a.to}
            type="button"
            className="btn"
            onClick={() => onStatus(task, a.to)}
            disabled={a.to !== 'Open' && blockedBy.length > 0}
          >
            {a.label}
          </button>
        ))}
        <span className="task-tools">
          <button
            type="button"
            className="tool-btn"
            onClick={() => setLogging((v) => !v)}
            aria-expanded={logging}
            aria-label={`Log time for ${task.title}`}
            title="Log time"
          >
            <Icon name="log" size={18} />
          </button>
          <button type="button" className="tool-btn" onClick={() => onEdit(task)} aria-label={`Edit ${task.title}`} title="Edit">
            <Icon name="edit" size={18} />
          </button>
          <button type="button" className="tool-btn tool-danger" onClick={() => onDelete(task)} aria-label={`Delete ${task.title}`} title="Delete">
            <Icon name="trash" size={18} />
          </button>
        </span>
      </div>
      {logging && (
        <form className="log-form" onSubmit={submitLog}>
          <label htmlFor={`${id}-minutes`}>Minutes worked without the timer</label>
          <input id={`${id}-minutes`} type="number" min={1} max={1440} required value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          <button type="submit" className="btn btn-primary">
            Add
          </button>
        </form>
      )}
    </article>
  );
}
