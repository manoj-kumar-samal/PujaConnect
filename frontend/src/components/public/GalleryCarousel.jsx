"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { galleryMediaUrl } from "@/services/galleryService";

export function GalleryCarousel({ items, tUi }) {
  const carouselRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const scrollToPage = useCallback((targetPage) => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    const maxScroll = Math.max(0, carousel.scrollWidth - carousel.clientWidth);
    carousel.scrollTo({
      left: Math.min(targetPage * carousel.clientWidth, maxScroll),
      behavior: reducedMotion ? "auto" : "smooth"
    });
  }, [reducedMotion]);

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return;

    const updatePageCount = () => {
      if (!carousel.clientWidth) return;
      const maxScroll = Math.max(0, carousel.scrollWidth - carousel.clientWidth);
      const pages = Math.max(1, Math.ceil(maxScroll / carousel.clientWidth) + 1);
      setPageCount(pages);
      setPage((current) => Math.min(current, pages - 1));
    };
    updatePageCount();
    const observer = new ResizeObserver(updatePageCount);
    observer.observe(carousel);
    return () => observer.disconnect();
  }, [items.length]);

  useEffect(() => {
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (paused || pageCount < 2) return undefined;
    const interval = window.setInterval(() => {
      const carousel = carouselRef.current;
      if (!carousel) return;
      const currentPage = Math.round(carousel.scrollLeft / carousel.clientWidth);
      scrollToPage((currentPage + 1) % pageCount);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [pageCount, paused, scrollToPage]);

  useEffect(() => {
    if (!selected) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selected]);

  if (items.length === 0) return null;

  function updatePage() {
    const carousel = carouselRef.current;
    if (!carousel?.clientWidth) return;
    setPage(Math.min(pageCount - 1, Math.round(carousel.scrollLeft / carousel.clientWidth)));
  }

  function movePage(direction) {
    const nextPage = Math.max(0, Math.min(pageCount - 1, page + direction));
    scrollToPage(nextPage);
  }

  return (
    <>
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label={tUi("Approved gallery")}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
        }}
      >
        <div
          ref={carouselRef}
          onScroll={updatePage}
          className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((item) => (
            <article key={item.id} className="min-w-[86%] snap-start sm:min-w-[47%] lg:min-w-[31%]">
              <button
                type="button"
                onClick={() => setSelected(item)}
                className="group relative block w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] text-left shadow-[var(--shadow-sm)]"
                aria-label={`${tUi("Open gallery item")} ${item.fileName}`}
              >
                {item.mediaType === "VIDEO" ? (
                  <>
                    <video
                      src={galleryMediaUrl(item.fileUrl)}
                      muted
                      playsInline
                      preload="metadata"
                      className="aspect-[4/3] w-full bg-black object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/10 text-4xl text-white transition-colors group-hover:bg-black/25" aria-hidden="true">▶</span>
                  </>
                ) : (
                  <img
                    src={galleryMediaUrl(item.fileUrl)}
                    alt={item.fileName}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover"
                  />
                )}
                <span className="block truncate p-4 text-sm font-semibold">{item.fileName}</span>
              </button>
            </article>
          ))}
        </div>
        {pageCount > 1 && (
          <div className="mt-4 flex items-center justify-center gap-3">
            <button type="button" onClick={() => movePage(-1)} disabled={page === 0} className="rounded-full border border-[var(--color-border)] px-4 py-2 text-sm disabled:opacity-40" aria-label={tUi("Previous gallery page")}>←</button>
            <div className="flex items-center gap-2" role="group" aria-label={tUi("Gallery pages")}>
              {Array.from({ length: pageCount }, (_, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => scrollToPage(index)}
                  className={`h-2.5 rounded-full transition-all ${page === index ? "w-6 bg-[var(--color-primary)]" : "w-2.5 bg-[var(--color-border)]"}`}
                  aria-label={`${tUi("Gallery page")} ${index + 1}`}
                  aria-current={page === index ? "true" : undefined}
                />
              ))}
            </div>
            <button type="button" onClick={() => movePage(1)} disabled={page >= pageCount - 1} className="rounded-full border border-[var(--color-border)] px-4 py-2 text-sm disabled:opacity-40" aria-label={tUi("Next gallery page")}>→</button>
          </div>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={tUi("Gallery preview")}
          onClick={() => setSelected(null)}
        >
          <div className="relative max-h-[90vh] max-w-5xl overflow-hidden rounded-[var(--radius-xl)] bg-black" onClick={(event) => event.stopPropagation()}>
            <button type="button" onClick={() => setSelected(null)} className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl shadow" aria-label={tUi("Close gallery preview")}>×</button>
            {selected.mediaType === "VIDEO"
              ? <video src={galleryMediaUrl(selected.fileUrl)} controls autoPlay playsInline className="max-h-[78vh] w-full object-contain" />
              : <img src={galleryMediaUrl(selected.fileUrl)} alt={selected.fileName} className="max-h-[78vh] w-full object-contain" />}
            <p className="bg-white p-4 text-sm font-semibold">{selected.fileName}</p>
          </div>
        </div>
      )}
    </>
  );
}
