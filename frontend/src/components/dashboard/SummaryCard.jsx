export function SummaryCard({ label, value, detail, tone = "default" }) {
  const tones = {
    default: "border-[var(--color-border)]",
    saffron: "border-[var(--color-primary-light)]",
    success: "border-[var(--color-success-soft)]"
  };
  return (
    <section className={`rounded-[var(--radius-lg)] border bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)] ${tones[tone]}`}>
      <p className="text-sm font-semibold text-[var(--color-muted)]">{label}</p>
      <p className="mt-3 text-2xl font-bold text-[var(--color-text)]">{value}</p>
      {detail && <p className="mt-2 text-xs text-[var(--color-muted)]">{detail}</p>}
    </section>
  );
}
