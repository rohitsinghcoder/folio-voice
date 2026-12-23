import { NextResponse } from "next/server";
import { checkAndRecordUsage, requireAuthorizedUser } from "@/lib/auth";
import {
  articleIdFromUrl,
  linkArticleToUser,
  listArticles,
  loadArticle,
  normalizeUrl,
} from "@/lib/cache";
import { extractArticleFromUrl } from "@/lib/extractor";
import { createArticleFromText } from "@/lib/text-article";
import { assertSafePublicUrlWithDns } from "@/lib/url-safety-server";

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
      text?: string;
      title?: string;
      forceRefresh?: boolean;
    };

    const rawUrl = body?.url?.trim();
    const rawText = typeof body?.text === "string" ? body.text : undefined;

    if (!rawUrl && rawText !== undefined) {
      try {
        const article = await createArticleFromText({
          text: rawText,
          title: typeof body.title === "string" ? body.title : undefined,
          userId: authResult.user.userId,
        });
        return NextResponse.json({ article });
      } catch (err) {
        return NextResponse.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Please paste readable text to continue.",
          },
          { status: 400 }
        );
      }
    }

    if (!rawUrl) {
      return NextResponse.json(
        { error: "Please provide a valid URL or pasted text." },
        { status: 400 }
      );
    }

    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeUrl(rawUrl);
      await assertSafePublicUrlWithDns(normalizedUrl);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Please provide a valid public HTTP(S) URL.",
        },
        { status: 400 }
      );
    }

    const forceRefresh = Boolean(body.forceRefresh);

    // Check cache BEFORE charging daily extraction quota so re-opening cached URLs is free
    if (!forceRefresh) {
      const articleId = articleIdFromUrl(normalizedUrl);
      const cached = await loadArticle(articleId);
      if (cached && cached.blocks.length > 0) {
        await linkArticleToUser(articleId, authResult.user.userId);
        return NextResponse.json({ article: cached });
      }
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

    const article = await extractArticleFromUrl(normalizedUrl, {
      forceRefresh,
      userId: authResult.user.userId,
      skipDnsCheck: true,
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
