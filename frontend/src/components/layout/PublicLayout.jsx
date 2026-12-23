import { PublicHeader } from "@/components/public/PublicHeader";
import { Footer } from "@/components/public/Footer";

export function PublicLayout({ children }) {
  return (
    <div className="min-h-screen">
      <PublicHeader />
      <main>{children}</main>
      <Footer />
    </div>
  );
}
