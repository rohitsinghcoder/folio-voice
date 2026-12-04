import * as fs from "node:fs";
import * as path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, hasDatabase } from "../src/db";
import { voicePreviews } from "../src/db/schema";
import { encodeWavToM4a } from "../src/lib/audio-encode";
import { uploadMediaBuffer } from "../src/lib/media-storage";
import { NARRATION_STYLES, VOICE_OPTIONS } from "../src/lib/voices";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eqIdx = t.indexOf("=");
    if (eqIdx > 0) {
      const k = t.slice(0, eqIdx).trim();
      const v = t.slice(eqIdx + 1).trim().replace(/^"(.*)"$/, "$1");
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadEnvLocal();

function sanitize(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9_-]/g, "");
}

async function generateViaRest(
  apiKey: string,
  model: string,
  voice: string,
  stylePrompt: string
): Promise<{ ok: boolean; status: number; buffer?: Buffer; error?: string }> {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        model,
        input: [
          {
            type: "user_input",
            content: [
              {
                type: "text",
                text: `Hi, I'm ${voice}. Ready to narrate your next AI research post.`,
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
      }),
    }
  );

  if (!res.ok) {
    return { ok: false, status: res.status, error: await res.text() };
  }

  const json = (await res.json()) as any;
  let b64: string | undefined = json?.output_audio?.data;
  if (!b64) {
    for (const step of json.steps || []) {
      for (const part of step.content || []) {
        if (part.type === "audio" && part.data) {
          b64 = part.data;
        }
      }
    }
  }
  if (!b64) {
    for (const part of json.outputs || []) {
      if (part.type === "audio" && part.data) {
        b64 = part.data;
      }
    }
  }
  if (!b64) {
    return {
      ok: false,
      status: 500,
      error: `No audio in response. Keys: ${Object.keys(json || {}).join(",")}`,
    };
  }
  return { ok: true, status: 200, buffer: Buffer.from(b64, "base64") };
}

async function main() {
  if (!hasDatabase() || !process.env.GEMINI_API_KEY) {
    console.error("Missing DATABASE_URL or GEMINI_API_KEY");
    process.exit(1);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const db = getDb();
  const style = NARRATION_STYLES[0]; // editorial

  const existing = await db
    .select({ voice: voicePreviews.voice })
    .from(voicePreviews)
    .where(eq(voicePreviews.style, style.id));
  const alreadyHave = new Set(existing.map((r) => r.voice));

  console.log(
    `Already cached in Neon+Blob: ${alreadyHave.size}/${VOICE_OPTIONS.length} voices.`
  );

  let created = 0;
  let i = 0;
  const remaining = VOICE_OPTIONS.filter((v) => !alreadyHave.has(v.id));
  console.log(`Remaining voices to pre-compute: ${remaining.length}`);

  while (i < remaining.length) {
    const v = remaining[i];
    // Try primary studio model first; if it hits daily quota, try flash-lite
    let modelUsed = "gemini-3.8-flash-tts";
    let result = await generateViaRest(apiKey, modelUsed, v.id, style.prompt);

    if (!result.ok && result.status === 429 && /per day|daily/i.test(result.error || "")) {
      modelUsed = "gemini-3.8-flash-lite-tts";
      result = await generateViaRest(apiKey, modelUsed, v.id, style.prompt);
    }

    if (!result.ok || !result.buffer) {
      const errText = result.error || "";
      console.warn(
        `Failed ${v.id} on ${modelUsed} (HTTP ${result.status}): ${errText.slice(0, 260)}`
      );
      if (result.status === 429) {
        if (/per day|daily/i.test(errText)) {
          console.warn("Hit daily 429 quota on both models — stopping cleanly.");
          break;
        }
        // Per-minute rate limit: parse retry seconds and sleep cleanly
        const match = errText.match(/retry in (\d+(?:\.\d+)?)s/i);
        const waitSec = match ? Math.ceil(Number(match[1])) + 2 : 22;
        console.log(`Per-minute limit reached — waiting ${waitSec}s before retrying ${v.id}...`);
        await new Promise((r) => setTimeout(r, waitSec * 1000));
        continue;
      }
      i++;
      continue;
    }

    const encoded = await encodeWavToM4a(result.buffer);
    const cacheKey = `${sanitize(v.id)}-${sanitize(modelUsed)}-${sanitize(style.id)}`;
    const url = await uploadMediaBuffer({
      cloudKey: `voice-previews/${cacheKey}.${encoded.ext}`,
      buffer: encoded.buffer,
      contentType: encoded.mimeType,
    });

    await db
      .insert(voicePreviews)
      .values({
        cacheKey,
        voice: v.id,
        model: modelUsed,
        style: style.id,
        audioUrl: url,
        mimeType: encoded.mimeType,
      })
      .onConflictDoUpdate({
        target: voicePreviews.cacheKey,
        set: { audioUrl: url, mimeType: encoded.mimeType },
      });

    created++;
    i++;
    console.log(
      `[${alreadyHave.size + created}/${VOICE_OPTIONS.length}] Pre-computed ${v.id} (${v.gender}, ${v.trait}) -> ${(encoded.buffer.length / 1024).toFixed(0)} KB M4A`
    );

    // Stay safely under Free Tier 3 requests/minute (~21s spacing)
    if (i < remaining.length) {
      await new Promise((r) => setTimeout(r, 21000));
    }
  }

  console.log(`Done! Newly pre-computed: ${created}, total now in Neon+Blob: ${alreadyHave.size + created}/${VOICE_OPTIONS.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
