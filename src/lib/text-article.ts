import * as crypto from "node:crypto";
import type { ArticleBlock, BlockType, ExtractedArticle } from "@/types/article";
import { buildSections } from "./extractor";
import { linkArticleToUser, loadArticle, saveArticle } from "./cache";
import { PASTED_TEXT_DOMAIN, PASTED_TEXT_URL_PREFIX } from "./input-kind";

export const MAX_PASTED_TEXT_CHARS = 180_000;
const MAX_PARAGRAPH_CHARS = 950;
const TARGET_SPLIT_CHARS = 720;

function cleanInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/(^|[\s([{"'—–-])\*([^*\n]+?)\*(?=$|[\s)\]}"'.,;:!?—–-])/g, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function splitLongParagraph(text: string): string[] {
  if (text.length <= MAX_PARAGRAPH_CHARS) return [text];

  const sentences = text.match(/[^.!?]+(?:[.!?]+["”’')\]]*|\s*$)/g);
  if (!sentences || sentences.length <= 1) {
    // Fallback: split on word boundaries so very long punctuation-free pastes stay navigable
    const words = text.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    let current = "";
    for (const w of words) {
      if (current && current.length + 1 + w.length > TARGET_SPLIT_CHARS) {
        chunks.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  const chunks: string[] = [];
  let current = "";
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (
      current &&
      (current.length + 1 + sentence.length > MAX_PARAGRAPH_CHARS ||
        (current.length >= TARGET_SPLIT_CHARS && sentence.length > 80))
    ) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function looksLikeStandaloneTitle(line: string): boolean {
  if (!line || line.length < 3 || line.length > 95) return false;
  if (/[;:,]$/.test(line)) return false;
  // Avoid promoting multi-sentence paragraphs
  const sentenceBreaks = line.match(/[.!?]\s+\S/g);
  if (sentenceBreaks && sentenceBreaks.length > 0) return false;
  // Single sentence ending with period is usually prose unless very short
  if (/\.$/.test(line) && line.length > 55) return false;
  return true;
}

function deriveDisplayTitle(blocks: ArticleBlock[]): string {
  const firstHeading = blocks.find((b) => b.type === "heading");
  if (firstHeading) {
    return firstHeading.text.slice(0, 120);
  }
  const firstSpoken = blocks.find((b) => b.type !== "code") || blocks[0];
  const raw = firstSpoken?.text.trim() || "Pasted text";
  const firstSentence = raw.match(/^(.{12,84}?[.!?])(?:\s|$)/)?.[1];
  if (firstSentence) return firstSentence.trim();
  if (raw.length <= 72) return raw;
  const cut = raw.slice(0, 72);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function parseRawTextToBlocks(
  rawText: string,
  explicitTitle?: string
): { title: string; blocks: ArticleBlock[] } {
  const normalized = rawText.replace(/\r\n?/g, "\n").trim();
  const lines = normalized.split("\n");

  const rawBlocks: Array<{ type: BlockType; level?: number; text: string }> = [];
  let inCodeFence = false;
  let codeLines: string[] = [];
  let paraLines: string[] = [];

  const flushParagraph = () => {
    if (paraLines.length === 0) return;
    const joined = cleanInlineMarkdown(paraLines.join(" "));
    paraLines = [];
    if (!joined) return;
    for (const chunk of splitLongParagraph(joined)) {
      rawBlocks.push({ type: "paragraph", text: chunk });
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      flushParagraph();
      if (inCodeFence) {
        const codeText = codeLines.join("\n").trim();
        if (codeText) rawBlocks.push({ type: "code", text: codeText });
        codeLines = [];
        inCodeFence = false;
      } else {
        inCodeFence = true;
      }
      continue;
    }

    if (inCodeFence) {
      codeLines.push(line);
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    // Markdown horizontal rule
    if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
      flushParagraph();
      continue;
    }

    // Markdown heading (# ... ######)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      const level = Math.min(3, headingMatch[1].length);
      const text = cleanInlineMarkdown(headingMatch[2].replace(/\s+#+$/, ""));
      if (text) rawBlocks.push({ type: "heading", level, text });
      continue;
    }

    // Blockquote (> ...)
    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      const quoteLines = [quoteMatch[1].trim()];
      while (i + 1 < lines.length) {
        const nextMatch = lines[i + 1].trim().match(/^>\s?(.*)$/);
        if (!nextMatch) break;
        i++;
        if (nextMatch[1].trim()) quoteLines.push(nextMatch[1].trim());
      }
      const quoteText = cleanInlineMarkdown(quoteLines.join(" "));
      if (quoteText) rawBlocks.push({ type: "quote", text: quoteText });
      continue;
    }

    // Unordered bullet list item (- / * / •)
    const bulletMatch = trimmed.match(/^(?:[-*•–—])\s+(.+)$/);
    if (bulletMatch) {
      flushParagraph();
      const text = cleanInlineMarkdown(bulletMatch[1]);
      if (text) rawBlocks.push({ type: "list-item", text });
      continue;
    }

    paraLines.push(trimmed);
  }

  if (inCodeFence && codeLines.length > 0) {
    const codeText = codeLines.join("\n").trim();
    if (codeText) rawBlocks.push({ type: "code", text: codeText });
  }
  flushParagraph();

  // If the entire paste was inside code fences, read it as plain paragraphs so TTS still works
  if (rawBlocks.length > 0 && rawBlocks.every((b) => b.type === "code")) {
    for (const b of rawBlocks) {
      b.type = "paragraph";
    }
  }

  const cleanedExplicitTitle = explicitTitle?.trim()
    ? cleanInlineMarkdown(explicitTitle.trim()).slice(0, 140)
    : "";

  if (cleanedExplicitTitle) {
    const firstMatches =
      rawBlocks[0]?.type === "heading" &&
      rawBlocks[0].text.toLowerCase() === cleanedExplicitTitle.toLowerCase();
    if (!firstMatches) {
      rawBlocks.unshift({
        type: "heading",
        level: 1,
        text: cleanedExplicitTitle,
      });
    } else {
      rawBlocks[0].level = 1;
    }
  } else if (
    rawBlocks.length >= 2 &&
    rawBlocks[0].type === "paragraph" &&
    looksLikeStandaloneTitle(rawBlocks[0].text)
  ) {
    rawBlocks[0] = {
      type: "heading",
      level: 1,
      text: rawBlocks[0].text,
    };
  }

  const blocks: ArticleBlock[] = rawBlocks.map((b, index) => ({
    id: `b-${index}`,
    index,
    type: b.type,
    ...(b.level ? { level: b.level } : {}),
    text: b.text,
    sectionIndex: 0,
  }));

  const title = cleanedExplicitTitle || deriveDisplayTitle(blocks);
  return { title, blocks };
}

export function articleIdFromText(
  title: string,
  normalizedText: string,
  userId?: string
): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${userId || "local"}\0${title}\0${normalizedText}`)
    .digest("hex")
    .slice(0, 14);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug ? `text-${slug}-${hash}` : `text-${hash}`;
}

export function buildArticleFromText(params: {
  text: string;
  title?: string;
  userId?: string;
}): ExtractedArticle {
  const rawText = params.text.replace(/\r\n?/g, "\n").trim();
  if (!rawText) {
    throw new Error("Please paste some text to read.");
  }
  if (rawText.length > MAX_PASTED_TEXT_CHARS) {
    throw new Error(
      `Pasted text is too long (maximum ${MAX_PASTED_TEXT_CHARS.toLocaleString()} characters).`
    );
  }

  const { title, blocks } = parseRawTextToBlocks(rawText, params.title);
  if (blocks.length === 0) {
    throw new Error("Please paste readable text to generate voice.");
  }

  const sections = buildSections(blocks);
  const wordCount = blocks.reduce(
    (sum, b) =>
      sum +
      (b.type === "code" ? 0 : b.text.split(/\s+/).filter(Boolean).length),
    0
  );
  if (wordCount === 0) {
    throw new Error("Please paste readable words to generate voice.");
  }

  const id = articleIdFromText(title, rawText, params.userId);
  const firstBody =
    blocks.find((b) => b.type === "paragraph" || b.type === "quote") ||
    blocks[0];
  const excerpt = firstBody?.text.slice(0, 220);

  return {
    id,
    url: `${PASTED_TEXT_URL_PREFIX}${id}`,
    domain: PASTED_TEXT_DOMAIN,
    title,
    excerpt,
    extractedAt: new Date().toISOString(),
    wordCount,
    estimatedMinutes: Math.max(1, Math.round(wordCount / 165)),
    blocks,
    visuals: [],
    sections,
  };
}

export async function createArticleFromText(params: {
  text: string;
  title?: string;
  userId?: string;
}): Promise<ExtractedArticle> {
  const article = buildArticleFromText(params);

  // Reuse existing cached pasted article (and its generated audio chapters) if identical
  const cached = await loadArticle(article.id);
  if (cached && cached.blocks.length > 0) {
    await linkArticleToUser(article.id, params.userId);
    return cached;
  }

  await saveArticle(article, params.userId);
  return article;
}
