"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Loader2,
  Play,
  Search,
  Sparkles,
  Square,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import {
  GEMINI_TTS_MODELS,
  NARRATION_STYLES,
  VOICE_OPTIONS,
  VOICE_VIBES,
  type GeminiTtsModelId,
  type NarrationStyleId,
  type VoiceGender,
  type VoiceVibe,
} from "@/lib/voices";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  voice: string;
  model: GeminiTtsModelId;
  style: NarrationStyleId;
  onApplyAudioSettings: (next: {
    voice: string;
    model: GeminiTtsModelId;
    style: NarrationStyleId;
  }) => void;
  enableWordAlignment: boolean;
  onToggleWordAlignment: () => void;
  autoScroll: boolean;
  onToggleAutoScroll: () => void;
  onPreviewStart?: () => void;
}

export function SettingsModal({
  open,
  onClose,
  voice,
  model,
  style,
  onApplyAudioSettings,
  enableWordAlignment,
  onToggleWordAlignment,
  autoScroll,
  onToggleAutoScroll,
  onPreviewStart,
}: SettingsModalProps) {
  // Draft state lets users freely audition voices/models/styles without
  // wiping or resetting the active article until they confirm/close!
  const [draftVoice, setDraftVoice] = useState(voice);
  const [draftModel, setDraftModel] = useState<GeminiTtsModelId>(model);
  const [draftStyle, setDraftStyle] = useState<NarrationStyleId>(style);

  const [genderFilter, setGenderFilter] = useState<"all" | VoiceGender>("all");
  const [vibeFilter, setVibeFilter] = useState<"all" | "top" | VoiceVibe>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [localCachedVoices, setLocalCachedVoices] = useState<Set<string>>(
    new Set()
  );
  const [allCachedUrlMap, setAllCachedUrlMap] = useState<Record<string, string>>(
    {}
  );
  const hasCloudCatalogRef = useRef(false);

  const [loadingPreviewKey, setLoadingPreviewKey] = useState<string | null>(
    null
  );
  const [playingPreviewKey, setPlayingPreviewKey] = useState<string | null>(
    null
  );
  const [previewError, setPreviewError] = useState<string | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlCacheRef = useRef<Map<string, string>>(new Map());
  const activeRequestIdRef = useRef(0);

  // Sync draft state when opening modal
  useEffect(() => {
    if (open) {
      setDraftVoice(voice);
      setDraftModel(model);
      setDraftStyle(style);
      setPreviewError(null);
    }
  }, [open, voice, model, style]);

  // Fetch pre-computed CDN voice catalog once when opened (or per model/style only in local disk mode)
  useEffect(() => {
    if (!open) return;
    if (hasCloudCatalogRef.current) return;

    let cancelled = false;
    const params = new URLSearchParams({
      status: "1",
      model: draftModel,
      style: draftStyle,
    });
    fetch(`/api/voices/preview?${params}`)
      .then((r) =>
        r.ok
          ? r.json()
          : { cachedVoices: [], cachedUrls: {}, allCachedUrls: {} }
      )
      .then(
        (data: {
          cachedVoices?: string[];
          cachedUrls?: Record<string, string>;
          allCachedUrls?: Record<string, string>;
        }) => {
          if (cancelled) return;
          if (
            data.allCachedUrls &&
            typeof data.allCachedUrls === "object" &&
            Object.keys(data.allCachedUrls).length > 0
          ) {
            hasCloudCatalogRef.current = true;
            setAllCachedUrlMap(data.allCachedUrls);
          } else if (Array.isArray(data.cachedVoices)) {
            setLocalCachedVoices(new Set(data.cachedVoices));
          }
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, draftModel, draftStyle]);

  // Derive active model/style CDN URLs in memory with zero extra network calls
  const { cachedUrlMap, cachedVoices } = useMemo(() => {
    const urls: Record<string, string> = {};
    const voices = new Set<string>(localCachedVoices);
    for (const v of VOICE_OPTIONS) {
      const direct =
        allCachedUrlMap[`${v.id}|${draftModel}|${draftStyle}`] ||
        allCachedUrlMap[`${v.id}|*|${draftStyle}`];
      if (direct) {
        urls[v.id] = direct;
        voices.add(v.id);
      }
    }
    return { cachedUrlMap: urls, cachedVoices: voices };
  }, [allCachedUrlMap, localCachedVoices, draftModel, draftStyle]);

  // Warm TCP/TLS connection to the Blob CDN origin as soon as URLs arrive
  useEffect(() => {
    const firstUrl = Object.values(cachedUrlMap)[0];
    if (!firstUrl) return;
    try {
      const origin = new URL(firstUrl).origin;
      const selector = `link[rel="preconnect"][href="${origin}"]`;
      if (!document.head.querySelector(selector)) {
        const link = document.createElement("link");
        link.rel = "preconnect";
        link.href = origin;
        link.crossOrigin = "anonymous";
        document.head.appendChild(link);
      }
    } catch {
      // ignore invalid URL
    }
  }, [cachedUrlMap]);

  const stopPreview = useCallback(() => {
    activeRequestIdRef.current += 1;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setLoadingPreviewKey(null);
    setPlayingPreviewKey(null);
  }, []);

  const handleCommitAndClose = useCallback(() => {
    stopPreview();
    if (draftVoice !== voice || draftModel !== model || draftStyle !== style) {
      onApplyAudioSettings({
        voice: draftVoice,
        model: draftModel,
        style: draftStyle,
      });
    }
    onClose();
  }, [
    stopPreview,
    draftVoice,
    draftModel,
    draftStyle,
    voice,
    model,
    style,
    onApplyAudioSettings,
    onClose,
  ]);

  useEffect(() => {
    if (!open) {
      stopPreview();
      setPreviewError(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCommitAndClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, stopPreview, handleCommitAndClose]);

  useEffect(() => {
    return () => {
      stopPreview();
      for (const url of blobUrlCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      blobUrlCacheRef.current.clear();
    };
  }, [stopPreview]);

  const playPreview = useCallback(
    async (
      targetVoice: string,
      targetModel: GeminiTtsModelId,
      targetStyle: NarrationStyleId,
      uiKey: string
    ) => {
      if (playingPreviewKey === uiKey || loadingPreviewKey === uiKey) {
        stopPreview();
        return;
      }

      stopPreview();
      onPreviewStart?.();
      setPreviewError(null);
      const reqId = ++activeRequestIdRef.current;
      const cacheKey = `${targetVoice}|${targetModel}|${targetStyle}`;

      try {
        // Fast path: if we already have the direct Mumbai Blob CDN URL from DB,
        // play straight from CDN with ZERO API/auth/DB round-trip (~40ms instant)!
        const directCdnUrl =
          allCachedUrlMap[`${targetVoice}|${targetModel}|${targetStyle}`] ||
          allCachedUrlMap[`${targetVoice}|*|${targetStyle}`] ||
          (targetStyle === draftStyle ? cachedUrlMap[targetVoice] : undefined);

        let playableUrl =
          directCdnUrl || blobUrlCacheRef.current.get(cacheKey);

        if (!playableUrl) {
          setLoadingPreviewKey(uiKey);
          const params = new URLSearchParams({
            voice: targetVoice,
            model: targetModel,
            style: targetStyle,
          });
          const res = await fetch(`/api/voices/preview?${params}`);
          if (activeRequestIdRef.current !== reqId) return;

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              errData.error || "Could not load voice sample right now."
            );
          }

          const blob = await res.blob();
          if (activeRequestIdRef.current !== reqId) return;
          playableUrl = URL.createObjectURL(blob);
          blobUrlCacheRef.current.set(cacheKey, playableUrl);
          setLocalCachedVoices((prev) => new Set(prev).add(targetVoice));
        }

        if (!previewAudioRef.current) {
          previewAudioRef.current = new Audio();
        }
        const audio = previewAudioRef.current;
        audio.onended = () => {
          setPlayingPreviewKey((cur) => (cur === uiKey ? null : cur));
        };
        audio.onerror = () => {
          setPlayingPreviewKey(null);
          setLoadingPreviewKey(null);
        };
        audio.src = playableUrl;
        setLoadingPreviewKey(null);
        setPlayingPreviewKey(uiKey);
        await audio.play();
      } catch (err) {
        if (activeRequestIdRef.current !== reqId) return;
        setLoadingPreviewKey(null);
        setPlayingPreviewKey(null);
        setPreviewError(
          err instanceof Error ? err.message : "Preview playback failed"
        );
      }
    },
    [
      playingPreviewKey,
      loadingPreviewKey,
      stopPreview,
      onPreviewStart,
      cachedUrlMap,
      allCachedUrlMap,
      draftStyle,
    ]
  );

  const maleCount = useMemo(
    () => VOICE_OPTIONS.filter((v) => v.gender === "male").length,
    []
  );
  const femaleCount = useMemo(
    () => VOICE_OPTIONS.filter((v) => v.gender === "female").length,
    []
  );

  const filteredVoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return VOICE_OPTIONS.filter((v) => {
      if (genderFilter !== "all" && v.gender !== genderFilter) return false;
      if (vibeFilter === "top" && !v.recommended) return false;
      if (vibeFilter !== "all" && vibeFilter !== "top" && v.vibe !== vibeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.trait.toLowerCase().includes(q) ||
        v.gender.includes(q) ||
        v.description.toLowerCase().includes(q)
      );
    });
  }, [genderFilter, vibeFilter, searchQuery]);

  if (!open) return null;

  const hasChanges =
    draftVoice !== voice || draftModel !== model || draftStyle !== style;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/75 sm:p-4 backdrop-blur-xs"
      onClick={handleCommitAndClose}
      role="dialog"
      aria-modal="true"
      aria-label="Voice and Reading Studio"
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Volume2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--ink)]">
                Voice & Reading Studio
              </h2>
              <p className="truncate text-xs text-[var(--ink-subtle)]">
                Tap any voice to hear it live · {cachedVoices.size}/
                {VOICE_OPTIONS.length} instant samples ready
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCommitAndClose}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
            aria-label="Close studio settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Inline Preview Error */}
        {previewError && (
          <div className="flex items-center justify-between gap-2 border-b border-red-500/20 bg-red-500/10 px-5 py-2 text-xs text-red-700 dark:text-red-300">
            <span>{previewError}</span>
            <button
              type="button"
              onClick={() => setPreviewError(null)}
              className="underline font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="reader-scroll flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Narrator Voices — Segregated by Gender & Vibe right at top! */}
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-mono uppercase tracking-wider text-[var(--ink-subtle)]">
                Narrator Voice ({filteredVoices.length} of {VOICE_OPTIONS.length})
              </label>

              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-subtle)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search voice or vibe…"
                  className="w-full rounded-full border border-[var(--border)] bg-[var(--bg)] pl-8 pr-3 py-1 text-xs text-[var(--ink)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </div>

            <p className="mb-3 text-xs text-[var(--ink-muted)]">These voices apply to Gemini mode. New previews use speech quota. Saved previews replay for free.</p>
            {/* Gender Segmented Pills */}
            <div className="mb-2 flex items-center gap-1.5">
              {(
                [
                  { id: "all", label: `All (${VOICE_OPTIONS.length})` },
                  { id: "female", label: `Female (${femaleCount})` },
                  { id: "male", label: `Male (${maleCount})` },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGenderFilter(g.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    genderFilter === g.id
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {/* Vibe Filter Carousel */}
            <div className="no-scrollbar mb-3 flex items-center gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x sm:touch-auto will-change-scroll [transform:translateZ(0)] [-webkit-overflow-scrolling:touch] pb-0.5">
              {VOICE_VIBES.map((vb) => (
                <button
                  key={vb.id}
                  type="button"
                  onClick={() => setVibeFilter(vb.id)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium touch-pan-x sm:touch-auto transition-colors cursor-pointer ${
                    vibeFilter === vb.id
                      ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)] text-[var(--ink)]"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  {vb.label}
                </button>
              ))}
            </div>

            {/* Voice Grid */}
            <div className="grid gap-2 sm:grid-cols-2">
              {filteredVoices.map((v) => {
                const selected = draftVoice === v.id;
                const uiKey = `voice:${v.id}`;
                const isLoading = loadingPreviewKey === uiKey;
                const isPlayingSample = playingPreviewKey === uiKey;
                const isInstant = cachedVoices.has(v.id);

                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setDraftVoice(v.id);
                      playPreview(v.id, draftModel, draftStyle, uiKey);
                    }}
                    aria-pressed={selected}
                    className={`group flex w-full items-center justify-between gap-2.5 rounded-2xl border p-3 text-left transition cursor-pointer ${
                      isPlayingSample
                        ? "border-[var(--accent)] dark:border-[var(--accent)]/60 bg-[var(--accent-soft)]/50 ring-1 ring-[var(--accent)]/40"
                        : selected
                        ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)]/25"
                        : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    {/* Play / Audition Circle */}
                    <span
                      aria-hidden="true"
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
                        isPlayingSample
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)] shadow-xs"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] group-hover:border-[var(--accent)] group-hover:text-[var(--accent)]"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                      ) : isPlayingSample ? (
                        <Square className="h-3 w-3 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      )}
                    </span>

                    {/* Voice Metadata */}
                    <span className="min-w-0 flex-1 block">
                      <span className="flex flex-wrap items-center gap-1">
                        <span className="text-sm font-semibold text-[var(--ink)]">
                          {v.name}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.2 text-[10px] font-medium ${
                            v.gender === "female"
                              ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                              : "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                          }`}
                        >
                          {v.gender === "female" ? "Female" : "Male"}
                        </span>
                        <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.2 text-[10px] text-[var(--ink-muted)]">
                          {v.trait}
                        </span>
                        {isInstant && (
                          <span
                            className="inline-flex items-center gap-0.5 rounded bg-emerald-500/10 px-1 py-0.2 text-[9px] font-medium text-emerald-700 dark:text-emerald-400"
                            title="Pre-computed on cloud CDN — plays instantly"
                          >
                            <Zap className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ink-muted)]">
                        {isLoading
                          ? "Generating sample (~3s)…"
                          : isPlayingSample
                          ? "Playing voice sample…"
                          : v.description}
                      </span>
                    </span>

                    {/* Active Selection Check or Equalizer */}
                    <span className="shrink-0">
                      {isPlayingSample ? (
                        <span className="flex h-4 items-end gap-0.5" aria-hidden="true">
                          {[0, 140, 280].map((delay, i) => (
                            <span
                              key={i}
                              style={{
                                animationDelay: `${delay}ms`,
                                height: `${10 + (i % 2) * 5}px`,
                              }}
                              className="w-0.5 rounded-full bg-[var(--accent)] eq-bar"
                            />
                          ))}
                        </span>
                      ) : selected ? (
                        <Check className="h-4 w-4 text-[var(--accent)]" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio Synthesis Model */}
          <div className="border-t border-[var(--border)] pt-4">
            <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-subtle)] mb-2.5">
              Audio Synthesis Model
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              {GEMINI_TTS_MODELS.map((m) => {
                const selected = draftModel === m.id;
                const uiKey = `model:${m.id}`;
                const isLoading = loadingPreviewKey === uiKey;
                const isPlayingSample = playingPreviewKey === uiKey;

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setDraftModel(m.id);
                      playPreview(draftVoice, m.id, draftStyle, uiKey);
                    }}
                    aria-pressed={selected}
                    className={`w-full rounded-2xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)]/30 ring-1 ring-[var(--accent)]/30"
                        : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 block">
                        <span className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[var(--ink)]">
                            {m.label}
                          </span>
                          {selected && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                          )}
                        </span>
                        <span className="mt-1 block text-[11px] leading-relaxed text-[var(--ink-muted)]">
                          {m.description}
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                          isPlayingSample
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                        ) : isPlayingSample ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                        )}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Delivery Style */}
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-[var(--ink-subtle)] mb-2">
              Delivery Style
            </label>
            <div className="grid gap-2 sm:grid-cols-3">
              {NARRATION_STYLES.map((s) => {
                const selected = draftStyle === s.id;
                const uiKey = `style:${s.id}`;
                const isLoading = loadingPreviewKey === uiKey;
                const isPlayingSample = playingPreviewKey === uiKey;

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setDraftStyle(s.id);
                      playPreview(draftVoice, draftModel, s.id, uiKey);
                    }}
                    aria-pressed={selected}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                      selected
                        ? "border-[var(--accent)] dark:border-[var(--accent)]/55 bg-[var(--accent-soft)]/30 font-medium text-[var(--ink)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <span className="text-xs font-semibold text-[var(--ink)] truncate">
                      {s.label}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
                        isPlayingSample
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                      ) : isPlayingSample ? (
                        <Square className="h-2.5 w-2.5 fill-current" />
                      ) : (
                        <Play className="h-3 w-3 fill-current ml-0.5" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sync & Auto-Scroll Toggles */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--ink)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Precise word sync</span>
                </div>
                <p className="text-xs text-[var(--ink-subtle)]">
                  Uses an extra Gemini transcription for new audio. Switch off for estimated word timing.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enableWordAlignment}
                onClick={onToggleWordAlignment}
                className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
                  enableWordAlignment
                    ? "bg-[var(--accent)]"
                    : "bg-[var(--border-strong)]"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full shadow transition-transform ${
                    enableWordAlignment
                      ? "translate-x-5 bg-[var(--accent-ink)]"
                      : "translate-x-0 bg-white dark:bg-[#dcdad0]"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-[var(--ink)]">
                  Auto-scroll text while listening
                </div>
                <p className="text-xs text-[var(--ink-subtle)]">
                  Smoothly keeps the spoken line parked in the upper third.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoScroll}
                onClick={onToggleAutoScroll}
                className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
                  autoScroll ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full shadow transition-transform ${
                    autoScroll
                      ? "translate-x-5 bg-[var(--accent-ink)]"
                      : "translate-x-0 bg-white dark:bg-[#dcdad0]"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Footer Bar so you only apply voice changes when ready */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg)]/80 px-5 py-3">
          <div className="min-w-0 text-xs text-[var(--ink-muted)] truncate">
            Selected:{" "}
            <span className="font-semibold text-[var(--ink)]">{draftVoice}</span>{" "}
            · {draftModel === "gemini-3.8-flash-tts" ? "3.8 Flash" : "Flash-Lite"}
          </div>
          <button
            type="button"
            onClick={handleCommitAndClose}
            className="shrink-0 rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            {hasChanges ? `Use ${draftVoice}` : "Done"}
          </button>
        </div>
      </div>
    </div>
  );
}
