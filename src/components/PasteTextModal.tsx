"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardPaste,
  FileText,
  Headphones,
  Loader2,
  X,
} from "lucide-react";

interface PasteTextModalProps {
  open: boolean;
  initialText?: string;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (text: string, title?: string) => Promise<void> | void;
}

export function PasteTextModal({
  open,
  initialText = "",
  isSubmitting,
  onClose,
  onSubmit,
}: PasteTextModalProps) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState(initialText);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setText(initialText);
    setTitle("");
    setPasteNotice(null);
    const timer = setTimeout(() => {
      textareaRef.current?.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [open, initialText]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isSubmitting, onClose]);

  const stats = useMemo(() => {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    const minutes = Math.max(1, Math.round(wordCount / 165));
    return { wordCount, minutes };
  }, [text]);

  if (!open) return null;

  const handleClipboardPaste = async () => {
    setPasteNotice(null);
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        setPasteNotice("Clipboard is empty.");
        return;
      }
      setText(clip);
    } catch {
      setPasteNotice("Tap inside the box and paste directly.");
      textareaRef.current?.focus();
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || isSubmitting) return;
    await onSubmit(text.trim(), title.trim() || undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/75 sm:p-4 backdrop-blur-xs"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Paste text to read"
    >
      <form
        onSubmit={handleFormSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--ink)]">
                Paste text to listen
              </h2>
              <p className="truncate text-xs text-[var(--ink-subtle)]">
                Generates chapters, voice narration &amp; word-by-word highlights
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer disabled:opacity-40"
            aria-label="Close paste text dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="reader-scroll flex-1 overflow-y-auto p-5 sm:p-6 space-y-3.5">
          <div>
            <label
              htmlFor="paste-text-title"
              className="sr-only"
            >
              Title (optional)
            </label>
            <input
              id="paste-text-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
              maxLength={140}
              placeholder="Title (optional — auto-detected from first line)"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
            />
          </div>

          <div>
            <label
              htmlFor="paste-text-body"
              className="sr-only"
            >
              Article or note text
            </label>
            <textarea
              id="paste-text-body"
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={isSubmitting}
              maxLength={180000}
              rows={10}
              placeholder="Paste any article, essay, email, transcript, or notes…"
              className="reader-scroll w-full min-h-[220px] max-h-[48dvh] resize-y rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4 font-serif text-[16px] leading-relaxed text-[var(--ink)] placeholder:font-sans placeholder:text-sm placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <div className="tabular-nums">
              {stats ? (
                <span>
                  {stats.wordCount.toLocaleString()} words · ~{stats.minutes}{" "}
                  min listen
                </span>
              ) : (
                <span>Supports paragraphs, headings, bullets &amp; quotes</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {pasteNotice && (
                <span className="text-[var(--accent)]">{pasteNotice}</span>
              )}
              {text && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setText("")}
                  className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)] cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleClipboardPaste}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-3 py-1 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste clipboard</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border)] bg-[var(--bg)]/75 px-5 py-3.5 sm:px-6">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-full border border-[var(--border-strong)] px-4 py-2 text-xs font-medium text-[var(--ink-muted)] transition hover:text-[var(--ink)] cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!text.trim() || isSubmitting}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Preparing reader…</span>
              </>
            ) : (
              <>
                <Headphones className="h-3.5 w-3.5" />
                <span>Open in reader</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
