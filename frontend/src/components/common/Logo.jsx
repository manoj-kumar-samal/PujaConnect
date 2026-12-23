export function Logo({ compact = false, className = "", light = false }) {
  return (
    <div className={`flex items-center gap-3 ${className}`} aria-label="PujaConnect">
      <svg
        width="44"
        height="44"
        viewBox="0 0 64 64"
        role="img"
        aria-label="PujaConnect lotus mark"
      >
        <rect width="64" height="64" rx="14" fill="var(--color-primary)" />
        <circle cx="32" cy="32" r="24" fill="var(--color-primary)" stroke="var(--color-primary-light)" strokeWidth="2" />
        <path d="M32 46c-9-5-13-12-13-21 8 1 12 5 13 12 1-7 5-11 13-12 0 9-4 16-13 21Z" fill="var(--color-surface-soft)" />
        <path d="M32 50c-6-4-10-9-12-15 5 2 9 5 12 10 3-5 7-8 12-10-2 6-6 11-12 15Z" fill="var(--color-accent)" />
      </svg>
      {!compact && (
        <div className="leading-tight">
          <p className={`text-lg font-bold ${light ? "text-white" : "text-[var(--color-text)]"}`}>PujaConnect</p>
        </div>
      )}
    </div>
  );
}
