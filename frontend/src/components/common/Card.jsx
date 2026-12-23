export function Card({ children, title, className = "" }) {
  return (
    <section className={`rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6 ${className}`}>
      {title && <h3 className="mb-2 text-base font-bold text-[var(--color-text)]">{title}</h3>}
      <div className="text-sm leading-6 text-[var(--color-muted)]">{children}</div>
    </section>
  );
}
