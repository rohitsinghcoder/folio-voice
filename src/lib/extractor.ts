import * as path from "node:path";
import type {
  ArticleBlock,
  ArticleSection,
  ArticleVisual,
  BlockType,
  ExtractedArticle,
} from "@/types/article";
import {
  articleIdFromUrl,
  getVisualsDir,
  linkArticleToUser,
  loadArticle,
  normalizeUrl,
  saveArticle,
} from "./cache";
import {
  EXTRACT_DOM_SCRIPT,
  HIDE_STICKY_OVERLAYS_SCRIPT,
  SCROLL_PAGE_SCRIPT,
} from "./extract-scripts";
import { uploadMediaBuffer } from "./media-storage";

interface RawItem {
  kind: "block" | "visual";
  blockType?: BlockType;
  level?: number;
  text?: string;
  visualDomId?: string;
  visualKind?: "chart" | "image" | "figure";
  visualTitle?: string;
  visualCaption?: string;
  visualAlt?: string;
  width?: number;
  height?: number;
}

interface RawPageExtraction {
  title: string;
  byline?: string;
  publishedAt?: string;
  excerpt?: string;
  items: RawItem[];
}

interface CapturedPageResult {
  raw: RawPageExtraction;
  screenshots: Record<string, Buffer>;
}

const VISUAL_CUE_REGEX =
  /\b(figure\s*\d+|fig\.\s*\d+|as\s+can\s+be\s+seen|shown\s+below|see\s+below|curve\s+below|chart\s+below|graph\s+below|plot\s+below|table\s+below|following\s+(chart|graph|figure|plot|table)|below[,.:]|pretraining\s+loss\s+curve|on\s+this\s+plot)\b/i;

const FIGURE_NUM_REGEX = /\b(?:figure|fig\.)\s*(\d+)\b/i;

function buildSections(blocks: ArticleBlock[]): ArticleSection[] {
  if (blocks.length === 0) return [];

  const sections: ArticleSection[] = [];
  let currentBlocks: ArticleBlock[] = [];
  let currentChars = 0;
  let currentTitle =
    blocks[0]?.type === "heading" ? blocks[0].text : "Introduction";

  const flush = () => {
    if (currentBlocks.length === 0) return;
    const sectionIndex = sections.length;
    for (const b of currentBlocks) {
      b.sectionIndex = sectionIndex;
    }
    const text = currentBlocks.map((b) => b.text).join("\n\n");
    sections.push({
      index: sectionIndex,
      title: currentTitle,
      blockIds: currentBlocks.map((b) => b.id),
      startBlockIndex: currentBlocks[0].index,
      endBlockIndex: currentBlocks[currentBlocks.length - 1].index,
      text,
      charCount: text.length,
    });
    currentBlocks = [];
    currentChars = 0;
  };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const isFirstSection = sections.length === 0;
    const softMaxChars = isFirstSection ? 2200 : 3600;
    const hardMaxChars = isFirstSection ? 2800 : 4400;

    const isMajorHeading = b.type === "heading" && (b.level ?? 2) <= 2 && i > 0;
    const isSubHeading = b.type === "heading" && (b.level ?? 3) === 3 && i > 0;

    if (
      currentBlocks.length > 0 &&
      ((isMajorHeading && currentChars >= 600) ||
        (isSubHeading && currentChars >= softMaxChars * 0.75) ||
        currentChars + b.text.length > hardMaxChars ||
        (currentChars >= softMaxChars && b.type === "paragraph"))
    ) {
      flush();
      if (b.type === "heading") {
        currentTitle = b.text;
      } else {
        const prevBase =
          sections[sections.length - 1]?.title.replace(/\s*\(Part \d+\)$/, "") ||
          `Section ${sections.length + 1}`;
        const partCount =
          sections.filter((s) => s.title.startsWith(prevBase)).length + 1;
        currentTitle = `${prevBase} (Part ${partCount})`;
      }
    } else if (currentBlocks.length === 0 && b.type === "heading") {
      currentTitle = b.text;
    }

    currentBlocks.push(b);
    currentChars += b.text.length + 2;
  }

  flush();
  return sections;
}

