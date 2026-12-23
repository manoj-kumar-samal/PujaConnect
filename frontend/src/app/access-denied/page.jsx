import { AuthLayout } from "@/components/layout/AuthLayout";

export const metadata = { title: "Access denied", description: "Permission denied." };

export default function AccessDeniedPage() {
  return (
    <AuthLayout title="Access denied">
      <p className="text-[var(--color-muted)]">You do not have permission to view this area.</p>
    </AuthLayout>
  );
}
