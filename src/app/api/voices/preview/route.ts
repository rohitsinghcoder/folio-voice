import * as fs from "node:fs";
import * as path from "node:path";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getDb, hasDatabase } from "@/db";
import { voicePreviews } from "@/db/schema";
import { encodeWavToM4a } from "@/lib/audio-encode";
import { requireAuthorizedUser } from "@/lib/auth";
import { ensureDir } from "@/lib/cache";
import { isCloudBlobEnabled, uploadMediaBuffer } from "@/lib/media-storage";
import {
  DEFAULT_TTS_MODEL,
  DEFAULT_VOICE,
  GEMINI_TTS_MODELS,
  NARRATION_STYLES,
  VOICE_OPTIONS,
  type GeminiTtsModelId,
  type NarrationStyleId,
} from "@/lib/voices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PREVIEW_DIR = path.join(process.cwd(), "data", "voice-previews");
const inFlight = new Map<string, Promise<{ url?: string; buffer?: Buffer; mimeType: string }>>();

function sanitize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9_-]/g, "");
}

function makeCacheKey(
  voice: string,
  model: GeminiTtsModelId,
  styleId: NarrationStyleId
): string {
  return `${sanitize(voice)}-${sanitize(model)}-${sanitize(styleId)}`;
}

async function generatePreviewBuffer(
  voice: string,
  model: GeminiTtsModelId,
  styleId: NarrationStyleId
): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in environment variables");
  }

  const stylePreset =
    NARRATION_STYLES.find((s) => s.id === styleId) ?? NARRATION_STYLES[0];
  const sampleLine = `Hi, I'm ${voice}. Ready to narrate your next AI research post.`;

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });

  const makeCall = (targetModel: GeminiTtsModelId) =>
    client.interactions.create({
      model: targetModel,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: sampleLine,
              annotations: [
                {
                  type: "speech_metadata",
                  style: stylePreset.prompt,
                },
              ],
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [{ voice }],
      },
    } as any);

  let interaction: any;
  try {
    interaction = await makeCall(model);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      model === "gemini-3.8-flash-tts" &&
      /429|quota|rate limit|resource_exhausted/i.test(msg)
    ) {
      interaction = await makeCall("gemini-3.8-flash-lite-tts");
    } else {
      throw err;
    }
  }

  const outputAudio = interaction?.output_audio;
  if (!outputAudio?.data) {
    throw new Error("Gemini TTS returned no preview audio.");
  }

  return Buffer.from(outputAudio.data, "base64");
}

