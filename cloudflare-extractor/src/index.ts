import { launch, type BrowserWorker } from "@cloudflare/playwright";
import {
  EXTRACT_DOM_SCRIPT,
  HIDE_STICKY_OVERLAYS_SCRIPT,
  SCROLL_PAGE_SCRIPT,
} from "../../src/lib/extract-scripts";

interface Env {
  MYBROWSER: BrowserWorker;
  EXTRACTOR_SECRET?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "GET") {
      return Response.json({ ok: true, service: "folio-voice-extractor" });
    }

    if (request.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    if (env.EXTRACTOR_SECRET) {
      const provided = request.headers.get("x-extractor-secret");
      if (provided !== env.EXTRACTOR_SECRET) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    let targetUrl = "";
    try {
      const body = (await request.json()) as { url?: string };
      targetUrl = (body.url || "").trim();
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        return Response.json({ error: "Invalid url" }, { status: 400 });
      }
    } catch {
      return Response.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const browser = await launch(env.MYBROWSER);
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 960 },
        deviceScaleFactor: 2,
        userAgent:
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);

      await page.goto(targetUrl, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
      await page
        .waitForLoadState("networkidle", { timeout: 9000 })
        .catch(() => {});

      await page.evaluate(SCROLL_PAGE_SCRIPT);
      const raw = (await page.evaluate(EXTRACT_DOM_SCRIPT)) as {
        title: string;
        byline?: string;
        publishedAt?: string;
        excerpt?: string;
        items: Array<Record<string, unknown>>;
      };

      await page.evaluate(HIDE_STICKY_OVERLAYS_SCRIPT);

      const screenshots: Record<string, string> = {};
      for (const item of raw.items) {
        if (item.kind !== "visual" || typeof item.visualDomId !== "string") {
          continue;
        }
        try {
          const loc = page
            .locator(`[data-reader-visual-id="${item.visualDomId}"]`)
            .first();
          await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
          await page.waitForTimeout(180);
          const pngBuf = await loc.screenshot({ animations: "disabled" });
          screenshots[item.visualDomId] =
            Buffer.from(pngBuf).toString("base64");
        } catch {
          // Skip visual if screenshot fails
        }
      }

      return Response.json({ raw, screenshots });
    } catch (err) {
      return Response.json(
        {
          error:
            err instanceof Error ? err.message : "Browser extraction failed",
        },
        { status: 500 }
      );
    } finally {
      await browser.close();
    }
  },
};
