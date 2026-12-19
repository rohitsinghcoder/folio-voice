import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  ArticleBlock,
  ArticleSection,
  ArticleVisual,
  BlockTiming,
  WordTiming,
} from "@/types/article";

export const articles = pgTable("articles", {
  id: text("id").primaryKey(),
  url: text("url").notNull().unique(),
  domain: text("domain").notNull(),
  title: text("title").notNull(),
  byline: text("byline"),
  publishedAt: text("published_at"),
  excerpt: text("excerpt"),
  wordCount: integer("word_count").notNull(),
  estimatedMinutes: integer("estimated_minutes").notNull(),
  visualCount: integer("visual_count").notNull().default(0),
  sectionCount: integer("section_count").notNull().default(0),
  blocks: jsonb("blocks").$type<ArticleBlock[]>().notNull(),
  visuals: jsonb("visuals").$type<ArticleVisual[]>().notNull(),
  sections: jsonb("sections").$type<ArticleSection[]>().notNull(),
  extractedAt: timestamp("extracted_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdByUserId: text("created_by_user_id"),
});

export const sectionAudio = pgTable(
  "section_audio",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    sectionIndex: integer("section_index").notNull(),
    voice: text("voice").notNull(),
    model: text("model").notNull(),
    style: text("style").notNull(),
    audioUrl: text("audio_url").notNull(),
    mimeType: text("mime_type").notNull().default("audio/mp4"),
    byteSize: integer("byte_size").notNull().default(0),
    durationSec: real("duration_sec").notNull(),
    alignmentSource: text("alignment_source").notNull(),
    blockTimings: jsonb("block_timings").$type<BlockTiming[]>().notNull(),
    wordTimings: jsonb("word_timings").$type<WordTiming[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("section_audio_unique_key").on(
      table.articleId,
      table.sectionIndex,
      table.voice,
      table.model,
      table.style
    ),
    index("idx_section_audio_article").on(table.articleId),
  ]
);

export const userArticles = pgTable(
  "user_articles",
  {
    userId: text("user_id").notNull(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    isBookmarked: boolean("is_bookmarked").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    activeSectionIndex: integer("active_section_index").notNull().default(0),
    playbackTimeSec: real("playback_time_sec").notNull().default(0),
    activeBlockId: text("active_block_id"),
    progressPct: smallint("progress_pct").notNull().default(0),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.articleId] }),
    index("idx_user_articles_recent").on(table.userId, table.lastOpenedAt),
  ]
);

export const userPreferences = pgTable("user_preferences", {
  userId: text("user_id").primaryKey(),
  voice: text("voice").notNull().default("Charon"),
  model: text("model").notNull().default("gemini-3.8-flash-tts"),
  style: text("style").notNull().default("editorial"),
  playbackRate: real("playback_rate").notNull().default(1.0),
  enableWordAlignment: boolean("enable_word_alignment").notNull().default(false),
  autoScroll: boolean("auto_scroll").notNull().default(true),
  theme: text("theme").notNull().default("light"),
  viewMode: text("view_mode").notNull().default("split"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const voicePreviews = pgTable("voice_previews", {
  cacheKey: text("cache_key").primaryKey(),
  voice: text("voice").notNull(),
  model: text("model").notNull(),
  style: text("style").notNull(),
  audioUrl: text("audio_url").notNull(),
  mimeType: text("mime_type").notNull().default("audio/mp4"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const usageEvents = pgTable(
  "usage_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").notNull(),
    eventType: text("event_type").notNull(),
    charsCount: integer("chars_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_usage_events_quota").on(
      table.userId,
      table.eventType,
      table.createdAt
    ),
  ]
);
