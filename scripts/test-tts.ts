import * as fs from "node:fs";
import * as path from "node:path";
import { GoogleGenAI } from "@google/genai";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("Missing GEMINI_API_KEY in .env.local");
  process.exit(1);
}

const sampleText =
  "Measuring model capabilities for pacing the frontier. " +
  "Last month Jakub Pachocki, OpenAI's Chief Scientist, published OpenAI's pretraining loss trend over time, going back to GPT-3.5. " +
  "Labs rarely share this kind of data, and Jakub's article is a valuable contribution.";

async function main() {
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });

  console.log("1) Testing gemini-3.8-flash-tts...");
  const t0 = Date.now();
  const interaction = await client.interactions.create({
    model: "gemini-3.8-flash-tts",
    input: [
      {
        type: "user_input",
        content: [
          {
            type: "text",
            text: sampleText,
            annotations: [
              {
                type: "speech_metadata",
                style:
                  "calm, articulate, and engaging technology narrator reading a research essay clearly at a natural pace",
              },
            ],
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ voice: "Charon" }],
    },
  } as any);

  const ttsMs = Date.now() - t0;
  const outputAudio = (interaction as any).output_audio;
  if (!outputAudio?.data) {
    console.error("No output_audio returned! Full response keys:", Object.keys(interaction as any));
    console.error(JSON.stringify(interaction, null, 2).slice(0, 2000));
    process.exit(1);
  }

  const audioBuffer = Buffer.from(outputAudio.data, "base64");
  fs.mkdirSync(path.join(process.cwd(), "data"), { recursive: true });
  const outPath = path.join(process.cwd(), "data", "smoke-test.wav");
  fs.writeFileSync(outPath, audioBuffer);

  // Check RIFF WAV header
  const riff = audioBuffer.subarray(0, 4).toString("ascii");
  const sampleRate = riff === "RIFF" ? audioBuffer.readUInt32LE(24) : 24000;
  const byteRate = riff === "RIFF" ? audioBuffer.readUInt32LE(28) : 48000;
  const dataSize = riff === "RIFF" ? audioBuffer.length - 44 : audioBuffer.length;
  const durationSec = byteRate > 0 ? dataSize / byteRate : 0;

  console.log(
    `   SUCCESS in ${ttsMs}ms! Saved ${outPath} (${audioBuffer.length} bytes, header=${riff}, sampleRate=${sampleRate}Hz, duration=${durationSec.toFixed(2)}s, mime=${outputAudio.mime_type})`
  );

  console.log("\n2) Testing gemini-3.5-transcribe with word-level timestamps...");
  const t1 = Date.now();
  const uploaded = await client.files.upload({
    file: outPath,
    config: { mimeType: "audio/wav" },
  });
  console.log("   Uploaded audio file:", uploaded.uri);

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

  const trMs = Date.now() - t1;
  console.log(`   Transcribe SUCCESS in ${trMs}ms!`);
  console.log("   output_text:", (transcribeRes as any).output_text);
  console.log(
    "   steps preview:",
    JSON.stringify((transcribeRes as any).steps, null, 2).slice(0, 3000)
  );
}

main().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});
