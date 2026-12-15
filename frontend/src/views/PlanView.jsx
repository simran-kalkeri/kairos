import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Notice from '../components/Notice.jsx';
import RiskBadge from '../components/RiskBadge.jsx';
import { dayKey, formatDateTime, formatDay, formatMinutes, formatMultiplier, formatTime, riskLevel } from '../format.js';

function groupByDay(blocks, timeZone) {
  const days = new Map();
  for (const b of blocks) {
    const key = dayKey(b.start, timeZone);
    if (!days.has(key)) days.set(key, { key, label: formatDay(b.start, timeZone), blocks: [] });
    days.get(key).blocks.push(b);
  }
  return [...days.values()];
}

export default function PlanView({ version, onChange }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [committing, setCommitting] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlan(await api.plan());
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, version]);

  const commit = async () => {
    setCommitting(true);
    try {
      await api.commitPlan();
      onChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setCommitting(false);
    }
  };

  const tz = plan?.settings?.timezone;
  const days = useMemo(() => (plan ? groupByDay(plan.blocks, tz) : []), [plan, tz]);
  const byId = useMemo(() => new Map((plan?.tasks ?? []).map((t) => [t.id, t])), [plan]);

  const atRisk = (plan?.tasks ?? []).filter((t) => !t.fitsInHorizon || (riskLevel(t.risk?.probabilityLate)?.key ?? 'good') !== 'good');
  const planned = (plan?.tasks ?? []).reduce((acc, t) => acc + t.remainingMinutes, 0);

  return (
    <section className="view" aria-labelledby="plan-heading">
      <div className="view-head">
        <h1 id="plan-heading">Your plan</h1>
        <p className="lede">
          Your unfinished tasks, fitted into your free time with estimates corrected by how long your work usually takes. Deadline risk comes from{' '}
          {plan?.risk ? `${plan.risk.runs.toLocaleString()} simulated weeks` : 'simulated weeks'}.
        </p>
      </div>
      <Notice error={error} onDismiss={() => setError('')} />
      {!plan && !error && <p className="muted">Planning…</p>}

      {plan && (
        <>
          <div className="stats">
            <div className="stat">
              <span className="stat-value">{formatMinutes(planned)}</span>
              <span className="stat-label">of work planned</span>
            </div>
            <div className="stat">
              <span className="stat-value">{formatMinutes(plan.horizon.freeMinutes)}</span>
              <span className="stat-label">free in the next {plan.horizon.days} days</span>
            </div>
            <div className="stat">
              <span className="stat-value">{atRisk.length}</span>
              <span className="stat-label">{atRisk.length === 1 ? 'task needs attention' : 'tasks need attention'}</span>
            </div>
            <div className="stat stat-action">
              <button type="button" className="btn btn-primary" onClick={commit} disabled={committing || plan.tasks.length === 0}>
                {committing ? 'Saving…' : 'Commit to this plan'}
              </button>
              <span className="stat-label">
                {plan.committedAt ? `Last committed ${formatDateTime(plan.committedAt, tz)}` : 'Commit to track what slips later'}
              </span>
            </div>
          </div>

          {plan.slips.length > 0 && (
            <div className="slips" role="status">
              <h2 className="panel-title">Slipped since you committed</h2>
              <ul>
                {plan.slips.map((s) => (
                  <li key={s.task}>
                    <strong>{s.title}</strong>{' '}
                    {s.now === null ? 'no longer fits in the plan' : `now finishes ${formatMinutes(s.minutesLater)} later, ${formatDateTime(s.now, tz)}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {plan.tasks.length === 0 ? (
            <p className="empty">Nothing to plan. Add tasks with estimates and deadlines on the Tasks page.</p>
          ) : (
            <div className="plan-grid">
              <div className="panel">
                <h2 className="panel-title">Schedule</h2>
                {days.length === 0 && <p className="muted">No free time in the next {plan.horizon.days} days. Add some in Settings.</p>}
                <ol className="agenda">
                  {days.map((d) => (
                    <li key={d.key} className="agenda-day">
                      <h3 className="agenda-date">{d.label}</h3>
                      <ul>
                        {d.blocks.map((b) => {
                          const task = byId.get(b.taskId);
                          return (
                            <li key={`${b.taskId}-${b.start}`} className="block">
                              <span className="block-time">
                                {formatTime(b.start, tz)}–{formatTime(b.end, tz)}
                              </span>
                              <span className="block-title">{b.title}</span>
                              <span className="block-cat">{task?.category}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="panel">
                <h2 className="panel-title">Deadlines and estimates</h2>
                <div className="table-wrap">
                  <table className="table plan-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Task</th>
                        <th scope="col">Time left</th>
                        <th scope="col">Finishes</th>
                        <th scope="col">Risk</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.tasks.map((t) => (
                        <tr key={t.id}>
                          <td data-label="#">{t.order}</td>
                          <td data-label="Task">
                            <span className="cell-title">{t.title}</span>
                            <span className="cell-sub">
                              {t.estimateMinutes
                                ? `You said ${formatMinutes(t.estimateMinutes)}; at your ${t.category} pace (${formatMultiplier(t.multiplier)}) that's ${formatMinutes(t.correctedMinutes)}`
                                : `No estimate; using ${formatMinutes(t.correctedMinutes)}`}
                            </span>
                            {t.deadline && <span className="cell-sub">Due {formatDateTime(t.deadline, tz)}</span>}
                          </td>
                          <td className="nowrap" data-label="Time left">{formatMinutes(t.remainingMinutes)}</td>
                          <td data-label="Finishes">
                            {t.projectedFinish ? formatDateTime(t.projectedFinish, tz) : '-'}
                            {t.risk?.p90Finish && t.deadline && <span className="cell-sub">9 in 10 by {formatDateTime(t.risk.p90Finish, tz)}</span>}
                          </td>
                          <td data-label="Risk">
                            <RiskBadge probability={t.risk?.probabilityLate} unscheduled={!t.fitsInHorizon} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
