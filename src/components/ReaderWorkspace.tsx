"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SignOutButton, UserButton, useAuth, useUser } from "@clerk/nextjs";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import type {
  ArticleSummary,
  ExtractedArticle,
  SectionAudioData,
  UserPreferencesData,
  UserReadingProgress,
} from "@/types/article";
import { useArticleLibrary } from "@/hooks/useArticleLibrary";
import { useAudioPlayback } from "@/hooks/useAudioPlayback";
import { useUserPreferences } from "@/hooks/useUserPreferences";
import { AudioFocusView } from "./AudioFocusView";
import { HomeLanding } from "./HomeLanding";
import { LibraryDrawer } from "./LibraryDrawer";
import { LightboxModal } from "./LightboxModal";
import { MobileVisualTray } from "./MobileVisualTray";
import { PasteTextModal } from "./PasteTextModal";
import { PlayerDock } from "./PlayerDock";
import { SettingsModal } from "./SettingsModal";
import { TextPane } from "./TextPane";
import { TopBar } from "./TopBar";
import { VisualStage } from "./VisualStage";

export interface ReaderWorkspaceProps {
  initialLibrary?: ArticleSummary[];
  initialPreferences?: UserPreferencesData | null;
  initialArticle?: ExtractedArticle | null;
  initialProgress?: UserReadingProgress | null;
  initialSectionAudio?: Record<number, SectionAudioData>;
  initialNotFound?: boolean;
  initialAccessDenied?: string | null;
}

export function ReaderWorkspace(props: ReaderWorkspaceProps) {
  if (
    process.env.NODE_ENV === "development" &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ) {
    return <Workspace {...props} isAuthLoaded isSignedIn owner="local-dev" />;
  }
  return <AuthenticatedWorkspace {...props} />;
}

function AuthenticatedWorkspace(props: ReaderWorkspaceProps) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { user } = useUser();
  return (
    <Workspace
      {...props}
      isAuthLoaded={isLoaded}
      isSignedIn={Boolean(isSignedIn)}
      owner={userId || ""}
      email={user?.primaryEmailAddress?.emailAddress}
    />
  );
}

