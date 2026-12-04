import { extractArticleFromUrl } from "../src/lib/extractor";

const url =
  process.argv[2] ||
  "https://www.anthropic.com/research/measuring-capabilities-pacing-frontier";

async function main() {
  console.log(`Extracting: ${url}`);
  const t0 = Date.now();
  const article = await extractArticleFromUrl(url, { forceRefresh: true });
  console.log(`Done in ${Date.now() - t0}ms!`);
  console.log(`ID: ${article.id}`);
  console.log(`Title: ${article.title}`);
  console.log(`Byline: ${article.byline || "(none)"}`);
  console.log(`Published: ${article.publishedAt || "(none)"}`);
  console.log(
    `Stats: ${article.wordCount} words (~${article.estimatedMinutes} min), ${article.blocks.length} blocks, ${article.sections.length} sections, ${article.visuals.length} visuals`
  );
  console.log("\nSections:");
  for (const s of article.sections) {
    console.log(
      `  [${s.index}] "${s.title}" — ${s.blockIds.length} blocks, ${s.charCount} chars`
    );
  }
  console.log("\nVisuals:");
  for (const v of article.visuals) {
    console.log(
      `  [${v.id}] (${v.kind}, ${v.width}x${v.height}) anchor=b-${v.anchorBlockIndex} active=b-${v.activeFromBlock}..b-${v.activeToBlock} | title="${v.title}" | caption="${(v.caption || "").slice(0, 90)}"`
    );
  }
  console.log("\nFirst 6 blocks:");
  for (const b of article.blocks.slice(0, 6)) {
    console.log(
      `  [${b.id}] (${b.type}, sec=${b.sectionIndex}, vis=${b.visualId || "-"}) ${b.text.slice(0, 110)}`
    );
  }
}

main().catch((err) => {
  console.error("Extraction failed:", err);
  process.exit(1);
});
