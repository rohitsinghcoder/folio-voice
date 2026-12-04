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

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it to your environment variables."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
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
    `website-reader-${articleId}-s${sectionIndex}-${Date.now()}.wav`
  );
  try {
    fs.writeFileSync(tmpWavPath, wavBuffer);
    const uploaded = await client.files.upload({
      file: tmpWavPath,
      config: { mimeType: "audio/wav" },
    });

    const transcribeRes = await client.interactions.create({
      model: "gemini-3.5-transcribe",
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

    const words = extractTranscribedWords(transcribeRes);
    if (uploaded.name) {
      client.files.delete({ name: uploaded.name }).catch(() => {});
    }
    return words;
  } catch (err) {
    console.warn(
      `[align] Transcribe word alignment skipped for section ${sectionIndex}, using proportional timing fallback:`,
      err instanceof Error ? err.message : err
    );
    return [];
  } finally {
    try {
      if (fs.existsSync(tmpWavPath)) fs.unlinkSync(tmpWavPath);
    } catch {}
  }
}

async function synthesizeAndAlignSection(
  article: ExtractedArticle,
  sectionIndex: number,
  voice: string,
  model: GeminiTtsModelId,
  styleId: NarrationStyleId,
  enableWordAlignment: boolean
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
  const stylePreset =
    NARRATION_STYLES.find((s) => s.id === styleId) ?? NARRATION_STYLES[0];

  const client = getGeminiClient();

  // 1) Synthesize the ENTIRE cohesive section in one uninterrupted studio take.
  // Automatically fall back to Flash-Lite TTS if Flash TTS hits the 10 req/day Free Tier cap.
  let effectiveModel: GeminiTtsModelId = model;
  const runTtsCall = (targetModel: GeminiTtsModelId) =>
    client.interactions.create({
      model: targetModel,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: narrationText,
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
        `[tts] gemini-3.8-flash-tts hit Free Tier cap, falling back to gemini-3.8-flash-lite-tts for section ${sectionIndex}`
      );
      effectiveModel = "gemini-3.8-flash-lite-tts";
      ttsInteraction = await runTtsCall(effectiveModel);
    } else {
      throw err;
    }
  }

  const outputAudio = ttsInteraction?.output_audio;
  if (!outputAudio?.data) {
    throw new Error("Gemini TTS returned no audio data for this section.");
  }

  const wavBuffer = Buffer.from(outputAudio.data, "base64");
  const duration = Number(getWavDurationSeconds(wavBuffer).toFixed(3));

  // 2) Run FFmpeg WAV -> 64kbps M4A (+faststart) compression IN PARALLEL with
  //    Gemini 3.5 Transcribe word alignment -> 6x smaller mobile audio with 0ms added latency!
  const [encoded, transcribedWords] = await Promise.all([
    encodeWavToM4a(wavBuffer),
    enableWordAlignment
      ? runTranscribeWordAlignment(client, article.id, sectionIndex, wavBuffer)
      : Promise.resolve([]),
  ]);

  const key = audioCacheKey(sectionIndex, voice, model, styleId);
  const fileName = `${key}.${encoded.ext}`;
  const localPaths = !process.env.VERCEL
    ? getAudioFilePaths(
        article.id,
        sectionIndex,
        voice,
        model,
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
    blockTimings,
    wordTimings,
  };

  await saveCachedSectionAudio({
    articleId: article.id,
    sectionIndex,
    voice,
    model,
    style: styleId,
    mimeType: encoded.mimeType,
    byteSize: encoded.buffer.length,
    meta: audioData,
  });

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
}): Promise<SectionAudioData> {
  const {
    article,
    sectionIndex,
    voice = DEFAULT_VOICE,
    model = DEFAULT_TTS_MODEL,
    style = "editorial",
    enableWordAlignment = true,
    forceRegenerate = false,
  } = params;

  if (!forceRegenerate) {
    const cached = await loadCachedSectionAudio(
      article.id,
      sectionIndex,
      voice,
      model,
      style
    );
    if (cached) return cached;
  }

  const dedupeKey = `${article.id}:${sectionIndex}:${voice}:${model}:${style}`;
  const existing = inFlight.get(dedupeKey);
  if (existing) return existing;

  const promise = synthesizeAndAlignSection(
    article,
    sectionIndex,
    voice,
    model,
    style,
    enableWordAlignment
  ).finally(() => {
    inFlight.delete(dedupeKey);
  });

  inFlight.set(dedupeKey, promise);
  return promise;
}
