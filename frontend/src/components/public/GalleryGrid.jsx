"use client";

import { useCallback, useEffect, useState } from "react";
import { Container } from "@/components/common/Container";
import { PageHero } from "@/components/public/PageHero";
import { EmptyState } from "@/components/common/EmptyState";
import { useLanguage } from "@/i18n/LanguageContext";
import { galleryService, galleryMediaUrl } from "@/services/galleryService";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";

export function GalleryGrid() {
  const { t, tUi } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const canModerate = user?.role === "ADMIN" || user?.role === "SECRETARY";

  const load = useCallback(async () => {
    setError("");
    try {
      const data = user ? await galleryService.list() : await galleryService.publicList();
      setItems(data.uploads);
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }, [user, tUi]);

  useEffect(() => {
    if (!authLoading) load();
  }, [authLoading, load]);

  async function upload(event) {
    event.preventDefault();
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      await galleryService.upload(file);
      setFile(null);
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setUploading(false);
    }
  }

  async function moderate(id, status) {
    try {
      await galleryService.moderate(id, status);
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  async function remove(id) {
    if (!window.confirm(tUi("Delete this upload?"))) return;
    try {
      await galleryService.remove(id);
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  return (
    <>
      <PageHero eyebrow={t("nav.gallery")} title={t("public.galleryTitle")} description={t("public.galleryDescription")} />
      <Container className="py-12">
        {user && (
          <form onSubmit={upload} className="mb-7 flex flex-wrap items-end gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <label className="grid gap-2 text-sm font-semibold">{tUi("Photo or video")}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={(event) => setFile(event.target.files?.[0] || null)} />
            </label>
            <Button type="submit" disabled={!file || uploading}>{uploading ? tUi("Uploading...") : tUi("Upload")}</Button>
          </form>
        )}
        {error && <p className="mb-7 text-sm text-[var(--color-error)]">{error}</p>}
        {items.length ? (
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] text-left shadow-[var(--shadow-sm)]">
                <button type="button" onClick={() => setSelected(item)} className="block w-full text-left" aria-label={`${tUi("Preview")} ${item.fileName}`}>
                  {item.mediaType === "VIDEO"
                    ? <video src={galleryMediaUrl(item.fileUrl)} className="aspect-[4/3] w-full object-cover" muted />
                    : <img src={galleryMediaUrl(item.fileUrl)} alt={item.fileName} className="aspect-[4/3] w-full object-cover" />}
                  <p className="p-4 text-sm font-semibold">{item.fileName}</p>
                </button>
                {user && (
                  <div className="border-t border-[var(--color-border)] p-4">
                    <Badge variant={item.status === "APPROVED" ? "success" : item.status === "REJECTED" ? "error" : "warning"}>{tUi(item.status)}</Badge>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canModerate && item.status === "PENDING" && <>
                        <Button size="sm" onClick={() => moderate(item.id, "APPROVED")}>{tUi("Approve")}</Button>
                        <Button size="sm" variant="secondary" onClick={() => moderate(item.id, "REJECTED")}>{tUi("Reject")}</Button>
                      </>}
                      {(canModerate || item.uploaderId === user.id) && <Button size="sm" variant="secondary" onClick={() => remove(item.id)}>{tUi("Delete")}</Button>}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-7"><EmptyState title={tUi("No gallery images")} description={tUi("Approved photos and videos will appear here.")} /></div>
        )}
      </Container>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={tUi("Image preview")} onClick={() => setSelected(null)}>
          <div className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-[var(--radius-xl)] bg-white" onClick={(event) => event.stopPropagation()}>
            <button type="button" onClick={() => setSelected(null)} className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-[var(--radius-full)] bg-white text-xl shadow" aria-label={tUi("Close image preview")}>×</button>
            {selected.mediaType === "VIDEO"
              ? <video src={galleryMediaUrl(selected.fileUrl)} controls className="max-h-[78vh] w-full object-contain" />
              : <img src={galleryMediaUrl(selected.fileUrl)} alt={selected.fileName} className="max-h-[78vh] w-full object-contain" />}
            <p className="p-4 text-sm font-semibold">{selected.fileName}</p>
          </div>
        </div>
      )}
    </>
  );
}
