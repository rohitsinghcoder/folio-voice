"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SignOutButton, UserButton, useAuth, useUser } from "@clerk/nextjs";
import { AlertCircle, Loader2, ShieldAlert } from "lucide-react";
import type {
  ArticleBlock,
  ArticleSummary,
  ArticleVisual,
  ExtractedArticle,
  ReaderViewMode,
  SectionAudioData,
  UserPreferencesData,
  UserReadingProgress,
  WordTiming,
} from "@/types/article";
import {
  DEFAULT_TTS_MODEL,
  DEFAULT_VOICE,
  type GeminiTtsModelId,
  type NarrationStyleId,
} from "@/lib/voices";
import { AudioFocusView } from "./AudioFocusView";
import { HomeLanding } from "./HomeLanding";
import { LibraryDrawer } from "./LibraryDrawer";
import { LightboxModal } from "./LightboxModal";
import { MobileVisualTray } from "./MobileVisualTray";
import { PLAYBACK_RATES, PlayerDock } from "./PlayerDock";
import { SettingsModal } from "./SettingsModal";
import { TextPane } from "./TextPane";
import { TopBar } from "./TopBar";
import { VisualStage } from "./VisualStage";

interface ActiveTimingState {
  blockId: string | null;
  wordIndexInBlock: number | null;
  nextBlockId: string | null;
  nextWordIndexInBlock: number | null;
  inPauseBeforeNext: boolean;
}

const EMPTY_TIMING: ActiveTimingState = {
  blockId: null,
  wordIndexInBlock: null,
  nextBlockId: null,
  nextWordIndexInBlock: null,
  inPauseBeforeNext: false,
};

function findActiveTiming(
  audioData: SectionAudioData | null,
  timeSec: number
): ActiveTimingState {
  if (!audioData || audioData.wordTimings.length === 0) {
    return EMPTY_TIMING;
  }

  const words = audioData.wordTimings;
  const t = timeSec + 0.08;
  let lo = 0;
  let hi = words.length - 1;
  let foundIdx = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= t) {
      foundIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (foundIdx === -1) {
    return {
      blockId: words[0].blockId,
      wordIndexInBlock: null,
      nextBlockId: words[0].blockId,
      nextWordIndexInBlock: words[0].wordIndexInBlock,
      inPauseBeforeNext: true,
    };
  }

  const chosen: WordTiming = words[foundIdx];
  const next: WordTiming | undefined = words[foundIdx + 1];

  const inPauseBeforeNext = Boolean(
    next && timeSec > chosen.end + 0.12 && next.start - chosen.end >= 0.2
  );

  return {
    blockId: chosen.blockId,
    wordIndexInBlock: chosen.wordIndexInBlock,
    nextBlockId: next ? next.blockId : null,
    nextWordIndexInBlock: next ? next.wordIndexInBlock : null,
    inPauseBeforeNext,
  };
}

function timingEquals(a: ActiveTimingState, b: ActiveTimingState): boolean {
  return (
    a.blockId === b.blockId &&
    a.wordIndexInBlock === b.wordIndexInBlock &&
    a.nextBlockId === b.nextBlockId &&
    a.nextWordIndexInBlock === b.nextWordIndexInBlock &&
    a.inPauseBeforeNext === b.inPauseBeforeNext
  );
}

interface SavedProgress {
  sectionIndex: number;
  timeSec: number;
}

