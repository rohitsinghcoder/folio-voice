import { after, NextResponse } from "next/server";
import { checkAndRecordUsage, requireAuthorizedUser } from "@/lib/auth";
import {
  loadAllCachedSectionAudio,
  loadArticle,
  loadCachedSectionAudio,
} from "@/lib/cache";
import {
  getOrGenerateSectionAudio,
  hasInFlightSectionAudio,
} from "@/lib/tts";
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
  const { searchParams } = new URL(request.url);
  const voice = searchParams.get("voice") || DEFAULT_VOICE;
  const model = (searchParams.get("model") ||
    DEFAULT_TTS_MODEL) as GeminiTtsModelId;
  const style = (searchParams.get("style") || "editorial") as NarrationStyleId;

  // Fast single-section lookup (used to poll for upgraded background word alignment)
  const sectionParam = searchParams.get("sectionIndex");
  if (sectionParam !== null) {
    const secIdx = Number(sectionParam);
    if (!Number.isInteger(secIdx) || secIdx < 0) {
      return NextResponse.json(
        { error: "Invalid sectionIndex" },
        { status: 400 }
      );
    }
    const audio = await loadCachedSectionAudio(id, secIdx, voice, model, style);
    return NextResponse.json({ audio });
  }

  const article = await loadArticle(id);
  if (!article) {
    return NextResponse.json({ error: "Article not found" }, { status: 404 });
  }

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
      waitForAlignment?: boolean;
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
    const forceRegenerate = Boolean(body.forceRegenerate);

    // Return cached immediately (avoids redundant double DB lookup)
    if (!forceRegenerate) {
      const cached = await loadCachedSectionAudio(
        id,
        sectionIndex,
        voice,
        model,
        style
      );
      if (!cached && model === "gemini-3.8-flash-tts") {
        const fallback = await loadCachedSectionAudio(id,sectionIndex,voice,"gemini-3.8-flash-lite-tts",style);
        if (fallback) return NextResponse.json({audio:fallback});
      }
      if (cached) {
        return NextResponse.json({ audio: cached });
      }
    }

    // Only charge daily quota when we're actually starting a new synthesis (not deduping an in-flight call)
    if (!hasInFlightSectionAudio(id, sectionIndex, voice, model, style)) {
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
      enableWordAlignment: body.enableWordAlignment === true,
      forceRegenerate,
      waitForAlignment: body.waitForAlignment !== false,
      scheduleBackground: (fn) => after(fn),
      skipCacheLookup: true,
    });

    return NextResponse.json({ audio });
  } catch (err) {
    console.error("[POST /api/articles/[id]/audio] Error:", err);
    const message =
      err instanceof Error ? err.message : "Failed to synthesize audio";
    const status = /429|quota|rate limit|resource_exhausted/i.test(message) ? 429 : 500;
    if (status === 429) return NextResponse.json({error:"Gemini speech limit reached. Choose Device voice or play a saved chapter."},{status});
    return NextResponse.json({ error: message }, { status });
  }
}
