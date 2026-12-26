import { AccessDeniedContent } from "@/components/auth/AccessDeniedContent";

export const metadata = { title: "Access denied", description: "Permission denied." };

export default function AccessDeniedPage() {
  return <AccessDeniedContent />;
}
