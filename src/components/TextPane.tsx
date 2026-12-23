"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  ArrowDownCircle,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Play,
  Volume2,
} from "lucide-react";
import type {
  ArticleBlock,
  ArticleSection,
  ArticleVisual,
  ExtractedArticle,
  SectionAudioData,
} from "@/types/article";
import { isHttpUrl } from "@/lib/input-kind";
import { findNearestWordIndex } from "@/lib/word-hit";

type TextScale = "normal" | "large" | "xl";

const TEXT_SCALE_ORDER: TextScale[] = ["normal", "large", "xl"];

interface TextPaneProps {
  article: ExtractedArticle;
  activeSectionIndex: number;
  activeBlockId: string | null;
  activeWordIndexInBlock: number | null;
  upcomingBlockId?: string | null;
  upcomingWordIndexInBlock?: number | null;
  isPlaying: boolean;
  autoScroll: boolean;
  sectionAudioMap: Record<number, SectionAudioData>;
  generatingSections: Record<number, boolean>;
  onBlockClick: (block: ArticleBlock, wordIndex?: number) => void;
  onSelectSection: (sectionIndex: number) => void;
  onSelectVisual: (visualId: string) => void;
  showInlineVisualChips: boolean;
  isWideCanvas?: boolean;
}

const EMPTY_WORDS: string[] = [];

interface MemoBlockRowProps {
  block: ArticleBlock;
  words: string[];
  isByline: boolean;
  isActiveBlock: boolean;
  isUpcomingBlock: boolean;
  isPlaying: boolean;
  activeWordIndex: number | null;
  upcomingWordIndex: number | null;
  textScale: TextScale;
  isWideCanvas: boolean;
  anchoredVisuals?: ArticleVisual[];
  showInlineVisualChips: boolean;
  onRegisterBlockRef: (id: string, el: HTMLElement | null) => void;
  onClickBlock: (block: ArticleBlock, wordIndex?: number) => void;
  onSelectVisual: (visualId: string) => void;
}

/**
 * Memoized individual block row: when word #14 in Paragraph 5 highlights,
 * ONLY Paragraph 5 re-renders (not all 60+ paragraphs) — eliminating mobile stutter!
 */
