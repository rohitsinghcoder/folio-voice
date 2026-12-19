import type { Source } from "./studio";

export async function jpeg(url: string, max = 1400) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  try {
    await image.decode();
  } catch {
    throw new Error(
      "A figure could not be loaded. Try the PDF version of this source.",
    );
  }
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, image.width * scale);
  canvas.height = Math.max(1, image.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL("image/jpeg", 0.82);
  canvas.width = canvas.height = 0;
  return data;
}

export function figures(sources: Source[]) {
  const result = new Map<string, { source: number; page: number }>();
  sources.forEach((s, i) =>
    s.pages.forEach((p, j) => {
      if (p.image && !result.has(p.image))
        result.set(p.image, { source: i + 1, page: j + 1 });
    }),
  );
  return result;
}
