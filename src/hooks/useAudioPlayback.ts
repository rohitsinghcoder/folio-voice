"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ArticleBlock,
  ArticleVisual,
  ExtractedArticle,
  SectionAudioData,
  UserReadingProgress,
  WordTiming,
} from "@/types/article";
import { deviceTimings, speakDevice } from "@/lib/device-voice";
import type { GeminiTtsModelId, NarrationStyleId } from "@/lib/voices";

export interface ActiveTimingState {
  blockId: string | null;
  wordIndexInBlock: number | null;
  nextBlockId: string | null;
  nextWordIndexInBlock: number | null;
  inPauseBeforeNext: boolean;
}

export const EMPTY_TIMING: ActiveTimingState = {
  blockId: null,
  wordIndexInBlock: null,
  nextBlockId: null,
  nextWordIndexInBlock: null,
  inPauseBeforeNext: false,
};

function findActiveTiming(
  audioData: SectionAudioData | null,
  timeSec: number,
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
    next && timeSec > chosen.end + 0.12 && next.start - chosen.end >= 0.2,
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

function saveLocalProgress(
  articleId: string,
  sectionIndex: number,
  timeSec: number,
) {
  try {
    window.localStorage.setItem(
      `folio-progress:${articleId}`,
      JSON.stringify({ sectionIndex, timeSec }),
    );
  } catch {
    // ignore storage errors
  }
}

function pickInitialProgress(
  article: ExtractedArticle | null,
  cloudProg?: UserReadingProgress | null,
): { sectionIndex: number; timeSec: number } {
  if (!article) return { sectionIndex: 0, timeSec: 0 };
  const localProg =
    typeof window !== "undefined" ? loadSavedProgress(article.id) : null;
  const sectionIndex =
    cloudProg &&
    cloudProg.activeSectionIndex >= 0 &&
    cloudProg.activeSectionIndex < article.sections.length
      ? cloudProg.activeSectionIndex
      : localProg &&
          localProg.sectionIndex >= 0 &&
          localProg.sectionIndex < article.sections.length
        ? localProg.sectionIndex
        : 0;
  const timeSec =
    cloudProg && cloudProg.playbackTimeSec > 0
      ? cloudProg.playbackTimeSec
      : localProg && localProg.timeSec > 0
        ? localProg.timeSec
        : 0;
  return { sectionIndex, timeSec };
}

interface UseAudioPlaybackOptions {
  article: ExtractedArticle | null;
  initialProgress?: UserReadingProgress | null;
  initialSectionAudio?: Record<number, SectionAudioData>;
  voice: string;
  model: GeminiTtsModelId;
  style: NarrationStyleId;
  playbackRate: number;
  enableWordAlignment: boolean;
  onRefreshLibrary: () => void;
  onError: (msg: string | null) => void;
  onStatusMessage: (msg: string | null) => void;
}

export function useAudioPlayback({
  article,
  initialProgress = null,
  initialSectionAudio,
  voice,
  model,
  style,
  playbackRate,
  enableWordAlignment,
  onRefreshLibrary,
  onError,
  onStatusMessage,
}: UseAudioPlaybackOptions) {
  const initialStart = pickInitialProgress(article, initialProgress);
  const initialCurrentAudio =
    initialSectionAudio?.[initialStart.sectionIndex] ?? null;
  const initialTiming = initialCurrentAudio
    ? findActiveTiming(
        initialCurrentAudio,
        Math.min(initialStart.timeSec, initialCurrentAudio.duration),
      )
    : EMPTY_TIMING;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeSectionIndex, setActiveSectionIndex] = useState(
    initialStart.sectionIndex,
  );
  const [sectionAudioMap, setSectionAudioMap] = useState<
    Record<number, SectionAudioData>
  >(initialSectionAudio ?? {});
  const [generatingSections, setGeneratingSections] = useState<
    Record<number, boolean>
  >({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [displayTime, setDisplayTime] = useState(initialStart.timeSec);
  const [duration, setDuration] = useState(initialCurrentAudio?.duration ?? 0);
  const [activeTiming, setActiveTiming] =
    useState<ActiveTimingState>(initialTiming);
  const [manualVisualId, setManualVisualId] = useState<string | null>(null);

  const [device, setDevice] = useState(false);
  const [deviceSupported, setDeviceSupported] = useState(false);
  const stopVoice = useRef<(() => void) | null>(null);
  const rateRef = useRef(playbackRate);
  rateRef.current = playbackRate;
  const cancelVoice = useCallback(() => {
    stopVoice.current?.();
    stopVoice.current = null;
  }, []);
  useEffect(() => {
    if ("speechSynthesis" in window && "SpeechSynthesisUtterance" in window) {
      setDeviceSupported(true);
      try {
        setDevice(localStorage.getItem("folio-device-voice") === "1");
      } catch {}
    }
  }, []);
  useEffect(
    () => () => cancelVoice(),
    [article, voice, model, style, cancelVoice],
  );
  const pendingSeekRef = useRef<{
    sectionIndex: number;
    timeSec: number;
    autoPlay: boolean;
    audioData: SectionAudioData;
  } | null>(null);
  const seekGuardUntilRef = useRef<number>(0);
  const loadedAudioSrcRef = useRef<string | null>(null);
  const lastDisplayTimeRef = useRef<number>(initialStart.timeSec);
  const lastTimingRef = useRef<ActiveTimingState>(initialTiming);
  const lastSavedSecRef = useRef<number>(-1);
  const audioConfigKeyRef = useRef<string>("");
  const alignmentPollTimersRef = useRef<
    Map<number, ReturnType<typeof setTimeout>>
  >(new Map());
  const skipFirstAudioFetchRef = useRef<boolean>(
    Boolean(article && initialSectionAudio !== undefined),
  );

  const audioConfigKey = `${article?.id || ""}|${voice}|${model}|${style}`;
  audioConfigKeyRef.current = audioConfigKey;

  const clearAllAlignmentPolls = useCallback(() => {
    for (const timer of alignmentPollTimersRef.current.values()) {
      clearTimeout(timer);
    }
    alignmentPollTimersRef.current.clear();
  }, []);

  useEffect(() => {
    return () => clearAllAlignmentPolls();
  }, [clearAllAlignmentPolls]);

  const syncProgressToCloud = useCallback(
    (
      articleObj: ExtractedArticle,
      sectionIndex: number,
      timeSec: number,
      blockId: string | null,
      useBeacon = false,
    ) => {
      saveLocalProgress(articleObj.id, sectionIndex, timeSec);
      const totalSections = Math.max(1, articleObj.sections.length);
      const progressPct = Math.min(
        100,
        Math.round(((sectionIndex + 0.5) / totalSections) * 100),
      );
      const payload = JSON.stringify({
        activeSectionIndex: sectionIndex,
        playbackTimeSec: timeSec,
        activeBlockId: blockId,
        progressPct,
      });
      const url = `/api/articles/${encodeURIComponent(articleObj.id)}/progress`;
      if (
        useBeacon &&
        typeof navigator !== "undefined" &&
        navigator.sendBeacon
      ) {
        navigator.sendBeacon(
          url,
          new Blob([payload], { type: "application/json" }),
        );
        return;
      }
      fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: payload,
      }).catch(() => {});
    },
    [],
  );

  const resetForArticle = useCallback(
    (
      nextArticle: ExtractedArticle | null,
      cloudProg?: UserReadingProgress | null,
      preloadedAudio?: Record<number, SectionAudioData>,
    ) => {
      cancelVoice();
      clearAllAlignmentPolls();
      if (audioRef.current) {
        audioRef.current.pause();
      }
      loadedAudioSrcRef.current = null;
      pendingSeekRef.current = null;
      setIsPlaying(false);

      const { sectionIndex, timeSec } = pickInitialProgress(
        nextArticle,
        cloudProg,
      );
      const curAudio = preloadedAudio?.[sectionIndex] ?? null;
      const nextTiming = curAudio
        ? findActiveTiming(curAudio, Math.min(timeSec, curAudio.duration))
        : EMPTY_TIMING;

      setActiveSectionIndex(sectionIndex);
      setDisplayTime(timeSec);
      lastDisplayTimeRef.current = timeSec;
      setDuration(curAudio?.duration ?? 0);
      setActiveTiming(nextTiming);
      lastTimingRef.current = nextTiming;
      setManualVisualId(null);
      setSectionAudioMap(preloadedAudio ?? {});
      setGeneratingSections({});
      lastSavedSecRef.current = -1;
    },
    [clearAllAlignmentPolls],
  );

  const pauseAndFlushProgress = useCallback(() => {
    const el = audioRef.current;
    if (article) {
      cancelVoice();
      const t = lastDisplayTimeRef.current;
      if (el) el.pause();
      setIsPlaying(false);
      syncProgressToCloud(
        article,
        activeSectionIndex,
        t,
        lastTimingRef.current.blockId,
        false,
      );
    } else if (el) {
      el.pause();
      setIsPlaying(false);
    }
    loadedAudioSrcRef.current = null;
    clearAllAlignmentPolls();
  }, [
    article,
    activeSectionIndex,
    syncProgressToCloud,
    clearAllAlignmentPolls,
  ]);

  // Fetch already-cached audio metadata when article or voice/model/style changes
  useEffect(() => {
    if (!article) return;
    if (skipFirstAudioFetchRef.current) {
      skipFirstAudioFetchRef.current = false;
      return;
    }

    let cancelled = false;
    clearAllAlignmentPolls();

    if (audioRef.current) {
      audioRef.current.pause();
    }
    loadedAudioSrcRef.current = null;
    setIsPlaying(false);
    setSectionAudioMap({});
    setGeneratingSections({});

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
  }, [article, voice, model, style, clearAllAlignmentPolls]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync playbackRate onto <audio>
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const currentSectionAudio = useMemo(
    () =>
      device && article
        ? deviceTimings(article, activeSectionIndex)
        : sectionAudioMap[activeSectionIndex] || null,
    [article, device, sectionAudioMap, activeSectionIndex],
  );

  // Low-overhead rAF sync loop (only triggers React state on word boundary or >=0.15s delta)
  useEffect(() => {
    if (!isPlaying || device) return;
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

        const nextTiming = findActiveTiming(currentSectionAudio, now);
        if (!timingEquals(lastTimingRef.current, nextTiming)) {
          lastTimingRef.current = nextTiming;
          setActiveTiming(nextTiming);
        }

        if (Math.abs(now - lastDisplayTimeRef.current) >= 0.15) {
          lastDisplayTimeRef.current = now;
          setDisplayTime(now);
        }

        const roundedBucket = Math.floor(now / 6);
        if (article && roundedBucket !== lastSavedSecRef.current) {
          lastSavedSecRef.current = roundedBucket;
          syncProgressToCloud(
            article,
            activeSectionIndex,
            now,
            lastTimingRef.current.blockId,
            false,
          );
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    currentSectionAudio,
    article,
    activeSectionIndex,
    syncProgressToCloud,
  ]);

  // Flush exact position via sendBeacon on tab switch / app backgrounding
  useEffect(() => {
    if (!article) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        const t = lastDisplayTimeRef.current;
        syncProgressToCloud(
          article,
          activeSectionIndex,
          t,
          lastTimingRef.current.blockId,
          true,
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
        timeSec,
      );
      lastTimingRef.current = timing;
      setActiveTiming(timing);
      if (article) {
        saveLocalProgress(article.id, activeSectionIndex, timeSec);
      }
    },
    [currentSectionAudio, article, activeSectionIndex],
  );

  const scheduleAlignmentUpgradePoll = useCallback(
    (
      articleId: string,
      secIndex: number,
      targetVoice: string,
      targetModel: string,
      targetStyle: string,
      requestConfigKey: string,
    ) => {
      const existingTimer = alignmentPollTimersRef.current.get(secIndex);
      if (existingTimer) clearTimeout(existingTimer);

      let attempts = 0;
      const poll = async () => {
        if (audioConfigKeyRef.current !== requestConfigKey) {
          alignmentPollTimersRef.current.delete(secIndex);
          return;
        }
        attempts++;
        try {
          const params = new URLSearchParams({
            sectionIndex: String(secIndex),
            voice: targetVoice,
            model: targetModel,
            style: targetStyle,
          });
          const res = await fetch(
            `/api/articles/${encodeURIComponent(articleId)}/audio?${params}`,
          );
          if (res.ok && audioConfigKeyRef.current === requestConfigKey) {
            const data = (await res.json()) as {
              audio?: SectionAudioData | null;
            };
            if (data.audio?.alignmentSource === "gemini-transcribe") {
              const upgraded = data.audio;
              setSectionAudioMap((prev) => ({ ...prev, [secIndex]: upgraded }));
              if (audioRef.current) {
                const now = audioRef.current.currentTime;
                const timing = findActiveTiming(upgraded, now);
                lastTimingRef.current = timing;
                setActiveTiming(timing);
              }
              alignmentPollTimersRef.current.delete(secIndex);
              return;
            }
          }
        } catch {
          // ignore transient poll failures
        }

        if (attempts < 7 && audioConfigKeyRef.current === requestConfigKey) {
          const t = setTimeout(poll, 2500);
          alignmentPollTimersRef.current.set(secIndex, t);
        } else {
          alignmentPollTimersRef.current.delete(secIndex);
        }
      };

      const initial = setTimeout(poll, 2200);
      alignmentPollTimersRef.current.set(secIndex, initial);
    },
    [],
  );

  const ensureSectionAudio = useCallback(
    async (secIndex: number): Promise<SectionAudioData | null> => {
      if (!article) return null;
      if (sectionAudioMap[secIndex]) return sectionAudioMap[secIndex];

      const requestConfigKey = `${article.id}|${voice}|${model}|${style}`;
      setGeneratingSections((prev) => ({ ...prev, [secIndex]: true }));
      onStatusMessage(
        `Synthesizing Chapter ${secIndex + 1} with ${voice} (${model === "gemini-3.8-flash-tts" ? "3.8 Flash TTS" : "Flash-Lite"})…`,
      );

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
              waitForAlignment: false,
            }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "TTS synthesis failed");
        }
        if (audioConfigKeyRef.current !== requestConfigKey) {
          return null;
        }
        const audioData = data.audio as SectionAudioData;
        setSectionAudioMap((prev) => ({ ...prev, [secIndex]: audioData }));
        onStatusMessage(null);
        if (audioData.alignmentPending && enableWordAlignment) {
          scheduleAlignmentUpgradePoll(
            article.id,
            secIndex,
            voice,
            audioData.model,
            style,
            requestConfigKey,
          );
        }
        onRefreshLibrary();
        return audioData;
      } catch (err) {
        if (audioConfigKeyRef.current === requestConfigKey) {
          onError(
            err instanceof Error ? err.message : "Failed to generate audio",
          );
          onStatusMessage(null);
        }
        return null;
      } finally {
        if (audioConfigKeyRef.current === requestConfigKey) {
          setGeneratingSections((prev) => ({ ...prev, [secIndex]: false }));
        }
      }
    },
    [
      article,
      sectionAudioMap,
      voice,
      model,
      style,
      enableWordAlignment,
      onRefreshLibrary,
      onError,
      onStatusMessage,
      scheduleAlignmentUpgradePoll,
    ],
  );

  const playSectionAudioAt = useCallback(
    async (
      secIndex: number,
      timeSec: number,
      autoPlay: boolean,
      audioDataOverride?: SectionAudioData,
    ) => {
      if (!article) return;
      onError(null);
      setActiveSectionIndex(secIndex);

      const audioData =
        audioDataOverride ||
        sectionAudioMap[secIndex] ||
        (await ensureSectionAudio(secIndex));

      if (!audioData) return;

      const el = audioRef.current;
      if (!el) return;

      const selected = lastTimingRef.current;
      if (
        !audioDataOverride &&
        !sectionAudioMap[secIndex] &&
        selected.blockId
      ) {
        timeSec =
          audioData.wordTimings.find(
            (w) =>
              w.blockId === selected.blockId &&
              w.wordIndexInBlock === selected.wordIndexInBlock,
          )?.start ?? timeSec;
      }
      const clampedTime = Math.max(
        0,
        Math.min(timeSec, Math.max(0, audioData.duration - 0.1)),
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
    },
    [
      article,
      sectionAudioMap,
      ensureSectionAudio,
      playbackRate,
      syncTimeImmediately,
      onError,
    ],
  );

  const playDevice = useCallback(
    (idx: number, start: number, play = true) => {
      if (!article) return;
      cancelVoice();
      onError(null);
      onStatusMessage(null);
      const begin = (section: number, time: number) => {
        const data = deviceTimings(article, section);
        setActiveSectionIndex(section);
        setDuration(data.duration);
        function position(t: number) {
          lastDisplayTimeRef.current = t;
          setDisplayTime(t);
          const timing = findActiveTiming(data, t);
          lastTimingRef.current = timing;
          setActiveTiming(timing);
          const bucket = Math.floor(t / 6);
          if (lastSavedSecRef.current !== bucket) {
            lastSavedSecRef.current = bucket;
            syncProgressToCloud(article!, section, t, timing.blockId);
          }
        }
        const t = time >= data.duration ? 0 : Math.max(0, time);
        position(t);
        setIsPlaying(play);
        if (!play) return;
        stopVoice.current = speakDevice(
          data,
          t,
          () => rateRef.current,
          position,
          () => {
            stopVoice.current = null;
            if (section + 1 < article.sections.length) begin(section + 1, 0);
            else {
              setIsPlaying(false);
              position(0);
            }
          },
          () => {
            stopVoice.current = null;
            setIsPlaying(false);
            onError(
              "No device speech available. Check your system voice settings or choose Gemini.",
            );
          },
        );
      };
      begin(idx, start);
    },
    [article, cancelVoice, onError, onStatusMessage, syncProgressToCloud],
  );

  const switchVoice = useCallback(
    (next: boolean) => {
      if (
        next === device ||
        !article ||
        Object.values(generatingSections).some(Boolean)
      )
        return;
      cancelVoice();
      pendingSeekRef.current = null;
      loadedAudioSrcRef.current = null;
      audioRef.current?.pause();
      setIsPlaying(false);
      setDevice(next);
      onStatusMessage(null);
      onError(null);
      try {
        localStorage.setItem("folio-device-voice", next ? "1" : "0");
      } catch {}
      const dest = next
        ? deviceTimings(article, activeSectionIndex)
        : sectionAudioMap[activeSectionIndex];
      const current = lastTimingRef.current;
      const match = dest?.wordTimings.find(
        (w) =>
          w.blockId === current.blockId &&
          w.wordIndexInBlock === current.wordIndexInBlock,
      );
      if (dest)
        syncTimeImmediately(match?.start ?? lastDisplayTimeRef.current, dest);
      setDuration(dest?.duration || 0);
    },
    [
      article,
      device,
      cancelVoice,
      activeSectionIndex,
      sectionAudioMap,
      generatingSections,
      onError,
      onStatusMessage,
      syncTimeImmediately,
    ],
  );

  // Only explicit Play may request an uncached chapter.
  const selectForPlayback = useCallback(
    (idx: number, block?: ArticleBlock, word = 0) => {
      if (
        !article ||
        !article.sections[idx] ||
        Object.values(generatingSections).some(Boolean)
      )
        return;
      const data = deviceTimings(article, idx);
      const start = block
        ? data.wordTimings.find(
            (w) => w.blockId === block.id && w.wordIndexInBlock === word,
          )?.start || 0
        : 0;
      if (device) {
        playDevice(idx, start);
        return;
      }
      if (sectionAudioMap[idx]) {
        void playSectionAudioAt(idx, 0, true);
        return;
      }
      pendingSeekRef.current = null;
      loadedAudioSrcRef.current = null;
      audioRef.current?.pause();
      setIsPlaying(false);
      setActiveSectionIndex(idx);
      setDuration(0);
      lastDisplayTimeRef.current = start;
      setDisplayTime(start);
      const timing = findActiveTiming(data, start);
      lastTimingRef.current = timing;
      setActiveTiming(timing);
      onStatusMessage("Press Play for this chapter or choose Device.");
    },
    [
      article,
      device,
      playDevice,
      sectionAudioMap,
      playSectionAudioAt,
      onStatusMessage,
      generatingSections,
    ],
  );
  const applyPendingSeek = useCallback(
    (allowClearIfClose: boolean) => {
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
    },
    [playbackRate, syncTimeImmediately],
  );

  const handleAudioLoadedMetadata = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    setDuration(el.duration || 0);
    el.playbackRate = playbackRate;
    applyPendingSeek(false);
  }, [playbackRate, applyPendingSeek]);

  const handleAudioCanPlay = useCallback(() => {
    applyPendingSeek(true);
  }, [applyPendingSeek]);

  const handleAudioSeeked = useCallback(() => {
    seekGuardUntilRef.current = 0;
  }, []);

  const handleAudioPlay = useCallback(() => {
    setIsPlaying(true);
  }, []);

  const handleAudioPause = useCallback(() => {
    setIsPlaying(false);
    if (audioRef.current && loadedAudioSrcRef.current && !device) {
      syncTimeImmediately(audioRef.current.currentTime);
    }
  }, [syncTimeImmediately, device]);

  const handleAudioEnded = useCallback(() => {
    setIsPlaying(false);
    if (!article || device) return;
    const nextIdx = activeSectionIndex + 1;
    if (nextIdx < article.sections.length) {
      selectForPlayback(nextIdx);
    }
  }, [article, activeSectionIndex, selectForPlayback, device]);

  const handleAudioError = useCallback(() => {
    setIsPlaying(false);
    pendingSeekRef.current = null;
    loadedAudioSrcRef.current = null;
    onError(
      "Audio playback failed to load. Check your connection and press Play to retry.",
    );
  }, [onError]);

  const handleTogglePlay = useCallback(async () => {
    if (!article) return;
    const el = audioRef.current;
    const currentAudio = sectionAudioMap[activeSectionIndex];
    if (Object.values(generatingSections).some(Boolean)) return;
    if (device) {
      if (isPlaying) {
        cancelVoice();
        setIsPlaying(false);
        syncProgressToCloud(
          article,
          activeSectionIndex,
          lastDisplayTimeRef.current,
          lastTimingRef.current.blockId,
        );
      } else playDevice(activeSectionIndex, lastDisplayTimeRef.current);
      return;
    }
    onStatusMessage(null);

    if (isPlaying && el) {
      el.pause();
      setIsPlaying(false);
      syncProgressToCloud(
        article,
        activeSectionIndex,
        el.currentTime,
        lastTimingRef.current.blockId,
        false,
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
      true,
    );
  }, [
    article,
    sectionAudioMap,
    activeSectionIndex,
    isPlaying,
    device,
    playDevice,
    generatingSections,
    cancelVoice,
    onStatusMessage,
    playSectionAudioAt,
    syncProgressToCloud,
  ]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      if (device) {
        playDevice(activeSectionIndex, timeSec, isPlaying);
        return;
      }
      const el = audioRef.current;
      if (!el || !loadedAudioSrcRef.current) return;
      const clamped = Math.max(0, Math.min(timeSec, el.duration || timeSec));
      seekGuardUntilRef.current = Date.now() + 280;
      el.currentTime = clamped;
      syncTimeImmediately(clamped);
    },
    [syncTimeImmediately, device, playDevice, activeSectionIndex, isPlaying],
  );

  const handleSkipRelative = useCallback(
    (deltaSec: number) => {
      if (device) {
        playDevice(
          activeSectionIndex,
          Math.min(
            lastDisplayTimeRef.current + deltaSec,
            (currentSectionAudio?.duration || 1) - 0.1,
          ),
          isPlaying,
        );
        return;
      }
      if (!loadedAudioSrcRef.current) return;
      const el = audioRef.current;
      if (!el || !Number.isFinite(el.duration)) return;
      const next = Math.max(
        0,
        Math.min(el.duration - 0.1, el.currentTime + deltaSec),
      );
      seekGuardUntilRef.current = Date.now() + 250;
      el.currentTime = next;
      syncTimeImmediately(next);
    },
    [
      syncTimeImmediately,
      device,
      playDevice,
      activeSectionIndex,
      isPlaying,
      currentSectionAudio,
    ],
  );

  const handleSelectSection = useCallback(
    (secIndex: number) => {
      setManualVisualId(null);
      selectForPlayback(secIndex);
    },
    [selectForPlayback],
  );

  const handlePrevSection = useCallback(() => {
    if (activeSectionIndex > 0) {
      handleSelectSection(activeSectionIndex - 1);
    }
  }, [activeSectionIndex, handleSelectSection]);

  const handleNextSection = useCallback(() => {
    if (article && activeSectionIndex < article.sections.length - 1) {
      handleSelectSection(activeSectionIndex + 1);
    }
  }, [article, activeSectionIndex, handleSelectSection]);

  const handleBlockClick = useCallback(
    async (block: ArticleBlock, wordIndex?: number) => {
      if (!article) return;
      setManualVisualId(null);

      const secIdx = block.sectionIndex;
      const audioData = sectionAudioMap[secIdx];
      if (device || !audioData) {
        selectForPlayback(secIdx, block, wordIndex);
        return;
      }

      let targetTime: number | null = null;
      if (typeof wordIndex === "number") {
        const matchWord = audioData.wordTimings.find(
          (w) => w.blockId === block.id && w.wordIndexInBlock === wordIndex,
        );
        if (matchWord) {
          const nudge =
            matchWord.end > matchWord.start
              ? Math.min(0.02, (matchWord.end - matchWord.start) * 0.25)
              : 0;
          targetTime = matchWord.start + nudge;
        }
      }
      if (targetTime === null) {
        const matchBlock = audioData.blockTimings.find(
          (bt) => bt.blockId === block.id,
        );
        targetTime = matchBlock ? matchBlock.start : 0;
      }

      playSectionAudioAt(secIdx, targetTime, true, audioData);
    },
    [article, sectionAudioMap, device, selectForPlayback, playSectionAudioAt],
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
    [article, handleBlockClick],
  );

  const handleSelectVisual = useCallback((visId: string) => {
    setManualVisualId(visId);
  }, []);

  const handleResumeSync = useCallback(() => {
    setManualVisualId(null);
  }, []);

  const handlePreviewStart = useCallback(() => {
    cancelVoice();
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }, []);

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
        artist: `${article.domain} · ${device ? "Device" : voice}`,
        album: article.title,
        artwork: currentVisual
          ? [
              {
                src: currentVisual.imageUrl.startsWith("http")
                  ? currentVisual.imageUrl
                  : `${origin}${currentVisual.imageUrl}`,
                sizes: "512x512",
                type: currentVisual.filename.endsWith(".jpg")
                  ? "image/jpeg"
                  : "image/png",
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
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {}
    };
    safeSetHandler("play", () => {
      if (!isPlaying) void handleTogglePlay();
    });
    safeSetHandler("pause", () => {
      if (isPlaying) void handleTogglePlay();
    });
    safeSetHandler("seekbackward", (details) =>
      handleSkipRelative(-(details?.seekOffset || 15)),
    );
    safeSetHandler("seekforward", (details) =>
      handleSkipRelative(details?.seekOffset || 15),
    );
    safeSetHandler("seekto", (details) => {
      if (typeof details?.seekTime === "number") handleSeek(details.seekTime);
    });
    safeSetHandler(
      "previoustrack",
      activeSectionIndex > 0
        ? () => handleSelectSection(activeSectionIndex - 1)
        : null,
    );
    safeSetHandler(
      "nexttrack",
      activeSectionIndex < article.sections.length - 1
        ? () => handleSelectSection(activeSectionIndex + 1)
        : null,
    );
    return () => {
      for (const action of [
        "play",
        "pause",
        "seekbackward",
        "seekforward",
        "seekto",
        "previoustrack",
        "nexttrack",
      ] as const)
        safeSetHandler(action, null);
    };
  }, [
    article,
    activeSectionIndex,
    displayedVisualId,
    device,
    voice,
    isPlaying,
    handleTogglePlay,
    handleSkipRelative,
    handleSeek,
    handleSelectSection,
  ]);

  return {
    audioRef,
    device,
    deviceSupported,
    switchVoice,
    activeSectionIndex,
    sectionAudioMap,
    generatingSections,
    currentSectionAudio,
    isPlaying,
    isGeneratingCurrent,
    displayTime,
    duration: device ? currentSectionAudio?.duration || 0 : duration,
    activeTiming,
    activeBlockId,
    activeBlock,
    syncedVisualId,
    displayedVisualId,
    isManualOverride,
    resetForArticle,
    pauseAndFlushProgress,
    handleTogglePlay,
    handleSeek,
    handleSkipRelative,
    handleSelectSection,
    handlePrevSection,
    handleNextSection,
    handleBlockClick,
    handleJumpToVisualContext,
    handleSelectVisual,
    handleResumeSync,
    handlePreviewStart,
    handleAudioLoadedMetadata,
    handleAudioCanPlay,
    handleAudioSeeked,
    handleAudioPlay,
    handleAudioPause,
    handleAudioEnded,
    handleAudioError,
  };
}
