import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { getDb, hasDatabase } from "@/db";
import {
  articles,
  sectionAudio,
  userArticles,
  userPreferences,
} from "@/db/schema";
import type {
  ArticleSummary,
  ExtractedArticle,
  ReaderViewMode,
  SectionAudioData,
  UserPreferencesData,
  UserReadingProgress,
} from "@/types/article";
import { deleteCloudMediaUrls } from "./media-storage";

const DATA_ROOT = path.join(process.cwd(), "data", "articles");

export function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const u = new URL(withProto);
  u.hash = "";
  for (const key of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "ref",
    "s",
    "t",
  ]) {
    u.searchParams.delete(key);
  }
  return u.toString().replace(/\/$/, "");
}

export function articleIdFromUrl(url: string): string {
  const norm = normalizeUrl(url);
  const hash = crypto
    .createHash("sha256")
    .update(norm)
    .digest("hex")
    .slice(0, 12);
  try {
    const u = new URL(norm);
    const slug = u.pathname
      .split("/")
      .filter(Boolean)
      .slice(-1)[0]
      ?.toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36);
    return slug ? `${slug}-${hash}` : hash;
  } catch {
    return hash;
  }
}

export function getArticleDir(articleId: string): string {
  const safeId = articleId.replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(DATA_ROOT, safeId);
}

export function getVisualsDir(articleId: string, create = true): string {
  const dir = path.join(getArticleDir(articleId), "visuals");
  if (create) ensureDir(dir);
  return dir;
}

export function getAudioDir(articleId: string, create = true): string {
  const dir = path.join(getArticleDir(articleId), "audio");
  if (create) ensureDir(dir);
  return dir;
}

export function audioCacheKey(
  sectionIndex: number,
  voice: string,
  model: string,
  style: string
): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return `s${sectionIndex}-${clean(voice)}-${clean(model)}-${clean(style)}`;
}

export function getAudioFilePaths(
  articleId: string,
  sectionIndex: number,
  voice: string,
  model: string,
  style: string,
  ext: "m4a" | "wav" = "wav"
) {
  const audioDir = getAudioDir(articleId);
  const key = audioCacheKey(sectionIndex, voice, model, style);
  return {
    key,
    audioFile: `${key}.${ext}`,
    audioPath: path.join(audioDir, `${key}.${ext}`),
    metaPath: path.join(audioDir, `${key}.json`),
  };
}

// ---------------------------------------------------------------------------
// Articles CRUD (Neon Postgres primary, local disk fallback)
// ---------------------------------------------------------------------------

export async function saveArticle(
  article: ExtractedArticle,
  userId?: string
): Promise<void> {
  if (hasDatabase()) {
    const db = getDb();
    await db
      .insert(articles)
      .values({
        id: article.id,
        url: article.url,
        domain: article.domain,
        title: article.title,
        byline: article.byline ?? null,
        publishedAt: article.publishedAt ?? null,
        excerpt: article.excerpt ?? null,
        wordCount: article.wordCount,
        estimatedMinutes: article.estimatedMinutes,
        visualCount: article.visuals.length,
        sectionCount: article.sections.length,
        blocks: article.blocks,
        visuals: article.visuals,
        sections: article.sections,
        extractedAt: new Date(article.extractedAt),
        createdByUserId: userId ?? null,
      })
      .onConflictDoUpdate({
        target: articles.id,
        set: {
          title: article.title,
          byline: article.byline ?? null,
          publishedAt: article.publishedAt ?? null,
          excerpt: article.excerpt ?? null,
          wordCount: article.wordCount,
          estimatedMinutes: article.estimatedMinutes,
          visualCount: article.visuals.length,
          sectionCount: article.sections.length,
          blocks: article.blocks,
          visuals: article.visuals,
          sections: article.sections,
          extractedAt: new Date(article.extractedAt),
        },
      });

    if (userId) {
      await db
        .insert(userArticles)
        .values({
          userId,
          articleId: article.id,
          lastOpenedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [userArticles.userId, userArticles.articleId],
          set: { lastOpenedAt: new Date() },
        });
    }
    return;
  }

  const dir = getArticleDir(article.id);
  ensureDir(dir);
  fs.writeFileSync(
    path.join(dir, "article.json"),
    JSON.stringify(article, null, 2),
    "utf-8"
  );
}

