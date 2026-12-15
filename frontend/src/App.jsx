import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Header from './components/Header.jsx';
import InsightsView from './views/InsightsView.jsx';
import PlanView from './views/PlanView.jsx';
import SettingsView from './views/SettingsView.jsx';
import TasksView from './views/TasksView.jsx';

export const VIEWS = [
  { id: 'plan', label: 'Plan' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'insights', label: 'Insights' },
  { id: 'settings', label: 'Settings' },
];

function viewFromHash() {
  const id = window.location.hash.replace('#', '');
  return VIEWS.some((v) => v.id === id) ? id : 'plan';
}

export default function App() {
  const [view, setView] = useState(viewFromHash);
  const [timer, setTimer] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    api.timer().then(setTimer, () => setTimer(null));
  }, [version]);

  // Anything that changes tasks or time calls this, so every view reloads.
  const changed = useCallback(() => setVersion((v) => v + 1), []);

  const stopTimer = async () => {
    try {
      await api.stopTimer();
    } finally {
      changed();
    }
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header views={VIEWS} current={view} timer={timer} onStopTimer={stopTimer} />
      <main id="main" className="main" tabIndex={-1}>
        {view === 'plan' && <PlanView version={version} onChange={changed} />}
        {view === 'tasks' && <TasksView version={version} onChange={changed} />}
        {view === 'insights' && <InsightsView version={version} />}
        {view === 'settings' && <SettingsView onChange={changed} />}
      </main>
    </div>
  );
}
