export type BlockType =
  | "heading"
  | "paragraph"
  | "quote"
  | "list-item"
  | "caption"
  | "code";

export interface ArticleBlock {
  id: string;
  index: number;
  type: BlockType;
  level?: number;
  text: string;
  sectionIndex: number;
  /** Primary visual ID anchored or relevant when reading this block */
  visualId?: string;
}

export interface ArticleVisual {
  id: string;
  index: number;
  kind: "chart" | "image" | "figure";
  title?: string;
  caption?: string;
  alt?: string;
  filename: string;
  imageUrl: string;
  width: number;
  height: number;
  /** The text block index right before/at which this visual sits in the document */
  anchorBlockIndex: number;
  /** Range of block indices where this visual is the active contextual figure */
  activeFromBlock: number;
  activeToBlock: number;
}

export interface ArticleSection {
  index: number;
  title: string;
  blockIds: string[];
  startBlockIndex: number;
  endBlockIndex: number;
  /** Full continuous text sent to Gemini TTS without choppy sentence splits */
  text: string;
  charCount: number;
}

export interface ExtractedArticle {
  id: string;
  url: string;
  domain: string;
  title: string;
  byline?: string;
  publishedAt?: string;
  excerpt?: string;
  extractedAt: string;
  wordCount: number;
  estimatedMinutes: number;
  blocks: ArticleBlock[];
  visuals: ArticleVisual[];
  sections: ArticleSection[];
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
  blockId: string;
  wordIndexInBlock: number;
}

export interface BlockTiming {
  blockId: string;
  start: number;
  end: number;
}

export interface SectionAudioData {
  sectionIndex: number;
  voice: string;
  model: string;
  audioUrl: string;
  duration: number;
  alignmentSource: "gemini-transcribe" | "estimated";
  /** True while server-side Gemini Transcribe alignment is finishing in the background */
  alignmentPending?: boolean;
  blockTimings: BlockTiming[];
  wordTimings: WordTiming[];
}

export interface ArticleSummary {
  id: string;
  url: string;
  domain: string;
  title: string;
  byline?: string;
  publishedAt?: string;
  extractedAt: string;
  wordCount: number;
  estimatedMinutes: number;
  visualCount: number;
  sectionCount: number;
  cachedAudioSections: number;
  activeSectionIndex?: number;
  playbackTimeSec?: number;
  progressPct?: number;
  isBookmarked?: boolean;
}

export interface UserReadingProgress {
  activeSectionIndex: number;
  playbackTimeSec: number;
  activeBlockId?: string | null;
  progressPct: number;
}

export interface UserPreferencesData {
  voice: string;
  model: string;
  style: string;
  playbackRate: number;
  enableWordAlignment: boolean;
  autoScroll: boolean;
  theme: "light" | "dark";
  viewMode: ReaderViewMode;
}

export type ReaderViewMode = "split" | "visuals" | "audio";