function loadSavedProgress(articleId: string): SavedProgress | null {
  try {
    const raw = window.localStorage.getItem(`folio-progress:${articleId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedProgress;
    if (
      typeof parsed.sectionIndex === "number" &&
      typeof parsed.timeSec === "number"
    ) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveProgress(articleId: string, sectionIndex: number, timeSec: number) {
  try {
    window.localStorage.setItem(
      `folio-progress:${articleId}`,
      JSON.stringify({ sectionIndex, timeSec })
    );
  } catch {
    // ignore storage errors
  }
}

export function ReaderWorkspace() {
  const { isLoaded: isAuthLoaded, isSignedIn } = useAuth();
  const { user: clerkUser } = useUser();
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(
    null
  );

  // Library & Active Article
  const [library, setLibrary] = useState<ArticleSummary[]>([]);
  const [article, setArticle] = useState<ExtractedArticle | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // View & UI State
  const [viewMode, setViewMode] = useState<ReaderViewMode>("split");
  const [darkMode, setDarkMode] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [manualVisualId, setManualVisualId] = useState<string | null>(null);

  // Voice & Reading Preferences (persisted across reloads!)
  const [voice, setVoice] = useState<string>(DEFAULT_VOICE);
  const [model, setModel] = useState<GeminiTtsModelId>(DEFAULT_TTS_MODEL);
  const [style, setStyle] = useState<NarrationStyleId>("editorial");
  const [enableWordAlignment, setEnableWordAlignment] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1.0);

  // Audio & Sync State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const [sectionAudioMap, setSectionAudioMap] = useState<
    Record<number, SectionAudioData>
  >({});
  const [generatingSections, setGeneratingSections] = useState<
    Record<number, boolean>
  >({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [activeTiming, setActiveTiming] =
    useState<ActiveTimingState>(EMPTY_TIMING);

  const pendingSeekRef = useRef<{
    sectionIndex: number;
    timeSec: number;
    autoPlay: boolean;
    audioData: SectionAudioData;
  } | null>(null);
  const seekGuardUntilRef = useRef<number>(0);

  const loadedAudioSrcRef = useRef<string | null>(null);
  const lastDisplayTimeRef = useRef<number>(0);
  const lastTimingRef = useRef<ActiveTimingState>(EMPTY_TIMING);
  const lastSavedSecRef = useRef<number>(-1);

  // Load saved theme & voice preferences on mount
  useEffect(() => {
    try {
      if (window.localStorage.getItem("folio-theme") === "dark") {
        setDarkMode(true);
        document.documentElement.classList.add("dark");
      }
      const savedVoice = window.localStorage.getItem("folio-voice");
      const savedModel = window.localStorage.getItem(
        "folio-model"
      ) as GeminiTtsModelId | null;
      const savedStyle = window.localStorage.getItem(
        "folio-style"
      ) as NarrationStyleId | null;
      if (savedVoice) setVoice(savedVoice);
      if (
        savedModel === "gemini-3.8-flash-tts" ||
        savedModel === "gemini-3.8-flash-lite-tts"
      ) {
        setModel(savedModel);
      }
      if (
        savedStyle === "editorial" ||
        savedStyle === "conversational" ||
        savedStyle === "documentary"
      ) {
        setStyle(savedStyle);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        window.localStorage.setItem("folio-theme", next ? "dark" : "light");
      } catch {}
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme: next ? "dark" : "light" }),
      }).catch(() => {});
      return next;
    });
  }, []);

  const syncProgressToCloud = useCallback(
    (
      articleObj: ExtractedArticle,
      sectionIndex: number,
      timeSec: number,
      blockId: string | null,
      useBeacon = false
    ) => {
      saveProgress(articleObj.id, sectionIndex, timeSec);
      const totalSections = Math.max(1, articleObj.sections.length);
      const progressPct = Math.min(
        100,
        Math.round(((sectionIndex + 0.5) / totalSections) * 100)
      );
      const payload = JSON.stringify({
        activeSectionIndex: sectionIndex,
        playbackTimeSec: timeSec,
        activeBlockId: blockId,
        progressPct,
      });
      const url = `/api/articles/${encodeURIComponent(articleObj.id)}/progress`;
      if (useBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(
          url,
          new Blob([payload], { type: "application/json" })
        );
        return;
      }
      fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      }).catch(() => {});
    },
    []
  );

  const refreshLibrary = useCallback(async (): Promise<ArticleSummary[]> => {
    try {
      const res = await fetch("/api/articles");
      if (res.status === 403) {
        const d = await res.json().catch(() => ({}));
        setAccessDeniedMessage(
          d.error || "Your account is not on the invite allowlist."
        );
        return [];
      }
      if (!res.ok) return [];
      setAccessDeniedMessage(null);
      const data = (await res.json()) as { articles: ArticleSummary[] };
      setLibrary(data.articles || []);
      return data.articles || [];
    } catch {
      return [];
    }
  }, []);

  const loadArticleById = useCallback(async (id: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(id)}`);
      if (res.status === 403) {
        const d = await res.json().catch(() => ({}));
        setAccessDeniedMessage(
          d.error || "Your account is not on the invite allowlist."
        );
        return;
      }
      if (!res.ok) throw new Error("Failed to load article from library");
      const data = (await res.json()) as {
        article: ExtractedArticle;
        progress?: UserReadingProgress | null;
      };
      if (audioRef.current) {
        audioRef.current.pause();
      }
      loadedAudioSrcRef.current = null;
      setIsPlaying(false);

      // Prefer synced cloud reading progress (Desktop <-> OnePlus 15), fallback to localStorage
      const cloudProg = data.progress;
      const localProg = loadSavedProgress(data.article.id);
      const chosenSection =
        cloudProg &&
        cloudProg.activeSectionIndex >= 0 &&
        cloudProg.activeSectionIndex < data.article.sections.length
          ? cloudProg.activeSectionIndex
          : localProg &&
            localProg.sectionIndex >= 0 &&
            localProg.sectionIndex < data.article.sections.length
          ? localProg.sectionIndex
          : 0;
      const chosenTime =
        cloudProg && cloudProg.playbackTimeSec > 0
          ? cloudProg.playbackTimeSec
          : localProg && localProg.timeSec > 0
          ? localProg.timeSec
          : 0;

      setActiveSectionIndex(chosenSection);
      setDisplayTime(chosenTime);
      lastDisplayTimeRef.current = chosenTime;
      setDuration(0);
      setActiveTiming(EMPTY_TIMING);
      lastTimingRef.current = EMPTY_TIMING;
      setManualVisualId(null);
      setSectionAudioMap({});
      setGeneratingSections({});
      setStatusMessage(null);
      setArticle(data.article);
      setUrlInput("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load article");
    }
  }, []);

  // Load saved library & synced preferences once authenticated
  useEffect(() => {
    if (!isAuthLoaded || !isSignedIn) return;
    setAccessDeniedMessage(null);

    // Hydrate cloud preferences (voice/model/style/speed/theme)
    fetch("/api/preferences")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { preferences?: UserPreferencesData | null } | null) => {
        const p = data?.preferences;
        if (!p) return;
        if (p.voice) setVoice(p.voice);
        if (
          p.model === "gemini-3.8-flash-tts" ||
          p.model === "gemini-3.8-flash-lite-tts"
        ) {
          setModel(p.model);
        }
        if (
          p.style === "editorial" ||
          p.style === "conversational" ||
          p.style === "documentary"
        ) {
          setStyle(p.style);
        }
        if (typeof p.playbackRate === "number" && p.playbackRate >= 0.7) {
          setPlaybackRate(p.playbackRate);
        }
        if (typeof p.enableWordAlignment === "boolean") {
          setEnableWordAlignment(p.enableWordAlignment);
        }
        if (typeof p.autoScroll === "boolean") {
          setAutoScroll(p.autoScroll);
        }
      })
      .catch(() => {});

    refreshLibrary().then((items) => {
      if (items.length > 0) {
        loadArticleById(items[0].id);
      }
    });
  }, [isAuthLoaded, isSignedIn, refreshLibrary, loadArticleById]);

  // Fetch already-cached audio metadata when article or voice/model/style changes
  // (Preserves activeSectionIndex so switching voices never kicks you back to Paragraph 1!)
  useEffect(() => {
    if (!article) return;
    let cancelled = false;

    if (audioRef.current) {
      audioRef.current.pause();
    }
    loadedAudioSrcRef.current = null;
    setIsPlaying(false);
    setSectionAudioMap({});

    const params = new URLSearchParams({ voice, model, style });
    fetch(`/api/articles/${encodeURIComponent(article.id)}/audio?${params}`)
      .then((r) => (r.ok ? r.json() : { cached: {} }))
      .then((data: { cached?: Record<number, SectionAudioData> }) => {
        if (!cancelled && data.cached) {
          setSectionAudioMap(data.cached);
          const curCached = data.cached[activeSectionIndex];
          if (curCached) {
            setDuration(curCached.duration);
            const t = Math.min(lastDisplayTimeRef.current, curCached.duration);
            const timing = findActiveTiming(curCached, t);
            lastTimingRef.current = timing;
            setActiveTiming(timing);
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [article, voice, model, style]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync playbackRate onto <audio>
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const currentSectionAudio = sectionAudioMap[activeSectionIndex] || null;

  // Smart low-overhead rAF sync loop: checks timing at 60fps in plain JS,
  // ONLY triggers React state updates when the active word changes or scrubber moves >= 0.15s.
  // Eliminates 60fps full-page mobile re-renders and stuttering!
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const el = audioRef.current;
      if (
        el &&
        !el.seeking &&
        !pendingSeekRef.current &&
        Date.now() >= seekGuardUntilRef.current
      ) {
        const now = el.currentTime;

        // 1) Update word highlight immediately when word or pause-cue changes (~2-4x/sec)
        const nextTiming = findActiveTiming(currentSectionAudio, now);
        if (!timingEquals(lastTimingRef.current, nextTiming)) {
          lastTimingRef.current = nextTiming;
          setActiveTiming(nextTiming);
        }

        // 2) Update scrubber bar at ~6fps instead of 60fps
        if (Math.abs(now - lastDisplayTimeRef.current) >= 0.15) {
          lastDisplayTimeRef.current = now;
          setDisplayTime(now);
        }

        // 3) Persist progress every ~6 seconds to Neon + localStorage for Desktop <-> Phone sync
        const roundedBucket = Math.floor(now / 6);
        if (article && roundedBucket !== lastSavedSecRef.current) {
          lastSavedSecRef.current = roundedBucket;
          syncProgressToCloud(
            article,
            activeSectionIndex,
            now,
            lastTimingRef.current.blockId,
            false
          );
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, currentSectionAudio, article, activeSectionIndex, syncProgressToCloud]);

  // Flush exact position via sendBeacon when user switches apps (e.g. to X / Reddit on phone)
  useEffect(() => {
    if (!article) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        const t = audioRef.current?.currentTime ?? lastDisplayTimeRef.current;
        syncProgressToCloud(
          article,
          activeSectionIndex,
          t,
          lastTimingRef.current.blockId,
          true
        );
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [article, activeSectionIndex, syncProgressToCloud]);

  const syncTimeImmediately = useCallback(
    (timeSec: number, audioOverride?: SectionAudioData | null) => {
      lastDisplayTimeRef.current = timeSec;
      setDisplayTime(timeSec);
      const timing = findActiveTiming(
        audioOverride !== undefined ? audioOverride : currentSectionAudio,
        timeSec
      );
      lastTimingRef.current = timing;
      setActiveTiming(timing);
      if (article) {
        saveProgress(article.id, activeSectionIndex, timeSec);
      }
    },
    [currentSectionAudio, article, activeSectionIndex]
  );

  const handleApplyAudioSettings = useCallback(
    (next: {
      voice: string;
      model: GeminiTtsModelId;
      style: NarrationStyleId;
    }) => {
      setVoice(next.voice);
      setModel(next.model);
      setStyle(next.style);
      try {
        window.localStorage.setItem("folio-voice", next.voice);
        window.localStorage.setItem("folio-model", next.model);
        window.localStorage.setItem("folio-style", next.style);
      } catch {}
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      }).catch(() => {});
    },
    []
  );

  const handleExtractUrl = useCallback(
    async (rawUrl: string, forceRefresh = false) => {
      setErrorMsg(null);
      setIsExtracting(true);
      setStatusMessage("Rendering page & capturing interactive charts…");

      try {
        const res = await fetch("/api/articles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: rawUrl, forceRefresh }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Extraction failed");
        }
        if (audioRef.current) audioRef.current.pause();
        loadedAudioSrcRef.current = null;
        setIsPlaying(false);
        setActiveSectionIndex(0);
        lastDisplayTimeRef.current = 0;
        setDisplayTime(0);
        setDuration(0);
        lastTimingRef.current = EMPTY_TIMING;
        setActiveTiming(EMPTY_TIMING);
        setManualVisualId(null);
        setSectionAudioMap({});
        setArticle(data.article);
        setUrlInput("");
        setStatusMessage(null);
        refreshLibrary();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Could not load this URL"
        );
        setStatusMessage(null);
      } finally {
        setIsExtracting(false);
      }
    },
    [refreshLibrary]
  );

  const handleDeleteArticle = useCallback(
    async (id: string) => {
      await fetch(`/api/articles/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const updated = await refreshLibrary();
      if (article?.id === id) {
        if (updated.length > 0) {
          loadArticleById(updated[0].id);
        } else {
          setArticle(null);
          setUrlInput("");
        }
      }
    },
    [article?.id, refreshLibrary, loadArticleById]
  );

  const ensureSectionAudio = useCallback(
    async (
      secIndex: number,
      isBackgroundPrefetch = false
    ): Promise<SectionAudioData | null> => {
      if (!article) return null;
      if (sectionAudioMap[secIndex]) return sectionAudioMap[secIndex];

      setGeneratingSections((prev) => ({ ...prev, [secIndex]: true }));
      if (!isBackgroundPrefetch) {
        setStatusMessage(
          `Synthesizing Chapter ${secIndex + 1} with ${voice} (${model === "gemini-3.8-flash-tts" ? "3.8 Flash TTS" : "Flash-Lite"})${enableWordAlignment ? " & aligning words" : ""}…`
        );
      }

      try {
        const res = await fetch(
          `/api/articles/${encodeURIComponent(article.id)}/audio`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sectionIndex: secIndex,
              voice,
              model,
              style,
              enableWordAlignment,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "TTS synthesis failed");
        }
        const audioData = data.audio as SectionAudioData;
        setSectionAudioMap((prev) => ({ ...prev, [secIndex]: audioData }));
        if (!isBackgroundPrefetch) {
          setStatusMessage(null);
        }
        refreshLibrary();
        return audioData;
      } catch (err) {
        if (!isBackgroundPrefetch) {
          setErrorMsg(
            err instanceof Error ? err.message : "Failed to generate audio"
          );
          setStatusMessage(null);
        }
        return null;
      } finally {
        setGeneratingSections((prev) => ({ ...prev, [secIndex]: false }));
      }
    },
    [
      article,
      sectionAudioMap,
      voice,
      model,
      style,
      enableWordAlignment,
      refreshLibrary,
    ]
  );

  const playSectionAudioAt = useCallback(
    async (
      secIndex: number,
      timeSec: number,
      autoPlay: boolean,
      audioDataOverride?: SectionAudioData
    ) => {
      if (!article) return;
      setErrorMsg(null);
      setActiveSectionIndex(secIndex);

      const audioData =
        audioDataOverride ||
        sectionAudioMap[secIndex] ||
        (await ensureSectionAudio(secIndex, false));

      if (!audioData) return;

      const el = audioRef.current;
      if (!el) return;

      const clampedTime = Math.max(
        0,
        Math.min(timeSec, Math.max(0, audioData.duration - 0.1))
      );

      syncTimeImmediately(clampedTime, audioData);

      if (loadedAudioSrcRef.current !== audioData.audioUrl) {
        loadedAudioSrcRef.current = audioData.audioUrl;
        pendingSeekRef.current = {
          sectionIndex: secIndex,
          timeSec: clampedTime,
          autoPlay,
          audioData,
        };
        el.src = audioData.audioUrl;
        el.playbackRate = playbackRate;
        el.load();
      } else {
        seekGuardUntilRef.current = Date.now() + 250;
        el.currentTime = clampedTime;
        setDuration(el.duration || audioData.duration);
        if (autoPlay) {
          try {
            await el.play();
            setIsPlaying(true);
          } catch {
            setIsPlaying(false);
          }
        }
      }

      // Quietly pre-fetch ONLY the next chapter (N+1) so transitions stay seamless
      const nextIdx = secIndex + 1;
      if (
        autoPlay &&
        nextIdx < article.sections.length &&
        !sectionAudioMap[nextIdx] &&
        !generatingSections[nextIdx]
      ) {
        ensureSectionAudio(nextIdx, true);
      }
    },
    [
      article,
      sectionAudioMap,
      generatingSections,
      ensureSectionAudio,
      playbackRate,
      syncTimeImmediately,
    ]
  );

  const applyPendingSeek = (allowClearIfClose: boolean) => {
    const el = audioRef.current;
    const pending = pendingSeekRef.current;
    if (!el || !pending) return;

    el.playbackRate = playbackRate;
    const needsSeek = Math.abs(el.currentTime - pending.timeSec) > 0.2;
    if (needsSeek) {
      try {
        el.currentTime = pending.timeSec;
      } catch {
        // Mobile Chrome may reject seek before metadata/range ready; onCanPlay will retry
      }
    }

    syncTimeImmediately(pending.timeSec, pending.audioData);

    const settled = Math.abs(el.currentTime - pending.timeSec) <= 0.35;
    if (allowClearIfClose || settled || pending.timeSec < 0.2) {
      pendingSeekRef.current = null;
      seekGuardUntilRef.current = Date.now() + 250;
      if (pending.autoPlay) {
        el.play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    }
  };

  const handleAudioLoadedMetadata = () => {
    const el = audioRef.current;
    if (!el) return;
    setDuration(el.duration || 0);
    el.playbackRate = playbackRate;
    applyPendingSeek(false);
  };

  const handleAudioCanPlay = () => {
    applyPendingSeek(true);
  };

  const handleAudioSeeked = () => {
    seekGuardUntilRef.current = 0;
  };

  const handleAudioEnded = useCallback(() => {
    setIsPlaying(false);
    if (!article) return;
    const nextIdx = activeSectionIndex + 1;
    if (nextIdx < article.sections.length) {
      playSectionAudioAt(nextIdx, 0, true);
    }
  }, [article, activeSectionIndex, playSectionAudioAt]);

  const handleTogglePlay = useCallback(async () => {
    if (!article) return;
    const el = audioRef.current;
    const currentAudio = sectionAudioMap[activeSectionIndex];

    if (isPlaying && el) {
      el.pause();
      setIsPlaying(false);
      syncProgressToCloud(
        article,
        activeSectionIndex,
        el.currentTime,
        lastTimingRef.current.blockId,
        false
      );
      return;
    }

    if (
      currentAudio &&
      el &&
      loadedAudioSrcRef.current === currentAudio.audioUrl
    ) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
      return;
    }

    await playSectionAudioAt(
      activeSectionIndex,
      lastDisplayTimeRef.current || 0,
      true
    );
  }, [
    article,
    sectionAudioMap,
    activeSectionIndex,
    isPlaying,
    playSectionAudioAt,
  ]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const el = audioRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(timeSec, el.duration || timeSec));
      seekGuardUntilRef.current = Date.now() + 280;
      el.currentTime = clamped;
      syncTimeImmediately(clamped);
    },
    [syncTimeImmediately]
  );

  const handleSkipRelative = useCallback(
    (deltaSec: number) => {
      const el = audioRef.current;
      if (!el || !Number.isFinite(el.duration)) return;
      const next = Math.max(
        0,
        Math.min(el.duration - 0.1, el.currentTime + deltaSec)
      );
      seekGuardUntilRef.current = Date.now() + 250;
      el.currentTime = next;
      syncTimeImmediately(next);
    },
    [syncTimeImmediately]
  );

  const handleSelectSection = useCallback(
    (secIndex: number) => {
      setManualVisualId(null);
      playSectionAudioAt(secIndex, 0, true);
    },
    [playSectionAudioAt]
  );

  const handleBlockClick = useCallback(
    async (block: ArticleBlock, wordIndex?: number) => {
      if (!article) return;
      setManualVisualId(null);

      const secIdx = block.sectionIndex;
      const existingAudio = sectionAudioMap[secIdx];
      const audioData =
        existingAudio || (await ensureSectionAudio(secIdx, false));
      if (!audioData) return;

      let targetTime: number | null = null;
      if (typeof wordIndex === "number") {
        const matchWord = audioData.wordTimings.find(
          (w) => w.blockId === block.id && w.wordIndexInBlock === wordIndex
        );
        if (matchWord) {
          // Tiny 20ms nudge inside word onset prevents AAC frame-floor snapping onto the previous word
          const nudge =
            matchWord.end > matchWord.start
              ? Math.min(0.02, (matchWord.end - matchWord.start) * 0.25)
              : 0;
          targetTime = matchWord.start + nudge;
        }
      }
      if (targetTime === null) {
        const matchBlock = audioData.blockTimings.find(
          (bt) => bt.blockId === block.id
        );
        targetTime = matchBlock ? matchBlock.start : 0;
      }

      playSectionAudioAt(secIdx, targetTime, true, audioData);
    },
    [article, sectionAudioMap, ensureSectionAudio, playSectionAudioAt]
  );

  const handleJumpToVisualContext = useCallback(
    (visual: ArticleVisual) => {
      if (!article) return;
      const targetBlock =
        article.blocks[visual.activeFromBlock] ||
        article.blocks[visual.anchorBlockIndex];
      if (targetBlock) {
        handleBlockClick(targetBlock);
      }
    },
    [article, handleBlockClick]
  );

  const handleGoHome = useCallback(() => {
    if (article) {
      const el = audioRef.current;
      const t = el ? el.currentTime : lastDisplayTimeRef.current;
      if (el) el.pause();
      setIsPlaying(false);
      syncProgressToCloud(
        article,
        activeSectionIndex,
        t,
        lastTimingRef.current.blockId,
        false
      );
    }
    loadedAudioSrcRef.current = null;
    setArticle(null);
    setErrorMsg(null);
    setStatusMessage(null);
    setLibraryOpen(false);
    setSettingsOpen(false);
    setLightboxIndex(null);
  }, [article, activeSectionIndex, syncProgressToCloud]);

  const handleCyclePlaybackRate = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = PLAYBACK_RATES.findIndex((r) => Math.abs(r - prev) < 0.01);
      const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playbackRate: nextRate }),
      }).catch(() => {});
      return nextRate;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!article || lightboxIndex !== null || settingsOpen) return;

      if (e.code === "Space") {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleSkipRelative(-10);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleSkipRelative(10);
      } else if (e.key === "1") {
        setViewMode("split");
      } else if (e.key === "2") {
        setViewMode("visuals");
      } else if (e.key === "3") {
        setViewMode("audio");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    article,
    lightboxIndex,
    settingsOpen,
    handleTogglePlay,
    handleSkipRelative,
  ]);

  const activeBlockId = useMemo(() => {
    if (activeTiming.blockId) return activeTiming.blockId;
    if (!article) return null;
    const sec = article.sections[activeSectionIndex];
    return sec?.blockIds[0] || article.blocks[0]?.id || null;
  }, [activeTiming.blockId, article, activeSectionIndex]);

  const activeBlock = useMemo(() => {
    if (!article || !activeBlockId) return null;
    return article.blocks.find((b) => b.id === activeBlockId) || null;
  }, [article, activeBlockId]);

  const syncedVisualId = useMemo(() => {
    if (!article || article.visuals.length === 0) return null;
    return activeBlock?.visualId || article.visuals[0].id;
  }, [article, activeBlock]);

  const displayedVisualId = manualVisualId || syncedVisualId;
  const isManualOverride =
    manualVisualId !== null && manualVisualId !== syncedVisualId;

  const isGeneratingCurrent = Boolean(generatingSections[activeSectionIndex]);
  const isPrefetchingNext = Boolean(generatingSections[activeSectionIndex + 1]);

  // Android Chrome Lock-Screen & Background Notification Media Controls
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    if (!article) return;

    const ms = navigator.mediaSession;
    const section = article.sections[activeSectionIndex];
    const currentVisual =
      article.visuals.find((v) => v.id === displayedVisualId) ||
      article.visuals[0];
    const origin = typeof window !== "undefined" ? window.location.origin : "";

    try {
      ms.metadata = new MediaMetadata({
        title: section?.title || article.title,
        artist: `${article.domain} · ${voice}`,
        album: article.title,
        artwork: currentVisual
          ? [
              {
                src: currentVisual.imageUrl.startsWith("http")
                  ? currentVisual.imageUrl
                  : `${origin}${currentVisual.imageUrl}`,
                sizes: "512x512",
                type: "image/png",
              },
            ]
          : [],
      });
    } catch {
      // ignore if unsupported
    }

    ms.playbackState = isPlaying ? "playing" : "paused";

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {}
    };

    safeSetHandler("play", () => handleTogglePlay());
    safeSetHandler("pause", () => handleTogglePlay());
    safeSetHandler("seekbackward", (details) =>
      handleSkipRelative(-(details?.seekOffset || 15))
    );
    safeSetHandler("seekforward", (details) =>
      handleSkipRelative(details?.seekOffset || 15)
    );
    safeSetHandler("seekto", (details) => {
      if (typeof details?.seekTime === "number") handleSeek(details.seekTime);
    });
    safeSetHandler(
      "previoustrack",
      activeSectionIndex > 0
        ? () => handleSelectSection(activeSectionIndex - 1)
        : null
    );
    safeSetHandler(
      "nexttrack",
      activeSectionIndex < article.sections.length - 1
        ? () => handleSelectSection(activeSectionIndex + 1)
        : null
    );
  }, [
    article,
    activeSectionIndex,
    displayedVisualId,
    voice,
    isPlaying,
    handleTogglePlay,
    handleSkipRelative,
    handleSeek,
    handleSelectSection,
  ]);

  // Auth & Allowlist Gate Screen (protects Gemini API key & private library)
  if (!isAuthLoaded) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
        <div className="flex items-center gap-2.5 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          <span>Loading Folio Voice…</span>
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <HomeLanding
        mode="signed-out"
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
      />
    );
  }

  if (accessDeniedMessage) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center bg-[var(--bg)] px-6 text-center text-[var(--ink)]">
        <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-[var(--ink)]">
            Invite-Only Access
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
            {accessDeniedMessage}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3">
            <UserButton />
            <div className="text-left text-xs min-w-0">
              <div className="truncate font-medium text-[var(--ink)]">
                {clerkUser?.primaryEmailAddress?.emailAddress || "Signed in"}
              </div>
              <div className="text-[var(--ink-subtle)]">
                Not on the invite allowlist
              </div>
            </div>
          </div>

          <div className="mt-4">
            <SignOutButton>
              <button
                type="button"
                className="inline-flex w-full items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
              >
                Sign out &amp; switch account
              </button>
            </SignOutButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      <audio
        ref={audioRef}
        onLoadedMetadata={handleAudioLoadedMetadata}
        onCanPlay={handleAudioCanPlay}
        onSeeked={handleAudioSeeked}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          setIsPlaying(false);
          if (audioRef.current) {
            syncTimeImmediately(audioRef.current.currentTime);
          }
        }}
        onEnded={handleAudioEnded}
        preload="auto"
      />

      <TopBar
        urlInput={urlInput}
        onUrlInputChange={setUrlInput}
        onExtractUrl={handleExtractUrl}
        isExtracting={isExtracting}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        hasArticle={Boolean(article)}
        libraryCount={library.length}
        onOpenLibrary={() => setLibraryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onGoHome={handleGoHome}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        currentVoice={voice}
      />

      {errorMsg && (
        <div className="z-20 border-b border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="relative flex-1 min-h-0 overflow-hidden">
        {isExtracting && !article ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] mb-4">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              Reading page & capturing interactive charts…
            </h2>
            <p className="mt-2 max-w-md text-sm text-[var(--ink-muted)]">
              Rendering the full website in headless Chromium so SVG graphs,
              loss curves, and figures stay crisp and synced.
            </p>
          </div>
        ) : !article ? (
          <HomeLanding
            mode="signed-in"
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
            library={library}
            urlInput={urlInput}
            onUrlInputChange={setUrlInput}
            onExtractUrl={handleExtractUrl}
            onSelectArticle={loadArticleById}
            isExtracting={isExtracting}
          />
        ) : (
          <div className="h-full w-full">
            {viewMode === "split" && (
              <div
                className={`flex flex-col lg:grid h-full w-full ${
                  article.visuals.length > 0
                    ? "lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]"
                    : "lg:grid-cols-1"
                }`}
              >
                {article.visuals.length > 0 && (
                  <MobileVisualTray
                    visuals={article.visuals}
                    displayedVisualId={displayedVisualId}
                    syncedVisualId={syncedVisualId}
                    isManualOverride={isManualOverride}
                    isPlaying={isPlaying}
                    onSelectVisual={(visId) => setManualVisualId(visId)}
                    onResumeSync={() => setManualVisualId(null)}
                    onZoomVisual={(idx) => setLightboxIndex(idx)}
                  />
                )}

                <div className="min-h-0 flex-1 lg:h-full overflow-hidden lg:border-r border-[var(--border)]">
                  <TextPane
                    article={article}
                    activeSectionIndex={activeSectionIndex}
                    activeBlockId={activeBlockId}
                    activeWordIndexInBlock={activeTiming.wordIndexInBlock}
                    upcomingBlockId={
                      activeTiming.inPauseBeforeNext
                        ? activeTiming.nextBlockId
                        : null
                    }
                    upcomingWordIndexInBlock={
                      activeTiming.inPauseBeforeNext
                        ? activeTiming.nextWordIndexInBlock
                        : null
                    }
                    isPlaying={isPlaying}
                    autoScroll={autoScroll}
                    sectionAudioMap={sectionAudioMap}
                    generatingSections={generatingSections}
                    onBlockClick={handleBlockClick}
                    onSelectSection={handleSelectSection}
                    onSelectVisual={(visId) => setManualVisualId(visId)}
                    showInlineVisualChips={article.visuals.length > 0}
                  />
                </div>

                {article.visuals.length > 0 && (
                  <div className="hidden lg:block h-full overflow-hidden">
                    <VisualStage
                      visuals={article.visuals}
                      displayedVisualId={displayedVisualId}
                      syncedVisualId={syncedVisualId}
                      isManualOverride={isManualOverride}
                      onSelectVisual={(visId) => setManualVisualId(visId)}
                      onResumeSync={() => setManualVisualId(null)}
                      onZoomVisual={(idx) => setLightboxIndex(idx)}
                      onJumpToVisualContext={handleJumpToVisualContext}
                      isPlaying={isPlaying}
                    />
                  </div>
                )}
              </div>
            )}

            {viewMode === "visuals" && (
              <VisualStage
                visuals={article.visuals}
                displayedVisualId={displayedVisualId}
                syncedVisualId={syncedVisualId}
                isManualOverride={isManualOverride}
                onSelectVisual={(visId) => setManualVisualId(visId)}
                onResumeSync={() => setManualVisualId(null)}
                onZoomVisual={(idx) => setLightboxIndex(idx)}
                onJumpToVisualContext={handleJumpToVisualContext}
                expanded
                activeBlock={activeBlock}
                activeWordIndexInBlock={activeTiming.wordIndexInBlock}
                upcomingWordIndexInBlock={
                  activeTiming.inPauseBeforeNext &&
                  activeTiming.nextBlockId === activeBlock?.id
                    ? activeTiming.nextWordIndexInBlock
                    : null
                }
                onWordClick={handleBlockClick}
                isPlaying={isPlaying}
              />
            )}

            {viewMode === "audio" && (
              <AudioFocusView
                article={article}
                activeSectionIndex={activeSectionIndex}
                activeBlock={activeBlock}
                activeWordIndexInBlock={activeTiming.wordIndexInBlock}
                upcomingWordIndexInBlock={
                  activeTiming.inPauseBeforeNext &&
                  activeTiming.nextBlockId === activeBlock?.id
                    ? activeTiming.nextWordIndexInBlock
                    : null
                }
                isPlaying={isPlaying}
                sectionAudioMap={sectionAudioMap}
                generatingSections={generatingSections}
                currentVoice={voice}
                currentModel={model}
                onSelectSection={handleSelectSection}
                onWordClick={handleBlockClick}
              />
            )}
          </div>
        )}
      </main>

      {article && (
        <PlayerDock
          article={article}
          activeSectionIndex={activeSectionIndex}
          currentSectionAudio={currentSectionAudio}
          isPlaying={isPlaying}
          isGeneratingCurrent={isGeneratingCurrent}
          isPrefetchingNext={isPrefetchingNext}
          currentTime={displayTime}
          duration={duration || currentSectionAudio?.duration || 0}
          playbackRate={playbackRate}
          currentVoice={voice}
          statusMessage={statusMessage}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onSkipRelative={handleSkipRelative}
          onPrevSection={() =>
            activeSectionIndex > 0 &&
            handleSelectSection(activeSectionIndex - 1)
          }
          onNextSection={() =>
            activeSectionIndex < article.sections.length - 1 &&
            handleSelectSection(activeSectionIndex + 1)
          }
          onCyclePlaybackRate={handleCyclePlaybackRate}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      <LibraryDrawer
        open={libraryOpen}
        articles={library}
        activeArticleId={article?.id || null}
        onClose={() => setLibraryOpen(false)}
        onSelectArticle={loadArticleById}
        onRefreshArticle={(url) => handleExtractUrl(url, true)}
        onDeleteArticle={handleDeleteArticle}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        voice={voice}
        model={model}
        style={style}
        onApplyAudioSettings={handleApplyAudioSettings}
        enableWordAlignment={enableWordAlignment}
        onToggleWordAlignment={() => setEnableWordAlignment((v) => !v)}
        autoScroll={autoScroll}
        onToggleAutoScroll={() => setAutoScroll((v) => !v)}
        onPreviewStart={() => {
          if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
          }
        }}
      />

      {article && (
        <LightboxModal
          visuals={article.visuals}
          activeIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
        />
      )}
    </div>
  );
}
