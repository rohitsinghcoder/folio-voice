import { asSource, type Source } from "./studio";
import { jpeg } from "./source-images";

export async function request(url: string, body?: unknown) {
  const res = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) {
    const problem = await res.json().catch(() => null);
    throw new Error(problem?.error || "The server didn’t respond. Try again.");
  }
  return res;
}

type Target = { url: string; pdf: boolean };
type Resolution = { thread?: Source; targets: Target[]; notices: string[] };
type Progress = (message: string) => void;

async function openTarget(target: Target) {
  if (target.pdf) {
    const { readPdf } = await import("./pdf-source");
    const file = await request("/api/studio/pdf", { url: target.url });
    const pdf = await readPdf(
      new File([await file.blob()], "Research paper.pdf", {
        type: "application/pdf",
      }),
    );
    return { ...pdf, url: target.url, pdfUrl: target.url };
  }
  const data = await (
    await request("/api/articles", { url: target.url })
  ).json();
  return asSource(data.article);
}

export async function collectLink(
  input: string,
  existing: Source[],
  progress: Progress,
) {
  const raw = input.match(/https?:\/\/[^\s<>"']+/i)?.[0] || input.trim();
  const url = /^https?:\/\//i.test(raw) ? raw : "https://" + raw;
  const { thread, targets, notices }: Resolution = await (
    await request("/api/studio/resolve", { url })
  ).json();
  const sources: Source[] = [];
  if (thread && !existing.some((s) => s.url === thread.url)) {
    progress("Saving the author’s posts and images…");
    for (const page of thread.pages) {
      if (!page.image) continue;
      try {
        page.image = await jpeg(page.image, 1600);
      } catch {
        delete page.image;
        notices.push("An X image was unavailable. The post text is included.");
      }
    }
    sources.push(thread);
  }
  const wanted = targets.filter((t) => !existing.some((s) => s.url === t.url));
  const selected = wanted.slice(0, 6 - existing.length - sources.length);
  if (wanted.length > selected.length)
    notices.push("The collection is full. Some linked pages were skipped.");
  // Limit browser rendering and PDF memory on mobile. Preserve author order.
  for (let i = 0; i < selected.length; i += 2) {
    const batch = selected.slice(i, i + 2);
    progress(
      "Reading " +
        batch
          .map((t) => (t.pdf ? "the PDF" : new URL(t.url).hostname))
          .join(" and ") +
        "…",
    );
    const responses = await Promise.allSettled(batch.map(openTarget));
    responses.forEach((result, j) => {
      if (result.status === "fulfilled") {
        const item = result.value;
        if (![...existing, ...sources].some((s) => s.url === item.url))
          sources.push(item);
      } else {
        notices.push(
          "Skipped " +
            new URL(batch[j].url).hostname +
            " — " +
            (result.reason?.message || "couldn’t read the page."),
        );
      }
    });
  }
  if (!sources.length)
    throw new Error(
      notices.join(" ") || "These sources are already in this notebook.",
    );
  return { sources, notices };
}