const ArticleBlockRow = React.memo(function ArticleBlockRow({
  block,
  words,
  isByline,
  isActiveBlock,
  isUpcomingBlock,
  isPlaying,
  activeWordIndex,
  upcomingWordIndex,
  textScale,
  isWideCanvas,
  anchoredVisuals,
  showInlineVisualChips,
  onRegisterBlockRef,
  onClickBlock,
  onSelectVisual,
}: MemoBlockRowProps) {
  const bodySizeClass =
    textScale === "xl"
      ? isWideCanvas
        ? "text-[20px] sm:text-[23px] lg:text-[26px] leading-[1.74]"
        : "text-[20px] sm:text-[22px] leading-[1.74]"
      : textScale === "large"
        ? isWideCanvas
          ? "text-[18.5px] sm:text-[20.5px] lg:text-[23px] leading-[1.76]"
          : "text-[18.5px] sm:text-[20px] leading-[1.76]"
        : isWideCanvas
          ? "text-[17px] sm:text-[18.5px] lg:text-[20.5px] leading-[1.76]"
          : "text-[17px] sm:text-[18px] leading-[1.72] sm:leading-[1.78]";

  const h1SizeClass =
    textScale === "xl"
      ? "text-[30px] sm:text-[40px] lg:text-[44px]"
      : textScale === "large"
        ? "text-[28px] sm:text-[37px] lg:text-[40px]"
        : isWideCanvas
          ? "text-[26px] sm:text-[35px] lg:text-[38px]"
          : "text-[26px] sm:text-[34px]";

  const h2SizeClass =
    textScale === "xl"
      ? "text-[24px] sm:text-[28px] lg:text-[31px]"
      : textScale === "large"
        ? "text-[22px] sm:text-[26px] lg:text-[28px]"
        : isWideCanvas
          ? "text-[21px] sm:text-[25px] lg:text-[26px]"
          : "text-[21px] sm:text-2xl";

  const renderWords = () =>
    words.map((word, wIdx) => {
      const isSpokenWord = activeWordIndex === wIdx;
      const isPastWord = activeWordIndex !== null && wIdx < activeWordIndex;
      const isFutureInActive =
        isActiveBlock &&
        isPlaying &&
        activeWordIndex !== null &&
        wIdx > activeWordIndex;
      const isUpcomingWord = upcomingWordIndex === wIdx;

      return (
        <React.Fragment key={wIdx}>
          <span
            data-word-idx={wIdx}
            data-active-word={isSpokenWord ? "1" : undefined}
            data-upcoming-word={isUpcomingWord ? "1" : undefined}
            onClick={(e) => {
              const sel = window.getSelection()?.toString().trim();
              if (sel) return;
              e.stopPropagation();
              onClickBlock(block, wIdx);
            }}
            className={`rounded-[4px] py-[2px] transition-colors duration-75 cursor-pointer hover:bg-[var(--accent-soft)]/70 ${
              isSpokenWord
                ? "bg-[var(--word-active-bg)] text-[var(--word-active-ink)] shadow-[0_0_0_2.5px_var(--word-active-bg),0_2px_0_0_var(--accent)]"
                : isUpcomingWord
                  ? "bg-[var(--accent-soft)]/55 shadow-[0_0_0_1.5px_var(--accent-soft),0_1.5px_0_0_var(--accent)]"
                  : isPastWord
                    ? "text-[var(--ink)]"
                    : isFutureInActive
                      ? "text-[var(--ink)]/72"
                      : ""
            }`}
          >
            {word}
          </span>
          {wIdx < words.length - 1 ? " " : ""}
        </React.Fragment>
      );
    });

  return (
    <>
      <div
        ref={(el) => onRegisterBlockRef(block.id, el)}
        onClick={(e) => {
          const sel = window.getSelection()?.toString().trim();
          if (sel) return;
          const nearest = findNearestWordIndex(
            e.currentTarget,
            e.clientX,
            e.clientY
          );
          onClickBlock(block, nearest);
        }}
        className={`group relative rounded-2xl px-4 py-3 -mx-4 transition-all duration-200 ${
          isActiveBlock
            ? "bg-[var(--block-active-bg)] ring-1 ring-[var(--accent)]/30 dark:ring-[var(--accent)]/25"
            : isUpcomingBlock
              ? "bg-[var(--accent-soft)]/14"
              : isPlaying
                ? "opacity-80 hover:opacity-100 hover:bg-[var(--surface-muted)]/60"
                : "hover:bg-[var(--surface-muted)]/60"
        }`}
      >
        {!isActiveBlock && (
          <span
            className="pointer-events-none absolute -left-6 top-4 hidden lg:flex h-5 w-5 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--accent)] opacity-0 shadow-xs ring-1 ring-[var(--border)] transition group-hover:opacity-100"
            aria-hidden="true"
          >
            <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
          </span>
        )}

        {block.type === "heading" && block.level === 1 && (
          <h1
            className={`font-serif ${h1SizeClass} font-semibold leading-[1.16] tracking-tight text-balance text-[var(--ink)]`}
          >
            {renderWords()}
          </h1>
        )}

        {block.type === "heading" && block.level === 2 && (
          <h2
            className={`mt-4 sm:mt-5 font-serif ${h2SizeClass} font-semibold leading-snug tracking-tight text-balance text-[var(--ink)]`}
          >
            {renderWords()}
          </h2>
        )}

        {block.type === "heading" &&
          (block.level === 3 || block.level === 4) && (
            <h3 className="mt-3 font-serif text-lg sm:text-xl lg:text-2xl font-medium leading-snug text-[var(--ink)]">
              {renderWords()}
            </h3>
          )}

        {block.type === "paragraph" && (
          <p
            className={`font-serif ${bodySizeClass} ${
              isByline
                ? "italic text-[var(--ink-muted)] text-[15.5px] sm:text-[16.5px]"
                : "text-[var(--ink)]"
            }`}
          >
            {renderWords()}
          </p>
        )}

        {block.type === "quote" && (
          <blockquote
            className={`rounded-xl bg-[var(--surface-muted)]/55 px-5 py-3.5 font-serif ${bodySizeClass} italic text-[var(--ink-muted)]`}
          >
            {renderWords()}
          </blockquote>
        )}

        {block.type === "list-item" && (
          <div
            className={`flex items-start gap-3 font-serif ${bodySizeClass} text-[var(--ink)]`}
          >
            <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
            <p className="m-0">{renderWords()}</p>
          </div>
        )}

        {block.type === "code" && (
          <pre
            onClick={(e) => e.stopPropagation()}
            className="reader-scroll overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/75 p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--ink)]"
          >
            <code>{block.text}</code>
          </pre>
        )}
      </div>

      {showInlineVisualChips &&
        anchoredVisuals &&
        anchoredVisuals.map((vis) => (
          <div key={vis.id} className="my-2 flex items-center">
            <button
              type="button"
              onClick={() => onSelectVisual(vis.id)}
              className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs text-[var(--ink-muted)] shadow-2xs transition hover:border-[var(--accent)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                FIG {String(vis.index + 1).padStart(2, "0")}
              </span>
              <span className="truncate max-w-[200px] sm:max-w-[340px]">
                {vis.title || `Figure ${vis.index + 1}`}
              </span>
              <span className="hidden lg:inline text-[10px] text-[var(--ink-subtle)]">
                View on right →
              </span>
              <span className="lg:hidden text-[10px] text-[var(--ink-subtle)]">
                Show above ↑
              </span>
            </button>
          </div>
        ))}
    </>
  );
});

interface ChapterCarouselProps {
  sections: ArticleSection[];
  activeSectionIndex: number;
  isPlaying: boolean;
  sectionAudioMap: Record<number, SectionAudioData>;
  generatingSections: Record<number, boolean>;
  onSelectChapter: (sectionIndex: number) => void;
}

/**
 * Memoized horizontal chapter strip: never re-renders on word-highlight ticks,
 * runs on its own GPU compositor layer with touch-pan-x for silky 120fps mobile flicking.
 */
const ChapterCarousel = React.memo(function ChapterCarousel({
  sections,
  activeSectionIndex,
  isPlaying,
  sectionAudioMap,
  generatingSections,
  onSelectChapter,
}: ChapterCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const pillRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  // Smoothly keep the newly active chapter visible only when chapter actually changes
  useEffect(() => {
    const scroller = scrollerRef.current;
    const pill = pillRefs.current[activeSectionIndex];
    if (!scroller || !pill) return;
    if (scroller.scrollWidth <= scroller.clientWidth + 4) return;

    const targetLeft =
      pill.offsetLeft - (scroller.clientWidth - pill.offsetWidth) / 2;
    scroller.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: "smooth",
    });
  }, [activeSectionIndex]);

  return (
    <div className="mb-6 sm:mb-8 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 sm:p-3.5">
      <div className="mb-2 flex items-center justify-between px-0.5">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
          Chapters ({sections.length})
        </span>
        <span className="hidden sm:inline text-[11px] text-[var(--ink-subtle)]">
          Click any chapter or sentence to jump
        </span>
      </div>
      <div
        ref={scrollerRef}
        data-horizontal-carousel="1"
        className="no-scrollbar flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x sm:touch-auto will-change-scroll [transform:translateZ(0)] [-webkit-overflow-scrolling:touch] pb-0.5 sm:pb-0"
      >
        {sections.map((sec) => {
          const isActive = sec.index === activeSectionIndex;
          const isCached = Boolean(sectionAudioMap[sec.index]);
          const isGen = Boolean(generatingSections[sec.index]);
          return (
            <button
              key={sec.index}
              ref={(el) => {
                pillRefs.current[sec.index] = el;
              }}
              type="button"
              onClick={() => onSelectChapter(sec.index)}
              className={`inline-flex shrink-0 sm:shrink max-w-[172px] sm:max-w-[230px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 sm:py-1 text-xs touch-pan-x sm:touch-auto transition-colors cursor-pointer ${
                isActive
                  ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)] font-medium text-[var(--ink)]"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              }`}
            >
              <span className="font-mono text-[10px] opacity-70">
                {String(sec.index + 1).padStart(2, "0")}
              </span>
              <span className="truncate">{sec.title}</span>
              {isGen ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[var(--accent)]" />
              ) : isActive && isPlaying ? (
                <Volume2 className="h-3 w-3 shrink-0 text-[var(--accent)]" />
              ) : isCached ? (
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
});

export const TextPane = React.memo(function TextPane({
  article,
  activeSectionIndex,
  activeBlockId,
  activeWordIndexInBlock,
  upcomingBlockId = null,
  upcomingWordIndexInBlock = null,
  isPlaying,
  autoScroll,
  sectionAudioMap,
  generatingSections,
  onBlockClick,
  onSelectSection,
  onSelectVisual,
  showInlineVisualChips,
  isWideCanvas = false,
}: TextPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef<Record<string, HTMLElement | null>>({});
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTargetRef = useRef<number | null>(null);
  const [showResumeFollow, setShowResumeFollow] = useState(false);
  const [textScale, setTextScale] = useState<TextScale>("normal");
  const [wideLayout, setWideLayout] = useState(true);

  useEffect(() => {
    try {
      const savedScale = window.localStorage.getItem("folio-text-scale");
      if (
        savedScale === "normal" ||
        savedScale === "large" ||
        savedScale === "xl"
      ) {
        setTextScale(savedScale);
      }
      const savedWide = window.localStorage.getItem("folio-wide-layout");
      if (savedWide === "0" || savedWide === "1") {
        setWideLayout(savedWide === "1");
      }
    } catch {}
  }, []);

  const stepTextScale = useCallback((delta: -1 | 1) => {
    setTextScale((prev) => {
      const idx = TEXT_SCALE_ORDER.indexOf(prev);
      const next =
        TEXT_SCALE_ORDER[
          Math.max(0, Math.min(TEXT_SCALE_ORDER.length - 1, idx + delta))
        ];
      try {
        window.localStorage.setItem("folio-text-scale", next);
      } catch {}
      return next;
    });
  }, []);

  const toggleWideLayout = useCallback(() => {
    setWideLayout((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("folio-wide-layout", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  // Pre-split all block words ONCE per article load (zero regex splitting during playback!)
  const wordsByBlockId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of article.blocks) {
      map.set(b.id, b.text.trim().split(/\s+/).filter(Boolean));
    }
    return map;
  }, [article.blocks]);

  const visualsByAnchor = useMemo(() => {
    const map = new Map<number, ArticleVisual[]>();
    for (const v of article.visuals) {
      const list = map.get(v.anchorBlockIndex) || [];
      list.push(v);
      map.set(v.anchorBlockIndex, list);
    }
    return map;
  }, [article.visuals]);

  const registerBlockRef = useCallback((id: string, el: HTMLElement | null) => {
    blockRefs.current[id] = el;
  }, []);

  const handleRowClick = useCallback(
    (block: ArticleBlock, wordIndex?: number) => {
      userScrolledRef.current = false;
      lastScrollTargetRef.current = null;
      setShowResumeFollow(false);
      onBlockClick(block, wordIndex);
    },
    [onBlockClick]
  );

  const scrollTargetIntoReadingZone = useCallback(
    (forceImmediate = false) => {
      const container = containerRef.current;
      if (!container) return;

      const targetEl: HTMLElement | null =
        (upcomingBlockId
          ? container.querySelector<HTMLElement>('[data-upcoming-word="1"]')
          : null) ||
        container.querySelector<HTMLElement>('[data-active-word="1"]') ||
        (activeBlockId ? blockRefs.current[activeBlockId] : null);

      if (!targetEl) return;

      const cRect = container.getBoundingClientRect();
      const eRect = targetEl.getBoundingClientRect();
      const visibleHeight = cRect.height;
      if (visibleHeight <= 0) return;

      const relTop = eRect.top - cRect.top;
      const idealY = Math.round(visibleHeight * 0.3);
      const upperComfort = visibleHeight * 0.14;
      const lowerComfort = visibleHeight * 0.44;

      const outsideComfortBand =
        forceImmediate || relTop > lowerComfort || relTop < upperComfort;

      if (!outsideComfortBand) return;

      const rawTargetTop = container.scrollTop + (relTop - idealY);
      const maxScroll = Math.max(
        0,
        container.scrollHeight - container.clientHeight
      );
      const clampedTop = Math.max(0, Math.min(maxScroll, rawTargetTop));

      if (
        !forceImmediate &&
        lastScrollTargetRef.current !== null &&
        Math.abs(lastScrollTargetRef.current - clampedTop) < 12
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
    if (!autoScroll || !isPlaying) return;
    if (userScrolledRef.current) return;
    scrollTargetIntoReadingZone(false);
  }, [
    activeSectionIndex,
    activeBlockId,
    activeWordIndexInBlock,
    upcomingBlockId,
    upcomingWordIndexInBlock,
    autoScroll,
    isPlaying,
    scrollTargetIntoReadingZone,
  ]);

  useEffect(() => {
    if (isPlaying && autoScroll && !userScrolledRef.current) {
      scrollTargetIntoReadingZone(true);
    }
  }, [isPlaying, autoScroll, scrollTargetIntoReadingZone]);

  const isPlayingRef = useRef(isPlaying);
  const autoScrollRef = useRef(autoScroll);
  const scrollTargetRef = useRef(scrollTargetIntoReadingZone);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
    autoScrollRef.current = autoScroll;
    scrollTargetRef.current = scrollTargetIntoReadingZone;
  }, [isPlaying, autoScroll, scrollTargetIntoReadingZone]);

  // Passive native touchstart/wheel listeners: ZERO main-thread JS runs during 120Hz touch drags/flings!
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const pauseAutoFollow = (e: Event) => {
      if (!isPlayingRef.current || !autoScrollRef.current) return;
      const inCarousel = Boolean(
        (e.target as HTMLElement | null)?.closest("[data-horizontal-carousel]")
      );
      if (!userScrolledRef.current) {
        userScrolledRef.current = true;
        lastScrollTargetRef.current = null;
        // Avoid triggering a React re-render on touchstart inside the horizontal chapter strip
        if (!inCarousel) {
          setShowResumeFollow(true);
        }
      }
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        userScrolledRef.current = false;
        setShowResumeFollow(false);
        scrollTargetRef.current(true);
      }, inCarousel ? 2500 : 6500);
    };

    el.addEventListener("touchstart", pauseAutoFollow, { passive: true });
    el.addEventListener("wheel", pauseAutoFollow, { passive: true });
    return () => {
      el.removeEventListener("touchstart", pauseAutoFollow);
      el.removeEventListener("wheel", pauseAutoFollow);
    };
  }, []);

  const handleSelectChapter = useCallback(
    (secIndex: number) => {
      userScrolledRef.current = false;
      lastScrollTargetRef.current = null;
      setShowResumeFollow(false);
      onSelectSection(secIndex);
    },
    [onSelectSection]
  );

  const handleResumeFollow = () => {
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    userScrolledRef.current = false;
    lastScrollTargetRef.current = null;
    setShowResumeFollow(false);
    scrollTargetIntoReadingZone(true);
  };

  const formattedDate = useMemo(() => {
    if (!article.publishedAt) return null;
    const d = new Date(article.publishedAt);
    if (Number.isNaN(d.getTime())) return article.publishedAt;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }, [article.publishedAt]);

  const hasOriginalUrl = isHttpUrl(article.url);
  const contentWidthClass = isWideCanvas
    ? wideLayout
      ? "max-w-[min(1040px,100%)]"
      : "max-w-[68ch]"
    : "max-w-[66ch]";

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div
        ref={containerRef}
        className={`reader-scroll flex-1 overflow-y-auto overscroll-y-contain pb-36 ${
          isWideCanvas
            ? "px-4 py-5 sm:px-8 sm:py-8 lg:px-14 xl:px-20"
            : "px-4 py-5 sm:px-10 sm:py-8 lg:px-12"
        }`}
      >
        <div className={`mx-auto transition-[max-width] duration-200 ${contentWidthClass}`}>
          {/* Editorial Meta Header */}
          <div className="mb-5 sm:mb-7 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/75 pb-3.5 text-xs text-[var(--ink-muted)]">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink)]">
                {article.domain}
              </span>
              {formattedDate && (
                <>
                  <span className="text-[var(--ink-subtle)]">·</span>
                  <span>{formattedDate}</span>
                </>
              )}
              <span className="text-[var(--ink-subtle)]">·</span>
              <span className="tabular-nums">
                {article.estimatedMinutes} min listen
              </span>
              <span className="text-[var(--ink-subtle)]">·</span>
              <span className="tabular-nums">
                {article.visuals.length > 0
                  ? `${article.visuals.length} ${article.visuals.length === 1 ? "visual" : "visuals"}`
                  : `${article.wordCount.toLocaleString()} words`}
              </span>
              {hasOriginalUrl && (
                <>
                  <span className="text-[var(--ink-subtle)]">·</span>
                  <a
                    href={article.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition"
                  >
                    <span>Original</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5"
                role="group"
                aria-label="Text size"
              >
                <button
                  type="button"
                  onClick={() => stepTextScale(-1)}
                  disabled={textScale === "normal"}
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)] disabled:opacity-35 cursor-pointer disabled:cursor-default"
                  title="Smaller text"
                  aria-label="Decrease text size"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => stepTextScale(1)}
                  disabled={textScale === "xl"}
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)] disabled:opacity-35 cursor-pointer disabled:cursor-default"
                  title="Larger text"
                  aria-label="Increase text size"
                >
                  A+
                </button>
              </div>

              {isWideCanvas && (
                <button
                  type="button"
                  onClick={toggleWideLayout}
                  className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
                  title={
                    wideLayout
                      ? "Switch to focused book column"
                      : "Expand to wide reading screen"
                  }
                  aria-pressed={wideLayout}
                >
                  {wideLayout ? (
                    <>
                      <AlignCenter className="h-3 w-3 text-[var(--accent)]" />
                      <span>Focused</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3 w-3 text-[var(--accent)]" />
                      <span>Wide</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Memoized 120fps Horizontal Chapter Navigation Pills */}
          {article.sections.length > 1 && (
            <ChapterCarousel
              sections={article.sections}
              activeSectionIndex={activeSectionIndex}
              isPlaying={isPlaying}
              sectionAudioMap={sectionAudioMap}
              generatingSections={generatingSections}
              onSelectChapter={handleSelectChapter}
            />
          )}

          {/* Memoized Article Blocks */}
          <article className="space-y-4 sm:space-y-5">
            {article.blocks.map((block) => {
              const isActiveBlock = block.id === activeBlockId;
              const isUpcomingBlock =
                upcomingBlockId === block.id && upcomingBlockId !== activeBlockId;
              return (
                <ArticleBlockRow
                  key={block.id}
                  block={block}
                  words={wordsByBlockId.get(block.id) || EMPTY_WORDS}
                  isByline={
                    block.index === 1 &&
                    Boolean(article.byline) &&
                    block.text.trim().toLowerCase() ===
                      article.byline!.trim().toLowerCase()
                  }
                  isActiveBlock={isActiveBlock}
                  isUpcomingBlock={isUpcomingBlock}
                  isPlaying={isPlaying}
                  activeWordIndex={
                    isActiveBlock ? activeWordIndexInBlock : null
                  }
                  upcomingWordIndex={
                    upcomingBlockId === block.id
                      ? upcomingWordIndexInBlock
                      : null
                  }
                  textScale={textScale}
                  isWideCanvas={isWideCanvas}
                  anchoredVisuals={visualsByAnchor.get(block.index)}
                  showInlineVisualChips={showInlineVisualChips}
                  onRegisterBlockRef={registerBlockRef}
                  onClickBlock={handleRowClick}
                  onSelectVisual={onSelectVisual}
                />
              );
            })}
          </article>
        </div>
      </div>

      {/* Floating "Follow speaker" button */}
      {showResumeFollow && isPlaying && (
        <button
          type="button"
          onClick={handleResumeFollow}
          className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-2 text-xs font-medium text-[var(--bg)] shadow-lg transition hover:scale-105 active:scale-95 cursor-pointer"
        >
          <ArrowDownCircle className="h-3.5 w-3.5" />
          <span>Follow speaker</span>
        </button>
      )}
    </div>
  );
});
