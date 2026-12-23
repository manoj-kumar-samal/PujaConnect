import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { programs } from "@/data/publicData";

export const metadata = { title: "Cultural Programs", description: "Demo cultural program listings for PujaConnect." };

export default function ProgramsPage() {
  return (
    <PublicLayout>
      <PageHero eyebrow="Culture" title="Cultural programs" description="Representative music, dance and competition listings. Actual schedules should be committee-approved." demo />
      <Container className="grid gap-4 py-12 sm:grid-cols-2 lg:grid-cols-3">
        {programs.map((program) => (
          <Card key={program.slug} title={program.title}>
            <Badge variant="gold">{program.category}</Badge>
            <p className="mt-4 font-semibold">{program.time}</p>
            <p className="mt-3">{program.description}</p>
          </Card>
        ))}
      </Container>
    </PublicLayout>
  );
}
