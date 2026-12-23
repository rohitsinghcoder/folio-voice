"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Clock,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { isHttpUrl } from "@/lib/input-kind";
import type { ArticleSummary } from "@/types/article";

interface LibraryDrawerProps {
  open: boolean;
  articles: ArticleSummary[];
  activeArticleId: string | null;
  onClose: () => void;
  onSelectArticle: (id: string) => void;
  onRefreshArticle: (url: string) => void;
  onDeleteArticle: (id: string) => void;
  onToggleBookmark?: (id: string) => void;
}

export function LibraryDrawer({
  open,
  articles,
  activeArticleId,
  onClose,
  onSelectArticle,
  onRefreshArticle,
  onDeleteArticle,
  onToggleBookmark,
}: LibraryDrawerProps) {
  const [filter, setFilter] = useState<"all" | "bookmarked">("all");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const bookmarkedCount = useMemo(
    () => articles.filter((a) => a.isBookmarked).length,
    [articles]
  );

  const visibleArticles = useMemo(() => {
    if (filter === "bookmarked") {
      return articles.filter((a) => a.isBookmarked);
    }
    return articles;
  }, [articles, filter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/70 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Saved Library"
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--ink)]">
              Saved Library
            </h2>
            <p className="text-xs text-[var(--ink-subtle)]">
              Cached for instant replay — 0 extra API calls
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
            aria-label="Close library"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* All / Bookmarked Filter Tabs */}
        {bookmarkedCount > 0 && (
          <div className="flex items-center gap-1.5 border-b border-[var(--border)] px-5 py-2.5">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                filter === "all"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              All ({articles.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("bookmarked")}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                filter === "bookmarked"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              <Bookmark className="h-3 w-3 fill-current" />
              <span>Saved ({bookmarkedCount})</span>
            </button>
          </div>
        )}

        <div className="reader-scroll flex-1 overflow-y-auto p-4 space-y-2.5">
          {visibleArticles.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="h-8 w-8 text-[var(--ink-subtle)] mb-3" />
              <p className="text-sm font-medium text-[var(--ink)]">
                {filter === "bookmarked"
                  ? "No bookmarked articles yet"
                  : "Your library is empty"}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--ink-subtle)]">
                {filter === "bookmarked"
                  ? "Tap the bookmark icon on any article to pin it here."
                  : "Paste any article URL or text to start listening."}
              </p>
            </div>
          ) : (
            visibleArticles.map((item) => {
              const isActive = item.id === activeArticleId;
              return (
                <div
                  key={item.id}
                  className={`group relative rounded-2xl border p-4 transition ${
                    isActive
                      ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)]/35"
                      : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {/* Top metadata row with sibling action buttons (no nested <button>!) */}
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      {item.domain}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {onToggleBookmark && (
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(item.id)}
                          className={`rounded-md p-1 transition cursor-pointer ${
                            item.isBookmarked
                              ? "text-[var(--accent)]"
                              : "text-[var(--ink-muted)] opacity-70 group-hover:opacity-100 hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                          }`}
                          title={
                            item.isBookmarked
                              ? "Remove bookmark"
                              : "Bookmark article"
                          }
                          aria-label={
                            item.isBookmarked
                              ? `Remove bookmark for ${item.title}`
                              : `Bookmark ${item.title}`
                          }
                        >
                          <Bookmark
                            className={`h-3.5 w-3.5 ${
                              item.isBookmarked ? "fill-current" : ""
                            }`}
                          />
                        </button>
                      )}
                      {isHttpUrl(item.url) && (
                        <button
                          type="button"
                          onClick={() => {
                            onRefreshArticle(item.url);
                            onClose();
                          }}
                          className="rounded-md p-1 text-[var(--ink-muted)] opacity-70 group-hover:opacity-100 hover:bg-[var(--surface)] hover:text-[var(--ink)] cursor-pointer"
                          title="Re-extract latest content from URL"
                          aria-label={`Refresh ${item.title}`}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteArticle(item.id)}
                        className="rounded-md p-1 text-[var(--ink-muted)] opacity-70 group-hover:opacity-100 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        title="Delete cached article & audio"
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Clickable article body button */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectArticle(item.id);
                      onClose();
                    }}
                    className="mt-1 block w-full text-left cursor-pointer focus:outline-none"
                  >
                    <h3 className="font-serif text-base font-semibold leading-snug text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                      {item.title}
                    </h3>

                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-subtle)]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {item.estimatedMinutes} min
                      </span>
                      {item.visualCount > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon className="h-3 w-3" />
                          {item.visualCount} visuals
                        </span>
                      ) : (
                        <span className="tabular-nums">
                          {item.wordCount.toLocaleString()} words
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="h-3 w-3" />
                        {item.cachedAudioSections}/{item.sectionCount} chapters
                      </span>
                      {typeof item.progressPct === "number" &&
                        item.progressPct > 0 && (
                          <span className="font-mono text-[10px] text-[var(--accent)]">
                            {item.progressPct}%
                          </span>
                        )}
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
