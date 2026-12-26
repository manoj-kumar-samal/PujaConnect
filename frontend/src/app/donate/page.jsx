import { DonatePageContent } from "@/components/public/DonatePageContent";

export const metadata = {
  title: "Donate | ଦାନ",
  description: "Public donation information for Bajaranga Puja Committee | ବଜରଙ୍ଗ ପୂଜା କମିଟି ଦାନ ସୂଚନା।",
  openGraph: { title: "Support Saraswati Puja", description: "Public donation information interface." }
};

export default function DonatePage() {
  return <DonatePageContent />;
}
