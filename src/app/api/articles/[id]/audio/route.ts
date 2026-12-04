import { NextResponse } from "next/server";
import { checkAndRecordUsage, requireAuthorizedUser } from "@/lib/auth";
import {
  loadAllCachedSectionAudio,
  loadArticle,
  loadCachedSectionAudio,
} from "@/lib/cache";
import { getOrGenerateSectionAudio } from "@/lib/tts";
import {
  DEFAULT_TTS_MODEL,
  DEFAULT_VOICE,
  type GeminiTtsModelId,
  type NarrationStyleId,
} from "@/lib/voices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  const { id } = await context.params;
  const article = await loadArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

  const { searchParams } = new URL(request.url);
  const voice = searchParams.get("voice") || DEFAULT_VOICE;
  const model = (searchParams.get("model") ||
    DEFAULT_TTS_MODEL) as GeminiTtsModelId;
  const style = (searchParams.get("style") || "editorial") as NarrationStyleId;

  const cached = await loadAllCachedSectionAudio(
    id,
    voice,
    model,
    style,
    article.sections.length
  );

  return NextResponse.json({ cached });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const { id } = await context.params;
    const article = await loadArticle(id);
    if (!article) {
      return NextResponse.json({ error: "Article not found" }, { status: 404 });
    }

    const body = (await request.json()) as {
      sectionIndex?: number;
      voice?: string;
      model?: GeminiTtsModelId;
      style?: NarrationStyleId;
      enableWordAlignment?: boolean;
      forceRegenerate?: boolean;
    };

    const sectionIndex = Number(body.sectionIndex ?? 0);
    if (
      !Number.isInteger(sectionIndex) ||
      sectionIndex < 0 ||
      sectionIndex >= article.sections.length
    ) {
      return NextResponse.json(
        { error: "Invalid sectionIndex" },
        { status: 400 }
      );
    }

    const voice = body.voice || DEFAULT_VOICE;
    const model = body.model || DEFAULT_TTS_MODEL;
    const style = body.style || "editorial";

    // Only count against daily quota if this section is not already cached
    const alreadyCached = body.forceRegenerate
      ? null
      : await loadCachedSectionAudio(id, sectionIndex, voice, model, style);

    if (!alreadyCached) {
      const quota = await checkAndRecordUsage(
        authResult.user.userId,
        "tts_section",
        80,
        article.sections[sectionIndex]?.charCount || 0
      );
      if (!quota.allowed) {
        return NextResponse.json(
          { error: "Daily narration synthesis limit reached (80 chapters/day)." },
          { status: 429 }
        );
      }
    }

    const audio = await getOrGenerateSectionAudio({
      article,
      sectionIndex,
      voice,
      model,
      style,
      enableWordAlignment: body.enableWordAlignment !== false,
      forceRegenerate: Boolean(body.forceRegenerate),
    });

    return NextResponse.json({ audio });
  } catch (err) {
    console.error("[POST /api/articles/[id]/audio] Error:", err);
    const message =
      err instanceof Error ? err.message : "Failed to synthesize audio";
    const status = /429|quota|rate/i.test(message) ? 429 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
