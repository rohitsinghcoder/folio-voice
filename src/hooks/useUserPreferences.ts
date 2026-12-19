"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReaderViewMode, UserPreferencesData } from "@/types/article";
import {
  DEFAULT_TTS_MODEL,
  DEFAULT_VOICE,
  type GeminiTtsModelId,
  type NarrationStyleId,
} from "@/lib/voices";
import { PLAYBACK_RATES } from "@/components/PlayerDock";

function isValidModel(v: unknown): v is GeminiTtsModelId {
  return (
    v === "gemini-3.8-flash-tts" || v === "gemini-3.8-flash-lite-tts"
  );
}

function isValidStyle(v: unknown): v is NarrationStyleId {
  return v === "editorial" || v === "conversational" || v === "documentary";
}

function isValidViewMode(v: unknown): v is ReaderViewMode {
  return v === "split" || v === "visuals" || v === "audio";
}

interface UseUserPreferencesOptions {
  isAuthenticated: boolean;
  /** Pass server-preloaded preferences to avoid client fetch waterfall; pass undefined to hydrate via API */
  initialPreferences?: UserPreferencesData | null;
}

export function useUserPreferences({
  isAuthenticated,
  initialPreferences,
}: UseUserPreferencesOptions) {
  const [darkMode, setDarkMode] = useState<boolean>(
    initialPreferences?.theme === "dark"
  );
  const [voice, setVoice] = useState<string>(
    initialPreferences?.voice || DEFAULT_VOICE
  );
  const [model, setModel] = useState<GeminiTtsModelId>(
    isValidModel(initialPreferences?.model)
      ? initialPreferences.model
      : DEFAULT_TTS_MODEL
  );
  const [style, setStyle] = useState<NarrationStyleId>(
    isValidStyle(initialPreferences?.style)
      ? initialPreferences.style
      : "editorial"
  );
  const [playbackRate, setPlaybackRate] = useState<number>(
    typeof initialPreferences?.playbackRate === "number" &&
      initialPreferences.playbackRate >= 0.7
      ? initialPreferences.playbackRate
      : 1.0
  );
  const [enableWordAlignment, setEnableWordAlignment] = useState<boolean>(
    initialPreferences?.enableWordAlignment ?? false
  );
  const [autoScroll, setAutoScroll] = useState<boolean>(
    initialPreferences?.autoScroll ?? true
  );
  const [viewMode, setViewMode] = useState<ReaderViewMode>(
    isValidViewMode(initialPreferences?.viewMode)
      ? initialPreferences.viewMode
      : "split"
  );

  const hydratedFromServerRef = useRef(initialPreferences !== undefined);

  const applyPreferencesObject = useCallback((p: UserPreferencesData) => {
    if (p.voice) setVoice(p.voice);
    if (isValidModel(p.model)) setModel(p.model);
    if (isValidStyle(p.style)) setStyle(p.style);
    if (typeof p.playbackRate === "number" && p.playbackRate >= 0.7) {
      setPlaybackRate(p.playbackRate);
    }
    if (typeof p.enableWordAlignment === "boolean") {
      setEnableWordAlignment(p.enableWordAlignment);
      try {
        window.localStorage.setItem(
          "folio-word-alignment",
          p.enableWordAlignment ? "1" : "0"
        );
      } catch {}
    }
    if (typeof p.autoScroll === "boolean") {
      setAutoScroll(p.autoScroll);
      try {
        window.localStorage.setItem(
          "folio-auto-scroll",
          p.autoScroll ? "1" : "0"
        );
      } catch {}
    }
    if (p.theme === "dark" || p.theme === "light") {
      const isDark = p.theme === "dark";
      setDarkMode(isDark);
      document.documentElement.classList.toggle("dark", isDark);
      try {
        window.localStorage.setItem("folio-theme", p.theme);
      } catch {}
    }
    if (isValidViewMode(p.viewMode)) {
      setViewMode(p.viewMode);
      try {
        window.localStorage.setItem("folio-view-mode", p.viewMode);
      } catch {}
    }
  }, []);

  // Sync from localStorage on mount (and mirror server dark preference onto <html>)
  useEffect(() => {
    if (initialPreferences) {
      applyPreferencesObject(initialPreferences);
      return;
    }
    try {
      const domOrSavedDark =
        document.documentElement.classList.contains("dark") ||
        window.localStorage.getItem("folio-theme") === "dark";
      if (domOrSavedDark) {
        setDarkMode(true);
        document.documentElement.classList.add("dark");
      }
      const savedVoice = window.localStorage.getItem("folio-voice");
      const savedModel = window.localStorage.getItem("folio-model");
      const savedStyle = window.localStorage.getItem("folio-style");
      const savedAlign = window.localStorage.getItem("folio-word-alignment");
      const savedAutoScroll = window.localStorage.getItem("folio-auto-scroll");
      const savedViewMode = window.localStorage.getItem("folio-view-mode");
      if (savedVoice) setVoice(savedVoice);
      if (isValidModel(savedModel)) setModel(savedModel);
      if (isValidStyle(savedStyle)) setStyle(savedStyle);
      if (savedAlign === "0" || savedAlign === "1") {
        setEnableWordAlignment(savedAlign === "1");
      }
      if (savedAutoScroll === "0" || savedAutoScroll === "1") {
        setAutoScroll(savedAutoScroll === "1");
      }
      if (isValidViewMode(savedViewMode)) setViewMode(savedViewMode);
    } catch {
      // ignore storage errors
    }
  }, [initialPreferences, applyPreferencesObject]);

  // Hydrate cloud preferences once signed in (skipped if already passed from SSR)
  useEffect(() => {
    if (!isAuthenticated || hydratedFromServerRef.current) return;
    let cancelled = false;
    fetch("/api/preferences")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { preferences?: UserPreferencesData | null } | null) => {
        if (!cancelled && data?.preferences) {
          applyPreferencesObject(data.preferences);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, applyPreferencesObject]);

  const persistPreferencePatch = useCallback(
    (patch: Partial<UserPreferencesData>) => {
      if (!isAuthenticated) return;
      fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => {});
    },
    [isAuthenticated]
  );

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        window.localStorage.setItem("folio-theme", next ? "dark" : "light");
      } catch {}
      persistPreferencePatch({ theme: next ? "dark" : "light" });
      return next;
    });
  }, [persistPreferencePatch]);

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
      persistPreferencePatch(next);
    },
    [persistPreferencePatch]
  );

  const handleCyclePlaybackRate = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = PLAYBACK_RATES.findIndex((r) => Math.abs(r - prev) < 0.01);
      const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
      persistPreferencePatch({ playbackRate: nextRate });
      return nextRate;
    });
  }, [persistPreferencePatch]);

  const handleViewModeChange = useCallback(
    (nextMode: ReaderViewMode) => {
      setViewMode(nextMode);
      try {
        window.localStorage.setItem("folio-view-mode", nextMode);
      } catch {}
      persistPreferencePatch({ viewMode: nextMode });
    },
    [persistPreferencePatch]
  );

  const handleToggleWordAlignment = useCallback(() => {
    setEnableWordAlignment((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("folio-word-alignment", next ? "1" : "0");
      } catch {}
      persistPreferencePatch({ enableWordAlignment: next });
      return next;
    });
  }, [persistPreferencePatch]);

  const handleToggleAutoScroll = useCallback(() => {
    setAutoScroll((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("folio-auto-scroll", next ? "1" : "0");
      } catch {}
      persistPreferencePatch({ autoScroll: next });
      return next;
    });
  }, [persistPreferencePatch]);

  return {
    darkMode,
    voice,
    model,
    style,
    playbackRate,
    enableWordAlignment,
    autoScroll,
    viewMode,
    toggleDarkMode,
    handleApplyAudioSettings,
    handleCyclePlaybackRate,
    handleViewModeChange,
    handleToggleWordAlignment,
    handleToggleAutoScroll,
  };
}
