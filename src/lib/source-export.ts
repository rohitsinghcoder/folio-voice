import type { Content } from "pdfmake/interfaces";
import type { Source } from "./studio";
import { jpeg } from "./source-images";

export async function originalPdf(s: Source) {
  const name =
    s.title
      .replace(/[^a-z0-9 -]/gi, "")
      .slice(0, 95)
      .trim() || "Paper";
  if (s.file)
    return new File([s.file], name + ".pdf", { type: "application/pdf" });
  if (!s.pdfUrl) throw new Error("Original PDF unavailable.");
  const { request } = await import("./collect");
  const res = await request("/api/studio/pdf", { url: s.pdfUrl });
  return new File([await res.blob()], name + ".pdf", {
    type: "application/pdf",
  });
}

export async function exportSources(sources: Source[]) {
  const docs = sources.filter((s) => s.isPdf || s.pdfUrl);
  if (!docs.length) return printSources(sources);
  // Preserve searchable text, charts and page layout. Legacy imports have
  // rendered pages, so the pack still works if the origin becomes unavailable.
  const { PDFDocument } = await import("pdf-lib");
  const papers = new Map<Source, import("pdf-lib").PDFDocument>();
  for (const s of docs) {
    try {
      const pdf = await PDFDocument.load(
        await (await originalPdf(s)).arrayBuffer(),
      );
      if (pdf.getPageCount() === s.pages.length) papers.set(s, pdf);
    } catch {
      /* use local text and page images */
    }
  }
  const index = await printSources(
    sources.map((s) =>
      papers.has(s)
        ? {
            ...s,
            pages: [
              {
                text:
                  "Original document attached at the end · " +
                  s.pages.length +
                  " pages",
              },
            ],
          }
        : s,
    ),
  );
  if (!papers.size) return index;
  const combined = await PDFDocument.load(await index.arrayBuffer());
  for (const pdf of papers.values()) {
    for (const page of await combined.copyPages(pdf, pdf.getPageIndices()))
      combined.addPage(page);
  }
  const bytes = new Uint8Array(await combined.save());
  return new File([bytes], index.name, { type: "application/pdf" });
}

async function printSources(sources: Source[]) {
  const [{ default: pdf }, { default: fonts }] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  const content: Content[] = [];
  for (const [i, s] of sources.entries()) {
    content.push(
      {
        text: "FOLIO VOICE     /     SOURCE " + (i + 1),
        color: "#af4527",
        fontSize: 10,
        bold: true,
        pageBreak: i ? "before" : undefined,
      },
      { text: s.title, bold: true, fontSize: 21, margin: [0, 8, 0, 10] },
    );
    if (s.url)
      content.push({
        text: s.url,
        link: s.url,
        fontSize: 10,
        margin: [0, 0, 0, 12],
      });
    const seen = new Set<string>();
    for (const p of s.pages) {
      if (p.link)
        content.push({
          text: p.link,
          link: p.link,
          fontSize: 9,
          color: "#af4527",
          margin: [0, 8, 0, 4],
        });
      if (p.text)
        content.push({
          text: p.text,
          fontSize: 11,
          lineHeight: 1.35,
          margin: [0, 4, 0, 9],
        });
      for (const link of p.links || [])
        if (!p.text.includes(link))
          content.push({
            text: link,
            link,
            fontSize: 10,
            color: "#af4527",
            margin: [0, 0, 0, 6],
          });
      if (p.image && !seen.has(p.image)) {
        seen.add(p.image);
        content.push({
          image: await jpeg(p.image, 1800),
          fit: [510, 640],
          margin: [0, 8, 0, 4],
        });
        if (p.caption)
          content.push({
            text: p.caption,
            fontSize: 10,
            color: "#594f46",
            margin: [0, 0, 0, 12],
          });
      }
    }
  }
  return new Promise<File>((resolve, reject) => {
    try {
      pdf
        .createPdf(
          { content, pageSize: "A4", pageMargins: 40 },
          undefined,
          undefined,
          fonts as unknown as Record<string, string>,
        )
        .getBlob((blob) =>
          resolve(
            new File([blob], "Folio-sources.pdf", { type: "application/pdf" }),
          ),
        );
    } catch (e) {
      reject(e);
    }
  });
}
