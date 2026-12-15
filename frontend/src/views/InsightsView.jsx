import { useEffect, useState } from 'react';
import { api } from '../api.js';
import BiasChart from '../components/BiasChart.jsx';
import Notice from '../components/Notice.jsx';
import ScatterChart from '../components/ScatterChart.jsx';
import { formatDateTime, formatMinutes, formatMultiplier } from '../format.js';
import Skeleton from '../components/Skeleton.jsx';

function headline(overall) {
  const m = overall.multiplier;
  if (Math.abs(m - 1) < 0.05) return 'Your estimates are about right overall.';
  const pct = Math.round(Math.abs(m - 1) * 100);
  return m > 1 ? `Your work usually takes ${pct}% longer than you estimate.` : `You usually finish ${pct}% faster than you estimate.`;
}

export default function InsightsView({ version }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.insights().then(setData, (err) => setError(err.message));
  }, [version]);

  return (
    <section className="view" aria-labelledby="insights-heading">
      <div className="view-head">
        <h1 id="insights-heading">Your pace</h1>
        <p className="lede">What Kairos has learned from finished tasks that have both an estimate and logged time.</p>
      </div>
      <Notice error={error} />
      {!data && !error && <Skeleton rows={4} label="Loading insights" />}
      {data && data.history.length === 0 && (
        <p className="empty">
          Nothing to learn from yet. Finish a few tasks that have an estimate and logged time, and Kairos will start correcting your estimates.
          {data.doneWithoutData > 0 && ` ${data.doneWithoutData} finished ${data.doneWithoutData === 1 ? 'task is' : 'tasks are'} missing an estimate or logged time.`}
        </p>
      )}
      {data && data.history.length > 0 && (
        <>
          <div className="pace">
            <span className="pace-number">{formatMultiplier(data.model.overall.multiplier)}</span>
            <div className="pace-text">
              <p className="pace-headline">{headline(data.model.overall)}</p>
              <p className="muted">
                Based on {data.model.overall.n} finished {data.model.overall.n === 1 ? 'task' : 'tasks'}. Kairos scales each new estimate by your pace in
                its category before planning it.
              </p>
            </div>
          </div>
          <div className="insights-grid">
            <div className="panel">
              <h2 className="panel-title">By category</h2>
              <BiasChart categories={data.model.categories} />
            </div>
            <div className="panel">
              <h2 className="panel-title">Estimate against actual</h2>
              <ScatterChart points={data.history} />
              <details className="table-details">
                <summary>Show as a table</summary>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Task</th>
                        <th scope="col">Category</th>
                        <th scope="col">Estimate</th>
                        <th scope="col">Actual</th>
                        <th scope="col">Ratio</th>
                        <th scope="col">Finished</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.history.map((h) => (
                        <tr key={h.id}>
                          <td>{h.title}</td>
                          <td>{h.category}</td>
                          <td>{formatMinutes(h.estimateMinutes)}</td>
                          <td>{formatMinutes(h.actualMinutes)}</td>
                          <td>{formatMultiplier(h.ratio)}</td>
                          <td>{formatDateTime(h.completedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
