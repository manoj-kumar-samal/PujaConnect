import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";

export const metadata = { title: "About", description: "About Bajaranga Puja Committee in Palapatana, Srirampur." };

export default function AboutPage() {
  return (
    <PublicLayout>
      <PageHero eyebrow="About the committee" title="Community-led preparation for Saraswati Puja" description="A public introduction to the committee. History and committee-specific facts should be added only after approval." />
      <Container className="grid gap-6 py-12 md:grid-cols-2">
        <Card title="Our purpose">
          Bajaranga Puja Committee provides a local platform for organizing Saraswati Puja and supporting constructive community participation.
        </Card>
        <Card title="Community participation">
          Members, volunteers and residents can contribute through responsible planning, cultural activities and transparent coordination.
        </Card>
        <Card title="Saraswati Puja">
          Saraswati Puja celebrates learning, creativity and knowledge. The committee can provide approved schedules and educational activities through this website.
        </Card>
        <Card title="Factual content placeholder">
          Committee history, office bearer names, founding year and contact details are not assumed on this website.
        </Card>
      </Container>
    </PublicLayout>
  );
}
