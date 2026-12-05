"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownCircle,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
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
import { findNearestWordIndex } from "@/lib/word-hit";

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
}

const EMPTY_WORDS: string[] = [];

interface MemoBlockRowProps {
  block: ArticleBlock;
  words: string[];
  isByline: boolean;
  isActiveBlock: boolean;
  isUpcomingBlock: boolean;
  activeWordIndex: number | null;
  upcomingWordIndex: number | null;
  anchoredVisuals?: ArticleVisual[];
  showInlineVisualChips: boolean;
  onRegisterBlockRef: (id: string, el: HTMLElement | null) => void;
  onRegisterActiveWord: (el: HTMLSpanElement | null) => void;
  onRegisterUpcomingWord: (el: HTMLSpanElement | null) => void;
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
  activeWordIndex,
  upcomingWordIndex,
  anchoredVisuals,
  showInlineVisualChips,
  onRegisterBlockRef,
  onRegisterActiveWord,
  onRegisterUpcomingWord,
  onClickBlock,
  onSelectVisual,
}: MemoBlockRowProps) {
  const renderWords = () =>
    words.map((word, wIdx) => {
      const isSpokenWord = activeWordIndex === wIdx;
      const isPastWord = activeWordIndex !== null && wIdx < activeWordIndex;
      const isUpcomingWord = upcomingWordIndex === wIdx;

      return (
        <React.Fragment key={wIdx}>
          <span
            data-word-idx={wIdx}
            ref={
              isSpokenWord
                ? onRegisterActiveWord
                : isUpcomingWord
                ? onRegisterUpcomingWord
                : undefined
            }
            onClick={(e) => {
              const sel = window.getSelection()?.toString().trim();
              if (sel) return;
              e.stopPropagation();
              onClickBlock(block, wIdx);
            }}
            className={`rounded-[3px] py-[2px] transition-colors duration-75 cursor-pointer hover:bg-[var(--accent-soft)]/70 ${
              isSpokenWord
                ? "bg-[var(--word-active-bg)] text-[var(--word-active-ink)] shadow-[0_0_0_2px_var(--word-active-bg),0_2px_0_0_var(--accent)]"
                : isUpcomingWord
                ? "bg-[var(--accent-soft)]/55 shadow-[0_0_0_1.5px_var(--accent-soft),0_1.5px_0_0_var(--accent)]"
                : isPastWord
                ? "text-[var(--ink)]"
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
        className={`group relative rounded-xl px-3.5 py-2.5 -mx-3.5 transition-all duration-200 ${
          isActiveBlock
            ? "bg-[var(--block-active-bg)] ring-1 ring-[var(--accent)]/25 dark:ring-white/[0.08]"
            : isUpcomingBlock
            ? "bg-[var(--accent-soft)]/12"
            : "hover:bg-[var(--surface-muted)]/60"
        }`}
      >
        <span
          className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-full transition-opacity ${
            isActiveBlock
              ? "bg-[var(--accent)] opacity-100"
              : isUpcomingBlock
              ? "bg-[var(--accent)]/40 opacity-100"
              : "bg-[var(--border-strong)] opacity-0 group-hover:opacity-60"
          }`}
        />

        {!isActiveBlock && (
          <span
            className="pointer-events-none absolute -left-5 top-3.5 hidden lg:flex h-5 w-5 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--accent)] opacity-0 shadow-xs ring-1 ring-[var(--border)] transition group-hover:opacity-100"
            aria-hidden="true"
          >
            <Play className="h-2.5 w-2.5 fill-current ml-0.5" />
          </span>
        )}

        {block.type === "heading" && block.level === 1 && (
          <h1 className="font-serif text-[26px] sm:text-[34px] font-semibold leading-[1.18] tracking-tight text-[var(--ink)]">
            {renderWords()}
          </h1>
        )}

        {block.type === "heading" && block.level === 2 && (
          <h2 className="mt-3 sm:mt-4 font-serif text-[21px] sm:text-2xl font-semibold leading-snug tracking-tight text-[var(--ink)]">
            {renderWords()}
          </h2>
        )}

        {block.type === "heading" &&
          (block.level === 3 || block.level === 4) && (
            <h3 className="mt-2 font-serif text-lg sm:text-xl font-medium leading-snug text-[var(--ink)]">
              {renderWords()}
            </h3>
          )}

        {block.type === "paragraph" && (
          <p
            className={`font-serif text-[17px] sm:text-[18px] leading-[1.72] sm:leading-[1.78] ${
              isByline
                ? "italic text-[var(--ink-muted)] text-[15.5px] sm:text-[16.5px]"
                : "text-[var(--ink)]"
            }`}
          >
            {renderWords()}
          </p>
        )}

        {block.type === "quote" && (
          <blockquote className="border-l-2 border-[var(--accent)]/60 pl-4 font-serif text-[17px] sm:text-[17.5px] italic leading-[1.75] text-[var(--ink-muted)]">
            {renderWords()}
          </blockquote>
        )}

        {block.type === "list-item" && (
          <div className="flex items-start gap-3 font-serif text-[17px] sm:text-[17.5px] leading-[1.72] sm:leading-[1.75] text-[var(--ink)]">
            <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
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
}: TextPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef<Record<string, HTMLElement | null>>({});
  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const upcomingWordRef = useRef<HTMLSpanElement | null>(null);
  const userScrolledRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrollTargetRef = useRef<number | null>(null);
  const [showResumeFollow, setShowResumeFollow] = useState(false);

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

  const registerActiveWord = useCallback((el: HTMLSpanElement | null) => {
    if (el) activeWordRef.current = el;
  }, []);

  const registerUpcomingWord = useCallback((el: HTMLSpanElement | null) => {
    if (el) upcomingWordRef.current = el;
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
        (upcomingBlockId ? upcomingWordRef.current : null) ||
        activeWordRef.current ||
        (activeBlockId ? blockRefs.current[activeBlockId] : null);

      if (!targetEl) return;

      const cRect = container.getBoundingClientRect();
      const eRect = targetEl.getBoundingClientRect();
      const visibleHeight = cRect.height;
      if (visibleHeight <= 0) return;

      const relTop = eRect.top - cRect.top;
      const idealY = Math.round(visibleHeight * 0.26);
      const upperComfort = visibleHeight * 0.12;
      const lowerComfort = visibleHeight * 0.38;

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

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div
        ref={containerRef}
        className="reader-scroll flex-1 overflow-y-auto overscroll-y-contain px-4 py-5 sm:px-10 sm:py-8 lg:px-12 pb-32"
      >
        <div className="mx-auto max-w-[66ch]">
          {/* Editorial Meta Header */}
          <div className="mb-5 sm:mb-6 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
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
            <span>{article.estimatedMinutes} min listen</span>
            <span className="text-[var(--ink-subtle)]">·</span>
            <span>
              {article.visuals.length}{" "}
              {article.visuals.length === 1 ? "visual" : "visuals"}
            </span>
            <a
              href={article.url}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition"
            >
              <span>Original</span>
              <ExternalLink className="h-3 w-3" />
            </a>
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
          <article className="space-y-4">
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
                  activeWordIndex={
                    isActiveBlock ? activeWordIndexInBlock : null
                  }
                  upcomingWordIndex={
                    upcomingBlockId === block.id
                      ? upcomingWordIndexInBlock
                      : null
                  }
                  anchoredVisuals={visualsByAnchor.get(block.index)}
                  showInlineVisualChips={showInlineVisualChips}
                  onRegisterBlockRef={registerBlockRef}
                  onRegisterActiveWord={registerActiveWord}
                  onRegisterUpcomingWord={registerUpcomingWord}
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
