"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Columns2,
  Headphones,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
} from "lucide-react";
import type {
  ExtractedArticle,
  ReaderViewMode,
  SectionAudioData,
} from "@/types/article";

const PLAYBACK_RATES = [0.85, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];

const VISUAL_VIEW_TABS = [
  { id: "split", label: "Split", icon: Columns2 },
  { id: "visuals", label: "Visuals", icon: ImageIcon },
  { id: "audio", label: "Audio", icon: Headphones },
] as const;

const TEXT_VIEW_TABS = [
  { id: "split", label: "Read", icon: BookOpen },
  { id: "audio", label: "Focus", icon: Headphones },
] as const;

interface PlayerDockProps {
  article: ExtractedArticle;
  hasVisuals?: boolean;
  activeSectionIndex: number;
  currentSectionAudio: SectionAudioData | null;
  isPlaying: boolean;
  isGeneratingCurrent: boolean;
  preparingNext: boolean;
  device: boolean;
  deviceSupported: boolean;
  switchVoice: (device: boolean) => void;
  precise: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  currentVoice: string;
  statusMessage: string | null;
  viewMode: ReaderViewMode;
  onViewModeChange: (mode: ReaderViewMode) => void;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onSkipRelative: (deltaSec: number) => void;
  onPrevSection: () => void;
  onNextSection: () => void;
  onCyclePlaybackRate: () => void;
  onOpenSettings: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function PlayerDock({
  article,
  hasVisuals = true,
  activeSectionIndex,
  currentSectionAudio,
  isPlaying,
  isGeneratingCurrent,
  preparingNext,
  device,
  deviceSupported,
  switchVoice,
  precise,
  currentTime,
  duration,
  playbackRate,
  currentVoice,
  statusMessage,
  viewMode,
  onViewModeChange,
  onTogglePlay,
  onSeek,
  onSkipRelative,
  onPrevSection,
  onNextSection,
  onCyclePlaybackRate,
  onOpenSettings,
}: PlayerDockProps) {
  const [minimized, setMinimized] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Direct-DOM refs for 120fps zero-re-render scrubbing (no audio seek / text sync until release!)
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const mobileTimeRef = useRef<HTMLSpanElement | null>(null);
  const desktopTimeRef = useRef<HTMLSpanElement | null>(null);
  const scrubRectRef = useRef<{ left: number; width: number } | null>(null);
  const scrubTimeRef = useRef<number>(0);
  const isScrubbingRef = useRef(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("folio-dock-minimized") === "1") {
        setMinimized(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setMinimizedPersisted = (next: boolean) => {
    setMinimized(next);
    try {
      window.localStorage.setItem("folio-dock-minimized", next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    // Don't hijack scrubber drags
    if ((e.target as HTMLElement)?.closest("[data-scrubber]")) return;
    const t = e.touches[0];
    touchStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const t = e.changedTouches[0];
    const dx =
      (t?.clientX ?? touchStartRef.current.x) - touchStartRef.current.x;
    const dy =
      (t?.clientY ?? touchStartRef.current.y) - touchStartRef.current.y;
    touchStartRef.current = null;
    // Require predominantly vertical swipe so diagonal/horizontal swipes never collapse dock
    if (Math.abs(dy) < Math.abs(dx) * 1.25) return;
    if (dy > 24 && !minimized) {
      setMinimizedPersisted(true);
    } else if (dy < -24 && minimized) {
      setMinimizedPersisted(false);
    }
  };

  const section = article.sections[activeSectionIndex];
  const canScrub = Boolean(currentSectionAudio && duration > 0);
  const shownTime = isScrubbing ? scrubTimeRef.current : currentTime;
  const shownRatio =
    duration > 0 ? Math.min(1, Math.max(0, shownTime / duration)) : 0;
  const formattedRate =
    playbackRate % 1 === 0
      ? `${playbackRate}.0x`
      : `${Number(playbackRate.toFixed(2))}x`;

  const paintScrubFrame = (ratio: number, timeSec: number) => {
    const clampedRatio = Math.min(1, Math.max(0, ratio));
    const pct = clampedRatio * 100;
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${clampedRatio})`;
    }
    if (thumbRef.current) {
      thumbRef.current.style.left = `${pct}%`;
    }
    if (bubbleRef.current) {
      // Keep floating time pill inside viewport edges
      const clampedBubblePct = Math.min(92, Math.max(8, pct));
      bubbleRef.current.style.left = `${clampedBubblePct}%`;
      bubbleRef.current.textContent = formatTime(timeSec);
    }
    const formattedPair = `${formatTime(timeSec)} / ${formatTime(duration)}`;
    if (mobileTimeRef.current) {
      mobileTimeRef.current.textContent = formattedPair;
    }
    if (desktopTimeRef.current) {
      desktopTimeRef.current.textContent = formattedPair;
    }
  };

  const computeRatioFromClientX = (clientX: number): number => {
    const rect = scrubRectRef.current;
    if (!rect || rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canScrub || !trackRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = trackRef.current.getBoundingClientRect();
    scrubRectRef.current = { left: rect.left, width: rect.width };
    isScrubbingRef.current = true;
    setIsScrubbing(true);

    const ratio = computeRatioFromClientX(e.clientX);
    const nextTime = ratio * duration;
    scrubTimeRef.current = nextTime;
    paintScrubFrame(ratio, nextTime);
  };

  const handleScrubPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current || !canScrub) return;
    e.stopPropagation();
    const ratio = computeRatioFromClientX(e.clientX);
    const nextTime = ratio * duration;
    scrubTimeRef.current = nextTime;
    paintScrubFrame(ratio, nextTime);
  };

  const finishScrub = (
    e: React.PointerEvent<HTMLDivElement>,
    commit: boolean,
  ) => {
    if (!isScrubbingRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalTime = scrubTimeRef.current;
    isScrubbingRef.current = false;
    scrubRectRef.current = null;
    setIsScrubbing(false);
    if (commit && canScrub) {
      onSeek(finalTime);
    }
  };

  const handleScrubKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canScrub) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onSeek(Math.max(0, currentTime - 5));
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onSeek(Math.min(duration, currentTime + 5));
    }
  };

  const viewTabs = hasVisuals ? VISUAL_VIEW_TABS : TEXT_VIEW_TABS;

  const renderCompactModePills = () => (
    <div
      className="inline-flex shrink-0 items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] dark:bg-[#1f1f1d] p-0.5"
      role="tablist"
      aria-label="Mobile view mode"
    >
      {viewTabs.map((tab) => {
        const Icon = tab.icon;
        const active = viewMode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={`${tab.label} view`}
            onClick={() => onViewModeChange(tab.id)}
            className={`inline-flex h-6.5 items-center justify-center gap-1 rounded-full transition cursor-pointer ${
              active
                ? "bg-[var(--surface)] dark:bg-[#3a3a37] dark:ring-1 dark:ring-white/[0.08] px-2.5 text-[11px] font-semibold text-[var(--ink)] shadow-2xs"
                : "w-7 text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {active && <span>{tab.label}</span>}
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative z-30 shrink-0 border-t border-[var(--border)] bg-[var(--surface)]/96 backdrop-blur-lg shadow-[0_-6px_24px_rgba(0,0,0,0.06)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.28)] pb-[env(safe-area-inset-bottom)]"
    >
      {/* 120fps Zero-Sync-During-Drag Scrubber Track (commits audio/text seek cleanly on release) */}
      <div
        ref={trackRef}
        data-scrubber="1"
        role="slider"
        tabIndex={canScrub ? 0 : -1}
        aria-label="Audio playback progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration || 0)}
        aria-valuenow={Math.round(currentTime || 0)}
        aria-disabled={!canScrub}
        onPointerDown={handleScrubPointerDown}
        onPointerMove={handleScrubPointerMove}
        onPointerUp={(e) => finishScrub(e, true)}
        onPointerCancel={(e) => finishScrub(e, false)}
        onKeyDown={handleScrubKeyDown}
        className={`group relative w-full select-none touch-none ${
          canScrub ? "cursor-pointer" : "cursor-default"
        }`}
      >
        {/* Generous invisible vertical touch hit zone (32px tall) */}
        <div className="absolute -top-3.5 left-0 right-0 h-8 z-10" />

        {/* Floating live time preview pill while dragging */}
        <div
          ref={bubbleRef}
          style={{
            left: `${Math.min(92, Math.max(8, shownRatio * 100))}%`,
          }}
          className={`pointer-events-none absolute -top-9 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink)] shadow-md transition-opacity duration-100 ${
            isScrubbing ? "opacity-100" : "opacity-0"
          }`}
        >
          {formatTime(shownTime)}
        </div>

        {/* Track + GPU scaleX progress bar (zero layout thrash!) */}
        <div
          className={`relative w-full overflow-hidden bg-[var(--surface-muted)] transition-[height] duration-100 ${
            isScrubbing ? "h-2.5" : "h-1.5 group-hover:h-2"
          }`}
        >
          <div
            ref={fillRef}
            className="h-full w-full origin-left bg-[var(--accent)] will-change-transform"
            style={{
              transform: `scaleX(${shownRatio})`,
            }}
          />
        </div>

        {/* Tactile thumb indicator (visible while dragging or hovering on desktop) */}
        <div
          ref={thumbRef}
          style={{
            left: `${shownRatio * 100}%`,
          }}
          className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] ring-2 ring-[var(--surface)] shadow-sm transition-transform duration-100 ${
            isScrubbing
              ? "h-4 w-4 scale-100 opacity-100"
              : "h-3 w-3 scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100"
          }`}
        />
      </div>

      <div className="mx-auto flex items-center justify-between gap-2 px-3 pt-1.5 md:justify-center md:gap-5">
        <div
          className="flex rounded-full bg-[var(--surface-muted)] p-0.5 text-xs"
          role="group"
          aria-label="Narration mode"
        >
          {[false, true].map(
            (d) =>
              (!d || deviceSupported) && (
                <button
                  key={String(d)}
                  aria-pressed={device === d}
                  onClick={() => switchVoice(d)}
                  className={
                    "min-h-9 cursor-pointer rounded-full px-3 font-semibold " +
                    (device === d
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "text-[var(--ink-muted)]")
                  }
                >
                  {d ? "Device" : "Gemini"}
                </button>
              ),
          )}
        </div>
        <span className="text-right text-xs leading-tight text-[var(--ink-muted)]">
          {device
            ? "No Gemini requests"
            : isGeneratingCurrent
              ? "Generating chapter…"
              : preparingNext
                ? `Preparing chapter ${activeSectionIndex + 2}…`
                : currentSectionAudio && activeSectionIndex === article.sections.length - 1
                  ? "Saved audio · free replay"
                  : precise
                    ? "New chapters use speech + word sync"
                    : "New chapters use speech quota"}
        </span>
      </div>
      {/* MOBILE LAYOUT (< md): Slim 2-row studio dock or 1-row mini-bar (swipe down/up or tap chevron) */}
      <div className="md:hidden">
        {minimized ? (
          /* ULTRA-SLIM MINI-BAR (~46px): reclaims ~100px for reading & charts */
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                onClick={onTogglePlay}
                disabled={isGeneratingCurrent}
                className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs active:scale-95 disabled:opacity-75 cursor-pointer"
                aria-label={isPlaying ? "Pause narration" : "Play narration"}
              >
                {isGeneratingCurrent ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMinimizedPersisted(false)}
                className="min-w-0 flex-1 text-left cursor-pointer"
                aria-label="Expand audio controls"
              >
                <div className="flex items-center gap-1.5 text-[11px] leading-tight">
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-[var(--accent)]">
                    CH {activeSectionIndex + 1}/{article.sections.length}
                  </span>
                  <span className="truncate font-medium text-[var(--ink)]">
                    {statusMessage || section?.title || article.title}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-subtle)]">
                  <span ref={mobileTimeRef}>
                    {currentSectionAudio
                      ? `${formatTime(shownTime)} / ${formatTime(duration)}`
                      : `${article.estimatedMinutes}m`}
                  </span>{" "}
                  · {formattedRate}
                </div>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {renderCompactModePills()}
              <button
                type="button"
                onClick={() => setMinimizedPersisted(false)}
                className="flex h-7.5 w-7.5 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Expand player controls"
                title="Expand controls (or swipe up)"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          /* COMPACT 2-ROW DOCK (inline mode switcher — zero dedicated Row 3 waste!) */
          <div className="px-3 pt-1.5 pb-2 space-y-1.5">
            {/* Subtle swipe-down affordance bar */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setMinimizedPersisted(true)}
                className="h-1 w-9 rounded-full bg-[var(--border-strong)]/70 cursor-pointer"
                aria-label="Minimize player dock"
                title="Minimize player (or swipe down)"
              />
            </div>

            {/* Row 1: Chapter + timestamp + inline compact Split/Visuals/Audio pill + minimize */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] leading-tight">
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-[var(--accent)]">
                    CH {activeSectionIndex + 1}/{article.sections.length}
                  </span>
                  <span className="truncate font-medium text-[var(--ink)]">
                    {statusMessage || section?.title || article.title}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-subtle)]">
                  <span ref={mobileTimeRef}>
                    {currentSectionAudio
                      ? `${formatTime(shownTime)} / ${formatTime(duration)}`
                      : `${article.estimatedMinutes}m listen`}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {renderCompactModePills()}
                <button
                  type="button"
                  onClick={() => setMinimizedPersisted(true)}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-subtle)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
                  aria-label="Minimize player controls"
                  title="Minimize player (or swipe down)"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Row 2: One-Thumb Transport Controls */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={onCyclePlaybackRate}
                className="flex h-8.5 min-w-[44px] items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs font-semibold text-[var(--ink)] cursor-pointer"
                aria-label="Change playback speed"
              >
                {formattedRate}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onPrevSection}
                  disabled={activeSectionIndex === 0}
                  className="flex h-8.5 w-8.5 items-center justify-center rounded-full text-[var(--ink-muted)] disabled:opacity-30 cursor-pointer"
                  aria-label="Previous chapter"
                >
                  <SkipBack className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onSkipRelative(-15)}
                  disabled={!currentSectionAudio}
                  className="flex h-9.5 w-9.5 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                  aria-label="Rewind 15 seconds"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  disabled={isGeneratingCurrent}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] shadow-md active:scale-95 disabled:opacity-75 cursor-pointer"
                  aria-label={isPlaying ? "Pause narration" : "Play narration"}
                >
                  {isGeneratingCurrent ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="h-5 w-5 fill-current" />
                  ) : (
                    <Play className="h-5 w-5 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSkipRelative(15)}
                  disabled={!currentSectionAudio}
                  className="flex h-9.5 w-9.5 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                  aria-label="Forward 15 seconds"
                >
                  <RotateCw className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={onNextSection}
                  disabled={activeSectionIndex >= article.sections.length - 1}
                  className="flex h-8.5 w-8.5 items-center justify-center rounded-full text-[var(--ink-muted)] disabled:opacity-30 cursor-pointer"
                  aria-label="Next chapter"
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex h-8.5 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--ink-muted)] cursor-pointer"
                aria-label="Voice settings"
              >
                {currentVoice.slice(0, 6)}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* DESKTOP LAYOUT (md+): Single sleek studio dock row, also collapsible to a slim mini-strip */}
      {minimized ? (
        <div className="hidden md:flex mx-auto max-w-[1680px] items-center justify-between gap-4 px-6 py-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={isGeneratingCurrent}
              className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-75 cursor-pointer"
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
              aria-label={isPlaying ? "Pause narration" : "Play narration"}
            >
              {isGeneratingCurrent ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              )}
            </button>
            <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              CH {activeSectionIndex + 1}/{article.sections.length}
            </span>
            <span className="truncate text-xs font-medium text-[var(--ink)]">
              {statusMessage || section?.title || article.title}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {currentSectionAudio && (
              <span
                ref={desktopTimeRef}
                className="font-mono text-[11px] text-[var(--ink-subtle)]"
              >
                {formatTime(shownTime)} / {formatTime(duration)}
              </span>
            )}
            <button
              type="button"
              onClick={onCyclePlaybackRate}
              className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              {formattedRate}
            </button>
            <button
              type="button"
              onClick={() => setMinimizedPersisted(false)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
              title="Expand player dock"
              aria-label="Expand player dock"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="hidden md:flex mx-auto max-w-[1680px] items-center justify-between gap-4 px-6 py-2.5">
          {/* Left: Chapter Info & Live Status */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              {isGeneratingCurrent ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  CH {activeSectionIndex + 1}/{article.sections.length}
                </span>
                <span className="truncate text-sm font-medium text-[var(--ink)]">
                  {section?.title || article.title}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--ink-subtle)]">
                {statusMessage ? (
                  <span className="truncate text-[var(--accent)] font-medium">
                    {statusMessage}
                  </span>
                ) : currentSectionAudio ? (
                  <>
                    <span ref={desktopTimeRef} className="font-mono">
                      {formatTime(shownTime)} / {formatTime(duration)}
                    </span>
                    {currentSectionAudio.alignmentSource ===
                    "gemini-transcribe" ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.2 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Sparkles className="h-2.5 w-2.5" />
                        Word-synced
                      </span>
                    ) : currentSectionAudio.alignmentPending ? (
                      <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)]/70 px-1.5 py-0.2 text-[10px] font-medium text-[var(--accent)]">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        Syncing words…
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span>Press Play to generate this chapter</span>
                )}
              </div>
            </div>
          </div>

          {/* Center: Primary Transport Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrevSection}
              disabled={activeSectionIndex === 0}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              title="Previous chapter"
              aria-label="Previous chapter"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onSkipRelative(-15)}
              disabled={!currentSectionAudio}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              title="Back 15 seconds (←)"
              aria-label="Rewind 15 seconds"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={isGeneratingCurrent}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)] shadow-md transition hover:scale-105 hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-75 cursor-pointer"
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
              aria-label={isPlaying ? "Pause narration" : "Play narration"}
            >
              {isGeneratingCurrent ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSkipRelative(15)}
              disabled={!currentSectionAudio}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              title="Forward 15 seconds (→)"
              aria-label="Forward 15 seconds"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onNextSection}
              disabled={activeSectionIndex >= article.sections.length - 1}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              title="Next chapter"
              aria-label="Next chapter"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          {/* Right: Speed, Voice & Collapse Toggle */}
          <div className="flex flex-1 items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCyclePlaybackRate}
              className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--ink)] transition hover:border-[var(--border-strong)] cursor-pointer"
              title={`Playback speed (${PLAYBACK_RATES.join("x, ")}x)`}
            >
              {formattedRate}
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs font-medium text-[var(--ink-muted)] transition hover:border-[var(--accent)] hover:text-[var(--ink)] cursor-pointer"
              title="Change Gemini TTS voice or model"
            >
              <span className="h-2 w-2 rounded-full bg-[var(--accent)]" />
              <span>{currentVoice}</span>
            </button>

            <button
              type="button"
              onClick={() => setMinimizedPersisted(true)}
              className="flex h-7.5 w-7.5 items-center justify-center rounded-full text-[var(--ink-subtle)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
              title="Minimize player bar"
              aria-label="Minimize player bar"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export { PLAYBACK_RATES };
