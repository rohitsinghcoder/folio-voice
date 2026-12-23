import type { ExtractedArticle } from "@/types/article";
import { isHttpUrl } from "./input-kind";

export type Source = {
  title: string;
  articleId?: string;
  url?: string;
  pdfUrl?: string;
  isPdf?: boolean;
  file?: File;
  pages: {
    text: string;
    image?: string;
    link?: string;
    links?: string[];
    caption?: string;
  }[];
};
export type Point = { text: string; source: number; page: number };
export type Notebook = { id: string; sources: Source[]; notices?: string[] };
export function sourceLinks(sources: Source[]) {
  return [
    ...new Set(sources.flatMap((s) => (isHttpUrl(s.url) ? [s.url!] : []))),
  ];
}

export function asSource(article: ExtractedArticle): Source {
  const pages: Source["pages"] = [];
  for (const block of article.blocks) {
    const visual = article.visuals.find((v) => v.id === block.visualId);
    const image = visual?.imageUrl;
    const last = pages.at(-1);
    if (!last || last.image !== image || last.text.length > 3500) {
      pages.push({
        text: block.text,
        image,
        caption: visual?.caption || visual?.title,
      });
    } else {
      last.text += "\n\n" + block.text;
    }
  }
  // Adjacent figures can share a block. Retain even those without a primary block.
  const attached = new Set(pages.map((p) => p.image));
  for (const v of article.visuals) {
    if (!attached.has(v.imageUrl)) {
      pages.push({
        text: v.alt || "",
        image: v.imageUrl,
        caption: v.caption || v.title,
      });
      attached.add(v.imageUrl);
    }
  }
  return {
    title: article.title,
    articleId: article.id,
    url: isHttpUrl(article.url) ? article.url : undefined,
    pages,
  };
}

export const words = (text: string) =>
  text.trim().split(/\s+/).filter(Boolean).length;
