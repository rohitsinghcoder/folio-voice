"use client";

import React, { useState } from "react";
import { SignInButton } from "@clerk/nextjs";
import {
  ArrowRight,
  AudioLines,
  Bookmark,
  BookOpen,
  Columns2,
  Headphones,
  Image as ImageIcon,
  Lock,
  Moon,
  Pause,
  Play,
  Radio,
  Smartphone,
  Sparkles,
  Sun,
  Volume2,
} from "lucide-react";
import type { ArticleSummary, ReaderViewMode } from "@/types/article";

const DEMO_URLS = [
  {
    label: "Anthropic — Measuring model capabilities for pacing the frontier",
    url: "https://www.anthropic.com/research/measuring-capabilities-pacing-frontier",
  },
];

interface HomeLandingProps {
  mode: "signed-out" | "signed-in";
  darkMode: boolean;
  onToggleDarkMode: () => void;
  /** Signed-in props */
  library?: ArticleSummary[];
  urlInput?: string;
  onUrlInputChange?: (val: string) => void;
  onExtractUrl?: (url: string) => void;
  onSelectArticle?: (id: string) => void;
  onToggleBookmark?: (id: string) => void;
  isExtracting?: boolean;
}

export function HomeLanding({
  mode,
  darkMode,
  onToggleDarkMode,
  library = [],
  urlInput = "",
  onUrlInputChange,
  onExtractUrl,
  onSelectArticle,
  onToggleBookmark,
  isExtracting = false,
}: HomeLandingProps) {
  const [previewTab, setPreviewTab] = useState<ReaderViewMode>("split");
  const isSignedOut = mode === "signed-out";

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || isExtracting || !onExtractUrl) return;
    onExtractUrl(urlInput.trim());
  };

  return (
    <div
      className={`reader-scroll ${
        isSignedOut ? "h-[100dvh]" : "h-full"
      } overflow-y-auto bg-[var(--bg)] text-[var(--ink)]`}
    >
      {/* Signed-out Top Navigation Bar */}
      {isSignedOut && (
        <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-14 sm:h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs">
                <AudioLines className="h-4.5 w-4.5" />
              </div>
              <div className="leading-tight">
                <div className="text-sm font-semibold tracking-tight text-[var(--ink)]">
                  Folio Voice
                </div>
                <div className="hidden sm:block text-[10px] font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
                  Visual Reader
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Toggle theme"
                title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              >
                {darkMode ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Sign in</span>
                </button>
              </SignInButton>
            </div>
          </div>
        </header>
      )}

      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 sm:py-12 pb-16 space-y-10 sm:space-y-12">
        {/* HERO SECTION */}
        <section className="mx-auto max-w-3xl text-center">
          <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] shadow-2xs">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>Gemini 3.8 Studio TTS · Live Chart &amp; Word Sync</span>
          </div>

          <h1 className="font-serif text-3xl sm:text-5xl font-semibold leading-[1.12] tracking-tight text-[var(--ink)]">
            Listen to long-form research with every chart right beside you.
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
            Paste any article from Anthropic, OpenAI, Substack, or your reading
            list. Folio Voice captures crisp 2x interactive charts, narrates
            uninterrupted studio chapters, highlights every spoken word to the
            millisecond, and syncs seamlessly between laptop and phone.
          </p>

          {/* Primary Hero CTA */}
          {isSignedOut ? (
            <div className="mt-7 flex flex-col items-center gap-2.5">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-7 py-3 text-sm font-semibold text-[var(--accent-ink)] shadow-sm transition hover:bg-[var(--accent-hover)] active:scale-[0.98] cursor-pointer"
                >
                  <Lock className="h-4 w-4" />
                  <span>Sign in with Google or Email</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </SignInButton>
              <p className="text-[11px] text-[var(--ink-subtle)]">
                Invite-only private preview · Ask Rohit to add your email to the
                allowlist
              </p>
            </div>
          ) : (
            <div className="mt-6 mx-auto max-w-xl">
              {onExtractUrl && onUrlInputChange && (
                <form
                  onSubmit={handleHeroSubmit}
                  className="flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 pl-4 shadow-xs focus-within:border-[var(--accent)] focus-within:ring-3 focus-within:ring-[var(--accent-ring)]"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-[var(--ink-subtle)]" />
                  <input
                    type="url"
                    inputMode="url"
                    enterKeyHint="go"
                    value={urlInput}
                    onChange={(e) => onUrlInputChange(e.target.value)}
                    placeholder="Paste an article URL (Anthropic, OpenAI, Substack…)"
                    className="w-full min-w-0 bg-transparent px-2 py-1 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none"
                    disabled={isExtracting}
                  />
                  <button
                    type="submit"
                    disabled={isExtracting || !urlInput.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{isExtracting ? "Importing…" : "Read URL"}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </section>

        {/* CONTINUE READING SHELF (Signed-in users with saved articles) */}
        {!isSignedOut && library.length > 0 && onSelectArticle && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-subtle)]">
                Continue Reading ({library.length})
              </h2>
              <span className="text-xs text-[var(--ink-subtle)]">
                Synced across desktop &amp; phone
              </span>
            </div>
            <div
              className={`grid gap-3 ${
                library.length > 1 ? "sm:grid-cols-2" : "grid-cols-1"
              }`}
            >
              {library.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="group relative flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-2xs transition hover:border-[var(--accent)]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectArticle(item.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                  >
                    <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--ink-subtle)]">
                      <span className="truncate text-[var(--accent)] font-semibold">
                        {item.domain}
                      </span>
                      <span>·</span>
                      <span>{item.estimatedMinutes} min</span>
                      {item.visualCount > 0 && (
                        <>
                          <span>·</span>
                          <span>{item.visualCount} charts</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 line-clamp-2 font-serif text-base font-semibold leading-snug text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
                      {item.title}
                    </h3>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                      <span>{item.sectionCount} studio chapters</span>
                      {typeof item.progressPct === "number" &&
                      item.progressPct > 0 ? (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[10px] text-[var(--accent)]">
                            {item.progressPct}% read
                          </span>
                        </>
                      ) : (
                        <>
                          <span>·</span>
                          <span>Click to resume</span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(item.id)}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border transition cursor-pointer ${
                          item.isBookmarked
                            ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 text-[var(--accent)]"
                            : "border-transparent text-[var(--ink-subtle)] hover:border-[var(--border)] hover:text-[var(--ink)]"
                        }`}
                        title={
                          item.isBookmarked ? "Remove bookmark" : "Bookmark"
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
                    <button
                      type="button"
                      onClick={() => onSelectArticle(item.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)] transition group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-ink)] cursor-pointer"
                      aria-label={`Open ${item.title}`}
                    >
                      <Play className="h-4 w-4 fill-current ml-0.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* INTERACTIVE PRODUCT PREVIEW MOCKUP (Shows friends exactly what Folio Voice does!) */}
        <section className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          {/* Preview Window Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)]/60 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
              <span className="inline-flex h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
              <span className="font-mono text-[11px] uppercase tracking-wider">
                Live Reader Preview
              </span>
            </div>

            {/* Interactive Mode Switcher inside the preview */}
            <div className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] dark:bg-[#1f1f1d] p-0.5">
              {(
                [
                  { id: "split", label: "Split", icon: Columns2 },
                  { id: "visuals", label: "Visuals", icon: ImageIcon },
                  { id: "audio", label: "Audio", icon: Headphones },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = previewTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--surface)] dark:bg-[#3a3a37] text-[var(--ink)] shadow-2xs"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preview Body */}
          <div className="p-3.5 sm:p-6">
            {previewTab === "split" && (
              <div className="grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] items-stretch">
                {/* Mock Prose Pane */}
                <div className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4 sm:p-5 space-y-3 text-left">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
                    <span>anthropic.com</span>
                    <span>·</span>
                    <span>Tap any word to jump</span>
                  </div>
                  <div className="relative rounded-xl bg-[var(--block-active-bg)] px-3.5 py-3 ring-1 ring-[var(--accent)]/25 dark:ring-white/[0.08]">
                    <span className="absolute left-0 top-3 bottom-3 w-[3px] rounded-full bg-[var(--accent)]" />
                    <p className="font-serif text-[15px] sm:text-[16px] leading-[1.68] text-[var(--ink)]">
                      Loss misses a lot about what makes models capable. The{" "}
                      <span className="rounded-[3px] bg-[var(--word-active-bg)] text-[var(--word-active-ink)] shadow-[0_0_0_2px_var(--word-active-bg),0_2px_0_0_var(--accent)]">
                        arrival
                      </span>{" "}
                      of large-scale RL brought large gains in capability, as
                      measured on metrics like the Epoch Capabilities Index.
                    </p>
                  </div>
                  <p className="px-1 font-serif text-[14px] leading-relaxed text-[var(--ink-muted)]">
                    As the narrator reaches each figure, the matching chart
                    automatically glides into view beside the spoken paragraph.
                  </p>
                </div>

                {/* Mock Synced Chart Pane */}
                <div className="min-w-0 flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4 text-left">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-medium text-[var(--ink-muted)]">
                      <Radio className="h-3 w-3 shrink-0 text-[var(--accent)] animate-pulse" />
                      <span className="truncate">Synced to narrator</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-[var(--ink-subtle)]">
                      FIG 02 / 04
                    </span>
                  </div>

                  {/* Crisp Vector Capability Curve Mockup */}
                  <div className="my-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--ink-subtle)]">
                      <span className="truncate">Capability Index Over Time</span>
                      <span className="shrink-0 text-[var(--accent)]">2x Retina</span>
                    </div>
                    <svg
                      viewBox="0 0 260 96"
                      className="block w-full h-24"
                      aria-hidden="true"
                    >
                      <line
                        x1="12"
                        y1="82"
                        x2="248"
                        y2="82"
                        stroke="currentColor"
                        className="text-[var(--border-strong)]"
                        strokeWidth="1"
                      />
                      <line
                        x1="12"
                        y1="52"
                        x2="248"
                        y2="52"
                        stroke="currentColor"
                        className="text-[var(--border)]"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <line
                        x1="12"
                        y1="22"
                        x2="248"
                        y2="22"
                        stroke="currentColor"
                        className="text-[var(--border)]"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <path
                        d="M 20 76 C 72 68, 128 54, 178 36 C 208 26, 226 19, 242 12"
                        fill="none"
                        stroke="currentColor"
                        className="text-[var(--ink-subtle)]"
                        strokeWidth="1.5"
                        strokeDasharray="4 3"
                      />
                      <path
                        d="M 20 78 C 68 70, 124 58, 174 34 C 204 20, 224 14, 242 8"
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      {[
                        [20, 78],
                        [74, 67],
                        [132, 50],
                        [182, 30],
                        [218, 16],
                        [242, 8],
                      ].map(([cx, cy], idx) => (
                        <circle
                          key={idx}
                          cx={cx}
                          cy={cy}
                          r={idx === 5 ? 4 : 3}
                          fill="var(--accent)"
                        />
                      ))}
                    </svg>
                  </div>

                  <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                    Figure 2 · Frontier capability index plotted alongside
                    pretraining loss.
                  </p>
                </div>
              </div>
            )}

            {previewTab === "visuals" && (
              <div className="w-full space-y-3 text-left">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="font-mono text-[var(--accent)] font-semibold">
                      VISUALS FOCUS · FIG 02 / 04
                    </span>
                    <span className="text-[var(--ink-subtle)]">
                      Pinch-to-zoom full charts
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 360 110"
                    className="w-full h-28"
                    aria-hidden="true"
                  >
                    <line
                      x1="12"
                      y1="94"
                      x2="348"
                      y2="94"
                      stroke="currentColor"
                      className="text-[var(--border-strong)]"
                      strokeWidth="1"
                    />
                    <path
                      d="M 24 88 C 96 76, 174 58, 252 34 C 294 22, 320 15, 342 9"
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="2.75"
                      strokeLinecap="round"
                    />
                    {[
                      [24, 88],
                      [100, 72],
                      [182, 52],
                      [258, 31],
                      [306, 19],
                      [342, 9],
                    ].map(([cx, cy], idx) => (
                      <circle
                        key={idx}
                        cx={cx}
                        cy={cy}
                        r={idx === 5 ? 4.5 : 3.2}
                        fill="var(--accent)"
                      />
                    ))}
                  </svg>
                </div>
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3">
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-subtle)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                    <span>Speaking now · Auto-scrolling teleprompter</span>
                  </div>
                  <p className="font-serif text-sm sm:text-[15px] leading-relaxed text-[var(--ink)]">
                    The{" "}
                    <span className="rounded-[3px] bg-[var(--word-active-bg)] text-[var(--word-active-ink)] shadow-[0_0_0_2px_var(--word-active-bg),0_2px_0_0_var(--accent)]">
                      arrival
                    </span>{" "}
                    of large-scale RL brought large gains in capability,
                    automatically scrolling line-by-line right below the chart.
                  </p>
                </div>
              </div>
            )}

            {previewTab === "audio" && (
              <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-5 text-left space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
                    <Headphones className="h-3 w-3" />
                    <span>AUDIO FOCUS · LOCK-SCREEN READY</span>
                  </span>
                  <span className="font-mono text-[11px] text-[var(--ink-subtle)]">
                    1.5x · Aoede
                  </span>
                </div>
                <div className="font-serif text-lg font-semibold text-[var(--ink)]">
                  Uninterrupted Studio Chapters
                </div>
                <div className="space-y-1.5 text-xs">
                  {[
                    "01 · Introduction & Pretraining Loss",
                    "02 · Loss and Capability Trends Over Time",
                    "03 · Advantages & Drawbacks as a Pacing Metric",
                  ].map((ch, idx) => (
                    <div
                      key={ch}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                        idx === 1
                          ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/40 text-[var(--ink)] font-medium"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]"
                      }`}
                    >
                      <span className="truncate">{ch}</span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--accent)]">
                        {idx === 1 ? "Playing" : "Cached"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Mini Player Footer Preview */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-ink)]">
                  <Pause className="h-3.5 w-3.5 fill-current" />
                </span>
                <span className="font-mono text-[10px] font-semibold text-[var(--accent)]">
                  CH 2/8
                </span>
                <span className="truncate text-[var(--ink)] font-medium">
                  Loss and ECI trends over time
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-2 shrink-0 text-[11px] font-mono text-[var(--ink-subtle)]">
                <span>1.5x</span>
                <span>·</span>
                <span className="text-[var(--ink-muted)]">30 studio voices</span>
              </div>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS — 3 CRISP CARDS */}
        <section className="space-y-4">
          <div className="text-center">
            <h2 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              Built for deep reading, not robotic screen-readers
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Everything stays cached in the cloud so re-listening is instant
              and zero-cost.
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3 text-left">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <ImageIcon className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                1. Captures real interactive charts
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                Renders each link in headless Chromium so D3 graphs, SVG loss
                curves, and figures stay razor-sharp and anchored to the exact
                paragraph discussing them.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Volume2 className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                2. Uninterrupted studio narration
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                Generates full cohesive chapters across 30 Gemini 3.8 studio
                voices paired with Gemini 3.5 Transcribe so you can tap any word
                to jump right there.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Smartphone className="h-4.5 w-4.5" />
              </div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                3. Desktop ↔ phone couch sync
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                Start an article on your laptop and pick up at the exact second
                on your phone with Split, Visuals, and Audio modes plus
                lock-screen media controls.
              </p>
            </div>
          </div>
        </section>

        {/* TRY EXAMPLE ARTICLE (Signed-in empty state or quick demo) */}
        {!isSignedOut && onExtractUrl && (
          <section className="text-center pt-1">
            <div className="mb-2.5 text-[11px] font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
              Try a featured research essay
            </div>
            <div className="flex flex-col items-center gap-2">
              {DEMO_URLS.map((demo) => (
                <button
                  key={demo.url}
                  type="button"
                  onClick={() => onExtractUrl(demo.url)}
                  disabled={isExtracting}
                  className="inline-flex max-w-full items-center gap-2.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-xs sm:text-sm font-medium text-[var(--ink)] shadow-2xs transition hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer disabled:opacity-50"
                >
                  <AudioLines className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span className="truncate">{demo.label}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
