const variants = {
  default: "bg-[var(--color-surface-soft)] text-[var(--color-text)]",
  success: "bg-[var(--color-success-soft)] text-[var(--color-success)]",
  warning: "bg-[var(--color-warning-soft)] text-[var(--color-warning)]",
  error: "bg-[var(--color-error-soft)] text-[var(--color-error)]",
  gold: "bg-[var(--color-gold-soft)] text-[var(--color-gold-text)]"
};

export function Badge({ children, variant = "default", className = "" }) {
  return (
    <span className={`inline-flex items-center rounded-[var(--radius-full)] px-3 py-1 text-xs font-bold ${variants[variant]} ${className}`}>
      {children}
    </span>
  );
}
