"use client";

import { useState } from "react";
import { galleryItems } from "@/data/publicData";
import { Container } from "@/components/common/Container";
import { PageHero } from "@/components/public/PageHero";
import { EmptyState } from "@/components/common/EmptyState";

export function GalleryGrid() {
  const [category, setCategory] = useState("All");
  const [selected, setSelected] = useState(null);
  const categories = ["All", ...new Set(galleryItems.map((item) => item.category))];
  const visible = category === "All" ? galleryItems : galleryItems.filter((item) => item.category === category);

  return (
    <>
      <PageHero eyebrow="Gallery" title="Festival gallery" description="Sample Saraswati Puja-related illustrations. These are placeholders and are not photographs of the committee." demo />
      <Container className="py-12">
        <div className="flex flex-wrap gap-2">
          {categories.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(item)} className={`rounded-[var(--radius-full)] border px-4 py-2 text-sm font-semibold ${category === item ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white" : "border-[var(--color-border)] bg-[var(--color-surface)]"}`}>
              {item}
            </button>
          ))}
        </div>

        {visible.length ? (
          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((item) => (
              <button key={item.id} type="button" onClick={() => setSelected(item)} className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] text-left shadow-[var(--shadow-sm)]" aria-label={`Preview ${item.title}`}>
                <img src={item.src} alt={item.title} className="aspect-[4/3] w-full object-cover" />
                <p className="p-4 text-sm font-semibold">{item.title}</p>
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-7"><EmptyState title="No gallery images" description="Try another category." /></div>
        )}
      </Container>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label="Image preview" onClick={() => setSelected(null)}>
          <div className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-[var(--radius-xl)] bg-white" onClick={(event) => event.stopPropagation()}>
            <button type="button" onClick={() => setSelected(null)} className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-[var(--radius-full)] bg-white text-xl shadow" aria-label="Close image preview">×</button>
            <img src={selected.src} alt={selected.title} className="max-h-[78vh] w-full object-contain" />
            <p className="p-4 text-sm font-semibold">{selected.title}</p>
          </div>
        </div>
      )}
    </>
  );
}