export async function GET(request: Request) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const { searchParams } = new URL(request.url);
    const requestedModel = searchParams.get("model") || DEFAULT_TTS_MODEL;
    const requestedStyle = searchParams.get("style") || "editorial";

    const validModel =
      GEMINI_TTS_MODELS.find((m) => m.id === requestedModel)?.id ??
      DEFAULT_TTS_MODEL;
    const validStyle =
      NARRATION_STYLES.find((s) => s.id === requestedStyle)?.id ?? "editorial";

    // Status query: return direct CDN URLs for all pre-computed instant voice samples
    if (searchParams.get("status") === "1") {
      if (hasDatabase()) {
        const db = getDb();
        const allRows = await db
          .select({
            voice: voicePreviews.voice,
            model: voicePreviews.model,
            style: voicePreviews.style,
            audioUrl: voicePreviews.audioUrl,
          })
          .from(voicePreviews);

        const cachedUrls: Record<string, string> = {};
        const allCachedUrls: Record<string, string> = {};
        for (const r of allRows) {
          allCachedUrls[`${r.voice}|${r.model}|${r.style}`] = r.audioUrl;
          const anyModelKey = `${r.voice}|*|${r.style}`;
          if (!allCachedUrls[anyModelKey] || r.model === validModel) {
            allCachedUrls[anyModelKey] = r.audioUrl;
          }
          if (r.style === validStyle) {
            // Exact model match takes precedence over cross-model fallback preview
            if (!cachedUrls[r.voice] || r.model === validModel) {
              cachedUrls[r.voice] = r.audioUrl;
            }
          }
        }
        return NextResponse.json({
          cachedVoices: Object.keys(cachedUrls),
          cachedUrls,
          allCachedUrls,
        });
      }

      ensureDir(PREVIEW_DIR);
      const cachedVoices: string[] = [];
      for (const v of VOICE_OPTIONS) {
        const key = makeCacheKey(v.id, validModel, validStyle);
        if (
          fs.existsSync(path.join(PREVIEW_DIR, `${key}.m4a`)) ||
          fs.existsSync(path.join(PREVIEW_DIR, `${key}.wav`))
        ) {
          cachedVoices.push(v.id);
        }
      }
      return NextResponse.json({ cachedVoices, cachedUrls: {}, allCachedUrls: {} });
    }

    const requestedVoice = searchParams.get("voice") || DEFAULT_VOICE;
    const validVoice = VOICE_OPTIONS.find((v) => v.id === requestedVoice);
    if (!validVoice) {
      return NextResponse.json({ error: "Unknown voice" }, { status: 400 });
    }

    const cacheKey = makeCacheKey(validVoice.id, validModel, validStyle);

    // 1) Check Neon DB cache first (redirects straight to edge CDN URL!)
    if (hasDatabase()) {
      const db = getDb();
      const rows = await db
        .select()
        .from(voicePreviews)
        .where(eq(voicePreviews.cacheKey, cacheKey))
        .limit(1);
      if (rows[0]?.audioUrl) {
        return NextResponse.redirect(rows[0].audioUrl, { status: 302 });
      }
      // Cross-model reuse: the 30 Gemini voices are identical across 3.8 Flash & Flash-Lite
      if (searchParams.get("strict") !== "1") {
        const fallbackRows = await db
          .select()
          .from(voicePreviews)
          .where(
            and(
              eq(voicePreviews.voice, validVoice.id),
              eq(voicePreviews.style, validStyle)
            )
          )
          .limit(1);
        if (fallbackRows[0]?.audioUrl) {
          return NextResponse.redirect(fallbackRows[0].audioUrl, {
            status: 302,
          });
        }
      }
    } else {
      ensureDir(PREVIEW_DIR);
      for (const ext of ["m4a", "wav"] as const) {
        const fp = path.join(PREVIEW_DIR, `${cacheKey}.${ext}`);
        if (fs.existsSync(fp)) {
          const buf = fs.readFileSync(fp);
          return new NextResponse(new Uint8Array(buf), {
            status: 200,
            headers: {
              "Content-Type": ext === "m4a" ? "audio/mp4" : "audio/wav",
              "Content-Length": String(buf.length),
              "Accept-Ranges": "bytes",
              "Cache-Control": "public, max-age=31536000, immutable",
            },
          });
        }
      }
    }

    // 2) Synthesize + encode to tiny ~25KB M4A + persist to Blob & Neon (deduplicated)
    let pending = inFlight.get(cacheKey);
    if (!pending) {
      pending = (async () => {
        const wavBuf = await generatePreviewBuffer(
          validVoice.id,
          validModel,
          validStyle
        );
        const encoded = await encodeWavToM4a(wavBuf);

        if (isCloudBlobEnabled() && hasDatabase()) {
          const url = await uploadMediaBuffer({
            cloudKey: `voice-previews/${cacheKey}.${encoded.ext}`,
            buffer: encoded.buffer,
            contentType: encoded.mimeType,
          });
          const db = getDb();
          await db
            .insert(voicePreviews)
            .values({
              cacheKey,
              voice: validVoice.id,
              model: validModel,
              style: validStyle,
              audioUrl: url,
              mimeType: encoded.mimeType,
            })
            .onConflictDoUpdate({
              target: voicePreviews.cacheKey,
              set: { audioUrl: url, mimeType: encoded.mimeType },
            });
          return { url, mimeType: encoded.mimeType };
        }

        ensureDir(PREVIEW_DIR);
        fs.writeFileSync(
          path.join(PREVIEW_DIR, `${cacheKey}.${encoded.ext}`),
          encoded.buffer
        );
        return { buffer: encoded.buffer, mimeType: encoded.mimeType };
      })().finally(() => {
        inFlight.delete(cacheKey);
      });
      inFlight.set(cacheKey, pending);
    }

    const result = await pending;
    if (result.url) {
      return NextResponse.redirect(result.url, { status: 302 });
    }

    return new NextResponse(new Uint8Array(result.buffer!), {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Content-Length": String(result.buffer!.length),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (err) {
    console.error("[GET /api/voices/preview] Error:", err);
    const msg =
      err instanceof Error ? err.message : "Failed to generate voice preview";
    const status = /429|quota|rate/i.test(msg) ? 429 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
