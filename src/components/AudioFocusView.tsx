"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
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
import { LiveCaptionTeleprompter } from "./LiveCaptionTeleprompter";

interface AudioFocusViewProps {
  article: ExtractedArticle;
  activeSectionIndex: number;
  activeBlock: ArticleBlock | null;
  activeWordIndexInBlock: number | null;
  upcomingWordIndexInBlock?: number | null;
  isPlaying: boolean;
  sectionAudioMap: Record<number, SectionAudioData>;
  generatingSections: Record<number, boolean>;
  currentVoice: string;
  currentModel: string;
  onSelectSection: (sectionIndex: number) => void;
  onWordClick?: (block: ArticleBlock, wordIndex: number) => void;
}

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
  activeWordIndexInBlock,
  upcomingWordIndexInBlock = null,
  isPlaying,
  sectionAudioMap,
  generatingSections,
  currentVoice,
  currentModel,
  onSelectSection,
  onWordClick,
}: AudioFocusViewProps) {
  const [showCaptions, setShowCaptions] = useState(true);
  const activeSection = article.sections[activeSectionIndex];

  return (
    <div className="reader-scroll h-full overflow-y-auto px-3.5 py-5 sm:px-8 sm:py-8 pb-10">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Main Studio Card */}
        <div className="overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-7 sm:p-9 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 font-mono text-[11px] font-semibold text-[var(--accent)]">
              <Headphones className="h-3.5 w-3.5" />
              <span>AUDIO FOCUS</span>
            </span>

            {/* Animated Studio Equalizer */}
            <div className="flex h-6 items-end gap-1" aria-hidden="true">
              {[0, 150, 300, 100, 240].map((delay, i) => (
                <span
                  key={i}
                  style={{
                    animationDelay: `${delay}ms`,
                    height: isPlaying ? `${12 + (i % 3) * 6}px` : "5px",
                  }}
                  className={`w-1 rounded-full transition-all ${
                    isPlaying
                      ? "bg-[var(--accent)] eq-bar"
                      : "bg-[var(--border-strong)]"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="mt-5">
            <div className="text-xs font-mono text-[var(--ink-subtle)]">
              {article.domain} · {article.estimatedMinutes} min listen ·{" "}
              {currentVoice==="Device"?"Device voice":currentVoice+" ("+currentModel+")"}
            </div>
            <h1 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold leading-tight text-[var(--ink)]">
              {article.title}
            </h1>
            {article.byline && (
              <p className="mt-2 text-sm italic text-[var(--ink-muted)]">
                {article.byline}
              </p>
            )}
          </div>

          {activeSection && (
            <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-subtle)]">
                  Now Playing · Chapter {activeSection.index + 1} of{" "}
                  {article.sections.length}
                </span>
                <button
                  type="button"
                  onClick={() => setShowCaptions((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                >
                  {showCaptions ? (
                    <>
                      <EyeOff className="h-3 w-3" />
                      <span>Hide live line</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3 w-3" />
                      <span>Show live line</span>
                    </>
                  )}
                </button>
              </div>
              <div className="mt-1 text-sm font-semibold text-[var(--ink)]">
                {activeSection.title}
              </div>

              {showCaptions && activeBlock && (
                <div className="mt-3 border-t border-[var(--border)] pt-3">
                  <LiveCaptionTeleprompter
                    block={activeBlock}
                    activeWordIndex={activeWordIndexInBlock}
                    upcomingWordIndex={upcomingWordIndexInBlock}
                    isPlaying={isPlaying}
                    heightClass="h-[6.6rem] sm:h-[7.2rem]"
                    textClassName="font-serif text-[16px] leading-[1.65]"
                    onWordClick={onWordClick}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Chapters Playlist */}
        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-xs font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
              Chapters ({article.sections.length})
            </h2>
            <span className="text-xs text-[var(--ink-subtle)]">
              {currentVoice === "Device" ? "Device voice" : "Plays chapters automatically"}
            </span>
          </div>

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
                  onClick={() => onSelectSection(sec.index)}
                  className={`flex w-full items-center gap-3.5 rounded-2xl border px-4 py-3 text-left transition cursor-pointer ${
                    isActive
                      ? "border-[var(--accent)] dark:border-[var(--accent)]/50 bg-[var(--accent-soft)]/45"
                      : "border-transparent hover:border-[var(--border)] hover:bg-[var(--bg)]"
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold ${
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
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--ink-subtle)]">
                      <span>{sec.blockIds.length} blocks</span>
                      <span>·</span>
                      <span>
                        {audio
                          ? formatDuration(audio.duration)
                          : `~${estMin} min`}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 text-xs">
                    {isGen ? (
                      <span className="font-mono text-[11px] text-[var(--accent)]">
                        Synthesizing…
                      </span>
                    ) : audio ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Ready</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--ink-subtle)]">
                        Click to play
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
