import assert from "node:assert/strict";
import test from "node:test";
import {
  extractLinkInput,
  isHttpUrl,
  isPastedTextUrl,
  PASTED_TEXT_DOMAIN,
} from "../src/lib/input-kind";
import { asSource, sourceLinks } from "../src/lib/studio";
import {
  buildArticleFromText,
  MAX_PASTED_TEXT_CHARS,
} from "../src/lib/text-article";

test("distinguishes URLs and short link shares from pasted prose text", () => {
  assert.equal(
    extractLinkInput("https://www.anthropic.com/research"),
    "https://www.anthropic.com/research"
  );
  assert.equal(
    extractLinkInput("anthropic.com/conjectures"),
    "https://anthropic.com/conjectures"
  );
  assert.equal(
    extractLinkInput("Worth reading https://openai.com/index/foo!"),
    "https://openai.com/index/foo"
  );
  assert.equal(
    extractLinkInput("Here is a plain paragraph with no link at all."),
    null
  );
  assert.equal(
    extractLinkInput("Line one with https://example.com\nLine two prose"),
    null
  );
  assert.equal(isHttpUrl("https://example.com/a"), true);
  assert.equal(isHttpUrl("folio://text/text-abc"), false);
  assert.equal(isPastedTextUrl("folio://text/text-abc"), true);
});

test("builds a structured article with chapters, headings, quotes, bullets, and code from pasted text", () => {
  const input = [
    "# Understanding Reasoning Models",
    "",
    "Large reasoning models think before answering using **test-time compute** and [verifiers](https://example.com).",
    "",
    "> Slow thinking trades extra latency for much higher accuracy.",
    "",
    "- Breaks hard problems into steps",
    "- Checks intermediate results",
    "",
    "```ts",
    "const x = 1;",
    "```",
  ].join("\n");

  const article = buildArticleFromText({ text: input, userId: "user_1" });
  assert.equal(article.title, "Understanding Reasoning Models");
  assert.equal(article.domain, PASTED_TEXT_DOMAIN);
  assert.equal(isPastedTextUrl(article.url), true);
  assert.equal(article.visuals.length, 0);
  assert.equal(article.blocks[0].type, "heading");
  assert.equal(article.blocks[0].level, 1);
  assert.equal(
    article.blocks[1].text,
    "Large reasoning models think before answering using test-time compute and verifiers."
  );
  assert.equal(article.blocks[2].type, "quote");
  assert.equal(article.blocks[3].type, "list-item");
  assert.equal(article.blocks[4].type, "list-item");
  assert.equal(article.blocks[5].type, "code");
  assert.ok(article.sections.length >= 1);
  assert.ok(article.wordCount > 20);

  // Converting to a studio Source keeps articleId for reader access while omitting non-HTTP url
  const source = asSource(article);
  assert.equal(source.articleId, article.id);
  assert.equal(source.url, undefined);
  assert.deepEqual(sourceLinks([source]), []);
});

test("promotes a standalone first line as title without duplicating spoken text, and supports explicit titles", () => {
  const auto = buildArticleFromText({
    text: "Weekly Notes\n\nFirst paragraph of the update.\n\nSecond paragraph.",
    userId: "user_1",
  });
  assert.equal(auto.title, "Weekly Notes");
  assert.equal(auto.blocks[0].type, "heading");
  assert.equal(auto.blocks.length, 3);

  const singlePara = buildArticleFromText({
    text: "Just one paragraph pasted directly to test voice generation and synced highlighting.",
    userId: "user_1",
  });
  assert.equal(singlePara.blocks.length, 1);
  assert.equal(singlePara.blocks[0].type, "paragraph");
  assert.ok(singlePara.title.startsWith("Just one paragraph"));

  const explicit = buildArticleFromText({
    title: "My Essay",
    text: "Opening sentence of the essay.",
    userId: "user_1",
  });
  assert.equal(explicit.title, "My Essay");
  assert.equal(explicit.blocks[0].type, "heading");
  assert.equal(explicit.blocks[0].text, "My Essay");
  assert.equal(explicit.blocks[1].text, "Opening sentence of the essay.");
});

test("splits huge unformatted single-paragraph pastes into readable paragraphs and chapters", () => {
  const sentence =
    "This is a clear sentence designed to verify automatic chunking across chapters. ";
  const wall = sentence.repeat(35).trim();
  const article = buildArticleFromText({ text: wall, userId: "user_1" });
  assert.ok(article.blocks.length >= 3);
  assert.ok(article.sections.length >= 2);
});

test("scopes deterministic IDs per user and rejects empty or oversized input", () => {
  const a = buildArticleFromText({ text: "Same note body", userId: "user_a" });
  const b = buildArticleFromText({ text: "Same note body", userId: "user_b" });
  const aAgain = buildArticleFromText({
    text: "Same note body",
    userId: "user_a",
  });
  assert.equal(a.id, aAgain.id);
  assert.notEqual(a.id, b.id);

  assert.throws(() => buildArticleFromText({ text: "   \n  " }), /paste some text/i);
  assert.throws(
    () => buildArticleFromText({ text: "a".repeat(MAX_PASTED_TEXT_CHARS + 1) }),
    /too long/i
  );
});
