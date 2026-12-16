import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useCategoryClass } from '../categories.js';
import Icon from '../components/Icon.jsx';
import Notice from '../components/Notice.jsx';
import RiskBadge from '../components/RiskBadge.jsx';
import Skeleton from '../components/Skeleton.jsx';
import Timetable, { planDays } from '../components/Timetable.jsx';
import { dayKey, formatDateTime, formatDay, formatMinutes, formatMultiplier, formatTime, riskLevel } from '../format.js';

function needsAttention(task) {
  return !task.fitsInHorizon || (riskLevel(task.risk?.probabilityLate)?.key ?? 'good') !== 'good';
}

function dayMonth(value, timeZone) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone }).format(new Date(value));
}

function Headline({ plan }) {
  const planned = plan.tasks.reduce((acc, t) => acc + t.remainingMinutes, 0);
  const free = plan.horizon.freeMinutes;
  return (
    <h1 id="plan-heading" className="headline">
      {plan.tasks.length === 0
        ? `${formatMinutes(free)} of free time and nothing planned yet.`
        : `${formatMinutes(planned)} of work ${planned <= free ? 'fits into' : 'against only'} ${formatMinutes(free)} of free time.`}
    </h1>
  );
}

function StatusLine({ plan }) {
  const attention = plan.tasks.filter(needsAttention);
  return (
    <p className="status-line">
      Over the next {plan.horizon.days} days.{' '}
      {plan.tasks.length > 0 && attention.length === 0 && (
        <span className="status-flag status-ok">
          <Icon name="check" size={16} /> Every deadline is on track.
        </span>
      )}
      {attention.length > 0 && (
        <span className="status-flag status-warn">
          <Icon name="alert" size={16} /> {attention.length === 1 ? 'Needs attention' : `${attention.length} need attention`}:{' '}
          {attention.map((t) => t.title).join(', ')}.
        </span>
      )}
    </p>
  );
}

