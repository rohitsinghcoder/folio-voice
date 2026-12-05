import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/lib/auth";
import {
  deleteArticle,
  getUserProgress,
  linkArticleToUser,
  loadArticle,
  updateUserArticleFlags,
} from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  const article = await loadArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  await linkArticleToUser(id, authResult.user.userId);
  const progress = await getUserProgress(authResult.user.userId, id);

  return NextResponse.json({ article, progress });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      isBookmarked?: boolean;
      isArchived?: boolean;
    };
    await updateUserArticleFlags(authResult.user.userId, id, {
      isBookmarked:
        typeof body.isBookmarked === "boolean" ? body.isBookmarked : undefined,
      isArchived:
        typeof body.isArchived === "boolean" ? body.isArchived : undefined,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update article" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  const deleted = await deleteArticle(id, authResult.user.userId);
  if (!deleted) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
