import { PublicLayout } from "@/components/layout/PublicLayout";
import { AnnouncementDetailContent } from "@/components/public/AnnouncementDetailContent";
import { announcementService } from "@/services/announcementNotificationService";

export default async function AnnouncementDetailPage({ params }) {
  params = await params;
  let notice = null;
  try {
    const data = await announcementService.publicGet(params.slug);
    notice = data.announcement;
  } catch {
    notice = null;
  }
  return (
    <PublicLayout>
      <AnnouncementDetailContent notice={notice} />
    </PublicLayout>
  );
}
