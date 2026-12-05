import { launch, type BrowserWorker } from "@cloudflare/playwright";
import {
  EXTRACT_DOM_SCRIPT,
  HIDE_STICKY_OVERLAYS_SCRIPT,
  SCROLL_PAGE_SCRIPT,
} from "../../src/lib/extract-scripts";
import {
  assertSafePublicHttpUrl,
  isBlockedTrackerUrl,
  isSafeSubresourceUrl,
} from "../../src/lib/url-safety";

interface Env {
  MYBROWSER: BrowserWorker;
  EXTRACTOR_SECRET?: string;
}

async function constantTimeSecretEquals(
  provided: string,
  expected: string
): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(provided)),
    crypto.subtle.digest("SHA-256", enc.encode(expected)),
  ]);
  const a = new Uint8Array(hashA);
  const b = new Uint8Array(hashB);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "GET") {
      return Response.json({ ok: true, service: "folio-voice-extractor" });
    }

    if (request.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, { status: 405 });
    }

    // Fail closed if EXTRACTOR_SECRET is missing in Worker env
    if (!env.EXTRACTOR_SECRET) {
      return Response.json(
        { error: "Extractor authentication is not configured." },
        { status: 500 }
      );
    }

    const provided = request.headers.get("x-extractor-secret") || "";
    const authorized = await constantTimeSecretEquals(
      provided,
      env.EXTRACTOR_SECRET
    );
    if (!authorized) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    let targetUrl = "";
    try {
      const body = (await request.json()) as { url?: string };
      targetUrl = assertSafePublicHttpUrl(body.url || "").toString();
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Invalid url" },
        { status: 400 }
      );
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

      // Block private/internal SSRF hops and noisy analytics/ad trackers so pages settle fast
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

      await page.goto(targetUrl, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
      await page
        .waitForLoadState("networkidle", { timeout: 4000 })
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

      const screenshots: Record<
        string,
        { format: "png" | "jpeg"; data: string }
      > = {};
      for (const item of raw.items) {
        if (item.kind !== "visual" || typeof item.visualDomId !== "string") {
          continue;
        }
        try {
          const loc = page
            .locator(`[data-reader-visual-id="${item.visualDomId}"]`)
            .first();
          await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
          await page.waitForTimeout(120);
          // Use crisp PNG for vector charts/figures, compact JPEG for photographs
          const isPhoto = item.visualKind === "image";
          const imgBuf = isPhoto
            ? await loc.screenshot({
                type: "jpeg",
                quality: 88,
                animations: "disabled",
              })
            : await loc.screenshot({ type: "png", animations: "disabled" });
          screenshots[item.visualDomId] = {
            format: isPhoto ? "jpeg" : "png",
            data: Buffer.from(imgBuf).toString("base64"),
          };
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
