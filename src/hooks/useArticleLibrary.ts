"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ArticleSummary,
  ExtractedArticle,
  UserReadingProgress,
} from "@/types/article";

interface UseArticleLibraryOptions {
  isAuthenticated: boolean;
  initialLibrary?: ArticleSummary[];
  initialArticle?: ExtractedArticle | null;
  initialNotFound?: boolean;
  initialAccessDenied?: string | null;
}

export function useArticleLibrary({
  isAuthenticated,
  initialLibrary,
  initialArticle = null,
  initialNotFound = false,
  initialAccessDenied = null,
}: UseArticleLibraryOptions) {
  const [library, setLibrary] = useState<ArticleSummary[]>(
    initialLibrary ?? []
  );
  const [article, setArticle] = useState<ExtractedArticle | null>(
    initialArticle
  );
  const [urlInput, setUrlInput] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(
    initialAccessDenied
  );
  const [notFound, setNotFound] = useState<boolean>(initialNotFound);

  const hydratedLibraryRef = useRef(initialLibrary !== undefined);

  // Sync SSR article prop changes on route navigation (/ <-> /read/[id])
  useEffect(() => {
    setArticle(initialArticle);
    setNotFound(initialNotFound);
  }, [initialArticle, initialNotFound]);

  useEffect(() => {
    if (initialLibrary !== undefined) {
      setLibrary(initialLibrary);
      hydratedLibraryRef.current = true;
    }
  }, [initialLibrary]);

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

  // Load library once authenticated if not already hydrated from SSR
  useEffect(() => {
    if (!isAuthenticated) return;
    if (hydratedLibraryRef.current) return;
    hydratedLibraryRef.current = true;
    refreshLibrary();
  }, [isAuthenticated, refreshLibrary]);

  const fetchArticleById = useCallback(
    async (
      id: string
    ): Promise<{
      article: ExtractedArticle;
      progress: UserReadingProgress | null;
    } | null> => {
      setErrorMsg(null);
      setNotFound(false);
      try {
        const res = await fetch(`/api/articles/${encodeURIComponent(id)}`);
        if (res.status === 403) {
          const d = await res.json().catch(() => ({}));
          setAccessDeniedMessage(
            d.error || "Your account is not on the invite allowlist."
          );
          return null;
        }
        if (res.status === 404) {
          setNotFound(true);
          return null;
        }
        if (!res.ok) throw new Error("Failed to load article from library");
        const data = (await res.json()) as {
          article: ExtractedArticle;
          progress?: UserReadingProgress | null;
        };
        setArticle(data.article);
        setUrlInput("");
        setStatusMessage(null);
        return {
          article: data.article,
          progress: data.progress ?? null,
        };
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to load article"
        );
        return null;
      }
    },
    []
  );

  const extractUrl = useCallback(
    async (
      rawUrl: string,
      forceRefresh = false
    ): Promise<ExtractedArticle | null> => {
      setErrorMsg(null);
      setNotFound(false);
      setIsExtracting(true);
      setStatusMessage("Rendering page & capturing interactive charts…");

      try {
        const res = await fetch("/api/articles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: rawUrl, forceRefresh }),
        });
        const data = await res.json();
        if (res.status === 403) {
          setAccessDeniedMessage(
            data.error || "Your account is not on the invite allowlist."
          );
          return null;
        }
        if (!res.ok) {
          throw new Error(data.error || "Extraction failed");
        }
        const extracted = data.article as ExtractedArticle;
        setArticle(extracted);
        setUrlInput("");
        setStatusMessage(null);
        refreshLibrary();
        return extracted;
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Could not load this URL"
        );
        setStatusMessage(null);
        return null;
      } finally {
        setIsExtracting(false);
      }
    },
    [refreshLibrary]
  );

  const createFromText = useCallback(
    async (
      rawText: string,
      title?: string
    ): Promise<ExtractedArticle | null> => {
      setErrorMsg(null);
      setNotFound(false);
      setIsExtracting(true);
      setStatusMessage("Formatting pasted text for reading…");

      try {
        const res = await fetch("/api/articles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: rawText,
            ...(title?.trim() ? { title: title.trim() } : {}),
          }),
        });
        const data = await res.json();
        if (res.status === 403) {
          setAccessDeniedMessage(
            data.error || "Your account is not on the invite allowlist."
          );
          return null;
        }
        if (!res.ok) {
          throw new Error(data.error || "Could not prepare pasted text");
        }
        const created = data.article as ExtractedArticle;
        setArticle(created);
        setUrlInput("");
        setStatusMessage(null);
        refreshLibrary();
        return created;
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Could not load pasted text"
        );
        setStatusMessage(null);
        return null;
      } finally {
        setIsExtracting(false);
      }
    },
    [refreshLibrary]
  );

  const deleteArticleById = useCallback(
    async (id: string): Promise<ArticleSummary[]> => {
      await fetch(`/api/articles/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return refreshLibrary();
    },
    [refreshLibrary]
  );

  const toggleBookmark = useCallback(async (id: string) => {
    let nextValue = true;
    setLibrary((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        nextValue = !item.isBookmarked;
        return { ...item, isBookmarked: nextValue };
      })
    );
    try {
      await fetch(`/api/articles/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isBookmarked: nextValue }),
      });
    } catch {
      // Revert on failure
      setLibrary((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, isBookmarked: !nextValue } : item
        )
      );
    }
  }, []);

  return {
    library,
    article,
    setArticle,
    urlInput,
    setUrlInput,
    isExtracting,
    errorMsg,
    setErrorMsg,
    statusMessage,
    setStatusMessage,
    accessDeniedMessage,
    setAccessDeniedMessage,
    notFound,
    refreshLibrary,
    fetchArticleById,
    extractUrl,
    createFromText,
    deleteArticleById,
    toggleBookmark,
  };
}
