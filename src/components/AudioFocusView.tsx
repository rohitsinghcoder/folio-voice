"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownCircle,
  CheckCircle2,
  Headphones,
  Loader2,
  Play,
  Volume2,
} from "lucide-react";
import type {
  ArticleBlock,
  ExtractedArticle,
  SectionAudioData,
} from "@/types/article";
import { findNearestWordIndex } from "@/lib/word-hit";

interface AudioFocusViewProps {
  article: ExtractedArticle;
  activeSectionIndex: number;
  activeBlock: ArticleBlock | null;
  activeBlockId?: string | null;
  activeWordIndexInBlock: number | null;
  upcomingBlockId?: string | null;
  upcomingWordIndexInBlock?: number | null;
  isPlaying: boolean;
  autoScroll?: boolean;
  sectionAudioMap: Record<number, SectionAudioData>;
  generatingSections: Record<number, boolean>;
  currentVoice: string;
  currentModel: string;
  onSelectSection: (sectionIndex: number) => void;
  onWordClick?: (block: ArticleBlock, wordIndex: number) => void;
}

type StageScale = "normal" | "large";

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "--:--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function AudioFocusView({
  article,
  activeSectionIndex,
  activeBlock,
  activeBlockId: activeBlockIdProp,
  activeWordIndexInBlock,
  upcomingBlockId = null,
  upcomingWordIndexInBlock = null,
  isPlaying,
  autoScroll = true,
  sectionAudioMap,
  generatingSections,
  currentVoice,
  currentModel,
  onSelectSection,
  onWordClick,
}: AudioFocusViewProps) {
  const [stageScale, setStageScale] = useState<StageScale>("normal");
  const [showResumeFollow, setShowResumeFollow] = useState(false);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Record<string, HTMLElement | null>>({});
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTargetRef = useRef<number | null>(null);

  const activeBlockId = activeBlockIdProp ?? activeBlock?.id ?? null;
  const activeSection = article.sections[activeSectionIndex];
  const hasMultipleChapters = article.sections.length > 1;

  const chapterBlocks = useMemo(
    () =>
      article.blocks.filter(
        (b) => b.sectionIndex === activeSectionIndex && b.type !== "code"
      ),
    [article.blocks, activeSectionIndex]
  );

  const wordsByBlockId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of chapterBlocks) {
      map.set(b.id, b.text.trim().split(/\s+/).filter(Boolean));
    }
    return map;
  }, [chapterBlocks]);

  const scrollActiveIntoCenter = useCallback(
    (forceImmediate = false) => {
      const container = stageScrollRef.current;
      if (!container) return;

      const targetEl: HTMLElement | null =
        (upcomingBlockId
          ? container.querySelector<HTMLElement>('[data-stage-upcoming="1"]')
          : null) ||
        container.querySelector<HTMLElement>('[data-stage-active="1"]') ||
        (activeBlockId ? blockRefs.current[activeBlockId] : null);

      if (!targetEl) return;

      const cRect = container.getBoundingClientRect();
      const eRect = targetEl.getBoundingClientRect();
      const visibleHeight = cRect.height;
      if (visibleHeight <= 0) return;

      const relTop = eRect.top - cRect.top;
      const idealY = Math.round(visibleHeight * 0.36);
      const upperComfort = visibleHeight * 0.2;
      const lowerComfort = visibleHeight * 0.52;

      if (!forceImmediate && relTop >= upperComfort && relTop <= lowerComfort) {
        return;
      }

      const rawTargetTop = container.scrollTop + (relTop - idealY);
      const maxScroll = Math.max(
        0,
        container.scrollHeight - container.clientHeight
      );
      const clampedTop = Math.max(0, Math.min(maxScroll, rawTargetTop));

      if (
        !forceImmediate &&
        lastScrollTargetRef.current !== null &&
        Math.abs(lastScrollTargetRef.current - clampedTop) < 10
      ) {
        return;
      }

      lastScrollTargetRef.current = clampedTop;
      container.scrollTo({
        top: clampedTop,
        behavior: "smooth",
      });
    },
    [activeBlockId, upcomingBlockId]
  );

  useEffect(() => {
    if (!autoScroll || !isPlaying || userScrolledRef.current) return;
    scrollActiveIntoCenter(false);
  }, [
    activeSectionIndex,
    activeBlockId,
    activeWordIndexInBlock,
    upcomingBlockId,
    upcomingWordIndexInBlock,
    autoScroll,
    isPlaying,
    scrollActiveIntoCenter,
  ]);

  useEffect(() => {
    if (isPlaying && autoScroll && !userScrolledRef.current) {
      scrollActiveIntoCenter(true);
    }
  }, [isPlaying, autoScroll, scrollActiveIntoCenter]);

  const pauseAutoFollow = useCallback(() => {
    if (!isPlaying || !autoScroll) return;
    userScrolledRef.current = true;
    lastScrollTargetRef.current = null;
    setShowResumeFollow(true);
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      userScrolledRef.current = false;
      setShowResumeFollow(false);
      scrollActiveIntoCenter(true);
    }, 5500);
  }, [isPlaying, autoScroll, scrollActiveIntoCenter]);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  const handleResumeFollow = () => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    userScrolledRef.current = false;
    lastScrollTargetRef.current = null;
    setShowResumeFollow(false);
    scrollActiveIntoCenter(true);
  };

  const stageTextSize =
    stageScale === "large"
      ? "text-[23px] sm:text-[29px] lg:text-[34px] leading-[1.52]"
      : "text-[19px] sm:text-[24px] lg:text-[28px] leading-[1.58]";

  const renderChapterList = () => (
    <div className="space-y-1.5">
      {article.sections.map((sec) => {
        const isActive = sec.index === activeSectionIndex;
        const audio = sectionAudioMap[sec.index];
        const isGen = Boolean(generatingSections[sec.index]);
        const estMin = Math.max(1, Math.round(sec.charCount / 900));

        return (
          <button
            key={sec.index}
            type="button"
            onClick={() => {
              userScrolledRef.current = false;
              setShowResumeFollow(false);
              onSelectSection(sec.index);
            }}
            className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
              isActive
                ? "border-[var(--accent)] dark:border-[var(--accent)]/50 bg-[var(--accent-soft)]/45"
                : "border-transparent hover:border-[var(--border)] hover:bg-[var(--bg)]"
            }`}
          >
            <div
              className={`flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold ${
                isActive
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "bg-[var(--surface-muted)] text-[var(--ink-muted)]"
              }`}
            >
              {isGen ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isActive && isPlaying ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : isActive ? (
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              ) : (
                String(sec.index + 1).padStart(2, "0")
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-[var(--ink)]">
                {sec.title}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--ink-subtle)]">
                <span>
                  {audio ? formatDuration(audio.duration) : `~${estMin} min`}
                </span>
                {isGen ? (
                  <>
                    <span>·</span>
                    <span className="text-[var(--accent)]">Synthesizing…</span>
                  </>
                ) : audio ? (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      Ready
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="h-full w-full overflow-hidden bg-[var(--bg)]">
      <div
        className={`mx-auto flex h-full flex-col lg:grid ${
          hasMultipleChapters
            ? "max-w-[1520px] lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[minmax(0,1fr)_360px]"
            : "max-w-5xl lg:grid-cols-1"
        }`}
      >
        {/* Main Wide-Screen Synchronized Teleprompter Stage */}
        <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Quiet Studio Header */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-8 lg:px-12">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                  <Headphones className="h-3 w-3" />
                  <span>{isPlaying ? "FOLLOWING SPEAKER" : "FOCUS STAGE"}</span>
                </span>
                <span className="truncate font-mono text-[11px] text-[var(--ink-subtle)]">
                  {article.domain} ·{" "}
                  {currentVoice === "Device"
                    ? "Device voice"
                    : `${currentVoice} (${currentModel})`}
                </span>
                {hasMultipleChapters && activeSection && (
                  <span className="font-mono text-[11px] text-[var(--ink-subtle)]">
                    · Ch {activeSection.index + 1}/{article.sections.length}
                  </span>
                )}
              </div>
              <h1 className="mt-1 truncate font-serif text-lg sm:text-xl font-semibold text-[var(--ink)]">
                {article.title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {/* Animated Studio Equalizer */}
              <div className="flex h-5 items-end gap-1" aria-hidden="true">
                {[0, 150, 300, 100, 240].map((delay, i) => (
                  <span
                    key={i}
                    style={{
                      animationDelay: `${delay}ms`,
                      height: isPlaying ? `${10 + (i % 3) * 5}px` : "4px",
                    }}
                    className={`w-1 rounded-full transition-all ${
                      isPlaying
                        ? "bg-[var(--accent)] eq-bar"
                        : "bg-[var(--border-strong)]"
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setStageScale((s) => (s === "normal" ? "large" : "normal"))
                }
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
                title="Toggle teleprompter text size"
              >
                {stageScale === "large" ? "A-" : "A+"}
              </button>
            </div>
          </div>

          {/* Full-Height Wide Teleprompter Text Flow */}
          <div
            ref={stageScrollRef}
            onWheel={pauseAutoFollow}
            onTouchStart={pauseAutoFollow}
            className="reader-scroll flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-5 py-8 sm:px-10 sm:py-12 lg:px-16 xl:px-24 pb-36"
          >
            <div className="mx-auto max-w-[min(960px,100%)] space-y-6 sm:space-y-8">
              {chapterBlocks.length === 0 ? (
                <p className="font-serif text-xl italic text-[var(--ink-subtle)]">
                  Press play to follow the narration word by word…
                </p>
              ) : (
                chapterBlocks.map((block) => {
                  const isActive = block.id === activeBlockId;
                  const isUpcoming =
                    upcomingBlockId === block.id && upcomingBlockId !== activeBlockId;
                  const words = wordsByBlockId.get(block.id) || [];

                  return (
                    <div
                      key={block.id}
                      ref={(el) => {
                        blockRefs.current[block.id] = el;
                      }}
                      onClick={(e) => {
                        if (!onWordClick) return;
                        const sel = window.getSelection()?.toString().trim();
                        if (sel) return;
                        const nearest = findNearestWordIndex(
                          e.currentTarget,
                          e.clientX,
                          e.clientY
                        );
                        userScrolledRef.current = false;
                        setShowResumeFollow(false);
                        onWordClick(block, nearest ?? 0);
                      }}
                      className={`rounded-2xl px-4 py-3 -mx-4 transition-all duration-300 ${
                        onWordClick ? "cursor-pointer" : ""
                      } ${
                        isActive
                          ? "bg-[var(--block-active-bg)] ring-1 ring-[var(--accent)]/30 opacity-100"
                          : isUpcoming
                            ? "bg-[var(--accent-soft)]/14 opacity-85"
                            : isPlaying
                              ? "opacity-38 hover:opacity-85"
                              : "opacity-75 hover:opacity-100"
                      }`}
                    >
                      <p
                        className={`font-serif ${
                          block.type === "heading"
                            ? "text-[24px] sm:text-[32px] lg:text-[36px] font-semibold leading-[1.25] tracking-tight"
                            : stageTextSize
                        } ${
                          block.type === "quote"
                            ? "italic text-[var(--ink-muted)]"
                            : "text-[var(--ink)]"
                        }`}
                      >
                        {words.map((word, wIdx) => {
                          const isSpoken =
                            isActive && activeWordIndexInBlock === wIdx;
                          const isUpcomingWord =
                            upcomingBlockId === block.id &&
                            upcomingWordIndexInBlock === wIdx &&
                            !isSpoken;
                          const isPast =
                            isActive &&
                            activeWordIndexInBlock !== null &&
                            wIdx < activeWordIndexInBlock;
                          const isFutureInActive =
                            isActive &&
                            isPlaying &&
                            activeWordIndexInBlock !== null &&
                            wIdx > activeWordIndexInBlock;

                          return (
                            <React.Fragment key={wIdx}>
                              <span
                                data-word-idx={wIdx}
                                data-stage-active={isSpoken ? "1" : undefined}
                                data-stage-upcoming={
                                  isUpcomingWord ? "1" : undefined
                                }
                                onClick={
                                  onWordClick
                                    ? (e) => {
                                        const sel = window
                                          .getSelection()
                                          ?.toString()
                                          .trim();
                                        if (sel) return;
                                        e.stopPropagation();
                                        userScrolledRef.current = false;
                                        setShowResumeFollow(false);
                                        onWordClick(block, wIdx);
                                      }
                                    : undefined
                                }
                                className={`rounded-[5px] py-[2px] transition-colors duration-75 ${
                                  onWordClick
                                    ? "hover:bg-[var(--accent-soft)]/70"
                                    : ""
                                } ${
                                  isSpoken
                                    ? "bg-[var(--word-active-bg)] text-[var(--word-active-ink)] shadow-[0_0_0_3px_var(--word-active-bg),0_2.5px_0_0_var(--accent)]"
                                    : isUpcomingWord
                                      ? "bg-[var(--accent-soft)]/55 shadow-[0_0_0_2px_var(--accent-soft),0_2px_0_0_var(--accent)]"
                                      : isPast
                                        ? "text-[var(--ink)]"
                                        : isFutureInActive
                                          ? "text-[var(--ink)]/65"
                                          : ""
                                }`}
                              >
                                {word}
                              </span>
                              {wIdx < words.length - 1 ? " " : ""}
                            </React.Fragment>
                          );
                        })}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            {/* Mobile Chapters list neatly below teleprompter */}
            {hasMultipleChapters && (
              <div className="mt-12 border-t border-[var(--border)] pt-6 lg:hidden">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-xs font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
                    Chapters ({article.sections.length})
                  </h2>
                  <span className="text-xs text-[var(--ink-subtle)]">
                    {currentVoice === "Device"
                      ? "Device voice"
                      : "Auto-advances"}
                  </span>
                </div>
                {renderChapterList()}
              </div>
            )}
          </div>

          {showResumeFollow && isPlaying && (
            <button
              type="button"
              onClick={handleResumeFollow}
              className="absolute bottom-5 right-5 z-20 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-2 text-xs font-medium text-[var(--bg)] shadow-lg transition hover:scale-105 active:scale-95 cursor-pointer"
            >
              <ArrowDownCircle className="h-3.5 w-3.5" />
              <span>Follow speaker</span>
            </button>
          )}
        </section>

        {/* Desktop Chapters Sidebar (only when multi-chapter) */}
        {hasMultipleChapters && (
          <aside className="hidden lg:flex h-full flex-col border-l border-[var(--border)] bg-[var(--surface)]/75">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <h2 className="text-xs font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
                Chapters ({article.sections.length})
              </h2>
              <span className="text-[11px] text-[var(--ink-subtle)]">
                {currentVoice === "Device" ? "Device" : "Auto-advance"}
              </span>
            </div>
            <div className="reader-scroll flex-1 min-h-0 overflow-y-auto p-3.5">
              {renderChapterList()}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
