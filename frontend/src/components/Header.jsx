import { useEffect, useState } from 'react';
import { formatMinutes } from '../format.js';
import Icon from './Icon.jsx';

function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('kairos-theme', theme);
    } catch {
      /* storage can be unavailable; the theme still applies for this visit */
    }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function useElapsed(start) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!start) return undefined;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [start]);
  return start ? Math.max(0, (now - Date.parse(start)) / 60_000) : 0;
}

export default function Header({ views, current, timer, onStopTimer }) {
  const [theme, toggleTheme] = useTheme();
  const running = timer?.running ? timer : null;
  const elapsed = useElapsed(running?.start);

  return (
    <header className="rail">
      <a className="brand" href="#plan" aria-label="Kairos, go to plan">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <path d="M16 9v7l5 3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24.5" cy="7.5" r="3.5" className="brand-dot" />
        </svg>
        <span className="brand-name">Kairos</span>
      </a>
      <nav className="nav" aria-label="Main">
        {views.map((v) => (
          <a key={v.id} href={`#${v.id}`} className="nav-link" aria-current={current === v.id ? 'page' : undefined}>
            <Icon name={v.icon} size={20} />
            <span>{v.label}</span>
          </a>
        ))}
      </nav>
      <div className="rail-tools">
        {running && (
          <div className="timer" role="status">
            <span className="timer-dot" aria-hidden="true" />
            <span className="timer-text">
              <span className="timer-title">{running.title}</span>
              <span className="timer-elapsed">{formatMinutes(elapsed)} so far</span>
            </span>
            <button type="button" className="timer-stop" onClick={onStopTimer} aria-label={`Stop timing ${running.title}`}>
              <Icon name="stop" size={16} />
            </button>
          </div>
        )}
        <button
          type="button"
          className="theme-btn"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          <span className="theme-label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </button>
      </div>
    </header>
  );
}
