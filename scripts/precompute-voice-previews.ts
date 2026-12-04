import * as fs from "node:fs";
import * as path from "node:path";
import { GoogleGenAI } from "@google/genai";
import {
  DEFAULT_TTS_MODEL,
  NARRATION_STYLES,
  VOICE_OPTIONS,
} from "../src/lib/voices";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim();
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadEnvLocal();

const PREVIEW_DIR = path.join(process.cwd(), "data", "voice-previews");
fs.mkdirSync(PREVIEW_DIR, { recursive: true });

function sanitize(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9_-]/g, "");
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("Missing GEMINI_API_KEY");
    process.exit(1);
  }

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });

  const model = DEFAULT_TTS_MODEL;
  const style = NARRATION_STYLES[0]; // editorial
  const voicesToGenerate = VOICE_OPTIONS;

  let generated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < voicesToGenerate.length; i++) {
    const v = voicesToGenerate[i];
    const filename = `${sanitize(v.id)}-${sanitize(model)}-${sanitize(style.id)}.wav`;
    const filePath = path.join(PREVIEW_DIR, filename);

    if (fs.existsSync(filePath)) {
      skipped++;
      continue;
    }

    try {
      const sampleLine = `Hi, I'm ${v.name}. Ready to narrate your next AI research post.`;
      const interaction = await client.interactions.create({
        model,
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
                    style: style.prompt,
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [{ voice: v.id }],
        },
      } as any);

      const data = (interaction as any)?.output_audio?.data;
      if (!data) throw new Error("Empty audio");
      fs.writeFileSync(filePath, Buffer.from(data, "base64"));
      generated++;
      console.log(
        `[${i + 1}/${voicesToGenerate.length}] Cached ${v.name} (${v.gender}, ${v.trait})`
      );
      // Polite small delay to stay comfortably inside Free Tier RPM
      await new Promise((r) => setTimeout(r, 1200));
    } catch (err) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[${i + 1}/${voicesToGenerate.length}] Skipped ${v.name}: ${msg}`);
      if (/429|quota|rate/i.test(msg)) {
        console.warn("Rate limit hit — pausing 15s before continuing...");
        await new Promise((r) => setTimeout(r, 15000));
      }
    }
  }

  console.log(
    `Done! generated=${generated}, alreadyCached=${skipped}, failed=${failed}`
  );
}

main();
