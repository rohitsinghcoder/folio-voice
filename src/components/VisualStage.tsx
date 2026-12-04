"use client";

import React, { useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageOff,
  Link2,
  Maximize2,
  Radio,
  RotateCcw,
} from "lucide-react";
import type { ArticleBlock, ArticleVisual } from "@/types/article";
import { LiveCaptionTeleprompter } from "./LiveCaptionTeleprompter";

interface VisualStageProps {
  visuals: ArticleVisual[];
  displayedVisualId: string | null;
  syncedVisualId: string | null;
  isManualOverride: boolean;
  onSelectVisual: (visualId: string) => void;
  onResumeSync: () => void;
  onZoomVisual: (index: number) => void;
  onJumpToVisualContext?: (visual: ArticleVisual) => void;
  /** Expanded mode for Visuals Focus tab: shows live synced captions below the chart */
  expanded?: boolean;
  activeBlock?: ArticleBlock | null;
  activeWordIndexInBlock?: number | null;
  upcomingWordIndexInBlock?: number | null;
  onWordClick?: (block: ArticleBlock, wordIndex: number) => void;
  isPlaying?: boolean;
}

export function VisualStage({
  visuals,
  displayedVisualId,
  syncedVisualId,
  isManualOverride,
  onSelectVisual,
  onResumeSync,
  onZoomVisual,
  onJumpToVisualContext,
  expanded = false,
  activeBlock,
  activeWordIndexInBlock,
  upcomingWordIndexInBlock = null,
  onWordClick,
  isPlaying,
}: VisualStageProps) {
  const touchStartX = useRef<number | null>(null);

  if (visuals.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-subtle)] mb-4">
          <ImageOff className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-[var(--ink)]">
          No charts or figures detected
        </h3>
        <p className="mt-1.5 max-w-xs text-sm text-[var(--ink-muted)]">
          This article is text-only. Switch to Split or Audio Focus mode for an
          uninterrupted read-along experience.
        </p>
      </div>
    );
  }

  const activeIdx = Math.max(
    0,
    visuals.findIndex((v) => v.id === displayedVisualId)
  );
  const visual = visuals[activeIdx] || visuals[0];
  const syncedIdx = visuals.findIndex((v) => v.id === syncedVisualId);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx =
      (e.changedTouches[0]?.clientX ?? touchStartX.current) -
      touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 42) return;
    if (dx < 0 && activeIdx < visuals.length - 1) {
      onSelectVisual(visuals[activeIdx + 1].id);
    } else if (dx > 0 && activeIdx > 0) {
      onSelectVisual(visuals[activeIdx - 1].id);
    }
  };

  const renderLiveCaptionRibbon = () => {
    if (!expanded || !activeBlock) return null;
    const totalWords = activeBlock.text.trim().split(/\s+/).filter(Boolean).length;
    const progressPct =
      activeWordIndexInBlock !== null &&
      activeWordIndexInBlock !== undefined &&
      totalWords > 1
        ? Math.min(100, Math.round(((activeWordIndexInBlock + 1) / totalWords) * 100))
        : 0;

    return (
      <div className="mx-auto w-full max-w-4xl shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-5 sm:py-3.5 shadow-xs">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isPlaying
                  ? "bg-[var(--accent)] animate-pulse"
                  : "bg-[var(--border-strong)]"
              }`}
            />
            <span>{isPlaying ? "Speaking now" : "Current passage"}</span>
          </div>
          {totalWords > 0 && (
            <div className="flex items-center gap-2">
              <div className="h-1 w-14 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
        <LiveCaptionTeleprompter
          block={activeBlock}
          activeWordIndex={activeWordIndexInBlock ?? null}
          upcomingWordIndex={upcomingWordIndexInBlock}
          isPlaying={Boolean(isPlaying)}
          heightClass="h-[5.1rem] sm:h-[5.45rem]"
          textClassName="font-serif text-[16px] sm:text-[16.5px] leading-[1.6]"
          onWordClick={onWordClick}
        />
      </div>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--surface-muted)]/45 dark:bg-[#1f1f1d]">
      {/* Top Status & Controls Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/80 px-4 py-2.5 backdrop-blur-xs">
        <div className="flex items-center gap-2 min-w-0">
          {isManualOverride ? (
            <button
              type="button"
              onClick={onResumeSync}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] cursor-pointer"
              title={
                syncedIdx >= 0
                  ? `Return to Figure ${syncedIdx + 1} (following narrator)`
                  : "Resume live visual sync"
              }
            >
              <RotateCcw className="h-3 w-3" />
              <span>
                Back to live sync
                {syncedIdx >= 0 ? ` (Fig ${syncedIdx + 1})` : ""}
              </span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
              <Radio
                className={`h-3 w-3 ${
                  isPlaying ? "text-[var(--accent)] animate-pulse" : "text-[var(--ink-subtle)]"
                }`}
              />
              <span>Synced to narrator</span>
            </span>
          )}

          <span className="font-mono text-xs text-[var(--ink-subtle)]">
            FIG {String(activeIdx + 1).padStart(2, "0")} /{" "}
            {String(visuals.length).padStart(2, "0")}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {onJumpToVisualContext && (
            <button
              type="button"
              onClick={() => onJumpToVisualContext(visual)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
              title="Jump narrator to where this figure is discussed"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Play context</span>
            </button>
          )}

          <a
            href={visual.imageUrl}
            download={visual.filename}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            title="Download crisp PNG"
          >
            <Download className="h-3.5 w-3.5" />
          </a>

          <button
            type="button"
            onClick={() => onZoomVisual(activeIdx)}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
            title="Inspect full-screen"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Visual Display Stage */}
      <div className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden p-3 sm:p-5">
        <div
          className={`mx-auto flex w-full ${
            expanded ? "max-w-5xl" : "max-w-3xl"
          } flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm transition-all`}
        >
          {/* Warm-white paper backdrop keeps light-theme SVG charts legible even in Dark Mode */}
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="group relative flex flex-1 min-h-0 items-center justify-center bg-[#faf8f4] dark:brightness-[0.89] p-2.5 sm:p-4"
          >
            {visuals.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={activeIdx === 0}
                  onClick={() => onSelectVisual(visuals[activeIdx - 1].id)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full border border-black/10 bg-white/90 p-2 text-neutral-800 opacity-0 shadow-md transition group-hover:opacity-100 disabled:opacity-0 cursor-pointer"
                  aria-label="Previous figure"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={activeIdx === visuals.length - 1}
                  onClick={() => onSelectVisual(visuals[activeIdx + 1].id)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-black/10 bg-white/90 p-2 text-neutral-800 opacity-0 shadow-md transition group-hover:opacity-100 disabled:opacity-0 cursor-pointer"
                  aria-label="Next figure"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}

            <img
              key={visual.id}
              src={visual.imageUrl}
              alt={visual.alt || visual.title || `Figure ${activeIdx + 1}`}
              onClick={() => onZoomVisual(activeIdx)}
              className="max-h-full max-w-full rounded-lg object-contain transition-opacity duration-300 cursor-zoom-in"
            />
          </div>

          {/* Caption & Title Footer (shrink-0 so it never clips on mobile) */}
          <div className="shrink-0 border-t border-[var(--border)] px-3.5 py-2 sm:px-5 sm:py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--accent)]">
                    {visual.kind}
                  </span>
                  <h3 className="truncate text-xs sm:text-sm font-semibold text-[var(--ink)]">
                    {visual.title || `Figure ${activeIdx + 1}`}
                  </h3>
                </div>
                {visual.caption && visual.caption !== visual.title && (
                  <p className="mt-1 hidden sm:line-clamp-2 text-xs leading-relaxed text-[var(--ink-muted)]">
                    {visual.caption}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Live Teleprompter Subtitle Ribbon in Expanded Visuals Focus Mode */}
        {renderLiveCaptionRibbon()}
      </div>

      {/* Bottom Figure Filmstrip */}
      {visuals.length > 1 && (
        <div className="border-t border-[var(--border)] bg-[var(--surface)]/85 px-3 sm:px-4 py-2.5">
          <div className="no-scrollbar reader-scroll flex items-center gap-2 sm:gap-2.5 overflow-x-auto overscroll-x-contain touch-pan-x sm:touch-auto will-change-scroll [transform:translateZ(0)] [-webkit-overflow-scrolling:touch] pb-1">
            {visuals.map((v, idx) => {
              const selected = v.id === visual.id;
              const isSyncedTarget = v.id === syncedVisualId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVisual(v.id)}
                  className={`group relative flex shrink-0 items-center gap-2 rounded-xl border p-1.5 pr-3 text-left touch-pan-x sm:touch-auto transition-colors cursor-pointer ${
                    selected
                      ? "border-[var(--accent)] dark:border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]/30"
                      : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="relative h-10 w-14 overflow-hidden rounded-md bg-[#faf8f4] border border-black/5 dark:border-white/10 dark:brightness-[0.92] shrink-0">
                    <img
                      src={v.imageUrl}
                      alt={v.title || `Figure ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    {isSyncedTarget && (
                      <span
                        className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--accent)] ring-2 ring-white dark:ring-[#30302e]"
                        title="Currently synced with narrator"
                      />
                    )}
                  </div>
                  <div className="min-w-0 max-w-[140px]">
                    <div className="font-mono text-[10px] font-semibold text-[var(--accent)]">
                      FIG {String(idx + 1).padStart(2, "0")}
                    </div>
                    <div className="truncate text-[11px] font-medium text-[var(--ink)]">
                      {v.title || `Figure ${idx + 1}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
