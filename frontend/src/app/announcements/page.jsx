import { AnnouncementsPageContent } from "@/components/public/AnnouncementsPageContent";

export const metadata = {
  title: "Announcements | ଘୋଷଣା",
  description: "Public announcements for PujaConnect | ପୂଜାକନେକ୍ଟ ସାର୍ବଜନୀନ ଘୋଷଣା।",
  openGraph: { title: "PujaConnect Announcements", description: "Public committee announcement information." }
};

export default function AnnouncementsPage() {
  return <AnnouncementsPageContent />;
}
