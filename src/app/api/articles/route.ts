import { NextResponse } from "next/server";
import { checkAndRecordUsage, requireAuthorizedUser } from "@/lib/auth";
import { listArticles } from "@/lib/cache";
import { extractArticleFromUrl } from "@/lib/extractor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const articles = await listArticles(authResult.user.userId);
    return NextResponse.json({ articles, userEmail: authResult.user.email });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list articles" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const body = (await request.json()) as {
      url?: string;
      forceRefresh?: boolean;
    };
    const url = body?.url?.trim();
    if (!url) {
      return NextResponse.json(
        { error: "Please provide a valid URL." },
        { status: 400 }
      );
    }

    const quota = await checkAndRecordUsage(
      authResult.user.userId,
      "extract",
      30
    );
    if (!quota.allowed) {
      return NextResponse.json(
        { error: "Daily article extraction limit reached (30/day)." },
        { status: 429 }
      );
    }

    const article = await extractArticleFromUrl(url, {
      forceRefresh: Boolean(body.forceRefresh),
      userId: authResult.user.userId,
    });

    return NextResponse.json({ article });
  } catch (err) {
    console.error("[POST /api/articles] Extraction error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to extract article from URL",
      },
      { status: 500 }
    );
  }
}
