import { Container } from "@/components/common/Container";
import { Badge } from "@/components/common/Badge";
import { useLanguage } from "@/i18n/LanguageContext";

export function PageHero({ eyebrow, title, description, demo = false }) {
  const { tUi } = useLanguage();
  return (
    <section className="border-b border-[var(--color-border)] bg-[var(--color-surface-soft)] py-12 sm:py-16">
      <Container>
        {demo && <Badge variant="gold" className="mb-4">{tUi("Demo content")}</Badge>}
        {eyebrow && <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{eyebrow}</p>}
        <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight sm:text-5xl">{title}</h1>
        {description && <p className="mt-4 max-w-2xl leading-7 text-[var(--color-muted)]">{description}</p>}
      </Container>
    </section>
  );
}
