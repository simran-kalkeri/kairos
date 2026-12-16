import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { CategoryContext, assignSlots } from './categories.js';
import DemoBar from './components/DemoBar.jsx';
import Header from './components/Header.jsx';
import InsightsView from './views/InsightsView.jsx';
import PlanView from './views/PlanView.jsx';
import SettingsView from './views/SettingsView.jsx';
import TasksView from './views/TasksView.jsx';

// The GitHub Pages build runs on sample data in the browser (vite --mode demo).
const DEMO = import.meta.env.MODE === 'demo';

export const VIEWS = [
  { id: 'plan', label: 'Plan', icon: 'plan' },
  { id: 'tasks', label: 'Tasks', icon: 'tasks' },
  { id: 'insights', label: 'Insights', icon: 'insights' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

function viewFromHash() {
  const id = window.location.hash.replace('#', '');
  return VIEWS.some((v) => v.id === id) ? id : 'plan';
}

export default function App() {
  const [view, setView] = useState(viewFromHash);
  const [timer, setTimer] = useState(null);
  const [version, setVersion] = useState(0);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    api.timer().then(setTimer, () => setTimer(null));
    // Every page colours categories the same way, so the colours come from all tasks.
    api.listTasks().then((tasks) => setCategories(tasks.map((t) => t.category)), () => {});
  }, [version]);

  const slots = useMemo(() => assignSlots(categories), [categories]);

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
    <CategoryContext.Provider value={slots}>
      <div className="app">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Header views={VIEWS} current={view} timer={timer} onStopTimer={stopTimer} />
        <main id="main" className="main" tabIndex={-1}>
          {DEMO && <DemoBar onReset={changed} />}
          {view === 'plan' && <PlanView version={version} onChange={changed} />}
          {view === 'tasks' && <TasksView version={version} onChange={changed} />}
          {view === 'insights' && <InsightsView version={version} />}
          {view === 'settings' && <SettingsView onChange={changed} />}
        </main>
      </div>
    </CategoryContext.Provider>
  );
}
