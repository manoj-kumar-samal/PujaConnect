import { Container } from "@/components/common/Container";
import { Logo } from "@/components/common/Logo";

export function AuthLayout({ children, title }) {
  return (
    <main className="flex min-h-screen items-center bg-[var(--color-background)] py-10">
      <Container size="sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <section className="rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-md)] sm:p-8">
          {title && <h1 className="mb-6 text-2xl font-bold text-[var(--color-text)]">{title}</h1>}
          {children}
        </section>
      </Container>
    </main>
  );
}
