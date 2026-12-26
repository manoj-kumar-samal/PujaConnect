"use client";

import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { DonationForm } from "@/components/public/DonationForm";
import { useLanguage } from "@/i18n/LanguageContext";

export function DonatePageContent() {
  const { t, language, tUi } = useLanguage();
  return (
    <PublicLayout>
      <PageHero eyebrow={t("public.donateEyebrow")} title={t("public.donateTitle")} description={t("public.donateDescription")} demo />
      <Container className="grid gap-6 py-12 lg:grid-cols-[1fr_28rem]">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title={t("public.whyContributions")}>{tUi("Community support can help cover approved celebration and cultural arrangements. Actual usage details must come from committee records.")}</Card>
          <Card title={t("public.cashDonations")}>{tUi("Cash collection and verification will be available through authorized committee processes after backend integration.")}</Card>
          <Card title={t("public.upiDonations")}>{tUi("Scan the displayed Treasurer-authorized QR to donate by UPI. Submit the UPI transaction reference after payment.")}</Card>
          <Card title={t("public.transparency")}>{tUi("Donation receipts and success confirmations must always be issued and verified by the committee system.")}</Card>
        </div>
        <Card title={t("public.donationDetails")}><DonationForm /></Card>
      </Container>
    </PublicLayout>
  );
}
