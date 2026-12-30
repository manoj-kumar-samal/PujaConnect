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
      <PageHero eyebrow={t("public.donateEyebrow")} title={t("public.donateTitle")} description={tUi("Submit a UPI or bank-transfer donation for committee verification. Receipts are available after payment is confirmed.")} />
      <Container className="grid gap-6 py-12 lg:grid-cols-[1fr_28rem]">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title={t("public.whyContributions")}>{tUi("Community support can help cover approved celebration and cultural arrangements. Actual usage details must come from committee records.")}</Card>
          <Card title={t("public.cashDonations")}>{tUi("Cash donations are recorded by authorized committee staff and confirmed only after cash is physically received.")}</Card>
          <Card title={t("public.upiDonations")}>{tUi("Use the existing UPI payment intent, then submit the transaction reference. Submission alone does not confirm payment.")}</Card>
          <Card title={t("public.transparency")}>{tUi("UPI and bank-transfer donations remain pending until an authorized Treasurer or Admin verifies the payment.")}</Card>
        </div>
        <Card title={t("public.donationDetails")}><DonationForm /></Card>
      </Container>
    </PublicLayout>
  );
}
