export function LoadingState({ label = "Loading" }) {
  return (
    <div className="flex min-h-32 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]" role="status">
      <span className="mr-3 h-5 w-5 animate-spin rounded-full border-2 border-[var(--color-primary-light)] border-t-[var(--color-primary)]" />
      <span className="text-sm font-semibold text-[var(--color-muted)]">{label}</span>
    </div>
  );
}
