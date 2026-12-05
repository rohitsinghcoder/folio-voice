import type { Metadata } from "next";
import { ReaderWorkspace } from "@/components/ReaderWorkspace";
import { getServerAuthorizedUser } from "@/lib/auth";
import {
  getUserPreferences,
  getUserProgress,
  linkArticleToUser,
  listArticles,
  loadAllCachedSectionAudio,
  loadArticle,
} from "@/lib/cache";
import { DEFAULT_TTS_MODEL, DEFAULT_VOICE } from "@/lib/voices";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const authResult = await getServerAuthorizedUser();
  if (authResult.status !== "ok") {
    return { title: "Folio Voice — Interactive Visual Article Reader" };
  }
  const { id } = await params;
  const article = await loadArticle(id).catch(() => null);
  if (!article) {
    return { title: "Article Not Found — Folio Voice" };
  }
  return {
    title: `${article.title} — Folio Voice`,
    description: article.excerpt || `${article.domain} · ${article.estimatedMinutes} min listen`,
  };
}

export default async function ReadArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const authResult = await getServerAuthorizedUser();

  if (authResult.status === "forbidden" || authResult.status === "misconfigured") {
    return <ReaderWorkspace initialAccessDenied={authResult.error} />;
  }

  if (authResult.status !== "ok") {
    return <ReaderWorkspace />;
  }

  const userId = authResult.user.userId;

  const [article, library, preferences, progress] = await Promise.all([
    loadArticle(id).catch(() => null),
    listArticles(userId).catch(() => []),
    getUserPreferences(userId).catch(() => null),
    getUserProgress(userId, id).catch(() => null),
  ]);

  if (!article) {
    return (
      <ReaderWorkspace
        initialLibrary={library}
        initialPreferences={preferences}
        initialArticle={null}
        initialNotFound
      />
    );
  }

  const voice = preferences?.voice || DEFAULT_VOICE;
  const model = preferences?.model || DEFAULT_TTS_MODEL;
  const style = preferences?.style || "editorial";

  const [, cachedAudio] = await Promise.all([
    linkArticleToUser(id, userId).catch(() => {}),
    loadAllCachedSectionAudio(
      id,
      voice,
      model,
      style,
      article.sections.length
    ).catch(() => ({})),
  ]);

  return (
    <ReaderWorkspace
      key={article.id}
      initialLibrary={library}
      initialPreferences={preferences}
      initialArticle={article}
      initialProgress={progress}
      initialSectionAudio={cachedAudio}
    />
  );
}
