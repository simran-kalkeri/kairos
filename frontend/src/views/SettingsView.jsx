import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Notice from '../components/Notice.jsx';
import { DAYS, formatMinutes, parseHHMM } from '../format.js';
import Skeleton from '../components/Skeleton.jsx';

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const length = (w) => Math.max(0, parseHHMM(w.end) - parseHHMM(w.start));

/** The weekly free time drawn on a 24-hour track per day. The form rows below carry the same information. */
function WeekPreview({ windows }) {
  return (
    <div className="week-preview" aria-hidden="true">
      {DAY_ORDER.map((d) => {
        const mine = windows.filter((w) => w.day === d);
        return (
          <div key={d} className="wp-row">
            <span className="wp-day">{DAYS[d].slice(0, 3)}</span>
            <span className="wp-track">
              {mine.map((w, i) => (
                <span key={i} className="wp-bar" style={{ left: `${parseHHMM(w.start) / 14.4}%`, width: `${length(w) / 14.4}%` }} />
              ))}
            </span>
            <span className="wp-total">{mine.length ? formatMinutes(mine.reduce((a, w) => a + length(w), 0)) : 'None'}</span>
          </div>
        );
      })}
      <div className="wp-axis">
        {['00:00', '06:00', '12:00', '18:00', '24:00'].map((t, i) => (
          <span key={t} style={{ left: `${i * 25}%` }}>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

function timeZones(current) {
  const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return list.includes(current) ? list : [current, ...list];
}

export default function SettingsView({ onChange }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.settings().then(setForm, (err) => setError(err.message));
  }, []);

  const zones = useMemo(() => (form ? timeZones(form.timezone) : []), [form]);

  if (!form) {
    return (
      <section className="view">
        <h1>Settings</h1>
        <Notice error={error} />
        {!error && <Skeleton rows={4} label="Loading settings" />}
      </section>
    );
  }

  const update = (patch) => {
    setSaved(false);
    setForm((f) => ({ ...f, ...patch }));
  };
  const setWindow = (i, patch) => update({ availability: form.availability.map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  const removeWindow = (i) => update({ availability: form.availability.filter((_, j) => j !== i) });
  const addWindow = () => update({ availability: [...form.availability, { day: 1, start: '18:00', end: '20:00' }] });
  const sorted = form.availability
    .map((w, i) => ({ ...w, i }))
    .sort((a, b) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) || a.start.localeCompare(b.start));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setForm(await api.saveSettings(form));
      setSaved(true);
      onChange();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="view" aria-labelledby="settings-heading">
      <div className="view-head">
        <h1 id="settings-heading">Settings</h1>
        <p className="lede">When you're free to work. Kairos only plans inside these windows.</p>
      </div>
      <Notice error={error} onDismiss={() => setError('')} />
      <form className="panel settings-form" onSubmit={save}>
        <div className="panel-head">
          <h2 className="panel-title">Weekly free time</h2>
          <span className="panel-note">{formatMinutes(form.availability.reduce((a, w) => a + length(w), 0))} a week</span>
        </div>
        <WeekPreview windows={form.availability} />
        <ul className="windows">
          {sorted.map((w) => (
            <li key={w.i} className="window-row">
              <label className="inline-field">
                <span className="sr-only">Day</span>
                <select value={w.day} onChange={(e) => setWindow(w.i, { day: Number(e.target.value) })}>
                  {DAY_ORDER.map((d) => (
                    <option key={d} value={d}>
                      {DAYS[d]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="inline-field">
                <span>From</span>
                <input type="time" value={w.start} onChange={(e) => setWindow(w.i, { start: e.target.value })} required />
              </label>
              <label className="inline-field">
                <span>to</span>
                <input type="time" value={w.end} onChange={(e) => setWindow(w.i, { end: e.target.value })} required />
              </label>
              <button type="button" className="btn btn-small" onClick={() => removeWindow(w.i)} aria-label={`Remove ${DAYS[w.day]} ${w.start} to ${w.end}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={addWindow}>
          Add a window
        </button>

        <h2 className="panel-title">Planning</h2>
        <div className="settings-grid">
          <label className="field">
            <span>Timezone</span>
            <select value={form.timezone} onChange={(e) => update({ timezone: e.target.value })}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Plan ahead (days)</span>
            <input type="number" min={1} max={60} value={form.horizonDays} onChange={(e) => update({ horizonDays: Number(e.target.value) })} />
          </label>
          <label className="field">
            <span>Shortest work block (minutes)</span>
            <input type="number" min={0} max={240} step={5} value={form.minBlockMinutes} onChange={(e) => update({ minBlockMinutes: Number(e.target.value) })} />
          </label>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save settings'}
          </button>
          {saved && (
            <span className="saved" role="status">
              Saved
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
