"use client";

import React, { useEffect, useMemo, useRef } from "react";
import type { ArticleBlock } from "@/types/article";
import { findNearestWordIndex } from "@/lib/word-hit";

interface LiveCaptionTeleprompterProps {
  block: ArticleBlock | null;
  activeWordIndex: number | null;
  upcomingWordIndex?: number | null;
  isPlaying: boolean;
  /** Fixed height class so switching paragraphs never shifts surrounding layout */
  heightClass?: string;
  textClassName?: string;
  onWordClick?: (block: ArticleBlock, wordIndex: number) => void;
}

/**
 * Fixed-height, zero-reflow teleprompter caption window for Visuals & Audio Focus views.
 * - Never clips long paragraphs with line-clamp (smoothly scrolls line-by-line instead).
 * - Never toggles padding or font-weight on the active word (uses box-shadow pill bleed),
 *   so word highlighting causes literally 0px horizontal reflow or line-wrapping jitter.
 */
export function LiveCaptionTeleprompter({
  block,
  activeWordIndex,
  upcomingWordIndex = null,
  isPlaying,
  heightClass = "h-[5.15rem] sm:h-[5.5rem]",
  textClassName = "font-serif text-[16px] sm:text-[16.5px] leading-[1.62]",
  onWordClick,
}: LiveCaptionTeleprompterProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const upcomingWordRef = useRef<HTMLSpanElement | null>(null);
  const lastBlockIdRef = useRef<string | null>(null);
  const userScrollPauseUntilRef = useRef<number>(0);

  const words = useMemo(
    () => (block ? block.text.trim().split(/\s+/).filter(Boolean) : []),
    [block]
  );

  // Smoothly keep the spoken line centered inside the fixed teleprompter window
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !block || container.clientHeight === 0) return;

    const blockChanged = lastBlockIdRef.current !== block.id;
    if (blockChanged) {
      lastBlockIdRef.current = block.id;
      userScrollPauseUntilRef.current = 0;
    }

    if (!blockChanged && Date.now() < userScrollPauseUntilRef.current) {
      return;
    }

    const targetEl = activeWordRef.current || upcomingWordRef.current;
    if (!targetEl) {
      if (blockChanged) {
        container.scrollTo({ top: 0, behavior: "auto" });
      }
      return;
    }

    const cRect = container.getBoundingClientRect();
    const eRect = targetEl.getBoundingClientRect();
    const relTopInScroll = container.scrollTop + (eRect.top - cRect.top);
    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const targetTop = Math.max(
      0,
      Math.min(maxScroll, relTopInScroll - (container.clientHeight - eRect.height) / 2)
    );

    if (blockChanged || Math.abs(container.scrollTop - targetTop) > 4) {
      container.scrollTo({
        top: targetTop,
        behavior: blockChanged ? "auto" : "smooth",
      });
    }
  }, [block, activeWordIndex, upcomingWordIndex, isPlaying]);

  if (!block || words.length === 0) {
    return (
      <div
        className={`${heightClass} flex items-center text-sm italic text-[var(--ink-subtle)]`}
      >
        Press play to follow the narration word by word…
      </div>
    );
  }

  const pauseAutoScrollBriefly = () => {
    userScrollPauseUntilRef.current = Date.now() + 2500;
  };

  return (
    <div
      ref={scrollContainerRef}
      onWheel={pauseAutoScrollBriefly}
      onTouchStart={pauseAutoScrollBriefly}
      className={`${heightClass} reader-scroll overflow-y-auto no-scrollbar px-0.5 py-0.5`}
    >
      <p
        onClick={
          onWordClick
            ? (e) => {
                const sel = window.getSelection()?.toString().trim();
                if (sel) return;
                const nearest = findNearestWordIndex(
                  e.currentTarget,
                  e.clientX,
                  e.clientY
                );
                if (typeof nearest === "number") {
                  e.stopPropagation();
                  onWordClick(block, nearest);
                }
              }
            : undefined
        }
        className={`${textClassName} text-[var(--ink)]`}
      >
        {words.map((w, idx) => {
          const isSpoken = activeWordIndex === idx;
          const isUpcoming = !isSpoken && upcomingWordIndex === idx;
          const isPast = activeWordIndex !== null && idx < activeWordIndex;

          return (
            <React.Fragment key={idx}>
              <span
                data-word-idx={idx}
                ref={
                  isSpoken
                    ? activeWordRef
                    : isUpcoming
                    ? upcomingWordRef
                    : undefined
                }
                onClick={
                  onWordClick
                    ? (e) => {
                        const sel = window.getSelection()?.toString().trim();
                        if (sel) return;
                        e.stopPropagation();
                        onWordClick(block, idx);
                      }
                    : undefined
                }
                className={`rounded-[3px] py-[2px] transition-colors duration-75 ${
                  onWordClick ? "cursor-pointer hover:bg-[var(--accent-soft)]/60" : ""
                } ${
                  isSpoken
                    ? "bg-[var(--word-active-bg)] text-[var(--word-active-ink)] shadow-[0_0_0_2px_var(--word-active-bg),0_2px_0_0_var(--accent)]"
                    : isUpcoming
                    ? "bg-[var(--accent-soft)]/55 text-[var(--ink)] shadow-[0_0_0_1.5px_var(--accent-soft)]"
                    : isPast
                    ? "text-[var(--ink-muted)]/85"
                    : "text-[var(--ink)]"
                }`}
              >
                {w}
              </span>
              {idx < words.length - 1 ? " " : ""}
            </React.Fragment>
          );
        })}
      </p>
    </div>
  );
}
