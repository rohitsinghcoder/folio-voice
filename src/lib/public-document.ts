import { Parser } from "htmlparser2";
import { request } from "node:https";
import { lookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { assertSafePublicHttpUrl, isPrivateOrReservedIp } from "./url-safety";

// Resolve and pin a public address for every hop, including short links.
// Do not forward cookies, authorization or arbitrary request headers.
async function open(raw: string, method: "GET" | "HEAD", signal: AbortSignal) {
  let url = assertSafePublicHttpUrl(raw);
  for (let hop = 0; hop < 6; hop++) {
    if (url.protocol !== "https:" || url.port)
      throw new Error("Expected a public HTTPS link.");
    const { address, family } = await lookup(
      url.hostname.replace(/^\[|\]$/g, ""),
      { family: 4 },
    );
    if (isPrivateOrReservedIp(address))
      throw new Error("Non-public destination.");
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const req = request(
        url,
        {
          method,
          signal,
          agent: false,
          family,
          lookup: (_host, _options, cb) => cb(null, address, family),
        },
        resolve,
      );
      req.on("error", reject);
      req.end();
    });
    if (
      [301, 302, 303, 307, 308].includes(response.statusCode || 0) &&
      response.headers.location
    ) {
      response.destroy();
      url = assertSafePublicHttpUrl(
        new URL(response.headers.location, url).href,
      );
      continue;
    }
    return { url: url.href, response };
  }
  throw new Error("Too many redirects.");
}

export async function inspectLink(raw: string) {
  const { url, response } = await open(raw, "HEAD", AbortSignal.timeout(9000));
  response.destroy();
  const pdf =
    response.headers["content-type"]?.split(";")[0] === "application/pdf" ||
    /\.pdf$/i.test(new URL(url).pathname);
  return { url, pdf };
}

export const maxDocumentBytes = 14 * 1024 * 1024;
export async function fetchPdf(raw: string, limit = maxDocumentBytes) {
  const { response } = await open(raw, "GET", AbortSignal.timeout(25000));
  try {
    if (
      response.statusCode !== 200 ||
      !response.headers["content-type"]?.startsWith("application/pdf")
    )
      throw new Error("The link didn’t return a PDF.");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > limit)
        throw new Error("The linked PDF exceeds the document limit.");
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    if (data.subarray(0, 5).toString() !== "%PDF-")
      throw new Error("Invalid PDF.");
    return data;
  } finally {
    response.destroy();
  }
}
export function paperLinks(html: string, base: string) {
  const found = new Set<string>();
  let anchor = "",
    label = "";
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === "a") {
        anchor = attrs.href || "";
        label = attrs["aria-label"] || "";
      }
    },
    ontext(text) {
      if (anchor && label.length < 150) label += " " + text;
    },
    onclosetag(tag) {
      if (tag !== "a" || !anchor) return;
      const href = anchor;
      anchor = "";
      if (found.size >= 4) return;
      try {
        const link = assertSafePublicHttpUrl(new URL(href, base).href);
        if (link.protocol !== "https:") return;
        link.hash = "";
        if (
          /^(?:www\.)?(?:bio|med)rxiv\.org$/i.test(link.hostname) &&
          /^\/content\/10\.\d+\/[\d.]+(?:v\d+)?(?:\.full)?\/?$/.test(
            link.pathname,
          )
        ) {
          link.pathname = link.pathname.replace(/(?:\.full)?\/?$/, ".full.pdf");
        }
        if (link.hostname === "arxiv.org" && link.pathname.startsWith("/abs/"))
          link.pathname = link.pathname.replace("/abs/", "/pdf/");
        if (
          /\.pdf$|^\/(?:document|pdf)\//i.test(link.pathname) ||
          /\b(?:read|download|view) (?:the )?(?:full )?(?:(?:research|technical) )?(?:paper|pdf|preprint)\b/i.test(
            label.replace(/\s+/g, " "),
          )
        )
          found.add(link.href);
      } catch {
        /* Ignore invalid links. */
      }
    },
  });
  parser.end(html);
  return [...found];
}

export async function linkedPapers(page: string) {
  const { url, response } = await open(page, "GET", AbortSignal.timeout(6000));
  const chunks: Buffer[] = [];
  try {
    if (
      response.statusCode !== 200 ||
      !response.headers["content-type"]?.includes("html")
    )
      return [];
    let size = 0;
    for await (const raw of response) {
      chunks.push(raw);
      size += raw.length;
      if (size > 1500000) break;
    }
  } finally {
    response.destroy();
  }
  const candidates = paperLinks(Buffer.concat(chunks).toString("utf8"), url);
  const checked = await Promise.allSettled(candidates.map(inspectLink));
  return checked
    .flatMap((r) => (r.status === "fulfilled" && r.value.pdf ? [r.value] : []))
    .slice(0, 2);
}
