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
  invalidateArticleMediaCache,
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
import { isBlockedTrackerUrl, isSafeSubresourceUrl } from "./url-safety";
import { assertSafePublicUrlWithDns } from "./url-safety-server";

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

interface CapturedScreenshot {
  buffer: Buffer;
  format: "png" | "jpeg";
}

interface CapturedPageResult {
  raw: RawPageExtraction;
  screenshots: Record<string, CapturedScreenshot>;
}

const VISUAL_CUE_REGEX =
  /\b(figure\s*\d+|fig\.\s*\d+|as\s+can\s+be\s+seen|shown\s+below|see\s+below|curve\s+below|chart\s+below|graph\s+below|plot\s+below|table\s+below|following\s+(chart|graph|figure|plot|table)|below[,.:]|pretraining\s+loss\s+curve|on\s+this\s+plot)\b/i;

const FIGURE_NUM_REGEX = /\b(?:figure|fig\.)\s*(\d+)\b/i;

export function buildSections(blocks: ArticleBlock[]): ArticleSection[] {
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
    const text = currentBlocks
      .filter((b) => b.type !== "code")
      .map((b) => b.text)
      .join("\n\n");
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
    // Keep Chapter 1 compact (~1,150-1,500 chars) so cold time-to-first-audio is ~2x faster!
    const softMaxChars = isFirstSection ? 1150 : 3600;
    const hardMaxChars = isFirstSection ? 1500 : 4400;

    const spokenLen = b.type === "code" ? 0 : b.text.length;
    const isMajorHeading = b.type === "heading" && (b.level ?? 2) <= 2 && i > 0;
    const isSubHeading = b.type === "heading" && (b.level ?? 3) === 3 && i > 0;

    if (
      currentBlocks.length > 0 &&
      ((isMajorHeading && currentChars >= (isFirstSection ? 400 : 600)) ||
        (isSubHeading && currentChars >= softMaxChars * 0.75) ||
        (spokenLen > 0 && currentChars + spokenLen > hardMaxChars) ||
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
          sections.filter(
            (s) =>
              s.title === prevBase || s.title.startsWith(`${prevBase} (Part `)
          ).length + 1;
        currentTitle = `${prevBase} (Part ${partCount})`;
      }
    } else if (currentBlocks.length === 0 && b.type === "heading") {
      currentTitle = b.text;
    }

    currentBlocks.push(b);
    if (spokenLen > 0) {
      currentChars += spokenLen + 2;
    }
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

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (nextIdx < items.length) {
        const cur = nextIdx++;
        results[cur] = await worker(items[cur], cur);
      }
    }
  );
  await Promise.all(runners);
  return results;
}

/**
 * Cloud extraction via Cloudflare Browser Rendering Worker (used on Vercel / serverless).
 */
async function captureViaCloudflareWorker(
  url: string
): Promise<CapturedPageResult> {
  const workerUrl = process.env.EXTRACTOR_WORKER_URL!;
  const secret = process.env.EXTRACTOR_SECRET || "";

  const res = await fetch(workerUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "x-extractor-secret": secret } : {}),
    },
    body: JSON.stringify({ url }),
    signal: AbortSignal.timeout(90_000),
  });

  const rawBody = await res.text();
  let data: {
    raw?: RawPageExtraction;
    screenshots?: Record<
      string,
      string | { format?: "png" | "jpeg"; data: string }
    >;
    error?: string;
  };
  try {
    data = JSON.parse(rawBody);
  } catch {
    throw new Error(
      `Cloudflare extractor worker returned HTTP ${res.status} (non-JSON response). Please try again in a moment.`
    );
  }

  if (!res.ok || !data.raw) {
    throw new Error(
      data.error || `Cloudflare extractor worker returned HTTP ${res.status}`
    );
  }

  const screenshots: Record<string, CapturedScreenshot> = {};
  for (const [domId, entry] of Object.entries(data.screenshots || {})) {
    if (typeof entry === "string") {
      screenshots[domId] = {
        format: "png",
        buffer: Buffer.from(entry, "base64"),
      };
    } else if (entry && typeof entry.data === "string") {
      screenshots[domId] = {
        format: entry.format === "jpeg" ? "jpeg" : "png",
        buffer: Buffer.from(entry.data, "base64"),
      };
    }
  }

  return { raw: data.raw, screenshots };
}

/**
 * Local Playwright Chromium extraction (used automatically in local dev if no Worker URL is set).
 */
