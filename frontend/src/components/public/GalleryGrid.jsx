"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Container } from "@/components/common/Container";
import { PageHero } from "@/components/public/PageHero";
import { EmptyState } from "@/components/common/EmptyState";
import { useLanguage } from "@/i18n/LanguageContext";
import { galleryService, galleryMediaUrl, MAX_GALLERY_FILES, validateGalleryFile, validateGallerySelection } from "@/services/galleryService";
import { GalleryCarousel } from "@/components/public/GalleryCarousel";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";

export function GalleryGrid({ dashboard = false }) {
  const { t, tUi } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [files, setFiles] = useState([]);
  const filesRef = useRef(files);
  const [results, setResults] = useState([]);
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const canModerate = user?.role === "ADMIN" || user?.role === "SECRETARY";

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => () => {
    filesRef.current.forEach((entry) => URL.revokeObjectURL(entry.preview));
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const data = dashboard ? await galleryService.list() : await galleryService.publicList();
      setItems(data.uploads);
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }, [dashboard, tUi]);

  useEffect(() => {
    if (!authLoading) load();
  }, [authLoading, load]);

  function addFiles(event) {
    const incoming = Array.from(event.target.files || []);
    event.target.value = "";
    setError("");
    if (!incoming.length) return;
    const invalidFiles = incoming
      .map((file) => ({ file, message: validateGalleryFile(file) }))
      .filter((entry) => entry.message);
    const validFiles = incoming.filter((file) => !validateGalleryFile(file));
    const validationError = validateGallerySelection(validFiles, files.length);
    if (validationError) {
      setError(tUi(validationError));
      return;
    }
    setResults(invalidFiles.map(({ file, message }) => ({
      fileName: file.name,
      success: false,
      message
    })));
    if (!validFiles.length) return;
    const newEntries = validFiles.map((file) => ({
      id: `${Date.now()}-${Math.random()}`,
      file,
      preview: URL.createObjectURL(file)
    }));
    setFiles((current) => [...current, ...newEntries]);
  }

  function removeSelectedFile(fileId) {
    const entry = files.find((item) => item.id === fileId);
    if (entry) URL.revokeObjectURL(entry.preview);
    setFiles((current) => current.filter((item) => item.id !== fileId));
  }

  async function upload(event) {
    event.preventDefault();
    if (!files.length) return;
    setUploading(true);
    setError("");
    setUploadProgress(0);
    const submittedFiles = files;
    try {
      const payload = await galleryService.upload(
        submittedFiles.map((entry) => entry.file),
        setUploadProgress
      );
      const uploadResults = payload.results || [];
      setResults(uploadResults.map((result) => ({
        fileName: result.fileName,
        success: result.success,
        message: result.message
      })));
      const succeededIds = new Set(uploadResults
        .filter((result) => result.success)
        .map((result) => submittedFiles[result.index]?.id));
      submittedFiles.forEach((entry) => {
        if (succeededIds.has(entry.id)) URL.revokeObjectURL(entry.preview);
      });
      setFiles((current) => current.filter((entry) => !succeededIds.has(entry.id)));
      await load();
    } catch (requestError) {
      const uploadResults = requestError.data?.results;
      if (uploadResults) {
        setResults(uploadResults.map((result) => ({
          fileName: result.fileName,
          success: result.success,
          message: result.message
        })));
        const succeededIds = new Set(uploadResults
          .filter((result) => result.success)
          .map((result) => submittedFiles[result.index]?.id));
        submittedFiles.forEach((entry) => {
          if (succeededIds.has(entry.id)) URL.revokeObjectURL(entry.preview);
        });
        setFiles((current) => current.filter((entry) => !succeededIds.has(entry.id)));
      } else {
        setError(tUi(requestError.message));
        setResults(submittedFiles.map(({ file }) => ({
          fileName: file.name,
          success: false,
          message: requestError.message
        })));
      }
      if (uploadResults?.some((result) => result.success)) await load();
    } finally {
      setUploading(false);
    }
  }

  async function moderate(id, status) {
    try {
      await galleryService.moderate(id, status, rejectionReasons[id] || "");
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

  function formatSize(size) {
    return size < 1024 * 1024
      ? `${(size / 1024).toFixed(0)} KB`
      : `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <>
      <PageHero eyebrow={t("nav.gallery")} title={t("public.galleryTitle")} description={t("public.galleryDescription")} />
      <Container className="py-12">
        {user && (
          <form onSubmit={upload} className="mb-7 grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid min-w-0 flex-1 gap-2 text-sm font-semibold">
                {tUi("Add photos or videos")}
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                  onChange={addFiles}
                  disabled={uploading}
                  className="max-w-full text-sm"
                />
              </label>
              <span className="text-sm text-[var(--color-muted)]">{files.length}/{MAX_GALLERY_FILES}</span>
              <Button type="submit" disabled={!files.length || uploading}>
                {uploading ? tUi("Uploading...") : tUi("Upload selected files")}
              </Button>
            </div>
            <p className="text-xs text-[var(--color-muted)]">{tUi("Select up to 10 files. Each file must be 10 MB or smaller.")}</p>
            {files.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {files.map((entry) => (
                  <div key={entry.id} className="flex min-w-0 items-center gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3">
                    {entry.file.type.startsWith("video/") || /\.(mp4|webm)$/i.test(entry.file.name)
                      ? <video src={entry.preview} muted playsInline preload="metadata" className="h-16 w-20 shrink-0 rounded object-cover" />
                      : <img src={entry.preview} alt="" className="h-16 w-20 shrink-0 rounded object-cover" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{entry.file.name}</p>
                      <p className="text-xs text-[var(--color-muted)]">{formatSize(entry.file.size)}</p>
                    </div>
                    <button type="button" onClick={() => removeSelectedFile(entry.id)} disabled={uploading} className="rounded px-2 py-1 text-sm text-[var(--color-error)] disabled:opacity-40" aria-label={`${tUi("Remove")} ${entry.file.name}`}>×</button>
                  </div>
                ))}
              </div>
            )}
            {uploading && (
              <div className="grid gap-1">
                <progress value={uploadProgress} max="100" className="w-full" aria-label={tUi("Upload progress")} />
                <p className="text-xs text-[var(--color-muted)]">{uploadProgress}%</p>
              </div>
            )}
          </form>
        )}
        {results.length > 0 && (
          <ul className="mb-6 grid gap-2" aria-live="polite">
            {results.map((result, index) => (
              <li key={`${result.fileName}-${index}`} className={`rounded p-3 text-sm ${result.success ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
                <span className="font-semibold">{result.fileName}</span>
                <span> — {result.success ? tUi("Uploaded and awaiting review") : tUi(result.message || "Upload failed")}</span>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mb-7 text-sm text-[var(--color-error)]" role="alert">{error}</p>}
        {dashboard ? (
          items.length ? (
            <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <article key={item.id} className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]">
                  {item.mediaType === "VIDEO"
                    ? <video src={galleryMediaUrl(item.fileUrl)} controls playsInline preload="metadata" className="aspect-[4/3] w-full bg-black object-cover" />
                    : <img src={galleryMediaUrl(item.fileUrl)} alt={item.fileName} loading="lazy" className="aspect-[4/3] w-full object-cover" />}
                  <div className="grid gap-3 p-4">
                    <p className="truncate text-sm font-semibold">{item.fileName}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant={item.status === "APPROVED" ? "success" : item.status === "REJECTED" ? "error" : "warning"}>{tUi(item.status)}</Badge>
                      {item.reviewedAt && <span className="text-xs text-[var(--color-muted)]">{new Date(item.reviewedAt).toLocaleString()}</span>}
                    </div>
                    {item.rejectionReason && <p className="text-sm text-[var(--color-error)]">{item.rejectionReason}</p>}
                    {canModerate && item.status === "PENDING" && (
                      <div className="grid gap-2">
                        <label className="grid gap-1 text-xs font-semibold">
                          {tUi("Rejection reason (optional)")}
                          <textarea value={rejectionReasons[item.id] || ""} maxLength={500} onChange={(event) => setRejectionReasons((current) => ({ ...current, [item.id]: event.target.value }))} className="min-h-16 rounded border border-[var(--color-border)] p-2 text-sm" />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" onClick={() => moderate(item.id, "APPROVED")}>{tUi("Approve")}</Button>
                          <Button size="sm" variant="secondary" onClick={() => moderate(item.id, "REJECTED")}>{tUi("Reject")}</Button>
                        </div>
                      </div>
                    )}
                    {(canModerate || item.uploaderId === user?.id) && <Button size="sm" variant="secondary" onClick={() => remove(item.id)}>{tUi("Delete")}</Button>}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-7"><EmptyState title={tUi("No gallery submissions")} description={tUi("Submitted photos and videos will appear here.")} /></div>
          )
        ) : items.length ? (
          <div className="mt-7"><GalleryCarousel items={items} tUi={tUi} /></div>
        ) : (
          <div className="mt-7"><EmptyState title={tUi("No gallery images")} description={tUi("Approved photos and videos will appear here.")} /></div>
        )}
      </Container>
    </>
  );
}
