export const SCROLL_PAGE_SCRIPT = `(async () => {
  const total = Math.min(document.body.scrollHeight, 24000);
  const step = Math.max(850, Math.round(window.innerHeight * 0.9));
  for (let y = 0; y < total; y += step) {
    window.scrollTo(0, y);
    await new Promise(function(r) { setTimeout(r, 60); });
  }
  window.scrollTo(0, 0);
  const pendingImgs = Array.from(document.querySelectorAll("img"))
    .filter(function(img) { return !img.complete && img.loading !== "lazy"; })
    .slice(0, 20);
  await Promise.race([
    Promise.all([
      document.fonts ? document.fonts.ready.catch(function() {}) : Promise.resolve(),
      Promise.all(pendingImgs.map(function(img) {
        return new Promise(function(resolve) {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        });
      }))
    ]),
    new Promise(function(r) { setTimeout(r, 900); })
  ]);
  await new Promise(function(r) { setTimeout(r, 150); });
})()`;

export const HIDE_STICKY_OVERLAYS_SCRIPT = `(() => {
  const all = Array.from(document.querySelectorAll("*"));
  for (const el of all) {
    const pos = window.getComputedStyle(el).position;
    if (pos === "fixed" || pos === "sticky") {
      if (!el.hasAttribute("data-reader-visual-id") && !el.querySelector("[data-reader-visual-id]")) {
        el.style.setProperty("visibility", "hidden", "important");
      }
    }
  }
})()`;

