"use client";

import React, { useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Radio,
  RotateCcw,
} from "lucide-react";
import type { ArticleVisual } from "@/types/article";

interface MobileVisualTrayProps {
  visuals: ArticleVisual[];
  displayedVisualId: string | null;
  syncedVisualId: string | null;
  isManualOverride: boolean;
  isPlaying: boolean;
  onSelectVisual: (visualId: string) => void;
  onResumeSync: () => void;
  onZoomVisual: (index: number) => void;
}

/**
 * Compact, collapsible, touch-swipeable pinned chart tray for Split mode on tall phones
 * (like OnePlus 15 in Chrome ~412x915). Keeps the active chart visible above scrolling prose
 * without starving text readability, and collapses into a 44px bar with one tap.
 */
export const MobileVisualTray = React.memo(function MobileVisualTray({
  visuals,
  displayedVisualId,
  syncedVisualId,
  isManualOverride,
  isPlaying,
  onSelectVisual,
  onResumeSync,
  onZoomVisual,
}: MobileVisualTrayProps) {
  const [collapsed, setCollapsed] = useState(false);
  const touchStartX = useRef<number | null>(null);

  if (visuals.length === 0) return null;

  const activeIdx = Math.max(
    0,
    visuals.findIndex((v) => v.id === displayedVisualId)
  );
  const visual = visuals[activeIdx] || visuals[0];

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const dx = endX - touchStartX.current;
    touchStartX.current = null;

    if (Math.abs(dx) < 42) return;
    if (dx < 0 && activeIdx < visuals.length - 1) {
      onSelectVisual(visuals[activeIdx + 1].id);
    } else if (dx > 0 && activeIdx > 0) {
      onSelectVisual(visuals[activeIdx - 1].id);
    }
  };

  if (collapsed) {
    return (
      <div className="lg:hidden shrink-0 border-b border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 backdrop-blur-xs">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="flex flex-1 min-w-0 items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="h-8 w-11 shrink-0 overflow-hidden rounded-md border border-black/10 bg-[#faf8f4] dark:border-white/10 dark:brightness-[0.92]">
              <img
                src={visual.imageUrl}
                alt={visual.title || `Figure ${activeIdx + 1}`}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] font-semibold text-[var(--accent)]">
                  FIG {String(activeIdx + 1).padStart(2, "0")}/{String(visuals.length).padStart(2, "0")}
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isManualOverride
                      ? "bg-amber-500"
                      : isPlaying
                      ? "bg-[var(--accent)] animate-pulse"
                      : "bg-[var(--border-strong)]"
                  }`}
                />
              </div>
              <div className="truncate text-xs font-medium text-[var(--ink)]">
                {visual.title || `Figure ${activeIdx + 1}`}
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
              <span>Show</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="lg:hidden shrink-0 border-b border-[var(--border)] bg-[var(--surface)] shadow-[0_4px_16px_rgba(0,0,0,0.04)] dark:shadow-[0_4px_18px_rgba(0,0,0,0.24)]">
      {/* Compact Header Strip */}
      <div className="flex items-center justify-between gap-2 px-3 pt-2 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {isManualOverride ? (
            <button
              type="button"
              onClick={onResumeSync}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Sync</span>
            </button>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-soft)]/70 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
              <Radio className={`h-2.5 w-2.5 ${isPlaying ? "animate-pulse" : ""}`} />
              <span>
                FIG {String(activeIdx + 1).padStart(2, "0")}/{String(visuals.length).padStart(2, "0")}
              </span>
            </span>
          )}
          <span className="truncate text-xs font-medium text-[var(--ink)]">
            {visual.title || `Figure ${activeIdx + 1}`}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onZoomVisual(activeIdx)}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] cursor-pointer"
            aria-label="Zoom chart full-screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] cursor-pointer"
            aria-label="Collapse chart preview"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Swipeable Crisp Chart Frame */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative mx-3 mb-2 overflow-hidden rounded-xl border border-[var(--border)] bg-[#faf8f4] dark:brightness-[0.93] p-2"
      >
        <div className="flex items-center justify-center">
          <img
            key={visual.id}
            src={visual.imageUrl}
            alt={visual.alt || visual.title || `Figure ${activeIdx + 1}`}
            onClick={() => onZoomVisual(activeIdx)}
            className="max-h-[25vh] w-auto max-w-full rounded object-contain cursor-zoom-in"
          />
        </div>

        {visuals.length > 1 && (
          <>
            <button
              type="button"
              disabled={activeIdx === 0}
              onClick={() => onSelectVisual(visuals[activeIdx - 1].id)}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-white/90 text-neutral-800 shadow-xs disabled:opacity-0 cursor-pointer"
              aria-label="Previous figure"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={activeIdx === visuals.length - 1}
              onClick={() => onSelectVisual(visuals[activeIdx + 1].id)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-white/90 text-neutral-800 shadow-xs disabled:opacity-0 cursor-pointer"
              aria-label="Next figure"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Subtle Progress Dots for Multi-Figure Swipe Affordance */}
      {visuals.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 pb-2">
          {visuals.map((v, idx) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onSelectVisual(v.id)}
              aria-label={`View Figure ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === activeIdx
                  ? "w-5 bg-[var(--accent)]"
                  : v.id === syncedVisualId
                  ? "w-2 bg-[var(--accent)]/45"
                  : "w-1.5 bg-[var(--border-strong)]"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
});
