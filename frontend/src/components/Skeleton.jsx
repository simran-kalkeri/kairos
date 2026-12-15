/** Placeholder rows shaped like the content that is loading. */
export default function Skeleton({ rows = 4, label = 'Loading' }) {
  return (
    <div className="skeleton" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row">
          <span className="skeleton-bar" style={{ width: `${18 + ((i * 7) % 12)}%` }} />
          <span className="skeleton-bar is-wide" style={{ width: `${46 + ((i * 13) % 30)}%` }} />
        </div>
      ))}
    </div>
  );
}
