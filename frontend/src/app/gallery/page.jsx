import { PublicLayout } from "@/components/layout/PublicLayout";
import { GalleryGrid } from "@/components/public/GalleryGrid";

export const metadata = { title: "Gallery", description: "Sample Saraswati Puja gallery placeholder for PujaConnect." };

export default function GalleryPage() {
  return (
    <PublicLayout>
      <GalleryGrid />
    </PublicLayout>
  );
}
