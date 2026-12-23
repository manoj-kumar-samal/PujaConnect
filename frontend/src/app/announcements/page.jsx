import Link from "next/link";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { announcements } from "@/data/publicData";

export const metadata = { title: "Announcements", description: "Public announcement demo for PujaConnect." };

export default function AnnouncementsPage() {
  return (
    <PublicLayout>
      <PageHero eyebrow="Public notices" title="Announcements" description="The following notices are demonstration content and are not official committee releases." demo />
      <Container className="grid gap-4 py-12 md:grid-cols-2">
        {announcements.map((notice) => (
          <Card key={notice.slug} title={notice.title}>
            <div className="flex gap-2"><Badge>{notice.category}</Badge><Badge variant="warning">{notice.date}</Badge></div>
            <p className="mt-4">{notice.summary}</p>
            <Link href={`/announcements/${notice.slug}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">View notice →</Link>
          </Card>
        ))}
      </Container>
    </PublicLayout>
  );
}
