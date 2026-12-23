import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { DonationForm } from "@/components/public/DonationForm";

export const metadata = { title: "Donate", description: "Public donation information for Bajaranga Puja Committee." };

export default function DonatePage() {
  return (
    <PublicLayout>
      <PageHero eyebrow="Community contribution" title="Support the Saraswati Puja celebration" description="Public donation information interface. Payment processing is not enabled." demo />
      <Container className="grid gap-6 py-12 lg:grid-cols-[1fr_28rem]">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Why contributions matter">
            Community support can help cover approved celebration and cultural arrangements. Actual usage details must come from committee records.
          </Card>
          <Card title="Cash donations">
            Cash collection and verification will be available through authorized committee processes after backend integration.
          </Card>
          <Card title="UPI donations">
            UPI payment support is planned for a future integration. No UPI ID or QR code is displayed on this page.
          </Card>
          <Card title="Transparency">
            Donation receipts and success confirmations must always be issued and verified by the committee system.
          </Card>
        </div>
        <Card title="Donation details">
          <DonationForm />
        </Card>
      </Container>
    </PublicLayout>
  );
}
