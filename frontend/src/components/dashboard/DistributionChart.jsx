export function DistributionChart({ items = [] }) {
  if (!items.length) {
    return (
      <div className="flex h-64 items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--color-border)] text-sm text-[var(--color-muted)]">
        No verified donation methods
      </div>
    );
  }

  const total = items.reduce((sum, item) => sum + (item.amountPaise || 0), 0) || 1;
  const colors = ["var(--color-primary)", "var(--color-accent)", "var(--color-secondary)", "var(--color-success)", "var(--color-muted)"];

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <h2 className="text-base font-bold">Donation methods</h2>
      <div className="mt-5 space-y-4">
        {items.map((item, index) => {
          const percentage = Math.round(((item.amountPaise || 0) / total) * 100);
          return (
            <div key={item.method}>
              <div className="mb-2 flex justify-between text-xs">
                <span className="font-semibold">{item.method}</span>
                <span className="text-[var(--color-muted)]">{percentage}% · {item.count} records</span>
              </div>
              <div className="h-2 overflow-hidden rounded-[var(--radius-full)] bg-[var(--color-border)]">
                <div className="h-full rounded-[var(--radius-full)]" style={{ width: `${percentage}%`, background: colors[index % colors.length] }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
