export function Loading({ label = "Loading…" }) {
  return <div className="state-box" role="status"><span className="spinner" />{label}</div>;
}

export function ErrorState({ error, onRetry }) {
  return <div className="alert alert-error" role="alert"><span>{error}</span>{onRetry && <button className="button button-quiet" onClick={onRetry}>Retry</button>}</div>;
}

export function EmptyState({ title, children }) {
  return <div className="empty-state"><div className="empty-icon">◌</div><h3>{title}</h3><p>{children}</p></div>;
}

export function PageHeader({ eyebrow, title, description, action }) {
  return <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p></div>{action}</div>;
}
