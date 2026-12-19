import { assertSafePublicHttpUrl } from "./url-safety";
import type { Source } from "./studio";

export function postId(url: URL) {
  if (!/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/i.test(url.hostname))
    return;
  const id = url.pathname.match(
    /^\/(?:[a-z0-9_]+|i\/web)\/status(?:es)?\/(\d{1,20})(?:\/|$)/i,
  )?.[1];
  if (!id) throw new Error("Use the link to an individual X post.");
  return id;
}

interface Post {
  id: string;
  author?: { id: string; screen_name: string };
  text?: string;
  card?: { url?: string; image?: { url?: string; alt?: string } };
  media?: {
    all?: {
      type: string;
      url: string;
      thumbnail_url?: string;
      altText?: string;
    }[];
  };
}

export function parseThread(
  data: { status?: Post; thread?: Post[] },
  id: string,
) {
  const primary = data.status;
  const author = primary?.author;
  if (
    !primary ||
    primary.id !== id ||
    !author?.id ||
    !/^\w{1,30}$/.test(author.screen_name)
  )
    throw new Error(
      "This post isn’t available publicly. Try its article link.",
    );
  const unique = new Map<string, Post>();
  for (const post of [primary, ...(data.thread || [])]) {
    if (
      post?.author?.id === author.id &&
      /^\d{1,20}$/.test(post.id) &&
      typeof post.text === "string"
    )
      unique.set(post.id, post);
  }
  const posts = [...unique.values()].sort(
    (a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id),
  );
  const urls = new Map<string, string>();
  const pages: Source["pages"] = [];
  const notices: string[] = [];
  const base = "https://x.com/" + author.screen_name + "/status/";
  function include(link?: string) {
    if (!link) return;
    try {
      const url = assertSafePublicHttpUrl(link);
      if (/(^|\.)(x\.com|twitter\.com|twimg\.com)$/i.test(url.hostname)) return;
      url.hash = "";
      for (const key of Array.from(url.searchParams.keys()))
        if (/^utm_|^(fbclid|gclid)$/.test(key)) url.searchParams.delete(key);
      const key = url.href
        .replace(/\/$/, "")
        .replace("https://www.", "https://");
      if (!urls.has(key)) urls.set(key, url.href);
      return urls.get(key);
    } catch {
      /* Invalid or non-public link. */
    }
  }
  for (const post of posts.slice(0, 60)) {
    const text = post.text!.trim();
    const links = new Set<string>();
    const candidates = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
    for (const candidate of candidates) {
      let raw = candidate.replace(/[.,!?;:]+$/, "");
      while (raw.endsWith(")") && raw.split(")").length > raw.split("(").length)
        raw = raw.slice(0, -1);
      const url = include(raw);
      if (url) links.add(url);
    }
    const card = include(post.card?.url);
    if (card) links.add(card);
    const media = (post.media?.all || []).map((m) => ({
      image: m.type === "photo" ? m.url : m.thumbnail_url,
      caption: m.type === "photo" ? m.altText || "Post image" : "Video preview",
    }));
    if (post.card?.image)
      media.push({
        image: post.card.image.url,
        caption: post.card.image.alt || "Link preview",
      });
    const images = media.filter(
      (m) => m.image && /^https:\/\/pbs\.twimg\.com\//i.test(m.image),
    );
    const link = base + post.id;
    pages.push({ text, link, links: [...links], ...images[0] });
    for (const extra of images.slice(1))
      pages.push({ text: "", link, ...extra });
  }
  if (!pages.length) throw new Error("No public posts found.");
  if (posts.length > 60) notices.push("Included the first 60 posts.");
  if (posts.length === 1) notices.push("Only the shared post was available.");
  const thread: Source = {
    title:
      "@" +
      author.screen_name +
      " · " +
      Math.min(60, posts.length) +
      (posts.length === 1 ? " post" : " posts"),
    url: base + primary.id,
    pages,
  };
  return { thread, links: [...urls.values()], notices };
}

export async function readThread(id: string) {
  // Only send the numeric public post ID to FxEmbed.
  const res = await fetch("https://api.fxtwitter.com/2/thread/" + id, {
    signal: AbortSignal.timeout(14000),
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok)
    throw new Error(
      "Couldn’t retrieve this public X thread. Try again or use the article link.",
    );
  return parseThread(await res.json(), id);
}
