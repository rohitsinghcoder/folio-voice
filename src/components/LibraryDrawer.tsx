"use client";

import React from "react";
import {
  BookOpen,
  Clock,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { ArticleSummary } from "@/types/article";

interface LibraryDrawerProps {
  open: boolean;
  articles: ArticleSummary[];
  activeArticleId: string | null;
  onClose: () => void;
  onSelectArticle: (id: string) => void;
  onRefreshArticle: (url: string) => void;
  onDeleteArticle: (id: string) => void;
}

export function LibraryDrawer({
  open,
  articles,
  activeArticleId,
  onClose,
  onSelectArticle,
  onRefreshArticle,
  onDeleteArticle,
}: LibraryDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/70 backdrop-blur-xs"
      onClick={onClose}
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
              Cached locally on disk — replays use 0 API calls
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="reader-scroll flex-1 overflow-y-auto p-4 space-y-2.5">
          {articles.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BookOpen className="h-8 w-8 text-[var(--ink-subtle)] mb-3" />
              <p className="text-sm font-medium text-[var(--ink)]">
                Your library is empty
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--ink-subtle)]">
                Paste any article URL in the bar above to extract its text and
                charts.
              </p>
            </div>
          ) : (
            articles.map((item) => {
              const isActive = item.id === activeArticleId;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    onSelectArticle(item.id);
                    onClose();
                  }}
                  className={`group rounded-2xl border p-4 transition cursor-pointer ${
                    isActive
                      ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)]/35"
                      : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      {item.domain}
                    </span>
                    <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRefreshArticle(item.url);
                          onClose();
                        }}
                        className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)] cursor-pointer"
                        title="Re-extract latest content from URL"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteArticle(item.id);
                        }}
                        className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        title="Delete cached article & audio"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-1 font-serif text-base font-semibold leading-snug text-[var(--ink)]">
                    {item.title}
                  </h3>

                  <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-subtle)]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {item.estimatedMinutes} min
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3 w-3" />
                      {item.visualCount} visuals
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Volume2 className="h-3 w-3" />
                      {item.cachedAudioSections}/{item.sectionCount} chapters
                      cached
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
