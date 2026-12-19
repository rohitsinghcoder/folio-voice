import type { Source } from "./studio";

export async function readPdf(file: File): Promise<Source> {
  if (file.size > 25 * 1024 * 1024)
    throw new Error("Choose a PDF smaller than 25 MB.");
  const entry = "/pdfjs/pdf.min.mjs";
  const pdf: typeof import("pdfjs-dist") = await import(
    /* webpackIgnore: true */ entry
  );
  pdf.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const job = pdf.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
  });
  const pages: Source["pages"] = [];
  const canvas = document.createElement("canvas");
  try {
    const doc = await job.promise;
    if (doc.numPages > 60)
      throw new Error(
        "Choose a PDF up to 60 pages. You can print a page range to PDF.",
      );
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "",
        )
        .join("")
        .trim();
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: 1400 / Math.max(original.width, original.height),
      });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      pages.push({
        text,
        image: canvas.toDataURL("image/jpeg", 0.8),
        caption: "Page " + i,
      });
      page.cleanup();
    }
    const meta = await doc.getMetadata().catch(() => null);
    const title = (meta?.info as { Title?: string } | undefined)?.Title;
    return {
      isPdf: true,
      file,
      title: title?.trim().slice(0, 300) || file.name.replace(/\.pdf$/i, ""),
      pages,
    };
  } finally {
    canvas.width = canvas.height = 0;
    await job.destroy();
  }
}
