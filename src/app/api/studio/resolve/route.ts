import { NextResponse } from "next/server";
import { checkAndRecordUsage, requireAuthorizedUser } from "@/lib/auth";
import { inspectLink, linkedPapers } from "@/lib/public-document";
import { postId, readThread } from "@/lib/x-thread";
import { assertSafePublicHttpUrl } from "@/lib/url-safety";
export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await requireAuthorizedUser();
  if (!auth.ok) return auth.response;
  try {
    const { url } = await request.json();
    const address = assertSafePublicHttpUrl(url);
    const id = postId(address);
    const quota = await checkAndRecordUsage(auth.user.userId, "resolve", 60);
    if (!quota.allowed)
      return NextResponse.json(
        { error: "Daily link lookup limit reached." },
        { status: 429 },
      );
    const { thread, links, notices } = id
      ? await readThread(id)
      : { thread: undefined, links: [address.href], notices: [] as string[] };
    const limit = id ? 5 : 1;
    if (links.length > limit)
      notices.push(
        "Only the first five distinct links were opened. The others remain in the thread.",
      );
    const targets = await Promise.all(
      links.slice(0, limit).map(async (link) => {
        try {
          return await inspectLink(link);
        } catch {
          // Some sites reject HEAD. Article extraction still checks the URL and DNS.
          return { url: link, pdf: /\.pdf($|\?)/i.test(link) };
        }
      }),
    );
    const article = targets.find((t) => !t.pdf);
    if (article && targets.length < 5 && !targets.some((t) => t.pdf)) {
      try {
        const documents = await linkedPapers(article.url);
        targets.push(...documents.slice(0, 5 - targets.length));
      } catch {
        notices.push(
          "Couldn’t check for related papers. The article can still be read.",
        );
      }
    }
    return NextResponse.json({
      thread,
      targets: [...new Map(targets.map((t) => [t.url, t])).values()],
      notices,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Unable to read this link.",
      },
      { status: 400 },
    );
  }
}