export async function linkArticleToUser(
  articleId: string,
  userId?: string
): Promise<void> {
  if (!hasDatabase() || !userId) return;
  const db = getDb();
  await db
    .insert(userArticles)
    .values({
      userId,
      articleId,
      lastOpenedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [userArticles.userId, userArticles.articleId],
      set: { lastOpenedAt: new Date() },
    });
}

export async function loadArticle(
  articleId: string
): Promise<ExtractedArticle | null> {
  if (hasDatabase()) {
    const db = getDb();
    const rows = await db
      .select()
      .from(articles)
      .where(eq(articles.id, articleId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      url: row.url,
      domain: row.domain,
      title: row.title,
      byline: row.byline ?? undefined,
      publishedAt: row.publishedAt ?? undefined,
      excerpt: row.excerpt ?? undefined,
      extractedAt: row.extractedAt.toISOString(),
      wordCount: row.wordCount,
      estimatedMinutes: row.estimatedMinutes,
      blocks: row.blocks,
      visuals: row.visuals,
      sections: row.sections,
    };
  }

  const filePath = path.join(getArticleDir(articleId), "article.json");
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as ExtractedArticle;
  } catch {
    return null;
  }
}

export async function deleteArticle(
  articleId: string,
  userId?: string
): Promise<boolean> {
  if (hasDatabase()) {
    const db = getDb();
    if (userId) {
      await db
        .delete(userArticles)
        .where(
          and(
            eq(userArticles.userId, userId),
            eq(userArticles.articleId, articleId)
          )
        );
      // Only remove global article + blobs if no other user still has it
      const remaining = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(userArticles)
        .where(eq(userArticles.articleId, articleId));
      if ((remaining[0]?.count ?? 0) > 0) {
        return true;
      }
    }

    const existing = await loadArticle(articleId);
    if (!existing) return false;

    const audioRows = await db
      .select({ audioUrl: sectionAudio.audioUrl })
      .from(sectionAudio)
      .where(eq(sectionAudio.articleId, articleId));

    const urlsToDelete = [
      ...existing.visuals.map((v) => v.imageUrl),
      ...audioRows.map((a) => a.audioUrl),
    ];

    await db.delete(articles).where(eq(articles.id, articleId));
    await deleteCloudMediaUrls(urlsToDelete);
    return true;
  }

  const dir = getArticleDir(articleId);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

export async function invalidateArticleMediaCache(
  articleId: string,
  keepVisualUrls?: Set<string>
): Promise<void> {
  if (hasDatabase()) {
    const db = getDb();
    const [existingRows, audioRows] = await Promise.all([
      db
        .select({ visuals: articles.visuals })
        .from(articles)
        .where(eq(articles.id, articleId))
        .limit(1),
      db
        .select({ audioUrl: sectionAudio.audioUrl })
        .from(sectionAudio)
        .where(eq(sectionAudio.articleId, articleId)),
    ]);

    const urlsToDelete: string[] = [];
    for (const a of audioRows) {
      urlsToDelete.push(a.audioUrl);
    }
    const prevVisuals = existingRows[0]?.visuals || [];
    for (const v of prevVisuals) {
      if (!keepVisualUrls || !keepVisualUrls.has(v.imageUrl)) {
        urlsToDelete.push(v.imageUrl);
      }
    }

    if (audioRows.length > 0) {
      await db
        .delete(sectionAudio)
        .where(eq(sectionAudio.articleId, articleId));
    }

    if (urlsToDelete.length > 0) {
      await deleteCloudMediaUrls(urlsToDelete);
    }
    return;
  }

  // Local disk cleanup for stale audio files on re-extraction
  const audioDir = getAudioDir(articleId, false);
  if (fs.existsSync(audioDir)) {
    fs.rmSync(audioDir, { recursive: true, force: true });
  }
}

export async function listArticles(userId?: string): Promise<ArticleSummary[]> {
  if (hasDatabase()) {
    const db = getDb();

    // Count distinct cached sections per article
    const audioCounts = await db
      .select({
        articleId: sectionAudio.articleId,
        cachedCount: sql<number>`count(distinct ${sectionAudio.sectionIndex})::int`,
      })
      .from(sectionAudio)
      .groupBy(sectionAudio.articleId);
    const audioCountMap = new Map(
      audioCounts.map((r) => [r.articleId, r.cachedCount])
    );

    const summaryColumns = {
      id: articles.id,
      url: articles.url,
      domain: articles.domain,
      title: articles.title,
      byline: articles.byline,
      publishedAt: articles.publishedAt,
      extractedAt: articles.extractedAt,
      wordCount: articles.wordCount,
      estimatedMinutes: articles.estimatedMinutes,
      visualCount: articles.visualCount,
      sectionCount: articles.sectionCount,
    };

    if (userId) {
      const userRows = await db
        .select({
          article: summaryColumns,
          ua: {
            activeSectionIndex: userArticles.activeSectionIndex,
            playbackTimeSec: userArticles.playbackTimeSec,
            progressPct: userArticles.progressPct,
            isBookmarked: userArticles.isBookmarked,
          },
        })
        .from(userArticles)
        .innerJoin(articles, eq(userArticles.articleId, articles.id))
        .where(eq(userArticles.userId, userId))
        .orderBy(desc(userArticles.lastOpenedAt));

      if (userRows.length > 0) {
        return userRows.map(({ article: a, ua }) => ({
          id: a.id,
          url: a.url,
          domain: a.domain,
          title: a.title,
          byline: a.byline ?? undefined,
          publishedAt: a.publishedAt ?? undefined,
          extractedAt: a.extractedAt.toISOString(),
          wordCount: a.wordCount,
          estimatedMinutes: a.estimatedMinutes,
          visualCount: a.visualCount,
          sectionCount: a.sectionCount,
          cachedAudioSections: audioCountMap.get(a.id) ?? 0,
          activeSectionIndex: ua.activeSectionIndex,
          playbackTimeSec: ua.playbackTimeSec,
          progressPct: ua.progressPct,
          isBookmarked: ua.isBookmarked,
        }));
      }
    }

    // Fallback: show only shared/seeded starter articles (createdByUserId IS NULL) or own articles,
    // never leaking other users' private extractions — and project summary columns only.
    const baseQuery = db.select(summaryColumns).from(articles);
    const allRows = await (userId
      ? baseQuery.where(
          or(
            isNull(articles.createdByUserId),
            eq(articles.createdByUserId, userId)
          )
        )
      : baseQuery
    )
      .orderBy(desc(articles.extractedAt))
      .limit(50);

    return allRows.map((a) => ({
      id: a.id,
      url: a.url,
      domain: a.domain,
      title: a.title,
      byline: a.byline ?? undefined,
      publishedAt: a.publishedAt ?? undefined,
      extractedAt: a.extractedAt.toISOString(),
      wordCount: a.wordCount,
      estimatedMinutes: a.estimatedMinutes,
      visualCount: a.visualCount,
      sectionCount: a.sectionCount,
      cachedAudioSections: audioCountMap.get(a.id) ?? 0,
    }));
  }

  // Local filesystem fallback
  ensureDir(DATA_ROOT);
  const entries = fs.readdirSync(DATA_ROOT, { withFileTypes: true });
  const summaries: ArticleSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const article = await loadArticle(entry.name);
    if (!article) continue;

    const audioDir = path.join(DATA_ROOT, entry.name, "audio");
    const cachedSections = new Set<string>();
    if (fs.existsSync(audioDir)) {
      for (const file of fs.readdirSync(audioDir)) {
        const m = file.match(/^s(\d+)-.*\.(wav|m4a)$/);
        if (m) cachedSections.add(m[1]);
      }
    }

    summaries.push({
      id: article.id,
      url: article.url,
      domain: article.domain,
      title: article.title,
      byline: article.byline,
      publishedAt: article.publishedAt,
      extractedAt: article.extractedAt,
      wordCount: article.wordCount,
      estimatedMinutes: article.estimatedMinutes,
      visualCount: article.visuals.length,
      sectionCount: article.sections.length,
      cachedAudioSections: cachedSections.size,
    });
  }

  return summaries.sort(
    (a, b) =>
      new Date(b.extractedAt).getTime() - new Date(a.extractedAt).getTime()
  );
}

