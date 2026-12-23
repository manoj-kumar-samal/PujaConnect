import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { ContactForm } from "@/components/public/ContactForm";

export const metadata = { title: "Contact", description: "Contact information for Bajaranga Puja Committee." };

export default function ContactPage() {
  return (
    <PublicLayout>
      <PageHero eyebrow="Contact" title="Get in touch" description="Committee contact details will be added when officially provided." />
      <Container className="grid gap-6 py-12 lg:grid-cols-[1fr_28rem]">
        <div className="grid gap-6">
          <Card title="Committee">
            <p>Bajaranga Puja Committee</p>
            <p className="mt-2">Palapatana, Srirampur<br />Pattamundai, Kendrapara</p>
          </Card>
          <Card title="Location preview">
            <div className="flex min-h-56 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-soft)] text-center text-sm">
              Map preview unavailable — reliable coordinates have not been provided.
            </div>
          </Card>
        </div>
        <Card title="Contact form">
          <ContactForm />
        </Card>
      </Container>
    </PublicLayout>
  );
}
