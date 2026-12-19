import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { GoogleGenAI } from "@google/genai";
import type { ExtractedArticle, SectionAudioData } from "@/types/article";
import { alignWordsToBlocks, extractTranscribedWords } from "./align";
import { encodeWavToM4a } from "./audio-encode";
import {
  audioCacheKey,
  getAudioFilePaths,
  loadCachedSectionAudio,
  saveCachedSectionAudio,
} from "./cache";
import { uploadMediaBuffer } from "./media-storage";
import {
  DEFAULT_TTS_MODEL,
  DEFAULT_VOICE,
  NARRATION_STYLES,
  type GeminiTtsModelId,
  type NarrationStyleId,
} from "./voices";

const inFlight = new Map<string, Promise<SectionAudioData>>();
let _geminiClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it to your environment variables."
    );
  }
  if (!_geminiClient) {
    _geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta", retryOptions: { attempts: 1 } },
    });
  }
  return _geminiClient;
}

/**
 * Shared Gemini 3.8 TTS synthesis helper (used by both article chapters and voice previews).
 * Sets store: false so narration text/audio isn't retained unnecessarily, and automatically
 * falls back to Flash-Lite TTS if Flash TTS hits a 429 quota/rate limit.
 */
export async function synthesizeSpeechWav(params: {
  text: string;
  voice: string;
  model: GeminiTtsModelId;
  stylePrompt: string;
  contextLabel?: string;
}): Promise<{ wavBuffer: Buffer; effectiveModel: GeminiTtsModelId }> {
  const { text, voice, model, stylePrompt, contextLabel } = params;
  const client = getGeminiClient();

  let effectiveModel: GeminiTtsModelId = model;
  const runTtsCall = (targetModel: GeminiTtsModelId) =>
    client.interactions.create({
      model: targetModel,
      store: false,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text,
              annotations: [
                {
                  type: "speech_metadata",
                  style: stylePrompt,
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

  let ttsInteraction: any;
  try {
    ttsInteraction = await runTtsCall(model);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      model === "gemini-3.8-flash-tts" &&
      /429|quota|rate limit|resource_exhausted/i.test(msg)
    ) {
      console.warn(
        `[tts] gemini-3.8-flash-tts hit quota cap, falling back to gemini-3.8-flash-lite-tts${contextLabel ? ` (${contextLabel})` : ""}`
      );
      effectiveModel = "gemini-3.8-flash-lite-tts";
      ttsInteraction = await runTtsCall(effectiveModel);
    } else {
      throw err;
    }
  }

  const outputAudio = ttsInteraction?.output_audio;
  if (!outputAudio?.data) {
    throw new Error("Gemini TTS returned no audio data.");
  }

  return {
    wavBuffer: Buffer.from(outputAudio.data, "base64"),
    effectiveModel,
  };
}

function getWavDurationSeconds(wavBuffer: Buffer): number {
  if (
    wavBuffer.length > 44 &&
    wavBuffer.subarray(0, 4).toString("ascii") === "RIFF"
  ) {
    const byteRate = wavBuffer.readUInt32LE(28);
    let offset = 12;
    while (offset + 8 <= wavBuffer.length) {
      const chunkId = wavBuffer.subarray(offset, offset + 4).toString("ascii");
      const chunkSize = wavBuffer.readUInt32LE(offset + 4);
      if (chunkId === "data") {
        return byteRate > 0 ? chunkSize / byteRate : 0;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return byteRate > 0 ? (wavBuffer.length - 44) / byteRate : 0;
  }
  return wavBuffer.length / 48000;
}

function buildSectionNarrationText(
  article: ExtractedArticle,
  sectionIndex: number
): string {
  const section = article.sections[sectionIndex];
  if (!section) return "";

  const sectionBlocks = article.blocks.filter(
    (b) => b.sectionIndex === sectionIndex
  );

  return sectionBlocks
    .map((b) => {
      // Do not read raw code syntax aloud — keeps narration clean & word sync exact
      if (b.type === "code") return "";
      const t = b.text.trim();
      if (!t) return "";
      if (b.type === "heading" && !/[.!?]$/.test(t)) {
        return `${t}.`;
      }
      return t;
    })
    .filter(Boolean)
    .join("\n\n");
}

async function runTranscribeWordAlignment(
  client: GoogleGenAI,
  articleId: string,
  sectionIndex: number,
  wavBuffer: Buffer
): Promise<ReturnType<typeof extractTranscribedWords>> {
  const tmpWavPath = path.join(
    os.tmpdir(),
    `website-reader-${articleId}-s${sectionIndex}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.wav`
  );
  let uploadedName: string | undefined;

  try {
    fs.writeFileSync(tmpWavPath, wavBuffer);
    const uploaded = await client.files.upload({
      file: tmpWavPath,
      config: { mimeType: "audio/wav" },
    });
    uploadedName = uploaded.name;

    const transcribeRes = await client.interactions.create({
      model: process.env.GEMINI_TRANSCRIBE_MODEL || "gemini-transcribe-1",
      store: false,
      input: [
        {
          type: "audio",
          uri: uploaded.uri,
          mime_type: uploaded.mimeType || "audio/wav",
        },
      ],
      generation_config: {
        transcription_config: {
          mode: {
            type: "verbatim",
            timestamp_granularities: ["word"],
          },
        },
      },
    } as any);

    return extractTranscribedWords(transcribeRes);
  } catch (err) {
    console.warn(
      `[align] Transcribe word alignment skipped for section ${sectionIndex}, using proportional timing fallback:`,
      err instanceof Error ? err.message : err
    );
    return [];
  } finally {
    if (uploadedName) {
      await client.files.delete({ name: uploadedName }).catch(() => {});
    }
    try {
      if (fs.existsSync(tmpWavPath)) fs.unlinkSync(tmpWavPath);
    } catch {}
  }
}

export function makeInFlightKey(
  articleId: string,
  sectionIndex: number,
  voice: string,
  model: GeminiTtsModelId,
  style: NarrationStyleId
): string {
  return `${articleId}:${sectionIndex}:${voice}:${model}:${style}`;
}

export function hasInFlightSectionAudio(
  articleId: string,
  sectionIndex: number,
  voice: string,
  model: GeminiTtsModelId,
  style: NarrationStyleId
): boolean {
  return inFlight.has(
    makeInFlightKey(articleId, sectionIndex, voice, model, style)
  );
}

async function synthesizeAndAlignSection(
  article: ExtractedArticle,
  sectionIndex: number,
  voice: string,
  model: GeminiTtsModelId,
  styleId: NarrationStyleId,
  enableWordAlignment: boolean,
  waitForAlignment: boolean,
  scheduleBackground?: (fn: () => Promise<void>) => void
): Promise<SectionAudioData> {
  const section = article.sections[sectionIndex];
  if (!section) {
    throw new Error(
      `Section ${sectionIndex} not found in article ${article.id}`
    );
  }

  const sectionBlocks = article.blocks.filter(
    (b) => b.sectionIndex === sectionIndex
  );
  const narrationText = buildSectionNarrationText(article, sectionIndex);
  if (!narrationText.trim()) {
    throw new Error("This section contains no narratable text.");
  }

  const stylePreset =
    NARRATION_STYLES.find((s) => s.id === styleId) ?? NARRATION_STYLES[0];
  const client = getGeminiClient();

  // 1) Synthesize the ENTIRE cohesive section in one uninterrupted studio take.
  const { wavBuffer, effectiveModel } = await synthesizeSpeechWav({
    text: narrationText,
    voice,
    model,
    stylePrompt: stylePreset.prompt,
    contextLabel: `section ${sectionIndex}`,
  });
  const duration = Number(getWavDurationSeconds(wavBuffer).toFixed(3));

  // Always cache under effectiveModel so a 429 Flash-Lite fallback NEVER poisons the Flash TTS cache key!
  const key = audioCacheKey(sectionIndex, voice, effectiveModel, styleId);
  const deferAlignment = Boolean(
    enableWordAlignment && !waitForAlignment && scheduleBackground
  );

  // 2) Encode WAV -> 64kbps M4A (+faststart).
  //    If waitForAlignment=true (prefetches), run Gemini Transcribe in parallel;
  //    if waitForAlignment=false (active cold playback), return fast after FFmpeg
  //    and upgrade word timings asynchronously via Next.js after().
  const [encoded, transcribedWords] = deferAlignment
    ? [await encodeWavToM4a(wavBuffer), []]
    : await Promise.all([
        encodeWavToM4a(wavBuffer),
        enableWordAlignment
          ? runTranscribeWordAlignment(
              client,
              article.id,
              sectionIndex,
              wavBuffer
            )
          : Promise.resolve([]),
      ]);

  const fileName = `${key}.${encoded.ext}`;
  const localPaths = !process.env.VERCEL
    ? getAudioFilePaths(
        article.id,
        sectionIndex,
        voice,
        effectiveModel,
        styleId,
        encoded.ext
      )
    : null;

  const audioUrl = await uploadMediaBuffer({
    cloudKey: `articles/${article.id}/audio/${fileName}`,
    localFilePath: localPaths?.audioPath,
    localServeUrl: `/api/articles/${encodeURIComponent(article.id)}/audio/${encodeURIComponent(fileName)}`,
    buffer: encoded.buffer,
    contentType: encoded.mimeType,
  });

  const { wordTimings, blockTimings, alignmentSource } = alignWordsToBlocks(
    sectionBlocks,
    transcribedWords,
    duration
  );

  const audioData: SectionAudioData = {
    sectionIndex,
    voice,
    model: effectiveModel,
    audioUrl,
    duration,
    alignmentSource,
    ...(deferAlignment ? { alignmentPending: true } : {}),
    blockTimings,
    wordTimings,
  };

  await saveCachedSectionAudio({
    articleId: article.id,
    sectionIndex,
    voice,
    model: effectiveModel,
    style: styleId,
    mimeType: encoded.mimeType,
    byteSize: encoded.buffer.length,
    meta: {
      sectionIndex,
      voice,
      model: effectiveModel,
      audioUrl,
      duration,
      alignmentSource,
      blockTimings,
      wordTimings,
    },
  });

  // 3) Background millisecond alignment upgrade via Next.js after()
  if (deferAlignment && scheduleBackground) {
    scheduleBackground(async () => {
      const bgWords = await runTranscribeWordAlignment(
        client,
        article.id,
        sectionIndex,
        wavBuffer
      );
      if (bgWords.length === 0) return;

      const upgraded = alignWordsToBlocks(sectionBlocks, bgWords, duration);
      if (upgraded.alignmentSource !== "gemini-transcribe") return;

      await saveCachedSectionAudio({
        articleId: article.id,
        sectionIndex,
        voice,
        model: effectiveModel,
        style: styleId,
        mimeType: encoded.mimeType,
        byteSize: encoded.buffer.length,
        meta: {
          sectionIndex,
          voice,
          model: effectiveModel,
          audioUrl,
          duration,
          alignmentSource: upgraded.alignmentSource,
          blockTimings: upgraded.blockTimings,
          wordTimings: upgraded.wordTimings,
        },
      });
    });
  }

  return audioData;
}

export async function getOrGenerateSectionAudio(params: {
  article: ExtractedArticle;
  sectionIndex: number;
  voice?: string;
  model?: GeminiTtsModelId;
  style?: NarrationStyleId;
  enableWordAlignment?: boolean;
  forceRegenerate?: boolean;
  waitForAlignment?: boolean;
  scheduleBackground?: (fn: () => Promise<void>) => void;
  skipCacheLookup?: boolean;
}): Promise<SectionAudioData> {
  const {
    article,
    sectionIndex,
    voice = DEFAULT_VOICE,
    model = DEFAULT_TTS_MODEL,
    style = "editorial",
    enableWordAlignment = true,
    forceRegenerate = false,
    waitForAlignment = true,
    scheduleBackground,
    skipCacheLookup = false,
  } = params;

  if (!forceRegenerate && !skipCacheLookup) {
    const cached = await loadCachedSectionAudio(
      article.id,
      sectionIndex,
      voice,
      model,
      style
    );
    if (cached) return cached;
  }

  const dedupeKey = makeInFlightKey(
    article.id,
    sectionIndex,
    voice,
    model,
    style
  );
  const existing = inFlight.get(dedupeKey);
  if (existing) return existing;

  const promise = synthesizeAndAlignSection(
    article,
    sectionIndex,
    voice,
    model,
    style,
    enableWordAlignment,
    waitForAlignment,
    scheduleBackground
  ).finally(() => {
    inFlight.delete(dedupeKey);
  });

  inFlight.set(dedupeKey, promise);
  return promise;
}
