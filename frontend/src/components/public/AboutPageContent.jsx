"use client";

import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { useLanguage } from "@/i18n/LanguageContext";

export function AboutPageContent() {
  const { t, language, tUi } = useLanguage();
  return (
    <PublicLayout>
      <PageHero eyebrow={t("nav.about")} title={t("hero.title")} description={t("hero.description")} />
      <Container className="grid gap-6 py-12 md:grid-cols-2">
        <Card title={t("public.aboutPurpose")}>{tUi("Bajaranga Puja Committee provides a local platform for organizing Saraswati Puja and supporting constructive community participation.")}</Card>
        <Card title={t("public.aboutParticipation")}>{tUi("Members and residents can contribute through responsible planning, cultural activities and transparent coordination.")}</Card>
        <Card title={t("public.aboutSaraswati")}>{tUi("Saraswati Puja celebrates learning, creativity and knowledge. The committee can provide approved schedules and educational activities through this website.")}</Card>
        <Card title={t("public.factualPlaceholder")}>{tUi("Committee history, office bearer names, founding year and contact details are not assumed on this website.")}</Card>
      </Container>
    </PublicLayout>
  );
}
