import { ReaderWorkspace } from "@/components/ReaderWorkspace";
import { getServerAuthorizedUser } from "@/lib/auth";
import { getUserPreferences, listArticles } from "@/lib/cache";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const authResult = await getServerAuthorizedUser();

  if (authResult.status === "forbidden" || authResult.status === "misconfigured") {
    return <ReaderWorkspace initialAccessDenied={authResult.error} />;
  }

  if (authResult.status !== "ok") {
    return <ReaderWorkspace />;
  }

  const [library, preferences] = await Promise.all([
    listArticles(authResult.user.userId).catch(() => []),
    getUserPreferences(authResult.user.userId).catch(() => null),
  ]);

  return (
    <ReaderWorkspace
      initialLibrary={library}
      initialPreferences={preferences}
      initialArticle={null}
    />
  );
}
