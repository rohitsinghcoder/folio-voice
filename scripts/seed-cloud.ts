import * as fs from "node:fs";
import * as path from "node:path";
import { getDb, hasDatabase } from "../src/db";
import { voicePreviews } from "../src/db/schema";
import { encodeWavToM4a } from "../src/lib/audio-encode";
import { saveArticle, saveCachedSectionAudio } from "../src/lib/cache";
import { isCloudBlobEnabled, uploadMediaBuffer } from "../src/lib/media-storage";
import type { ExtractedArticle, SectionAudioData } from "../src/types/article";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq > 0) {
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

loadEnvLocal();

async function main() {
  if (!hasDatabase() || !isCloudBlobEnabled()) {
    console.error("Need DATABASE_URL and BLOB_READ_WRITE_TOKEN in .env.local");
    process.exit(1);
  }

  // 1) Migrate cached local articles (visuals + audio transcoded WAV -> M4A)
  const articlesRoot = path.join(process.cwd(), "data", "articles");
  if (fs.existsSync(articlesRoot)) {
    for (const entry of fs.readdirSync(articlesRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const artDir = path.join(articlesRoot, entry.name);
      const artJsonPath = path.join(artDir, "article.json");
      if (!fs.existsSync(artJsonPath)) continue;

      const article = JSON.parse(
        fs.readFileSync(artJsonPath, "utf-8")
      ) as ExtractedArticle;
      console.log(`Migrating article: ${article.title} (${article.id})`);

      // Upload 2x PNG visuals to Vercel Blob
      for (const vis of article.visuals) {
        const pngPath = path.join(artDir, "visuals", vis.filename);
        if (fs.existsSync(pngPath)) {
          const url = await uploadMediaBuffer({
            cloudKey: `articles/${article.id}/visuals/${vis.filename}`,
            buffer: fs.readFileSync(pngPath),
            contentType: "image/png",
          });
          vis.imageUrl = url;
          console.log(`  Uploaded visual ${vis.filename} -> ${url}`);
        }
      }

      await saveArticle(article);

      // Migrate cached audio sections (transcode WAV -> 64kbps M4A first!)
      const audioDir = path.join(artDir, "audio");
      if (fs.existsSync(audioDir)) {
        for (const file of fs.readdirSync(audioDir)) {
          if (!file.endsWith(".json")) continue;
          const base = file.slice(0, -5);
          const meta = JSON.parse(
            fs.readFileSync(path.join(audioDir, file), "utf-8")
          ) as SectionAudioData;
          const wavPath = path.join(audioDir, `${base}.wav`);
          const m4aPath = path.join(audioDir, `${base}.m4a`);
          const srcPath = fs.existsSync(m4aPath)
            ? m4aPath
            : fs.existsSync(wavPath)
            ? wavPath
            : null;
          if (!srcPath) continue;

          const encoded = srcPath.endsWith(".m4a")
            ? {
                buffer: fs.readFileSync(srcPath),
                mimeType: "audio/mp4" as const,
                ext: "m4a" as const,
              }
            : await encodeWavToM4a(fs.readFileSync(srcPath));

          const url = await uploadMediaBuffer({
            cloudKey: `articles/${article.id}/audio/${base}.${encoded.ext}`,
            buffer: encoded.buffer,
            contentType: encoded.mimeType,
          });
          meta.audioUrl = url;

          // Parse style from filename suffix (s0-charon-gemini-38-flash-tts-editorial)
          const styleMatch = base.match(/-(editorial|conversational|documentary)$/);
          const style = styleMatch ? styleMatch[1] : "editorial";

          await saveCachedSectionAudio({
            articleId: article.id,
            sectionIndex: meta.sectionIndex,
            voice: meta.voice,
            model: meta.model,
            style,
            mimeType: encoded.mimeType,
            byteSize: encoded.buffer.length,
            meta,
          });
          console.log(
            `  Migrated ch ${meta.sectionIndex} (${(encoded.buffer.length / 1024 / 1024).toFixed(2)} MB ${encoded.ext})`
          );
        }
      }
    }
  }

  // 2) Migrate cached voice previews (transcode WAV -> tiny M4A!)
  const previewDir = path.join(process.cwd(), "data", "voice-previews");
  if (fs.existsSync(previewDir)) {
    const db = getDb();
    for (const file of fs.readdirSync(previewDir)) {
      if (!file.endsWith(".wav") && !file.endsWith(".m4a")) continue;
      const cacheKey = file.replace(/\.(wav|m4a)$/, "");
      const m = cacheKey.match(/^([a-z]+)-(gemini-[a-z0-9-]+)-(editorial|conversational|documentary)$/);
      if (!m) continue;
      const voice = m[1][0].toUpperCase() + m[1].slice(1);
      const model = m[2].replace("gemini-38-", "gemini-3.8-");
      const style = m[3];

      const rawBuf = fs.readFileSync(path.join(previewDir, file));
      const encoded = file.endsWith(".m4a")
        ? { buffer: rawBuf, mimeType: "audio/mp4" as const, ext: "m4a" as const }
        : await encodeWavToM4a(rawBuf);

      const url = await uploadMediaBuffer({
        cloudKey: `voice-previews/${cacheKey}.${encoded.ext}`,
        buffer: encoded.buffer,
        contentType: encoded.mimeType,
      });

      await db
        .insert(voicePreviews)
        .values({
          cacheKey,
          voice,
          model,
          style,
          audioUrl: url,
          mimeType: encoded.mimeType,
        })
        .onConflictDoUpdate({
          target: voicePreviews.cacheKey,
          set: { audioUrl: url, mimeType: encoded.mimeType },
        });
      console.log(`  Uploaded voice preview ${voice} (${(encoded.buffer.length / 1024).toFixed(0)} KB)`);
    }
  }

  console.log("Cloud migration complete!");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