function bindVisualsToBlocks(blocks: ArticleBlock[], visuals: ArticleVisual[]) {
  if (visuals.length === 0 || blocks.length === 0) return;

  const figureNumberMap = new Map<number, string>();
  visuals.forEach((v, idx) => {
    const capMatch = (v.caption || v.title || "").match(FIGURE_NUM_REGEX);
    if (capMatch) {
      figureNumberMap.set(Number(capMatch[1]), v.id);
    } else {
      figureNumberMap.set(idx + 1, v.id);
    }
  });

  for (let i = 0; i < visuals.length; i++) {
    const v = visuals[i];
    const anchor = Math.max(0, Math.min(blocks.length - 1, v.anchorBlockIndex));

    let startBlock = anchor;
    for (let look = 1; look <= 2; look++) {
      const candidate = anchor - look;
      if (candidate < 0) break;
      const prevVisualAnchor = i > 0 ? visuals[i - 1].anchorBlockIndex : -1;
      if (candidate <= prevVisualAnchor) break;
      if (VISUAL_CUE_REGEX.test(blocks[candidate].text)) {
        startBlock = candidate;
      }
    }

    v.activeFromBlock = startBlock;
  }

  for (let i = 0; i < visuals.length; i++) {
    const nextStart =
      i + 1 < visuals.length
        ? Math.max(
            visuals[i].activeFromBlock,
            visuals[i + 1].activeFromBlock - 1
          )
        : blocks.length - 1;
    visuals[i].activeToBlock = nextStart;
  }

  for (const b of blocks) {
    const figRef = b.text.match(FIGURE_NUM_REGEX);
    if (figRef) {
      const explicitId = figureNumberMap.get(Number(figRef[1]));
      if (explicitId) {
        b.visualId = explicitId;
        continue;
      }
    }

    const covering = visuals.find(
      (v) => b.index >= v.activeFromBlock && b.index <= v.activeToBlock
    );
    if (covering) {
      b.visualId = covering.id;
    } else if (b.index < visuals[0].activeFromBlock) {
      b.visualId = visuals[0].id;
    }
  }
}

/**
 * Cloud extraction via Cloudflare Browser Rendering Worker (used on Vercel / serverless).
 */
async function captureViaCloudflareWorker(url: string): Promise<CapturedPageResult> {
  const workerUrl = process.env.EXTRACTOR_WORKER_URL!;
  const secret = process.env.EXTRACTOR_SECRET || "";

  const res = await fetch(workerUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "x-extractor-secret": secret } : {}),
    },
    body: JSON.stringify({ url }),
  });

  const data = (await res.json()) as {
    raw?: RawPageExtraction;
    screenshots?: Record<string, string>;
    error?: string;
  };

  if (!res.ok || !data.raw) {
    throw new Error(
      data.error || `Cloudflare extractor worker returned HTTP ${res.status}`
    );
  }

  const screenshots: Record<string, Buffer> = {};
  for (const [domId, b64] of Object.entries(data.screenshots || {})) {
    screenshots[domId] = Buffer.from(b64, "base64");
  }

  return { raw: data.raw, screenshots };
}

/**
 * Local Playwright Chromium extraction (used automatically in local dev if no Worker URL is set).
 */
async function captureViaLocalPlaywright(url: string): Promise<CapturedPageResult> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-blink-features=AutomationControlled"],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 960 },
      deviceScaleFactor: 2,
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    });

    const page = await context.newPage();
    page.setDefaultTimeout(35000);

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 35000 });
    await page
      .waitForLoadState("networkidle", { timeout: 10000 })
      .catch(() => {});

    await page.evaluate(SCROLL_PAGE_SCRIPT);
    const raw = (await page.evaluate(EXTRACT_DOM_SCRIPT)) as RawPageExtraction;
    await page.evaluate(HIDE_STICKY_OVERLAYS_SCRIPT);

    const screenshots: Record<string, Buffer> = {};
    for (const item of raw.items) {
      if (item.kind !== "visual" || !item.visualDomId) continue;
      try {
        const locator = page
          .locator(`[data-reader-visual-id="${item.visualDomId}"]`)
          .first();
        await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
        await page.waitForTimeout(200);
        const buf = await locator.screenshot({ animations: "disabled" });
        screenshots[item.visualDomId] = Buffer.from(buf);
      } catch (err) {
        console.warn(
          `[extractor] Skipping visual ${item.visualDomId}:`,
          err instanceof Error ? err.message : err
        );
      }
    }

    return { raw, screenshots };
  } finally {
    await browser.close();
  }
}

