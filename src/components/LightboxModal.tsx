"use client";

import React, { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import type { ArticleVisual } from "@/types/article";

interface LightboxModalProps {
  visuals: ArticleVisual[];
  activeIndex: number | null;
  onClose: () => void;
  onNavigate: (newIndex: number) => void;
}

export function LightboxModal({
  visuals,
  activeIndex,
  onClose,
  onNavigate,
}: LightboxModalProps) {
  useEffect(() => {
    if (activeIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && activeIndex > 0) {
        onNavigate(activeIndex - 1);
      }
      if (e.key === "ArrowRight" && activeIndex < visuals.length - 1) {
        onNavigate(activeIndex + 1);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeIndex, visuals.length, onClose, onNavigate]);

  const touchStartX = useRef<number | null>(null);

  if (activeIndex === null || !visuals[activeIndex]) return null;
  const visual = visuals[activeIndex];

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 48) return;
    if (dx < 0 && activeIndex < visuals.length - 1) onNavigate(activeIndex + 1);
    else if (dx > 0 && activeIndex > 0) onNavigate(activeIndex - 1);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-8 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 dark:border-[var(--border-strong)] bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--accent)]">
              FIG {String(activeIndex + 1).padStart(2, "0")} / {String(visuals.length).padStart(2, "0")}
            </span>
            <h3 className="truncate text-sm font-medium text-[var(--ink)]">
              {visual.title || `Figure ${activeIndex + 1}`}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={visual.imageUrl}
              download={visual.filename}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>PNG</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
              aria-label="Close zoom modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative flex flex-1 items-center justify-center overflow-auto bg-[#faf8f4] dark:brightness-[0.90] p-3 sm:p-6"
        >
          {activeIndex > 0 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex - 1)}
              className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full border border-black/10 bg-white/95 p-2.5 text-neutral-800 shadow-lg transition hover:scale-105 cursor-pointer"
              aria-label="Previous figure"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <img
            src={visual.imageUrl}
            alt={visual.alt || visual.title || `Figure ${activeIndex + 1}`}
            className="max-h-[70vh] max-w-full rounded-lg object-contain shadow-sm"
          />
          {activeIndex < visuals.length - 1 && (
            <button
              type="button"
              onClick={() => onNavigate(activeIndex + 1)}
              className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full border border-black/10 bg-white/95 p-2.5 text-neutral-800 shadow-lg transition hover:scale-105 cursor-pointer"
              aria-label="Next figure"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {visual.caption && (
          <div className="border-t border-[var(--border)] bg-[var(--surface)] px-6 py-4">
            <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
              {visual.caption}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
