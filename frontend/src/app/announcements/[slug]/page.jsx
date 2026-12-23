import Link from "next/link";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { announcements } from "@/data/publicData";

export function generateStaticParams() {
  return announcements.map((notice) => ({ slug: notice.slug }));
}

export async function generateMetadata({ params }) {
  params = await params;
  const notice = announcements.find((item) => item.slug === params.slug);
  return { title: notice?.title || "Announcement", description: notice?.summary || "PujaConnect public announcement." };
}

export default async function AnnouncementDetailPage({ params }) {
  params = await params;
  const notice = announcements.find((item) => item.slug === params.slug);
  return (
    <PublicLayout>
      <Container className="py-12">
        {notice ? (
          <Card className="max-w-3xl">
            <Badge variant="gold">Demo announcement</Badge>
            <h1 className="mt-5 text-3xl font-bold">{notice.title}</h1>
            <p className="mt-3 text-sm text-[var(--color-muted)]">{notice.date} · {notice.category}</p>
            <p className="mt-6 leading-7">{notice.body}</p>
          </Card>
        ) : <Card><h1 className="text-2xl font-bold">Announcement not found</h1></Card>}
        <Link href="/announcements" className="mt-6 inline-block font-bold text-[var(--color-primary)]">← Back to announcements</Link>
      </Container>
    </PublicLayout>
  );
}