// ---------------------------------------------------------------------------
// Section Audio Cache (Neon Postgres + Blob primary, local disk fallback)
// ---------------------------------------------------------------------------

export async function loadCachedSectionAudio(
  articleId: string,
  sectionIndex: number,
  voice: string,
  model: string,
  style: string
): Promise<SectionAudioData | null> {
  if (hasDatabase()) {
    const db = getDb();
    const rows = await db
      .select()
      .from(sectionAudio)
      .where(
        and(
          eq(sectionAudio.articleId, articleId),
          eq(sectionAudio.sectionIndex, sectionIndex),
          eq(sectionAudio.voice, voice),
          eq(sectionAudio.model, model),
          eq(sectionAudio.style, style)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      sectionIndex: row.sectionIndex,
      voice: row.voice,
      model: row.model,
      audioUrl: row.audioUrl,
      duration: row.durationSec,
      alignmentSource:
        row.alignmentSource === "gemini-transcribe"
          ? "gemini-transcribe"
          : "estimated",
      blockTimings: row.blockTimings,
      wordTimings: row.wordTimings,
    };
  }

  for (const ext of ["m4a", "wav"] as const) {
    const { audioPath, metaPath } = getAudioFilePaths(
      articleId,
      sectionIndex,
      voice,
      model,
      style,
      ext
    );
    if (fs.existsSync(audioPath) && fs.existsSync(metaPath)) {
      try {
        return JSON.parse(
          fs.readFileSync(metaPath, "utf-8")
        ) as SectionAudioData;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function loadAllCachedSectionAudio(
  articleId: string,
  voice: string,
  model: string,
  style: string,
  sectionCount: number
): Promise<Record<number, SectionAudioData>> {
  // Include previously generated Lite fallbacks in the reader's saved count.
  const result: Record<number, SectionAudioData> = model==="gemini-3.8-flash-tts"?
    await loadAllCachedSectionAudio(articleId,voice,"gemini-3.8-flash-lite-tts",style,sectionCount):{};

  if (hasDatabase()) {
    const db = getDb();
    const rows = await db
      .select()
      .from(sectionAudio)
      .where(
        and(
          eq(sectionAudio.articleId, articleId),
          eq(sectionAudio.voice, voice),
          eq(sectionAudio.model, model),
          eq(sectionAudio.style, style)
        )
      );

    for (const row of rows) {
      result[row.sectionIndex] = {
        sectionIndex: row.sectionIndex,
        voice: row.voice,
        model: row.model,
        audioUrl: row.audioUrl,
        duration: row.durationSec,
        alignmentSource:
          row.alignmentSource === "gemini-transcribe"
            ? "gemini-transcribe"
            : "estimated",
        blockTimings: row.blockTimings,
        wordTimings: row.wordTimings,
      };
    }
    return result;
  }

  for (let i = 0; i < sectionCount; i++) {
    const data = await loadCachedSectionAudio(articleId, i, voice, model, style);
    if (data) result[i] = data;
  }
  return result;
}

export async function saveCachedSectionAudio(params: {
  articleId: string;
  sectionIndex: number;
  voice: string;
  model: string;
  style: string;
  mimeType: string;
  byteSize: number;
  meta: SectionAudioData;
}): Promise<void> {
  const {
    articleId,
    sectionIndex,
    voice,
    model,
    style,
    mimeType,
    byteSize,
    meta,
  } = params;

  if (hasDatabase()) {
    const db = getDb();
    await db
      .insert(sectionAudio)
      .values({
        articleId,
        sectionIndex,
        voice,
        model,
        style,
        audioUrl: meta.audioUrl,
        mimeType,
        byteSize,
        durationSec: meta.duration,
        alignmentSource: meta.alignmentSource,
        blockTimings: meta.blockTimings,
        wordTimings: meta.wordTimings,
      })
      .onConflictDoUpdate({
        target: [
          sectionAudio.articleId,
          sectionAudio.sectionIndex,
          sectionAudio.voice,
          sectionAudio.model,
          sectionAudio.style,
        ],
        set: {
          audioUrl: meta.audioUrl,
          mimeType,
          byteSize,
          durationSec: meta.duration,
          alignmentSource: meta.alignmentSource,
          blockTimings: meta.blockTimings,
          wordTimings: meta.wordTimings,
        },
      });
    return;
  }

  const ext = mimeType === "audio/mp4" ? "m4a" : "wav";
  const { metaPath } = getAudioFilePaths(
    articleId,
    sectionIndex,
    voice,
    model,
    style,
    ext
  );
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), "utf-8");
}

// ---------------------------------------------------------------------------
// Cross-Device Reading Progress & Preferences Sync (Desktop <-> OnePlus 15)
// ---------------------------------------------------------------------------

export async function getUserProgress(
  userId: string,
  articleId: string
): Promise<UserReadingProgress | null> {
  if (!hasDatabase()) return null;
  const db = getDb();
  const rows = await db
    .select()
    .from(userArticles)
    .where(
      and(
        eq(userArticles.userId, userId),
        eq(userArticles.articleId, articleId)
      )
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    activeSectionIndex: row.activeSectionIndex,
    playbackTimeSec: row.playbackTimeSec,
    activeBlockId: row.activeBlockId,
    progressPct: row.progressPct,
  };
}

export async function saveUserProgress(
  userId: string,
  articleId: string,
  progress: UserReadingProgress
): Promise<void> {
  if (!hasDatabase()) return;
  const db = getDb();
  await db
    .insert(userArticles)
    .values({
      userId,
      articleId,
      activeSectionIndex: progress.activeSectionIndex,
      playbackTimeSec: progress.playbackTimeSec,
      activeBlockId: progress.activeBlockId ?? null,
      progressPct: Math.max(0, Math.min(100, Math.round(progress.progressPct))),
      lastOpenedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [userArticles.userId, userArticles.articleId],
      set: {
        activeSectionIndex: progress.activeSectionIndex,
        playbackTimeSec: progress.playbackTimeSec,
        activeBlockId: progress.activeBlockId ?? null,
        progressPct: Math.max(
          0,
          Math.min(100, Math.round(progress.progressPct))
        ),
        lastOpenedAt: new Date(),
      },
    });
}

export async function updateUserArticleFlags(
  userId: string,
  articleId: string,
  flags: { isBookmarked?: boolean; isArchived?: boolean }
): Promise<void> {
  if (!hasDatabase()) return;
  const db = getDb();
  const setPatch: Partial<typeof userArticles.$inferInsert> = {};
  if (typeof flags.isBookmarked === "boolean") {
    setPatch.isBookmarked = flags.isBookmarked;
  }
  if (typeof flags.isArchived === "boolean") {
    setPatch.isArchived = flags.isArchived;
  }
  if (Object.keys(setPatch).length === 0) return;

  await db
    .insert(userArticles)
    .values({
      userId,
      articleId,
      isBookmarked: flags.isBookmarked ?? false,
      isArchived: flags.isArchived ?? false,
      lastOpenedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [userArticles.userId, userArticles.articleId],
      set: setPatch,
    });
}

export async function getUserPreferences(
  userId: string
): Promise<UserPreferencesData | null> {
  if (!hasDatabase()) return null;
  const db = getDb();
  const rows = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    voice: row.voice,
    model: row.model,
    style: row.style,
    playbackRate: row.playbackRate,
    enableWordAlignment: row.enableWordAlignment,
    autoScroll: row.autoScroll,
    theme: row.theme === "dark" ? "dark" : "light",
    viewMode:
      row.viewMode === "visuals" || row.viewMode === "audio"
        ? (row.viewMode as ReaderViewMode)
        : "split",
  };
}

export async function saveUserPreferences(
  userId: string,
  prefs: Partial<UserPreferencesData>
): Promise<void> {
  if (!hasDatabase()) return;
  const db = getDb();
  const existing = await getUserPreferences(userId);
  const merged = {
    voice: prefs.voice ?? existing?.voice ?? "Charon",
    model: prefs.model ?? existing?.model ?? "gemini-3.8-flash-tts",
    style: prefs.style ?? existing?.style ?? "editorial",
    playbackRate: prefs.playbackRate ?? existing?.playbackRate ?? 1.0,
    enableWordAlignment:
      prefs.enableWordAlignment ?? existing?.enableWordAlignment ?? false,
    autoScroll: prefs.autoScroll ?? existing?.autoScroll ?? true,
    theme: prefs.theme ?? existing?.theme ?? "light",
    viewMode: prefs.viewMode ?? existing?.viewMode ?? "split",
  };

  await db
    .insert(userPreferences)
    .values({
      userId,
      ...merged,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: {
        ...merged,
        updatedAt: new Date(),
      },
    });
}
