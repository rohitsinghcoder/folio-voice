import { ShareImportClient } from "@/components/ShareImportClient";

export const dynamic = "force-dynamic";

function extractFirstUrl(
  ...candidates: Array<string | string[] | undefined>
): string | null {
  for (const cand of candidates) {
    const raw = Array.isArray(cand) ? cand[0] : cand;
    if (!raw) continue;
    const match = raw.match(/https?:\/\/[^\s<>"']+/i);
    if (match) {
      let value = match[0].replace(/[.,;:!?]+$/, "");
      while (
        value.endsWith(")") &&
        value.split(")").length > value.split("(").length
      )
        value = value.slice(0, -1);
      return value;
    }
  }
  return null;
}

export default async function ShareTargetPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const sharedUrl = extractFirstUrl(sp.url, sp.text, sp.title);
  const rawTitle = Array.isArray(sp.title) ? sp.title[0] : sp.title;
  const rawText = Array.isArray(sp.text) ? sp.text[0] : sp.text;
  const sharedText = !sharedUrl && rawText?.trim() ? rawText.trim() : null;

  return (
    <ShareImportClient
      sharedUrl={sharedUrl}
      sharedText={sharedText}
      sharedTitle={rawTitle}
    />
  );
}
