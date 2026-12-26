import { PublicLayout } from "@/components/layout/PublicLayout";
import { HomePageContent } from "@/components/public/HomePageContent";

export const metadata = {
  title: "Community and Culture",
  description: "Bajaranga Puja Committee public information and Saraswati Puja celebration | ବଜରଙ୍ଗ ପୂଜା କମିଟି ଓ ସରସ୍ୱତୀ ପୂଜା।",
  openGraph: { title: "PujaConnect Community and Culture", description: "Bajaranga Puja Committee public website." }
};

export default function HomePage() {
  return (
    <PublicLayout>
      <HomePageContent />
    </PublicLayout>
  );
}
