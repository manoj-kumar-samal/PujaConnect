export function Textarea({ label, error, className = "", id, ...props }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-2 block text-sm font-semibold text-[var(--color-text)]">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className="min-h-28 w-full resize-y rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-3 text-[var(--color-text)] outline-none transition-shadow placeholder:text-[var(--color-muted)] focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary-light)]"
        aria-invalid={Boolean(error)}
        {...props}
      />
      {error && <p className="mt-2 text-sm text-[var(--color-error)]">{error}</p>}
    </div>
  );
}