function Workspace({
  isAuthLoaded,
  isSignedIn,
  owner,
  email,
  initialLibrary,
  initialPreferences,
  initialArticle = null,
  initialProgress = null,
  initialSectionAudio,
  initialNotFound = false,
  initialAccessDenied = null,
}: ReaderWorkspaceProps & {
  isAuthLoaded: boolean;
  isSignedIn: boolean;
  owner: string;
  email?: string;
}) {
  const router = useRouter();
  const isAuthenticated = Boolean(isAuthLoaded && isSignedIn);

  // Modal & Drawer UI State
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteInitialText, setPasteInitialText] = useState("");

  const prefs = useUserPreferences({
    isAuthenticated,
    initialPreferences,
  });

  const lib = useArticleLibrary({
    isAuthenticated,
    initialLibrary,
    initialArticle,
    initialNotFound,
    initialAccessDenied,
  });

  const playback = useAudioPlayback({
    article: lib.article,
    initialProgress,
    initialSectionAudio,
    voice: prefs.voice,
    model: prefs.model,
    style: prefs.style,
    playbackRate: prefs.playbackRate,
    enableWordAlignment: prefs.enableWordAlignment,
    onRefreshLibrary: lib.refreshLibrary,
    onError: lib.setErrorMsg,
    onStatusMessage: lib.setStatusMessage,
  });

  const handleOpenLibrary = useCallback(() => setLibraryOpen(true), []);
  const handleCloseLibrary = useCallback(() => setLibraryOpen(false), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleOpenPasteText = useCallback((initialText = "") => {
    setPasteInitialText(initialText);
    setPasteModalOpen(true);
  }, []);
  const handleClosePasteText = useCallback(() => {
    setPasteModalOpen(false);
    setPasteInitialText("");
  }, []);
  const handleZoomVisual = useCallback(
    (idx: number) => setLightboxIndex(idx),
    [],
  );
  const handleCloseLightbox = useCallback(() => setLightboxIndex(null), []);

  const handleSelectArticle = useCallback(
    (id: string) => {
      if (lib.article?.id === id) {
        setLibraryOpen(false);
        return;
      }
      playback.pauseAndFlushProgress();
      setLibraryOpen(false);
      setSettingsOpen(false);
      setLightboxIndex(null);
      router.push(`/read/${encodeURIComponent(id)}`);
    },
    [lib.article?.id, playback, router],
  );

  const handleExtractUrl = useCallback(
    async (rawUrl: string, forceRefresh = false) => {
      const extracted = await lib.extractUrl(rawUrl, forceRefresh);
      if (!extracted) return;

      const sameArticle = lib.article?.id === extracted.id;
      playback.resetForArticle(extracted, null, {});
      setLibraryOpen(false);
      setLightboxIndex(null);

      if (sameArticle) {
        router.refresh();
      } else {
        router.push(`/read/${encodeURIComponent(extracted.id)}`);
      }
    },
    [lib, playback, router],
  );

  const handleCreateFromText = useCallback(
    async (rawText: string, title?: string) => {
      playback.pauseAndFlushProgress();
      const created = await lib.createFromText(rawText, title);
      if (!created) return;

      const sameArticle = lib.article?.id === created.id;
      playback.resetForArticle(created, null, {});
      setPasteModalOpen(false);
      setPasteInitialText("");
      setLibraryOpen(false);
      setLightboxIndex(null);

      if (sameArticle) {
        router.refresh();
      } else {
        router.push(`/read/${encodeURIComponent(created.id)}`);
      }
    },
    [lib, playback, router],
  );

  const handleRefreshArticle = useCallback(
    (url: string) => handleExtractUrl(url, true),
    [handleExtractUrl],
  );

  const handleDeleteArticle = useCallback(
    async (id: string) => {
      const wasActive = lib.article?.id === id;
      const updated = await lib.deleteArticleById(id);
      if (wasActive) {
        playback.resetForArticle(null);
        if (updated.length > 0) {
          router.push(`/read/${encodeURIComponent(updated[0].id)}`);
        } else {
          lib.setArticle(null);
          router.push("/");
        }
      }
    },
    [lib, playback, router],
  );

  const handleGoHome = useCallback(() => {
    playback.pauseAndFlushProgress();
    lib.setErrorMsg(null);
    lib.setStatusMessage(null);
    setLibraryOpen(false);
    setSettingsOpen(false);
    setLightboxIndex(null);
    setPasteModalOpen(false);
    if (lib.article || lib.notFound) {
      lib.setArticle(null);
      router.push("/");
    }
  }, [playback, lib, router]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "BUTTON" ||
          target.tagName === "SELECT" ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        !lib.article ||
        lightboxIndex !== null ||
        settingsOpen ||
        libraryOpen ||
        pasteModalOpen
      ) {
        return;
      }

      const hasArticleVisuals = lib.article.visuals.length > 0;

      if (e.code === "Space") {
        e.preventDefault();
        playback.handleTogglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        playback.handleSkipRelative(-15);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        playback.handleSkipRelative(15);
      } else if (e.key === "1") {
        prefs.handleViewModeChange("split");
      } else if (e.key === "2") {
        prefs.handleViewModeChange(hasArticleVisuals ? "visuals" : "audio");
      } else if (e.key === "3") {
        prefs.handleViewModeChange("audio");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lib.article,
    lightboxIndex,
    settingsOpen,
    libraryOpen,
    pasteModalOpen,
    playback,
    prefs,
  ]);

  // Auth & Allowlist Gate Screen
  if (!isAuthLoaded && !initialArticle && !initialAccessDenied) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--bg)] text-[var(--ink)]">
        <div className="flex items-center gap-2.5 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
          <span>Loading Folio Voice…</span>
        </div>
      </div>
    );
  }

  if (isAuthLoaded && !isSignedIn) {
    return (
      <HomeLanding
        mode="signed-out"
        darkMode={prefs.darkMode}
        onToggleDarkMode={prefs.toggleDarkMode}
      />
    );
  }

  if (lib.accessDeniedMessage) {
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
            {lib.accessDeniedMessage}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3">
            <UserButton />
            <div className="text-left text-xs min-w-0">
              <div className="truncate font-medium text-[var(--ink)]">
                {email || "Signed in"}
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

  const article = lib.article;
  const hasVisuals = Boolean(article && article.visuals.length > 0);
  const effectiveViewMode =
    !hasVisuals && prefs.viewMode === "visuals" ? "split" : prefs.viewMode;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      <audio
        ref={playback.audioRef}
        onLoadedMetadata={playback.handleAudioLoadedMetadata}
        onCanPlay={playback.handleAudioCanPlay}
        onSeeked={playback.handleAudioSeeked}
        onPlaying={playback.handleAudioPlaying}
        onPause={playback.handleAudioPause}
        onEnded={playback.handleAudioEnded}
        onError={playback.handleAudioError}
        preload="auto"
      />

      {(article || lib.notFound) && (
        <TopBar
          urlInput={lib.urlInput}
          onUrlInputChange={lib.setUrlInput}
          onExtractUrl={(raw) => {
            playback.pauseAndFlushProgress();
            router.push(
              "/share?url=" +
                encodeURIComponent(
                  /^https?:\/\//i.test(raw) ? raw : "https://" + raw,
                ),
            );
          }}
          onOpenPasteText={handleOpenPasteText}
          isExtracting={lib.isExtracting}
          viewMode={effectiveViewMode}
          onViewModeChange={prefs.handleViewModeChange}
          hasArticle={Boolean(article)}
          hasVisuals={hasVisuals}
          libraryCount={lib.library.length}
          onOpenLibrary={handleOpenLibrary}
          onOpenSettings={handleOpenSettings}
          onGoHome={handleGoHome}
          darkMode={prefs.darkMode}
          onToggleDarkMode={prefs.toggleDarkMode}
          currentVoice={playback.device ? "Device" : prefs.voice}
        />
      )}

      {lib.errorMsg && (
        <div className="z-20 border-b border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{lib.errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => lib.setErrorMsg(null)}
              className="font-medium underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="relative flex-1 min-h-0 overflow-hidden">
        {lib.isExtracting && !article ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] mb-4">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              Reading page &amp; capturing interactive charts…
            </h2>
            <p className="mt-2 max-w-md text-sm text-[var(--ink-muted)]">
              Rendering the full website in headless Chromium so SVG graphs,
              loss curves, and figures stay crisp and synced.
            </p>
          </div>
        ) : lib.notFound && !article ? (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-subtle)]">
              <BookOpen className="h-6 w-6" />
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              Article not found
            </h2>
            <p className="mt-2 max-w-md text-sm text-[var(--ink-muted)]">
              This article may have been deleted from your library or the link
              is invalid.
            </p>
            <button
              type="button"
              onClick={handleGoHome}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
          </div>
        ) : !article ? (
          <HomeLanding
            mode="signed-in"
            darkMode={prefs.darkMode}
            onToggleDarkMode={prefs.toggleDarkMode}
            library={lib.library}
            owner={owner}
            onRefresh={lib.refreshLibrary}
            onSelectArticle={handleSelectArticle}
            onOpenLibrary={handleOpenLibrary}
          />
        ) : (
          <div className="h-full w-full">
            {effectiveViewMode === "split" && (
              <div
                className={`flex flex-col lg:grid h-full w-full ${
                  hasVisuals
                    ? "lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]"
                    : "lg:grid-cols-1"
                }`}
              >
                {hasVisuals && (
                  <MobileVisualTray
                    visuals={article.visuals}
                    displayedVisualId={playback.displayedVisualId}
                    syncedVisualId={playback.syncedVisualId}
                    isManualOverride={playback.isManualOverride}
                    isPlaying={playback.isPlaying}
                    onSelectVisual={playback.handleSelectVisual}
                    onResumeSync={playback.handleResumeSync}
                    onZoomVisual={handleZoomVisual}
                  />
                )}

                <div
                  className={`min-h-0 flex-1 lg:h-full overflow-hidden ${
                    hasVisuals ? "lg:border-r border-[var(--border)]" : ""
                  }`}
                >
                  <TextPane
                    article={article}
                    activeSectionIndex={playback.activeSectionIndex}
                    activeBlockId={playback.activeBlockId}
                    activeWordIndexInBlock={
                      playback.activeTiming.wordIndexInBlock
                    }
                    upcomingBlockId={
                      playback.activeTiming.inPauseBeforeNext
                        ? playback.activeTiming.nextBlockId
                        : null
                    }
                    upcomingWordIndexInBlock={
                      playback.activeTiming.inPauseBeforeNext
                        ? playback.activeTiming.nextWordIndexInBlock
                        : null
                    }
                    isPlaying={playback.isPlaying}
                    autoScroll={prefs.autoScroll}
                    sectionAudioMap={playback.sectionAudioMap}
                    generatingSections={playback.generatingSections}
                    onBlockClick={playback.handleBlockClick}
                    onSelectSection={playback.handleSelectSection}
                    onSelectVisual={playback.handleSelectVisual}
                    showInlineVisualChips={hasVisuals}
                    isWideCanvas={!hasVisuals}
                  />
                </div>

                {hasVisuals && (
                  <div className="hidden lg:block h-full overflow-hidden">
                    <VisualStage
                      visuals={article.visuals}
                      displayedVisualId={playback.displayedVisualId}
                      syncedVisualId={playback.syncedVisualId}
                      isManualOverride={playback.isManualOverride}
                      onSelectVisual={playback.handleSelectVisual}
                      onResumeSync={playback.handleResumeSync}
                      onZoomVisual={handleZoomVisual}
                      onJumpToVisualContext={playback.handleJumpToVisualContext}
                      isPlaying={playback.isPlaying}
                    />
                  </div>
                )}
              </div>
            )}

            {effectiveViewMode === "visuals" && hasVisuals && (
              <VisualStage
                visuals={article.visuals}
                displayedVisualId={playback.displayedVisualId}
                syncedVisualId={playback.syncedVisualId}
                isManualOverride={playback.isManualOverride}
                onSelectVisual={playback.handleSelectVisual}
                onResumeSync={playback.handleResumeSync}
                onZoomVisual={handleZoomVisual}
                onJumpToVisualContext={playback.handleJumpToVisualContext}
                expanded
                activeBlock={playback.activeBlock}
                activeWordIndexInBlock={playback.activeTiming.wordIndexInBlock}
                upcomingWordIndexInBlock={
                  playback.activeTiming.inPauseBeforeNext &&
                  playback.activeTiming.nextBlockId === playback.activeBlock?.id
                    ? playback.activeTiming.nextWordIndexInBlock
                    : null
                }
                onWordClick={playback.handleBlockClick}
                isPlaying={playback.isPlaying}
              />
            )}

            {effectiveViewMode === "audio" && (
              <AudioFocusView
                article={article}
                activeSectionIndex={playback.activeSectionIndex}
                activeBlock={playback.activeBlock}
                activeBlockId={playback.activeBlockId}
                activeWordIndexInBlock={playback.activeTiming.wordIndexInBlock}
                upcomingBlockId={
                  playback.activeTiming.inPauseBeforeNext
                    ? playback.activeTiming.nextBlockId
                    : null
                }
                upcomingWordIndexInBlock={
                  playback.activeTiming.inPauseBeforeNext
                    ? playback.activeTiming.nextWordIndexInBlock
                    : null
                }
                isPlaying={playback.isPlaying}
                autoScroll={prefs.autoScroll}
                sectionAudioMap={playback.sectionAudioMap}
                generatingSections={playback.generatingSections}
                currentVoice={playback.device ? "Device" : prefs.voice}
                currentModel={prefs.model}
                onSelectSection={playback.handleSelectSection}
                onWordClick={playback.handleBlockClick}
              />
            )}
          </div>
        )}
      </main>

      {article && (
        <PlayerDock
          article={article}
          hasVisuals={hasVisuals}
          activeSectionIndex={playback.activeSectionIndex}
          currentSectionAudio={playback.currentSectionAudio}
          isPlaying={playback.isPlaying}
          isGeneratingCurrent={playback.isGeneratingCurrent}
          preparingNext={Boolean(playback.generatingSections[playback.activeSectionIndex + 1])}
          device={playback.device}
          deviceSupported={playback.deviceSupported}
          switchVoice={playback.switchVoice}
          precise={prefs.enableWordAlignment}
          currentTime={playback.displayTime}
          duration={
            playback.duration || playback.currentSectionAudio?.duration || 0
          }
          playbackRate={prefs.playbackRate}
          currentVoice={playback.device ? "Device" : prefs.voice}
          statusMessage={lib.statusMessage}
          viewMode={effectiveViewMode}
          onViewModeChange={prefs.handleViewModeChange}
          onTogglePlay={playback.handleTogglePlay}
          onSeek={playback.handleSeek}
          onSkipRelative={playback.handleSkipRelative}
          onPrevSection={playback.handlePrevSection}
          onNextSection={playback.handleNextSection}
          onCyclePlaybackRate={prefs.handleCyclePlaybackRate}
          onOpenSettings={handleOpenSettings}
        />
      )}

      <LibraryDrawer
        open={libraryOpen}
        articles={lib.library}
        activeArticleId={article?.id || null}
        onClose={handleCloseLibrary}
        onSelectArticle={handleSelectArticle}
        onRefreshArticle={handleRefreshArticle}
        onDeleteArticle={handleDeleteArticle}
        onToggleBookmark={lib.toggleBookmark}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={handleCloseSettings}
        voice={prefs.voice}
        model={prefs.model}
        style={prefs.style}
        onApplyAudioSettings={prefs.handleApplyAudioSettings}
        enableWordAlignment={prefs.enableWordAlignment}
        onToggleWordAlignment={prefs.handleToggleWordAlignment}
        autoScroll={prefs.autoScroll}
        onToggleAutoScroll={prefs.handleToggleAutoScroll}
        onPreviewStart={playback.handlePreviewStart}
      />

      <PasteTextModal
        open={pasteModalOpen}
        initialText={pasteInitialText}
        isSubmitting={lib.isExtracting}
        onClose={handleClosePasteText}
        onSubmit={handleCreateFromText}
      />

      {article && (
        <LightboxModal
          visuals={article.visuals}
          activeIndex={lightboxIndex}
          onClose={handleCloseLightbox}
          onNavigate={setLightboxIndex}
        />
      )}
    </div>
  );
}
