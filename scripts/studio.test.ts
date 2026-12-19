import test from "node:test";
import assert from "node:assert/strict";
import { sourceLinks } from "../src/lib/studio";
import { parseThread, postId } from "../src/lib/x-thread";
import { fetchPdf } from "../src/lib/public-document";

test("identify public X and Twitter links even with share parameters", () => {
  assert.equal(
    postId(
      new URL("https://x.com/AnthropicAI/status/2133613460378243115?s=20"),
    ),
    "2133613460378243115",
  );
  assert.equal(
    postId(new URL("https://mobile.twitter.com/i/web/status/123")),
    "123",
  );
  assert.equal(
    postId(new URL("https://x.com.example.org/foo/status/123")),
    undefined,
  );
  assert.throws(() => postId(new URL("https://x.com/example")), /individual/);
});

test("retain the author’s replies, card-only links and images in chronological order", () => {
  const author = { id: "abc", screen_name: "example" };
  const status = { id: "9", author, text: "News" };
  const reply = {
    id: "10",
    author,
    text: "Read more",
    card: {
      url: "https://www.example.com/post?utm_source=social",
      image: { url: "https://pbs.twimg.com/card.jpg" },
    },
  };
  const extra = {
    id: "11",
    author,
    text: "https://example.com/post#more (https://example.org/a_(b)) https://127.0.0.1/ https://x.com/example/status/9",
    media: {
      all: [
        { type: "photo", url: "https://pbs.twimg.com/news.jpg" },
        {
          type: "video",
          url: "https://video.twimg.com/clip",
          thumbnail_url: "https://pbs.twimg.com/thumb.jpg",
        },
      ],
    },
  };
  const other = {
    ...reply,
    id: "12",
    author: { ...author, id: "other" },
    text: "https://other.com",
  };
  const { thread, links } = parseThread(
    { status, thread: [extra, reply, other, status, reply] },
    "9",
  );
  assert.equal(thread.title, "@example · 3 posts");
  assert.deepEqual(links, [
    "https://www.example.com/post",
    "https://example.org/a_(b)",
  ]);
  assert.equal(thread.pages[1].link, "https://x.com/example/status/10");
  assert.deepEqual(thread.pages[1].links, [links[0]]);
  assert.deepEqual(
    thread.pages.slice(1).map((p) => p.image),
    [
      "https://pbs.twimg.com/card.jpg",
      "https://pbs.twimg.com/news.jpg",
      "https://pbs.twimg.com/thumb.jpg",
    ],
  );
  assert.equal(thread.pages[3].link, thread.pages[2].link);
  assert.throws(() => parseThread({ status }, "8"), /publicly/);
  assert.ok(parseThread({ status }, "9").notices.length);
});

test("remote PDFs require public HTTPS destinations", async () => {
  await assert.rejects(fetchPdf("https://127.0.0.1/file.pdf"), /private/);
  await assert.rejects(fetchPdf("https://localhost/file.pdf"), /local/);
  await assert.rejects(fetchPdf("http://example.com/file.pdf"), /HTTPS/);
});
import { paperLinks } from "../src/lib/public-document";
import { deviceTimings, phraseEnd } from "../src/lib/device-voice";
import type { ExtractedArticle } from "../src/types/article";
import { figures } from "../src/lib/source-images";

test("website imports recognize paper links, preprints and safe absolute paths", () => {
  const html =
    '<a href="/research/file.pdf#p3">paper</a><a href="/research/file.pdf">again</a><a href="https://arxiv.org/abs/1234.5678">paper</a><a href="https://www.biorxiv.org/content/10.64898/2026.12.17.774882v1">a preprint</a><a href="https://127.0.0.1/private.pdf">pdf</a><a href="/news">news</a>';
  assert.deepEqual(paperLinks(html, "https://example.org"), [
    "https://example.org/research/file.pdf",
    "https://arxiv.org/pdf/1234.5678",
    "https://www.biorxiv.org/content/10.64898/2026.12.17.774882v1.full.pdf",
  ]);
});
test("a repeated source or figure appears once in links and gallery", () => {
  const s = {
    title: "Source",
    url: "https://example.org/",
    pages: [{ text: "article", image: "a" }],
  };
  assert.deepEqual(sourceLinks([s, s]), [s.url]);
  assert.equal(figures([s, s]).size, 1);
});
test("device speech keeps original words and boundaries without reading code or a different chapter", () => {
  const blocks = [
    "First part. Second part",
    "New figure",
    "const foo",
    "Next chapter",
  ].map((text, i) => ({
    id: String(i),
    index: i,
    sectionIndex: i === 3 ? 1 : 0,
    text,
    type: i === 2 ? "code" : "paragraph",
  }));
  const timing = deviceTimings({ blocks } as ExtractedArticle, 0);
  assert.equal(
    timing.wordTimings.map((w) => w.word).join(" "),
    "First part. Second part New figure",
  );
  assert.equal(phraseEnd(timing.wordTimings, 0), 2);
  assert.equal(phraseEnd(timing.wordTimings, 2), 4);
  assert.equal(timing.wordTimings[4].blockId, "1");
});