export default function PlanView({ version, onChange }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [committing, setCommitting] = useState(false);
  const [week, setWeek] = useState(0);
  const [activeTask, setActiveTask] = useState(null);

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
  const allDays = useMemo(() => (plan ? planDays(plan.horizon.from, plan.horizon.days, tz) : []), [plan, tz]);
  const weeks = Math.max(1, Math.ceil(allDays.length / 7));
  const shownWeek = Math.min(week, weeks - 1);
  const weekDays = allDays.slice(shownWeek * 7, shownWeek * 7 + 7);
  const byId = useMemo(() => new Map((plan?.tasks ?? []).map((t) => [t.id, t])), [plan]);
  const catClass = useCategoryClass();
  const weekCategories = useMemo(() => {
    const keys = new Set(weekDays.map((d) => d.key));
    const names = (plan?.blocks ?? []).filter((b) => keys.has(dayKey(b.start, tz))).map((b) => byId.get(b.taskId)?.category);
    return [...new Set(names.filter(Boolean))].sort();
  }, [plan, weekDays, byId, tz]);
  const agenda = useMemo(() => {
    if (!plan) return [];
    const days = new Map();
    for (const b of plan.blocks) {
      const key = dayKey(b.start, tz);
      if (!days.has(key)) days.set(key, { key, label: formatDay(b.start, tz), blocks: [] });
      days.get(key).blocks.push(b);
    }
    return [...days.values()];
  }, [plan, tz]);

  return (
    <section className="view" aria-labelledby="plan-heading">
      <div className="view-head view-head-split">
        <div className="view-head-text">
          <p className="dateline">{plan ? formatDay(plan.horizon.from, tz) : 'Your plan'}</p>
          {plan ? (
            <>
              <Headline plan={plan} />
              <StatusLine plan={plan} />
            </>
          ) : (
            <h1 id="plan-heading" className="headline">
              Your unfinished work, fitted into your free time at the pace you actually work.
            </h1>
          )}
        </div>
        {plan && (
          <div className="commit">
            <button type="button" className="btn btn-primary" onClick={commit} disabled={committing || plan.tasks.length === 0}>
              {committing ? 'Saving…' : 'Commit to this plan'}
            </button>
            <span className="commit-note">
              {plan.committedAt ? `Last committed ${formatDateTime(plan.committedAt, tz)}` : 'Kairos will then show what slips'}
            </span>
          </div>
        )}
      </div>
      <Notice error={error} onDismiss={() => setError('')} />
      {!plan && !error && <Skeleton rows={6} label="Loading your plan" />}

      {plan && plan.slips.length > 0 && (
        <div className="slips" role="status">
          <h2 className="panel-title">
            <Icon name="slip" size={18} /> Slipped since you committed
          </h2>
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

      {plan && plan.tasks.length === 0 && (
        <div className="empty">
          <p>
            <strong>Nothing to plan yet.</strong> Add a task with your own estimate and a deadline, and Kairos will fit it into your free time here.
          </p>
          <a className="btn btn-primary" href="#tasks">
            <Icon name="plus" size={16} /> Add a task
          </a>
        </div>
      )}

      {plan && plan.tasks.length > 0 && (
        <>
          <div className="panel week-panel">
            <div className="panel-head">
              <h2 className="panel-title">
                <span className="only-wide">
                  {weekDays.length > 0 ? `${dayMonth(weekDays[0].at, tz)} to ${dayMonth(weekDays.at(-1).at, tz)}` : 'Schedule'}
                </span>
                <span className="only-narrow">Next {plan.horizon.days} days</span>
              </h2>
              <div className="legend" aria-hidden="true">
                {weekCategories.map((c) => (
                  <span key={c} className={`legend-item ${catClass(c)}`}>
                    <span className="swatch swatch-cat" /> {c}
                  </span>
                ))}
                <span className="legend-item legend-gap">
                  <span className="swatch swatch-free" /> Free
                </span>
                <span className="legend-item">
                  <span className="swatch swatch-busy" /> Not free
                </span>
                <span className="legend-item">
                  <Icon name="flag" size={13} /> Deadline
                </span>
              </div>
              {weeks > 1 && (
                <div className="segmented week-switch" role="group" aria-label="Week shown in the timetable">
                  {Array.from({ length: weeks }, (_, i) => (
                    <button key={i} type="button" aria-pressed={shownWeek === i} onClick={() => setWeek(i)}>
                      {i === 0 ? 'This week' : i === 1 ? 'Next week' : `Week ${i + 1}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="timetable-scroll">
              <Timetable
                days={weekDays}
                freeIntervals={plan.freeIntervals ?? []}
                blocks={plan.blocks}
                tasks={plan.tasks}
                timeZone={tz}
                now={plan.horizon.from}
                activeTask={activeTask}
                onActivate={setActiveTask}
              />
            </div>
            <ol className="agenda">
              {agenda.length === 0 && <li className="muted">No free time in the next {plan.horizon.days} days. Add some in Settings.</li>}
              {agenda.map((d) => (
                <li key={d.key} className="agenda-day">
                  <h3 className="agenda-date">{d.label}</h3>
                  <ul>
                    {d.blocks.map((b) => (
                      <li key={`${b.taskId}-${b.start}`} className={`block ${catClass(byId.get(b.taskId)?.category)}`}>
                        <span className="block-time">
                          {formatTime(b.start, tz)}–{formatTime(b.end, tz)}
                        </span>
                        <span className="block-title">{b.title}</span>
                        <span className="block-cat">{byId.get(b.taskId)?.category}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Order, estimates and risk</h2>
              <span className="panel-note">Kairos plans the most urgent work first, after anything it depends on.</span>
            </div>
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
                    <tr
                      key={t.id}
                      className={activeTask === t.id ? 'is-active' : undefined}
                      onMouseEnter={() => setActiveTask(t.id)}
                      onMouseLeave={() => setActiveTask(null)}
                    >
                      <td data-label="#">
                        <span className={`order-chip ${catClass(t.category)}`}>{t.order}</span>
                      </td>
                      <td data-label="Task">
                        <span className="cell-title">{t.title}</span>
                        <span className="cell-sub">
                          {t.estimateMinutes
                            ? `You said ${formatMinutes(t.estimateMinutes)}; at your ${t.category} pace (${formatMultiplier(t.multiplier)}) that's ${formatMinutes(t.correctedMinutes)}`
                            : `No estimate; using ${formatMinutes(t.correctedMinutes)}`}
                        </span>
                        {t.deadline && <span className="cell-sub">Due {formatDateTime(t.deadline, tz)}</span>}
                      </td>
                      <td className="nowrap num" data-label="Time left">
                        {formatMinutes(t.remainingMinutes)}
                      </td>
                      <td className="num" data-label="Finishes">
                        {t.projectedFinish ? formatDateTime(t.projectedFinish, tz) : '-'}
                        {t.risk?.p90Finish && t.deadline && <span className="cell-sub">9 in 10 by {formatDateTime(t.risk.p90Finish, tz)}</span>}
                      </td>
                      <td data-label="Risk">
                        <RiskBadge
                          probability={t.risk?.probabilityLate}
                          unscheduled={!t.fitsInHorizon}
                          hasDeadline={Boolean(t.deadline)}
                          unknown={t.risk?.probabilityUnknown ?? 0}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {plan.risk && (
              <p className="chart-caption">
                Risk is the share of {plan.risk.runs.toLocaleString()} simulated weeks, drawn from your own estimation errors, in which the task missed its deadline.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
