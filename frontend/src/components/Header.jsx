import { useEffect, useState } from 'react';
import { formatMinutes } from '../format.js';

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
    <header className="header">
      <div className="header-inner">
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
              {v.label}
            </a>
          ))}
        </nav>
        <div className="header-tools">
          {running && (
            <div className="timer-pill" role="status">
              <span className="timer-dot" aria-hidden="true" />
              <span className="timer-text">
                <span className="timer-title">{running.title}</span>
                <span className="timer-elapsed">{formatMinutes(elapsed)}</span>
              </span>
              <button type="button" className="btn btn-small" onClick={onStopTimer}>
                Stop
              </button>
            </div>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          >
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