async function captureViaLocalPlaywright(
  url: string
): Promise<CapturedPageResult> {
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

    // Block SSRF redirects/subrequests to private IPs plus noisy ads/analytics trackers
    await page.route("**/*", (route) => {
      const req = route.request();
      const reqUrl = req.url();
      if (!isSafeSubresourceUrl(reqUrl) || isBlockedTrackerUrl(reqUrl)) {
        return route.abort();
      }
      const resourceType = req.resourceType();
      if (resourceType === "media" || resourceType === "websocket") {
        return route.abort();
      }
      return route.continue();
    });

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 35000 });
    await page
      .waitForLoadState("networkidle", { timeout: 4000 })
      .catch(() => {});

    await page.evaluate(SCROLL_PAGE_SCRIPT);
    const raw = (await page.evaluate(EXTRACT_DOM_SCRIPT)) as RawPageExtraction;
    await page.evaluate(HIDE_STICKY_OVERLAYS_SCRIPT);

    const screenshots: Record<string, CapturedScreenshot> = {};
    const screenshotBudgetDeadline = Date.now() + 28_000;
    for (const item of raw.items) {
      if (item.kind !== "visual" || !item.visualDomId) continue;
      if (Date.now() > screenshotBudgetDeadline) break;
      try {
        const locator = page
          .locator(`[data-reader-visual-id="${item.visualDomId}"]`)
          .first();
        await locator.scrollIntoViewIfNeeded({ timeout: 4000 });
        await page.waitForTimeout(100);
        const isChart = item.visualKind === "chart";
        const buf = isChart
          ? await locator.screenshot({
              type: "png",
              animations: "disabled",
              timeout: 8000,
            })
          : await locator.screenshot({
              type: "jpeg",
              quality: 88,
              animations: "disabled",
              timeout: 8000,
            });
        screenshots[item.visualDomId] = {
          format: isChart ? "png" : "jpeg",
          buffer: Buffer.from(buf),
        };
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
  options?: { forceRefresh?: boolean; userId?: string; skipDnsCheck?: boolean }
): Promise<ExtractedArticle> {
  const url = normalizeUrl(rawUrl);
  if (!options?.skipDnsCheck) {
    await assertSafePublicUrlWithDns(url);
  }
  const articleId = articleIdFromUrl(url);

  if (!options?.forceRefresh) {
    const cached = await loadArticle(articleId);
    if (
      cached &&
      cached.blocks.length > 0 &&
      (cached.blocks.some((b) => b.type !== "heading") ||
        cached.visuals.length > 0)
    ) {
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

  interface PendingVisual {
    visualIdx: number;
    item: RawItem;
    screenshot: CapturedScreenshot;
    anchorBlockIndex: number;
  }
  const pendingVisuals: PendingVisual[] = [];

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
      const shot = screenshots[item.visualDomId];
      if (!shot || shot.buffer.length === 0) continue;
      pendingVisuals.push({
        visualIdx: pendingVisuals.length,
        item,
        screenshot: shot,
        anchorBlockIndex: Math.max(0, blocks.length - 1),
      });
    }
  }

  const hasSpokenBlock = blocks.some(
    (b) => b.type !== "heading" && b.type !== "code"
  );
  if (blocks.length === 0 || (!hasSpokenBlock && pendingVisuals.length === 0)) {
    throw new Error(
      "Could not extract readable article content from this URL. The site may block automated browsers or require login."
    );
  }

  // Upload all captured visuals concurrently (max 4 in-flight) instead of serially
  const visuals: ArticleVisual[] = await runWithConcurrency(
    pendingVisuals,
    4,
    async ({ visualIdx, item, screenshot, anchorBlockIndex }) => {
      const ext = screenshot.format === "jpeg" ? "jpg" : "png";
      const contentType =
        screenshot.format === "jpeg" ? "image/jpeg" : "image/png";
      const filename = `visual-${visualIdx}.${ext}`;
      const localPath = !process.env.VERCEL
        ? path.join(getVisualsDir(articleId), filename)
        : undefined;

      const imageUrl = await uploadMediaBuffer({
        cloudKey: `articles/${articleId}/visuals/${filename}`,
        localFilePath: localPath,
        localServeUrl: `/api/articles/${encodeURIComponent(articleId)}/visuals/${encodeURIComponent(filename)}`,
        buffer: screenshot.buffer,
        contentType,
      });

      return {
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
      };
    }
  );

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
    (sum, b) =>
      sum +
      (b.type === "code" ? 0 : b.text.split(/\s+/).filter(Boolean).length),
    0
  );
  const domain = new URL(url).hostname.replace(/^www\./, "");

  // When refreshing an existing article, clear stale section_audio rows/blobs
  // and delete any old visual blobs that are no longer referenced.
  if (options?.forceRefresh) {
    const keepVisualUrls = new Set(visuals.map((v) => v.imageUrl));
    await invalidateArticleMediaCache(articleId, keepVisualUrls);
  }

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
