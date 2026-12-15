export default function Notice({ error, onDismiss }) {
  if (!error) return null;
  return (
    <div className="notice" role="alert">
      <span>{error}</span>
      {onDismiss && (
        <button type="button" className="btn btn-small" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}
