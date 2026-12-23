"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SignInButton, useAuth } from "@clerk/nextjs";
import {
  AlertCircle,
  ArrowLeft,
  AudioLines,
  Loader2,
  Lock,
} from "lucide-react";

interface ShareImportClientProps {
  sharedUrl: string | null;
  sharedText?: string | null;
  sharedTitle?: string;
}

export function ShareImportClient(props: ShareImportClientProps) {
  if (
    process.env.NODE_ENV === "development" &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  ) {
    return <Importer {...props} isLoaded isSignedIn />;
  }
  return <AuthenticatedImporter {...props} />;
}

function AuthenticatedImporter(props: ShareImportClientProps) {
  const { isLoaded, isSignedIn } = useAuth();
  return <Importer {...props} isLoaded={isLoaded} isSignedIn={!!isSignedIn} />;
}

function Importer({
  isLoaded,
  isSignedIn,
  sharedUrl,
  sharedText,
  sharedTitle,
}: ShareImportClientProps & { isLoaded: boolean; isSignedIn: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const startedRef = useRef(false);
  const hasPayload = Boolean(sharedUrl || sharedText);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !hasPayload || startedRef.current) return;
    startedRef.current = true;
    setIsImporting(true);
    setError(null);

    if (sharedUrl) {
      try {
        // Transfer the URL once in this tab. Folio shares its normal import
        // path with the share target and never needs to refetch the first article.
        sessionStorage.setItem("folio-incoming-link", sharedUrl);
        router.replace("/");
      } catch {
        setError(
          "Browser storage is unavailable. Open Folio and paste this link.",
        );
        setIsImporting(false);
      }
      return;
    }

    if (sharedText) {
      void fetch("/api/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sharedText,
          ...(sharedTitle?.trim() ? { title: sharedTitle.trim() } : {}),
        }),
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.article?.id) {
            throw new Error(data.error || "Could not prepare shared text.");
          }
          router.replace(`/read/${encodeURIComponent(data.article.id)}`);
        })
        .catch((err) => {
          setError(
            err instanceof Error ? err.message : "Could not import shared text.",
          );
          setIsImporting(false);
        });
    }
  }, [isLoaded, isSignedIn, hasPayload, sharedUrl, sharedText, sharedTitle, router]);

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--bg)] px-6 text-center text-[var(--ink)]">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          {isImporting ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : error ? (
            <AlertCircle className="h-6 w-6 text-red-600 dark:text-red-400" />
          ) : (
            <AudioLines className="h-6 w-6" />
          )}
        </div>

        {!hasPayload ? (
          <>
            <h1 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              Nothing to import
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              The shared item did not contain a link or text. Paste a URL or
              text from Folio Voice Home instead.
            </p>
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Go to Home</span>
            </button>
          </>
        ) : !isLoaded ? (
          <>
            <h1 className="font-serif text-xl font-semibold text-[var(--ink)]">
              Opening Folio Voice…
            </h1>
            <p className="mt-2 truncate font-mono text-xs text-[var(--ink-subtle)]">
              {sharedUrl || sharedText?.slice(0, 90)}
            </p>
          </>
        ) : !isSignedIn ? (
          <>
            <h1 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              {sharedUrl
                ? "Sign in to read shared article"
                : "Sign in to listen to shared text"}
            </h1>
            {sharedTitle && (
              <p className="mt-2 text-sm font-medium text-[var(--ink)]">
                {sharedTitle}
              </p>
            )}
            <p className="mt-1 truncate font-mono text-xs text-[var(--ink-subtle)]">
              {sharedUrl || sharedText?.slice(0, 90)}
            </p>
            <div className="mt-6">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-[var(--accent-ink)] shadow-xs transition hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  <Lock className="h-4 w-4" />
                  <span>Sign in &amp; import</span>
                </button>
              </SignInButton>
            </div>
          </>
        ) : error ? (
          <>
            <h1 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              Couldn&apos;t import link
            </h1>
            <p className="mt-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
            <p className="mt-2 truncate font-mono text-[11px] text-[var(--ink-subtle)]">
              {sharedUrl}
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  startedRef.current = false;
                  setError(null);
                  router.refresh();
                  window.location.reload();
                }}
                className="rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => router.replace("/")}
                className="rounded-full border border-[var(--border-strong)] px-4 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer"
              >
                Back to Home
              </button>
            </div>
          </>
        ) : (
          <>
            <h1 className="font-serif text-2xl font-semibold text-[var(--ink)]">
              {sharedUrl ? "Importing shared article…" : "Preparing shared text…"}
            </h1>
            {sharedTitle && (
              <p className="mt-2 text-sm font-medium text-[var(--ink)]">
                {sharedTitle}
              </p>
            )}
            <p className="mt-1.5 truncate font-mono text-xs text-[var(--ink-subtle)]">
              {sharedUrl || sharedText?.slice(0, 90)}
            </p>
            <p className="mt-3 text-xs text-[var(--ink-muted)]">
              {sharedUrl
                ? "Capturing text and high-DPI charts so you can start listening right away."
                : "Formatting chapters so you can start listening with word highlights right away."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