export const EXTRACT_DOM_SCRIPT = `(() => {
  function cleanText(str) {
    return (str || "")
      .replace(/[\\u200b-\\u200d\\u2060\\ufeff]/g, "")
      .replace(/\\u00a0/g, " ")
      .replace(/\\s+/g, " ")
      .trim();
  }

  function getMeta(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const content = el ? (el.getAttribute("content") || el.textContent) : "";
      if (content && cleanText(content)) return cleanText(content);
    }
    return undefined;
  }

  function findMainRoot() {
    const candidates = Array.from(
      document.querySelectorAll(
        "article, main, [role='main'], .post-content, .article-content, .entry-content, .prose"
      )
    );
    let best = null;
    let bestScore = 0;

    for (const el of candidates) {
      const ps = Array.from(el.querySelectorAll("p"));
      let textLen = 0;
      for (const p of ps) {
        if (p.closest("nav, footer, aside, dialog, [role='dialog'], [aria-hidden='true']")) {
          continue;
        }
        textLen += cleanText(p.textContent || "").length;
      }
      const bonus = el.tagName === "ARTICLE" ? 1.15 : 1.0;
      const score = textLen * bonus;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best && bestScore > 200 ? best : document.body;
  }

  const root = findMainRoot();
  const rootH1 = root.querySelector("h1");
  const h1El = rootH1 || document.querySelector("h1");
  const title =
    cleanText(h1El ? h1El.textContent : "") ||
    getMeta(['meta[property="og:title"]', 'meta[name="twitter:title"]']) ||
    cleanText(document.title) ||
    "Untitled Article";

  const excerpt = getMeta([
    'meta[property="og:description"]',
    'meta[name="description"]',
  ]);

  const DATE_ONLY_REGEX =
    /^(?:(?:published|posted|updated)(?:\\s+on)?[:\\s]+)?(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}\\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2})$/i;

  const NOISE_TOKEN_REGEX =
    /^(?:(?:site|page|global|article|post|blog|entry|main|left|right|sticky|fixed|floating|bottom|top|inline|card|section|widget|uni|glue|dm|footer|hero)[-_])?(?:cookies?|cookie[-_]?(?:banner|notice|consent|bar|modal|popup|dialog|settings|preferences)|consent[-_]?(?:banner|notice|bar|modal|popup|dialog)|newsletter(?:[-_]?(?:signup|sign[-_]?up|form|box|card|banner|cta|widget|container|wrapper|section|bar|block|modal|subscribe|disclaimer))?|subscribe(?:[-_]?(?:box|form|card|banner|cta|widget|container|wrapper|section|bar|block|modal))?|share[-_]?(?:bar|buttons|links|widget|tools|menu|box|panel|section|container|actions)|social[-_]?(?:share|links|buttons|bar|icons|widget|menu)|related[-_]?(?:posts|articles|stories|content|links|reads|reading|items|cards|section|container|wrapper|list|grid)|keep[-_]?reading|read[-_]?next|more[-_]?(?:stories|articles|posts|reads)|recommended[-_]?(?:posts|articles|stories|reads|reading)|breadcrumbs?|table[-_]?of[-_]?contents|toc(?:[-_]?(?:nav|navigation|menu|list|sidebar|panel|box|drawer|widget|wrapper|container|aside|rail|tree|links|items))?|sidebar(?:[-_]?(?:nav|menu|panel|wrapper|container|widget|widgets|left|right|inner|content|area|rail|column|col))?|site[-_]?nav(?:igation)?|nav[-_]?bar|navbar|site[-_]?footer|page[-_]?footer|article[-_]?footer|post[-_]?footer|entry[-_]?footer|footer|(?:article|post|blog|blog[-_]?article)[-_]?tags|(?:tag|tags|topic|topics|label|labels)[-_]?(?:list|chips|pills|container|wrapper|nav|bar)|(?:article|post|hero)[-_]?authors?(?:[-_]?(?:actions|wrapper|list|bar|card|cards|bio))?|author[-_]?(?:bio|card|cards|actions|list))(?:[-_]?(?:wrapper|container|inner|box|section|block|area|bar|panel|widget|list|nav|menu|links|buttons|cards?|grid|actions))?$/;

  const RELATED_HEADING_REGEX =
    /^(keep reading|read next|read more|more stories|more articles|more posts|more from\\b.*|other\\s+(?:posts|articles|stories)(?:\\s+of\\s+interest)?|quick\\s+links|related(?:\\s+(?:articles|posts|stories|reading|content|research|news))?|recommended(?:\\s+(?:for you|reading|articles|posts|stories))?|up next|you may also like|you might also like|continue reading|latest(?:\\s+(?:news|articles|posts|stories))?|popular(?:\\s+(?:articles|posts|stories))?|trending(?:\\s+(?:now|stories|articles))?)$/i;

  const EMPTY_CHROME_HEADING_REGEX =
    /^(learn more|read more|explore more|get started|related(?:\\s+(?:posts|articles|stories))?|keep reading|other\\s+(?:posts|articles|stories)(?:\\s+of\\s+interest)?|quick\\s+links|share|authors?|tags|topics)$/i;

  function proseLengthInside(el) {
    let total = 0;
    for (const p of Array.from(el.querySelectorAll("p"))) {
      if (p.closest("a, nav, footer, aside, dialog, [role='dialog'], [aria-hidden='true']")) {
        continue;
      }
      const len = cleanText(p.textContent || "").length;
      if (len >= 80) total += len;
    }
    return total;
  }

  function hasLongProseOutsideLinks(el) {
    for (const p of Array.from(el.querySelectorAll("p"))) {
      if (p.closest("a")) continue;
      if (cleanText(p.textContent || "").length >= 140) return true;
    }
    return false;
  }

  const rootProseLen = proseLengthInside(root);

  function isVisible(el) {
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number.parseFloat(style.opacity || "1") < 0.05
    ) {
      return false;
    }
    // Elements with display: contents generate no layout box (0x0 rect),
    // but their children still render normally in the page layout.
    if (style.display === "contents") {
      return true;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width > 1 && rect.height > 1) {
      return true;
    }
    const tag = el.tagName.toLowerCase();
    if (
      (tag === "div" || tag === "section" || tag === "span" || tag === "article" || tag === "main") &&
      el.children.length > 0 &&
      style.overflow !== "hidden" &&
      style.overflow !== "clip" &&
      style.overflowY !== "hidden" &&
      style.overflowY !== "clip" &&
      style.clip === "auto" &&
      (!style.clipPath || style.clipPath === "none")
    ) {
      return true;
    }
    return false;
  }

  function hasNoiseToken(el) {
    const tokens = [];
    if (typeof el.className === "string" && el.className) {
      for (const rawTok of el.className.split(/\\s+/)) {
        if (!rawTok) continue;
        // Skip Tailwind state/breakpoint/container variant classes (e.g. toc-visible:@md:col-span-8)
        // and arbitrary CSS value/selector classes.
        if (/[:[\\]()]/.test(rawTok)) continue;

        // Check BEM tokens (e.g. uni-article-hero__authors-actions -> hero-authors-actions)
        if (rawTok.includes("__")) {
          const parts = rawTok.split("__");
          const block = parts[0];
          const elem = parts[1] || "";
          // CSS Module style: ComponentName_localName__hash5
          if (parts.length === 2 && /^[A-Z]/.test(block) && block.includes("_")) {
            const localName = block.slice(block.indexOf("_") + 1);
            tokens.push(localName.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase());
            continue;
          }
          // BEM style: check block, element, and combined (block-element)
          const blockNorm = block.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
          const elemNorm = elem.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
          tokens.push(blockNorm);
          if (elemNorm) {
            tokens.push(elemNorm);
            tokens.push(blockNorm + "-" + elemNorm);
          }
          continue;
        }

        let norm = rawTok;
        const underIdx = norm.indexOf("_");
        if (underIdx > 0 && underIdx < norm.length - 1 && /^[A-Z]/.test(norm)) {
          norm = norm.slice(underIdx + 1);
        }
        norm = norm.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
        tokens.push(norm);
      }
    }
    if (el.id) {
      tokens.push(
        el.id.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().trim()
      );
    }
    for (const tok of tokens) {
      if (NOISE_TOKEN_REGEX.test(tok)) return true;
    }
    return false;
  }

  const noiseCache = new WeakMap();

  function isNoiseContainer(el) {
    if (!el || el === root) return false;
    if (noiseCache.has(el)) return noiseCache.get(el);
    const res = computeIsNoiseContainer(el);
    noiseCache.set(el, res);
    return res;
  }

  function computeIsNoiseContainer(el) {
    const tag = el.tagName.toLowerCase();
    if (
      tag === "nav" ||
      tag === "footer" ||
      tag === "aside" ||
      tag === "script" ||
      tag === "style" ||
      tag === "noscript" ||
      tag === "template" ||
      tag === "form" ||
      tag === "dialog"
    ) {
      return true;
    }
    if (el.getAttribute("aria-hidden") === "true") return true;
    const role = (el.getAttribute("role") || "").toLowerCase();
    if (
      role === "navigation" ||
      role === "banner" ||
      role === "contentinfo" ||
      role === "complementary" ||
      role === "search" ||
      role === "dialog" ||
      role === "alertdialog"
    ) {
      return true;
    }
    if (tag === "header" && !el.querySelector("h1")) {
      return true;
    }

    // Structural guard: never let class/id/heading heuristics discard the main heading or body wrapper
    if (rootH1 && (el === rootH1 || el.contains(rootH1))) {
      return false;
    }
    if (rootProseLen >= 180 && proseLengthInside(el) >= rootProseLen * 0.45) {
      return false;
    }

    const testId = (el.getAttribute("data-testid") || "").toLowerCase();
    if (
      testId === "author-list" ||
      testId === "related-articles" ||
      testId === "keep-reading" ||
      el.getAttribute("data-article-hero-actions") === "true" ||
      el.classList.contains("uni-article-hero__authors-actions") ||
      el.classList.contains("uni-article-hero__authors-wrapper") ||
      el.classList.contains("uni-blog-article-tags") ||
      el.classList.contains("audio-player-tts")
    ) {
      return true;
    }

    if (hasNoiseToken(el)) {
      return true;
    }

    if (tag === "div" || tag === "section") {
      const firstHeading = el.querySelector("h2, h3, h4");
      if (firstHeading) {
        const headingText = cleanText(firstHeading.textContent || "");
        if (
          RELATED_HEADING_REGEX.test(headingText) &&
          !hasLongProseOutsideLinks(el) &&
          el.querySelectorAll("a[href]").length >= 2
        ) {
          return true;
        }
      }
    }

    return false;
  }

  function isInsideNoise(el) {
    let cur = el;
    while (cur && cur !== root && cur !== document.body) {
      if (isNoiseContainer(cur)) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function extractJsonLdDate() {
    for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
      try {
        const parsed = JSON.parse(script.textContent || "");
        const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
        while (stack.length > 0) {
          const obj = stack.shift();
          if (!obj || typeof obj !== "object") continue;
          if (typeof obj.datePublished === "string" && cleanText(obj.datePublished)) {
            return cleanText(obj.datePublished);
          }
          if (Array.isArray(obj["@graph"])) {
            stack.push(...obj["@graph"]);
          }
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    }
    return undefined;
  }

  let publishedAt =
    getMeta([
      'meta[property="article:published_time"]',
      'meta[name="article:published_time"]',
      'meta[name="publish-date"]',
      'meta[name="date"]',
      'meta[name="DC.date.issued"]',
      'meta[itemprop="datePublished"]',
    ]) || extractJsonLdDate();

  if (!publishedAt) {
    for (const timeEl of Array.from(root.querySelectorAll("time"))) {
      if (timeEl.closest("a") || isInsideNoise(timeEl)) continue;
      const dt = cleanText(timeEl.getAttribute("datetime") || timeEl.textContent || "");
      if (dt) {
        publishedAt = dt;
        break;
      }
    }
  }

  if (!publishedAt) {
    const metaNodes = Array.from(
      root.querySelectorAll(
        "[data-article-hero-copy-region='meta'] p, [data-article-hero-copy-region='meta'] span, header p, header span, p, span"
      )
    ).slice(0, 30);
    for (const node of metaNodes) {
      if (node.closest("a") || isInsideNoise(node)) continue;
      if (node.children.length > 1) continue;
      const txt = cleanText(node.textContent || "");
      if (txt.length >= 6 && txt.length <= 40 && DATE_ONLY_REGEX.test(txt)) {
        publishedAt = txt.replace(/^(?:published|posted|updated)(?:\\s+on)?[:\\s]+/i, "").trim();
        break;
      }
    }
  }

  function isFigureCaptionText(txt) {
    return /^(figure|fig\\.|chart|table|source|note)\\s*\\d*[:.]/i.test(txt);
  }

  function countProseParagraphs(container) {
    let count = 0;
    for (const p of Array.from(container.querySelectorAll("p"))) {
      const txt = cleanText(p.textContent || "");
      if (txt.length >= 200 && !isFigureCaptionText(txt)) {
        count++;
      }
    }
    return count;
  }

  function promoteChartContainer(leaf) {
    let best = leaf.closest("figure") || leaf;
    if (!root.contains(best)) best = leaf;

    let cur = best.parentElement;
    for (let depth = 0; depth < 6 && cur && cur !== root && cur !== document.body; depth++) {
      if (isNoiseContainer(cur)) break;
      if (window.getComputedStyle(cur).display === "contents") {
        cur = cur.parentElement;
        continue;
      }
      const rect = cur.getBoundingClientRect();
      if (rect.height > 1150 || rect.width > 1420) break;
      if (countProseParagraphs(cur) > 0) break;
      if (cur.querySelector("h1, h2")) break;

      best = cur;
      const ownText = cleanText(cur.textContent || "");
      if (/\\bFigure\\s+\\d+[.:]/i.test(ownText)) {
        break;
      }
      cur = cur.parentElement;
    }
    return best;
  }

  function hasRealChartElement(container) {
    for (const c of Array.from(container.querySelectorAll("canvas"))) {
      const r = c.getBoundingClientRect();
      if (r.width >= 150 && r.height >= 80 && isVisible(c)) return true;
    }
    for (const s of Array.from(container.querySelectorAll("svg"))) {
      if (s.closest("button, a")) continue;
      const r = s.getBoundingClientRect();
      if (r.width >= 150 && r.height >= 80 && isVisible(s)) return true;
    }
    return false;
  }

  function figureHasVisualMedia(fig) {
    if (hasRealChartElement(fig)) return true;
    for (const img of Array.from(fig.querySelectorAll("img"))) {
      if (!isVisible(img)) continue;
      const r = img.getBoundingClientRect();
      if (r.width >= 180 && r.height >= 90) return true;
    }
    for (const vid of Array.from(fig.querySelectorAll("video"))) {
      if (!isVisible(vid)) continue;
      const r = vid.getBoundingClientRect();
      if (r.width >= 180 && r.height >= 90) return true;
    }
    for (const tbl of Array.from(fig.querySelectorAll("table"))) {
      if (!isVisible(tbl) || tbl.querySelectorAll("tr").length < 3) continue;
      const r = tbl.getBoundingClientRect();
      if (r.width >= 180 && r.height >= 90) return true;
    }
    return false;
  }

  function normalizedVisualImgSrc(container) {
    const img =
      container.tagName.toLowerCase() === "img"
        ? container
        : container.querySelector("img");
    if (!img) return "";
    const src = img.currentSrc || img.getAttribute("src") || "";
    if (!src || src.startsWith("data:")) return "";
    try {
      const u = new URL(src, location.href);
      // Strip Google CDN resize suffixes (e.g. =w389-rw, =s1200) so hero + inline copies match
      const cleanPath = u.pathname.replace(/=[wsh]\\d+[^/]*$/i, "");
      return u.origin + cleanPath;
    } catch {
      return src.split("?")[0].replace(/=[wsh]\\d+[^/]*$/i, "");
    }
  }

  function readableInnerText(node) {
    const clone = node.cloneNode(true);
    const junk = clone.querySelectorAll(
      "button, svg, script, style, [aria-hidden='true'], .sr-only, .visually-hidden, .caption__clones"
    );
    for (const n of Array.from(junk)) n.remove();
    return cleanText((clone.textContent || "").replace(/\\r?\\n+/g, " — "));
  }

  const visualElements = [];
  const rawCandidates = Array.from(
    root.querySelectorAll("figure, img, svg, canvas, table")
  );

  for (const el of rawCandidates) {
    if (!isVisible(el)) continue;
    let noise = false;
    let p = el;
    while (p && p !== root) {
      if (isNoiseContainer(p)) {
        noise = true;
        break;
      }
      p = p.parentElement;
    }
    if (noise) continue;

    const rect = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();

    if (rect.width < 220 || rect.height < 110) continue;
    if (tag === "table" && el.querySelectorAll("tr").length < 3) continue;
    if (tag === "svg" && el.closest("button, a")) continue;
    // Skip text-only <figure> containers (e.g. quote/testimonial figures or code blocks)
    // so walk() extracts their <blockquote>/<pre> content instead of screenshotting text.
    if (tag === "figure" && !figureHasVisualMedia(el)) continue;

    let container = el;
    let kind = "image";

    if (tag === "svg" || tag === "canvas") {
      container = promoteChartContainer(el);
      kind = "chart";
    } else if (tag === "figure") {
      container = promoteChartContainer(el);
      kind = hasRealChartElement(container) ? "chart" : "figure";
    } else if (tag === "table") {
      container = el.closest("figure") || el;
      kind = "figure";
    } else if (tag === "img") {
      const fig = el.closest("figure");
      if (fig && figureHasVisualMedia(fig)) {
        container = promoteChartContainer(fig);
        kind = hasRealChartElement(container) ? "chart" : "figure";
      } else {
        container = el;
        kind = "image";
      }
    }

    const cRect = container.getBoundingClientRect();
    if (cRect.width < 220 || cRect.height < 110 || cRect.height > 1300) continue;

    let alreadyCovered = false;
    for (const v of visualElements) {
      if (v.el === container || v.el.contains(container)) {
        alreadyCovered = true;
        break;
      }
    }
    if (alreadyCovered) continue;

    for (let i = visualElements.length - 1; i >= 0; i--) {
      if (container.contains(visualElements[i].el)) {
        visualElements.splice(i, 1);
      }
    }

    // Deduplicate identical image assets (e.g. hero thumbnail + full inline diagram on research.google)
    const imgElForAlt =
      container.tagName.toLowerCase() === "img"
        ? container
        : container.querySelector("img");
    const candidateAlt = imgElForAlt && imgElForAlt.alt ? cleanText(imgElForAlt.alt) : "";
    const imgKey = !hasRealChartElement(container) ? normalizedVisualImgSrc(container) : "";
    if (imgKey || (candidateAlt.length >= 25 && kind !== "chart")) {
      const existingIdx = visualElements.findIndex(
        (v) =>
          (imgKey && v.imgKey && v.imgKey === imgKey) ||
          (candidateAlt.length >= 25 &&
            v.alt &&
            v.alt.toLowerCase() === candidateAlt.toLowerCase() &&
            v.kind !== "chart")
      );
      if (existingIdx !== -1) {
        const existing = visualElements[existingIdx];
        const newArea = Math.round(cRect.width) * Math.round(cRect.height);
        const oldArea = existing.width * existing.height;
        if (newArea <= oldArea) continue;
        visualElements.splice(existingIdx, 1);
      }
    }

    let caption;
    let visualTitle;
    let alt;

    for (const node of Array.from(container.querySelectorAll("figcaption, p, div, span"))) {
      if (node.closest(".caption__clones")) continue;
      if (node.children.length > 4) continue;
      const t = readableInnerText(node);
      if (t.length >= 18 && t.length <= 1200 && isFigureCaptionText(t)) {
        caption = t;
        break;
      }
    }

    if (!caption && container.nextElementSibling) {
      const nextTxt = readableInnerText(container.nextElementSibling);
      if (nextTxt.length >= 18 && nextTxt.length <= 1200 && isFigureCaptionText(nextTxt)) {
        caption = nextTxt;
        container.nextElementSibling.setAttribute("data-reader-consumed-caption", "true");
      }
    }

    if (!caption) {
      const figcap = container.querySelector("figcaption");
      if (figcap) caption = readableInnerText(figcap);
    }

    const imgEl =
      container.tagName.toLowerCase() === "img"
        ? container
        : container.querySelector("img");
    if (imgEl && imgEl.alt) alt = cleanText(imgEl.alt);

    const headingInside = container.querySelector("h3, h4, h5, h6");
    if (caption) {
      const strippedLead = caption.replace(/^(Figure|Fig\\.|Chart|Table)\\s*\\d+[.:]\\s*/i, "");
      const leadMatch = caption.match(/^(Figure|Fig\\.|Chart|Table)\\s*\\d+[.:]/i);
      const firstSentence = strippedLead.split(/(?<=[.!?])\\s+/)[0] || "";
      const combined = leadMatch
        ? (leadMatch[0] + " " + firstSentence).trim()
        : firstSentence;
      if (combined && combined.length <= 140) {
        visualTitle = combined;
      } else if (combined) {
        visualTitle = combined.slice(0, 136) + "…";
      }
    }
    if (!visualTitle && headingInside) {
      visualTitle = readableInnerText(headingInside);
    }
    if (!visualTitle && alt && alt.length <= 120) {
      visualTitle = alt;
    }

    visualElements.push({
      el: container,
      kind,
      title: visualTitle,
      caption,
      alt,
      imgKey,
      width: Math.round(cRect.width),
      height: Math.round(cRect.height),
    });
  }

  for (let i = 0; i < visualElements.length; i++) {
    visualElements[i].el.setAttribute("data-reader-visual-id", "v-" + i);
  }

  function extractReadableText(el) {
    const clone = el.cloneNode(true);
    const junk = clone.querySelectorAll(
      "sup, button, svg, script, style, [aria-hidden='true'], .sr-only, .visually-hidden, .katex-mathml, .MathJax_Preview, mjx-assistive-mml, annotation"
    );
    for (const n of Array.from(junk)) n.remove();
    return cleanText(clone.textContent || "");
  }

  const items = [];
  const rawMetaAuthor = getMeta([
    'meta[name="author"]',
    'meta[name="article-author"]',
    'meta[name="authors"]',
    'meta[property="article:author"]',
  ]);
  let byline =
    rawMetaAuthor && !/^https?:\\/\\//i.test(rawMetaAuthor)
      ? rawMetaAuthor.replace(/,(?=\\S)/g, ", ")
      : undefined;
  const seenVisualIds = new Set();
  const seenTexts = new Set();

  function isShortTagLinkItem(li) {
    const anchors = Array.from(li.querySelectorAll("a"));
    if (anchors.length !== 1) return false;
    const liText = extractReadableText(li);
    const aText = extractReadableText(anchors[0]);
    return (
      liText.length > 0 &&
      liText.length <= 65 &&
      liText === aText &&
      !/[.?!:]/.test(liText)
    );
  }

  function isTagChipList(ul) {
    if (!ul) return false;
    const lis = Array.from(ul.children).filter((c) => c.tagName.toLowerCase() === "li");
    if (lis.length === 0) return false;
    return lis.every((li) => isShortTagLinkItem(li));
  }

  function walk(node) {
    if (node !== root && isNoiseContainer(node)) return;
    if (node.getAttribute("data-reader-consumed-caption") === "true") return;
    if (!isVisible(node)) return;

    const vId = node.getAttribute("data-reader-visual-id");
    if (vId && !seenVisualIds.has(vId)) {
      seenVisualIds.add(vId);
      const idx = Number(vId.slice(2));
      const meta = visualElements[idx];
      if (meta) {
        items.push({
          kind: "visual",
          visualDomId: vId,
          visualKind: meta.kind,
          visualTitle: meta.title,
          visualCaption: meta.caption,
          visualAlt: meta.alt,
          width: meta.width,
          height: meta.height,
        });
      }
      return;
    }

    const tag = node.tagName.toLowerCase();

    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4") {
      const text = extractReadableText(node);
      if (text.length >= 2 && !seenTexts.has("H:" + text)) {
        seenTexts.add("H:" + text);
        items.push({
          kind: "block",
          blockType: "heading",
          level: Number(tag.slice(1)),
          text,
        });
      }
      return;
    }

    if (tag === "pre") {
      const rawCode = (node.textContent || "").replace(/\\r\\n/g, "\\n").trim();
      if (rawCode.length >= 10) {
        const clipped =
          rawCode.length > 4000
            ? rawCode.slice(0, 4000) + "\\n// … (truncated)"
            : rawCode;
        const key = "C:" + clipped.slice(0, 200);
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          items.push({
            kind: "block",
            blockType: "code",
            text: clipped,
          });
        }
      }
      return;
    }

    if (tag === "figure") {
      // Non-visual <figure> wrapping a blockquote + attribution figcaption (e.g. DeepMind quotes/testimonials)
      const bq = node.querySelector("blockquote");
      if (bq && !node.querySelector("[data-reader-visual-id]")) {
        const quoteText = extractReadableText(bq);
        if (quoteText.length >= 12) {
          const figcap = node.querySelector("figcaption");
          let attr = "";
          if (figcap) {
            const parts = [];
            for (const leaf of Array.from(figcap.querySelectorAll("div, p, span, cite"))) {
              if (leaf.children.length > 0) continue;
              const t = cleanText(leaf.textContent || "");
              if (t && !parts.includes(t)) parts.push(t);
            }
            attr = parts.length > 0 ? parts.join(", ") : readableInnerText(figcap);
          }
          const combined =
            attr && attr.length <= 160 && !quoteText.includes(attr)
              ? quoteText + " — " + attr
              : quoteText;
          if (!seenTexts.has("P:" + quoteText) && !seenTexts.has("P:" + combined)) {
            seenTexts.add("P:" + quoteText);
            seenTexts.add("P:" + combined);
            items.push({
              kind: "block",
              blockType: "quote",
              text: combined,
            });
          }
        }
        return;
      }
    }

    if (tag === "blockquote") {
      const text = extractReadableText(node);
      if (text.length >= 12 && !seenTexts.has("P:" + text)) {
        seenTexts.add("P:" + text);
        items.push({
          kind: "block",
          blockType: "quote",
          text,
        });
      }
      return;
    }

    if (tag === "figcaption") {
      return;
    }

    if (tag === "p") {
      if (node.querySelector("[data-reader-visual-id]")) {
        for (const child of Array.from(node.children)) walk(child);
        return;
      }
      const text = extractReadableText(node);
      if (text.length < 15) return;
      if (node.closest("a") && text.length < 140) return;

      if (!byline && items.length <= 3 && /^by\\s+[A-Z]/i.test(text) && text.length < 180) {
        byline = text;
      }
      // Skip hero author-list <p> that duplicates meta byline verbatim (e.g. DeepMind cover__text--authors)
      if (
        rawMetaAuthor &&
        byline &&
        items.length <= 2 &&
        (node.classList.contains("cover__text--authors") ||
          text.toLowerCase() === byline.toLowerCase())
      ) {
        return;
      }
      if (
        /^(published|updated|share|copy link|read more)$/i.test(text) ||
        (items.length <= 3 &&
          (DATE_ONLY_REGEX.test(text) || /^\\d+\\s*min(?:ute)?s?\\s*read$/i.test(text)))
      ) {
        return;
      }

      if (isFigureCaptionText(text) && items.length > 0 && items[items.length - 1].kind === "visual") {
        const lastVis = items[items.length - 1];
        if (!lastVis.visualCaption) {
          lastVis.visualCaption = text;
          const strippedLead = text.replace(/^(Figure|Fig\\.|Chart|Table)\\s*\\d+[.:]\\s*/i, "");
          const leadMatch = text.match(/^(Figure|Fig\\.|Chart|Table)\\s*\\d+[.:]/i);
          const firstSentence = strippedLead.split(/(?<=[.!?])\\s+/)[0] || "";
          const combined = leadMatch ? (leadMatch[0] + " " + firstSentence).trim() : firstSentence;
          if (combined && combined.length <= 140) lastVis.visualTitle = combined;
        }
        return;
      }

      if (!seenTexts.has("P:" + text)) {
        seenTexts.add("P:" + text);
        items.push({
          kind: "block",
          blockType: "paragraph",
          text,
        });
      }
      return;
    }

    if (tag === "li") {
      if (node.querySelector("[data-reader-visual-id]")) {
        for (const child of Array.from(node.children)) walk(child);
        return;
      }
      if (isShortTagLinkItem(node) && isTagChipList(node.parentElement)) {
        return;
      }
      const text = extractReadableText(node);
      if (text.length >= 22 && !seenTexts.has("P:" + text)) {
        seenTexts.add("P:" + text);
        items.push({
          kind: "block",
          blockType: "list-item",
          text,
        });
      }
      return;
    }

    for (const child of Array.from(node.children)) {
      walk(child);
    }
  }

  walk(root);

  if (!byline) {
    const authorBox = root.querySelector('[data-testid="author-list"]');
    if (authorBox) {
      const clone = authorBox.cloneNode(true);
      for (const h of Array.from(clone.querySelectorAll("h1, h2, h3, h4"))) {
        h.remove();
      }
      const authorTxt = cleanText(clone.textContent || "");
      if (authorTxt && authorTxt.length <= 140) {
        byline = authorTxt;
      }
    }
  }

  // Drop empty CTA/chrome headings (e.g. "Learn more" with only button cards before "Acknowledgements")
  // and any dangling headings at the very end of the article.
  const hasNonHeadingContent = items.some(
    (it) => it.kind === "visual" || (it.kind === "block" && it.blockType !== "heading")
  );
  if (hasNonHeadingContent) {
    for (let i = items.length - 1; i >= 0; i--) {
      const cur = items[i];
      if (cur.kind !== "block" || cur.blockType !== "heading") continue;
      const next = items[i + 1];
      const isTrailing = !next;
      const isEmptyChrome =
        EMPTY_CHROME_HEADING_REGEX.test(cur.text || "") &&
        (!next || (next.kind === "block" && next.blockType === "heading"));
      if (isEmptyChrome || (isTrailing && i > 0)) {
        items.splice(i, 1);
      }
    }
  }

  return {
    title,
    byline,
    publishedAt,
    excerpt,
    items,
  };
})()`;
