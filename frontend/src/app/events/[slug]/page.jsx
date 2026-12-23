import Link from "next/link";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { upcomingEvents, pastEvents } from "@/data/publicData";

export function generateStaticParams() {
  return [...upcomingEvents, ...pastEvents].map((event) => ({ slug: event.slug }));
}

export async function generateMetadata({ params }) {
  params = await params;
  const event = [...upcomingEvents, ...pastEvents].find((item) => item.slug === params.slug);
  return { title: event?.title || "Event", description: event?.description || "PujaConnect event information." };
}

export default async function EventDetailPage({ params }) {
  params = await params;
  const event = [...upcomingEvents, ...pastEvents].find((item) => item.slug === params.slug);
  return (
    <PublicLayout>
      <Container className="py-12">
        {event ? (
          <Card className="max-w-3xl">
            <Badge variant="gold">Demo event</Badge>
            <h1 className="mt-5 text-3xl font-bold">{event.title}</h1>
            <p className="mt-4 font-semibold">{event.date} · {event.time}</p>
            <p className="mt-2">{event.location}</p>
            <p className="mt-6 leading-7">{event.description}</p>
          </Card>
        ) : <Card><h1 className="text-2xl font-bold">Event not found</h1></Card>}
        <Link href="/events" className="mt-6 inline-block font-bold text-[var(--color-primary)]">← Back to events</Link>
      </Container>
    </PublicLayout>
  );
}
