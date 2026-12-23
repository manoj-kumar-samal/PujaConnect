export function SectionHeading({ eyebrow, title, description, align = "left" }) {
  return (
    <header className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      {eyebrow && (
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">
          {eyebrow}
        </p>
      )}
      <h2 className="text-2xl font-bold text-[var(--color-text)] sm:text-3xl">{title}</h2>
      {description && <p className="mt-3 leading-7 text-[var(--color-muted)]">{description}</p>}
    </header>
  );
}
