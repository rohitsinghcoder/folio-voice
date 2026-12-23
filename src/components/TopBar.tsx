"use client";

import React, { useRef, useState } from "react";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import {
  AudioLines,
  BookOpen,
  ClipboardPaste,
  Columns2,
  FileText,
  Headphones,
  Image as ImageIcon,
  Library,
  Loader2,
  Moon,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { extractLinkInput } from "@/lib/input-kind";
import type { ReaderViewMode } from "@/types/article";

interface TopBarProps {
  urlInput: string;
  onUrlInputChange: (val: string) => void;
  onExtractUrl: (url: string, forceRefresh?: boolean) => void;
  onOpenPasteText: (initialText?: string) => void;
  isExtracting: boolean;
  viewMode: ReaderViewMode;
  onViewModeChange: (mode: ReaderViewMode) => void;
  hasArticle: boolean;
  hasVisuals: boolean;
  libraryCount: number;
  onOpenLibrary: () => void;
  onOpenSettings: () => void;
  onGoHome: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  currentVoice: string;
}

export const TopBar = React.memo(function TopBar({
  urlInput,
  onUrlInputChange,
  onExtractUrl,
  onOpenPasteText,
  isExtracting,
  viewMode,
  onViewModeChange,
  hasArticle,
  hasVisuals,
  libraryCount,
  onOpenLibrary,
  onOpenSettings,
  onGoHome,
  darkMode,
  onToggleDarkMode,
  currentVoice,
}: TopBarProps) {
  const [focused, setFocused] = useState(false);
  const [mobileAddOpen, setMobileAddOpen] = useState(false);
  const mobileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed || isExtracting) return;
    const link = extractLinkInput(trimmed);
    if (link) {
      onExtractUrl(link);
    } else {
      onUrlInputChange("");
      onOpenPasteText(trimmed);
    }
    setMobileAddOpen(false);
  };

  const handlePasteFromClipboard = async () => {
    if (isExtracting) return;
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (clip) {
        const link = extractLinkInput(clip);
        if (link) {
          onUrlInputChange(link);
          onExtractUrl(link);
          setMobileAddOpen(false);
        } else {
          setMobileAddOpen(false);
          onOpenPasteText(clip);
        }
      }
    } catch {
      mobileInputRef.current?.focus();
    }
  };

  const viewTabs = hasVisuals
    ? ([
        { id: "split", label: "Split", icon: Columns2, keyHint: "1" },
        { id: "visuals", label: "Visuals", icon: ImageIcon, keyHint: "2" },
        { id: "audio", label: "Audio", icon: Headphones, keyHint: "3" },
      ] as const)
    : ([
        { id: "split", label: "Read", icon: BookOpen, keyHint: "1" },
        { id: "audio", label: "Focus", icon: Headphones, keyHint: "2" },
      ] as const);

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--border)] bg-[var(--bg)]/92 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div
        className={`mx-auto h-14 sm:h-15 items-center gap-2 sm:gap-3 ${
          hasArticle
            ? "flex justify-between lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] max-w-[1680px] px-3 sm:px-6"
            : "flex justify-between max-w-5xl px-4 sm:px-6"
        }`}
      >
        {/* Brand (click anytime to return to Home) */}
        <button
          type="button"
          onClick={onGoHome}
          className="group flex items-center gap-2 shrink-0 justify-self-start rounded-xl px-1 py-0.5 -ml-1 text-left transition hover:bg-[var(--surface-muted)]/60 cursor-pointer"
          title="Go to Folio Voice Home"
          aria-label="Go to Folio Voice Home"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs transition-transform group-hover:scale-[1.04]">
            <AudioLines className="h-4.5 w-4.5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors">
              Folio Voice
            </div>
            <div className="hidden sm:block text-[10px] font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
              Visual Reader
            </div>
          </div>
        </button>

        {/* MOBILE (Reader only): Clean "+ New Link" Trigger Button (Home already has its own centered hero input) */}
        {hasArticle && (
          <div className="flex sm:hidden flex-1 justify-center">
            <button
              type="button"
              onClick={() => {
                setMobileAddOpen((open) => !open);
                setTimeout(() => mobileInputRef.current?.focus(), 60);
              }}
              aria-label="New link"
              disabled={isExtracting}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition cursor-pointer ${
                mobileAddOpen
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] shadow-2xs"
              }`}
            >
              {isExtracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                  <span>Importing…</span>
                </>
              ) : mobileAddOpen ? (
                <>
                  <X className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span className="hidden min-[440px]:inline">New</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* DESKTOP (Reader only): Symmetrically centered URL input + View Mode Switcher */}
        {hasArticle && (
          <div className="hidden sm:flex flex-1 lg:flex-initial min-w-0 items-center justify-center justify-self-center gap-2.5">
            <form
              onSubmit={handleSubmit}
              className={`flex flex-1 lg:flex-initial lg:w-[320px] xl:w-[440px] min-w-0 max-w-md items-center gap-1.5 rounded-full border bg-[var(--surface)] px-2.5 py-1 transition-all ${
                focused
                  ? "border-[var(--accent)] ring-3 ring-[var(--accent-ring)]"
                  : "border-[var(--border)] hover:border-[var(--border-strong)]"
              }`}
            >
              <BookOpen className="ml-1 h-4 w-4 shrink-0 text-[var(--ink-subtle)]" />
              <input
                type="text"
                enterKeyHint="go"
                value={urlInput}
                onChange={(e) => onUrlInputChange(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="Paste a URL or text to read…"
                className="w-full min-w-0 bg-transparent px-1.5 py-0.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:outline-none"
                disabled={isExtracting}
              />
              <button
                type="submit"
                disabled={isExtracting || !urlInput.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Importing…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Read</span>
                  </>
                )}
              </button>
            </form>

            <button
              type="button"
              onClick={() => onOpenPasteText()}
              disabled={isExtracting}
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45 cursor-pointer"
              title="Paste text to generate voice and read along"
              aria-label="Paste text"
            >
              <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="hidden xl:inline">Paste text</span>
            </button>

            {/* Desktop View Mode Switcher */}
            <div
              className="hidden md:flex shrink-0 items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] dark:bg-[#1f1f1d] p-0.5"
              role="tablist"
              aria-label="Reading view mode"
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
                    onClick={() => onViewModeChange(tab.id)}
                    title={`${tab.label} view (Key ${tab.keyHint})`}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      active
                        ? "bg-[var(--surface)] dark:bg-[#3a3a37] dark:ring-1 dark:ring-white/[0.08] text-[var(--ink)] shadow-xs"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Right Utility Controls */}
        <div className="flex items-center justify-end justify-self-end gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenLibrary}
            className="inline-flex h-8.5 sm:h-8 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 sm:px-3 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] cursor-pointer"
            title="Saved Articles Library"
            aria-label="Saved Articles Library"
          >
            <Library className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            <span className="hidden lg:inline">Library</span>
            {libraryCount > 0 && (
              <span className="rounded-full bg-[var(--surface-muted)] px-1.5 py-0.2 text-[10px] font-mono text-[var(--ink-muted)]">
                {libraryCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex h-8.5 sm:h-8 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 sm:px-3 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] cursor-pointer"
            title="Voice & Narration Settings"
            aria-label="Voice & Narration Settings"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="hidden xl:inline">{currentVoice}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="flex h-8.5 w-8.5 sm:h-8 sm:w-8 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
            title={
              darkMode
                ? "Switch to light editorial paper"
                : "Switch to dark studio mode"
            }
            aria-label="Toggle theme"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {(process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) && <><Show when="signed-in">
            <div className="ml-0.5 flex items-center">
              <UserButton
                appearance={{
                  elements: {
                    avatarBox: "h-8 w-8",
                  },
                }}
              />
            </div>
          </Show>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button
                type="button"
                className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                Sign in
              </button>
            </SignInButton>
          </Show></>}
        </div>
      </div>

      {/* MOBILE Expandable "Import New Link or Text" Tray */}
      {hasArticle && mobileAddOpen && (
        <div className="sm:hidden border-t border-[var(--border)] bg-[var(--surface)] px-3 py-3 shadow-md space-y-2.5">
          <p className="text-[11px] text-[var(--ink-muted)]">
            Paste a link or tap Paste text to listen to any text:
          </p>
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              ref={mobileInputRef}
              type="text"
              enterKeyHint="go"
              value={urlInput}
              onChange={(e) => onUrlInputChange(e.target.value)}
              placeholder="https://… or paste text"
              className="flex-1 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none"
              disabled={isExtracting}
            />
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              disabled={isExtracting}
              className="flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] cursor-pointer"
              title="Paste from clipboard"
              aria-label="Paste from clipboard"
            >
              <ClipboardPaste className="h-4 w-4" />
            </button>
            <button
              type="submit"
              disabled={isExtracting || !urlInput.trim()}
              className="inline-flex h-9.5 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-ink)] disabled:opacity-45 cursor-pointer"
            >
              {isExtracting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Read</span>
                </>
              )}
            </button>
          </form>
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => {
              setMobileAddOpen(false);
              onOpenPasteText();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>Paste text instead</span>
          </button>
        </div>
      )}
    </header>
  );
});
