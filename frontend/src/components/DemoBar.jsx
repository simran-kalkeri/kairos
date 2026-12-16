import { useState } from 'react';
import { api } from '../api.js';

const REPO = 'https://github.com/simran-kalkeri/kairos';

/**
 * Shown only in the GitHub Pages build: says what the visitor is looking at
 * and lets them throw their changes away.
 */
export default function DemoBar({ onReset }) {
  const [busy, setBusy] = useState(false);
  const reset = async () => {
    if (!window.confirm('Throw away your changes and start again from the sample week?')) return;
    setBusy(true);
    try {
      await api.resetDemo();
      onReset();
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="demo-bar" aria-label="About this demo">
      <p>
        <strong>Live demo on a sample student&rsquo;s week.</strong> Kairos runs entirely in your browser here: add tasks, time them,
        change your free time. Nothing leaves this device.
      </p>
      <div className="demo-actions">
        <button type="button" className="btn" onClick={reset} disabled={busy}>
          Reset sample data
        </button>
        <a className="btn" href="../">
          About Kairos
        </a>
        <a className="btn" href={REPO}>
          Code on GitHub
        </a>
      </div>
    </aside>
  );
}
