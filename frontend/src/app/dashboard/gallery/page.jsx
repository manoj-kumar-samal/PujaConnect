"use client";

import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { GalleryGrid } from "@/components/public/GalleryGrid";

export default function DashboardGalleryPage() {
  return (
    <ProtectedRoute>
      <DashboardLayout>
        <GalleryGrid dashboard />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