export async function extractArticleFromUrl(
  rawUrl: string,
  options?: { forceRefresh?: boolean; userId?: string }
): Promise<ExtractedArticle> {
  const url = normalizeUrl(rawUrl);
  const articleId = articleIdFromUrl(url);

  if (!options?.forceRefresh) {
    const cached = await loadArticle(articleId);
    if (cached && cached.blocks.length > 0) {
      await linkArticleToUser(articleId, options?.userId);
      return cached;
    }
  }

  // Prefer Cloudflare Browser Rendering Worker when configured (zero-cost on Vercel),
  // falling back seamlessly to local Playwright in local development.
  let captured: CapturedPageResult;
  if (process.env.EXTRACTOR_WORKER_URL) {
    try {
      captured = await captureViaCloudflareWorker(url);
    } catch (err) {
      if (process.env.VERCEL) {
        throw err;
      }
      console.warn(
        "[extractor] Cloudflare worker failed locally, falling back to local Playwright:",
        err instanceof Error ? err.message : err
      );
      captured = await captureViaLocalPlaywright(url);
    }
  } else {
    captured = await captureViaLocalPlaywright(url);
  }

  const { raw, screenshots } = captured;
  const blocks: ArticleBlock[] = [];
  const visuals: ArticleVisual[] = [];

  for (const item of raw.items) {
    if (item.kind === "block" && item.text && item.blockType) {
      const index = blocks.length;
      blocks.push({
        id: `b-${index}`,
        index,
        type: item.blockType,
        level: item.level,
        text: item.text,
        sectionIndex: 0,
      });
    } else if (item.kind === "visual" && item.visualDomId) {
      const pngBuffer = screenshots[item.visualDomId];
      if (!pngBuffer || pngBuffer.length === 0) continue;

      const visualIdx = visuals.length;
      const filename = `visual-${visualIdx}.png`;
      const localPath = !process.env.VERCEL
        ? path.join(getVisualsDir(articleId), filename)
        : undefined;

      const imageUrl = await uploadMediaBuffer({
        cloudKey: `articles/${articleId}/visuals/${filename}`,
        localFilePath: localPath,
        localServeUrl: `/api/articles/${encodeURIComponent(articleId)}/visuals/${encodeURIComponent(filename)}`,
        buffer: pngBuffer,
        contentType: "image/png",
      });

      const anchorBlockIndex = Math.max(0, blocks.length - 1);
      visuals.push({
        id: `v-${visualIdx}`,
        index: visualIdx,
        kind: item.visualKind || "figure",
        title: item.visualTitle || `Figure ${visualIdx + 1}`,
        caption: item.visualCaption,
        alt: item.visualAlt,
        filename,
        imageUrl,
        width: item.width || 800,
        height: item.height || 500,
        anchorBlockIndex,
        activeFromBlock: anchorBlockIndex,
        activeToBlock: anchorBlockIndex,
      });
    }
  }

  if (blocks.length === 0) {
    throw new Error(
      "Could not extract readable article content from this URL. The site may block automated browsers or require login."
    );
  }

  if (
    blocks[0]?.type !== "heading" ||
    blocks[0].text.toLowerCase() !== raw.title.toLowerCase()
  ) {
    blocks.unshift({
      id: "b-0",
      index: 0,
      type: "heading",
      level: 1,
      text: raw.title,
      sectionIndex: 0,
    });
    blocks.forEach((b, i) => {
      b.id = `b-${i}`;
      b.index = i;
    });
    visuals.forEach((v) => {
      v.anchorBlockIndex += 1;
    });
  }

  bindVisualsToBlocks(blocks, visuals);
  const sections = buildSections(blocks);

  const wordCount = blocks.reduce(
    (sum, b) => sum + b.text.split(/\s+/).filter(Boolean).length,
    0
  );
  const domain = new URL(url).hostname.replace(/^www\./, "");

  const article: ExtractedArticle = {
    id: articleId,
    url,
    domain,
    title: raw.title,
    byline: raw.byline,
    publishedAt: raw.publishedAt,
    excerpt: raw.excerpt,
    extractedAt: new Date().toISOString(),
    wordCount,
    estimatedMinutes: Math.max(1, Math.round(wordCount / 165)),
    blocks,
    visuals,
    sections,
  };

  await saveArticle(article, options?.userId);
  return article;
}
