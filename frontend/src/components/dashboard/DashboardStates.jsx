export function DashboardLoading() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Loading dashboard">
      {[1, 2, 3, 4].map((item) => (
        <div key={item} className="h-28 animate-pulse rounded-[var(--radius-lg)] bg-[var(--color-border)]" />
      ))}
    </div>
  );
}

export function DashboardError({ message, onRetry }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--color-error-soft)] bg-[var(--color-surface)] p-6">
      <p className="font-bold text-[var(--color-error)]">Dashboard unavailable</p>
      <p className="mt-2 text-sm text-[var(--color-muted)]">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="mt-4 text-sm font-bold text-[var(--color-primary)]">Try again</button>}
    </div>
  );
}
