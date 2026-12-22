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
  const requests = useRef(new Map<number, Promise<SectionAudioData>>());
  const playbackIntent = useRef(0);
  const lastLookahead = useRef<number | null>(null);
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

  const invalidatePlayback = useCallback(() => {
    playbackIntent.current++;
    pendingSeekRef.current = null;
    loadedAudioSrcRef.current = null;
    requests.current.clear();
    lastLookahead.current = null;
    clearAllAlignmentPolls();
  }, [clearAllAlignmentPolls]);

  useEffect(() => invalidatePlayback, [audioConfigKey, invalidatePlayback]);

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
      invalidatePlayback();
      if (audioRef.current) {
        audioRef.current.pause();
      }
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
    [cancelVoice, invalidatePlayback],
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
    invalidatePlayback();
    setGeneratingSections({});
  }, [
    article,
    activeSectionIndex,
    syncProgressToCloud,
    cancelVoice,
    invalidatePlayback,
  ]);

  // Fetch already-cached audio metadata when article or voice/model/style changes
  useEffect(() => {
    if (!article) return;
    if (skipFirstAudioFetchRef.current) {
      skipFirstAudioFetchRef.current = false;
      return;
    }

    let cancelled = false;
    invalidatePlayback();
    onStatusMessage(null);

    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    setSectionAudioMap({});
    setGeneratingSections({});

    const params = new URLSearchParams({ voice, model, style });
    fetch(`/api/articles/${encodeURIComponent(article.id)}/audio?${params}`)
      .then((r) => (r.ok ? r.json() : { cached: {} }))
      .then((data: { cached?: Record<number, SectionAudioData> }) => {
        if (!cancelled && data.cached) {
          setSectionAudioMap((prev) => ({ ...data.cached, ...prev }));
          const curCached = data.cached[activeSectionIndex];
          if (curCached && !loadedAudioSrcRef.current) {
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
  }, [article, voice, model, style, invalidatePlayback, onStatusMessage]); // eslint-disable-line react-hooks/exhaustive-deps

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
    (
      timeSec: number,
      audioOverride?: SectionAudioData | null,
      sectionIndex = activeSectionIndex,
    ) => {
      lastDisplayTimeRef.current = timeSec;
      setDisplayTime(timeSec);
      const timing = findActiveTiming(
        audioOverride !== undefined ? audioOverride : currentSectionAudio,
        timeSec,
      );
      lastTimingRef.current = timing;
      setActiveTiming(timing);
      if (article) {
        saveLocalProgress(article.id, sectionIndex, timeSec);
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
            if (
              data.audio?.alignmentSource === "gemini-transcribe" &&
              audioConfigKeyRef.current === requestConfigKey
            ) {
              const upgraded = data.audio;
              setSectionAudioMap((prev) => ({ ...prev, [secIndex]: upgraded }));
              if (
                audioRef.current &&
                loadedAudioSrcRef.current === upgraded.audioUrl
              ) {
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

  // Playback and lookahead share one request, even if the chapter ends
  // before React has committed the newly generated audio to state.
  const ensureSectionAudio = useCallback(
    (secIndex: number): Promise<SectionAudioData> => {
      const cached = sectionAudioMap[secIndex];
      if (cached) return Promise.resolve(cached);
      const existing = requests.current.get(secIndex);
      if (existing) return existing;
      if (!article) return Promise.reject(new Error("No article selected"));

      setGeneratingSections((prev) => ({ ...prev, [secIndex]: true }));
      const request = fetch(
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
      )
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok || !data.audio) {
            throw new Error(data.error || "TTS synthesis failed");
          }
          const audio = data.audio as SectionAudioData;
          if (requests.current.get(secIndex) !== request) return audio;
          setSectionAudioMap((prev) => ({ ...prev, [secIndex]: audio }));
          if (audio.alignmentPending && enableWordAlignment) {
            scheduleAlignmentUpgradePoll(
              article.id,
              secIndex,
              voice,
              audio.model,
              style,
              audioConfigKey,
            );
          }
          onRefreshLibrary();
          return audio;
        })
        .finally(() => {
          if (requests.current.get(secIndex) === request) {
            setGeneratingSections((prev) => ({ ...prev, [secIndex]: false }));
          }
        })
        .catch((error) => {
          if (requests.current.get(secIndex) === request) {
            requests.current.delete(secIndex);
          }
          throw error;
        });
      requests.current.set(secIndex, request);
      return request;
    },
    [
      article,
      sectionAudioMap,
      voice,
      model,
      style,
      enableWordAlignment,
      audioConfigKey,
      onRefreshLibrary,
      scheduleAlignmentUpgradePoll,
    ],
  );

  const playSectionAudioAt = useCallback(
    async (
      secIndex: number,
      timeSec: number,
      autoPlay: boolean,
      target?: Pick<ActiveTimingState, "blockId" | "wordIndexInBlock">,
    ) => {
      if (!article) return;
      const intent = ++playbackIntent.current;
      onError(null);
      onStatusMessage(null);
      setActiveSectionIndex(secIndex);
      if (secIndex !== activeSectionIndex) lastSavedSecRef.current = -1;

      let audioData = sectionAudioMap[secIndex];
      if (!audioData) {
        const selected =
          target ??
          (secIndex === activeSectionIndex ? lastTimingRef.current : null);
        pendingSeekRef.current = null;
        loadedAudioSrcRef.current = null;
        audioRef.current?.pause();
        setIsPlaying(false);
        setDuration(0);
        syncTimeImmediately(timeSec, null, secIndex);
        onStatusMessage(`Synthesizing Chapter ${secIndex + 1} with ${voice}…`);
        try {
          audioData = await ensureSectionAudio(secIndex);
        } catch (err) {
          if (intent === playbackIntent.current) {
            onError(
              err instanceof Error ? err.message : "Failed to generate audio",
            );
          }
          return;
        } finally {
          if (intent === playbackIntent.current) onStatusMessage(null);
        }
        if (intent !== playbackIntent.current) return;
        if (selected?.blockId) {
          timeSec =
            audioData.wordTimings.find(
              (w) =>
                w.blockId === selected.blockId &&
                w.wordIndexInBlock === selected.wordIndexInBlock,
            )?.start ?? timeSec;
        }
      }

      const el = audioRef.current;
      if (!el) return;
      const clampedTime = Math.max(
        0,
        Math.min(timeSec, Math.max(0, audioData.duration - 0.1)),
      );

      syncTimeImmediately(clampedTime, audioData, secIndex);

      if (loadedAudioSrcRef.current !== audioData.audioUrl) {
        loadedAudioSrcRef.current = audioData.audioUrl;
        pendingSeekRef.current = {
          sectionIndex: secIndex,
          timeSec: clampedTime,
          autoPlay,
          audioData,
        };
        el.src = audioData.audioUrl;
        el.playbackRate = rateRef.current;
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
      voice,
      activeSectionIndex,
      onStatusMessage,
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
      if (next === device || !article) return;
      playbackIntent.current++;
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
      onError,
      onStatusMessage,
      syncTimeImmediately,
    ],
  );

  // Keep listening through a manual skip. While stopped, selecting a
  // missing recording still lets the listener choose Device before Play.
  const selectForPlayback = useCallback(
    (idx: number, block?: ArticleBlock, word = 0) => {
      if (!article?.sections[idx]) return;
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
      if (sectionAudioMap[idx] || isPlaying || generatingSections[idx]) {
        void playSectionAudioAt(
          idx,
          start,
          true,
          block ? { blockId: block.id, wordIndexInBlock: word } : undefined,
        );
        return;
      }
      playbackIntent.current++;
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
      isPlaying,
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

      syncTimeImmediately(
        pending.timeSec,
        pending.audioData,
        pending.sectionIndex,
      );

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

  const handleAudioPlaying = useCallback(() => {
    if (!article || device || !loadedAudioSrcRef.current) return;
    setIsPlaying(true);
    const nextIdx = activeSectionIndex + 1;
    // "playing" can fire again after each seek, resume or buffering stall.
    if (lastLookahead.current === nextIdx) return;
    lastLookahead.current = nextIdx;
    if (nextIdx < article.sections.length && !sectionAudioMap[nextIdx]) {
      // A failed lookahead should not interrupt the chapter being heard.
      // Playback will retry at the boundary and surface any persistent error.
      void ensureSectionAudio(nextIdx).catch(() => {});
    }
  }, [
    article,
    device,
    activeSectionIndex,
    sectionAudioMap,
    ensureSectionAudio,
  ]);

  const handleAudioPause = useCallback(() => {
    setIsPlaying(false);
    if (audioRef.current && loadedAudioSrcRef.current && !device) {
      syncTimeImmediately(audioRef.current.currentTime);
    }
  }, [syncTimeImmediately, device]);

  const handleAudioEnded = useCallback(() => {
    setIsPlaying(false);
    if (!article || device || !loadedAudioSrcRef.current) return;
    const nextIdx = activeSectionIndex + 1;
    if (nextIdx < article.sections.length) {
      void playSectionAudioAt(nextIdx, 0, true);
    }
  }, [article, activeSectionIndex, playSectionAudioAt, device]);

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
    if (!device && generatingSections[activeSectionIndex] && !isPlaying) return;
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

      void playSectionAudioAt(secIdx, targetTime, true);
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
    playbackIntent.current++;
    pendingSeekRef.current = null;
    onStatusMessage(null);
    cancelVoice();
    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }, [cancelVoice, onStatusMessage]);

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

  const isGeneratingCurrent =
    !device && Boolean(generatingSections[activeSectionIndex]);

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
    handleAudioPlaying,
    handleAudioPause,
    handleAudioEnded,
    handleAudioError,
  };
}
