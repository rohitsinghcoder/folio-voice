import { requireAuthorizedUser, checkAndRecordUsage } from "@/lib/auth";
import { fetchPdf } from "@/lib/public-document";
export const maxDuration = 45;
export async function POST(request: Request) {
  const auth = await requireAuthorizedUser();
  if (!auth.ok) return auth.response;
  const quota = await checkAndRecordUsage(auth.user.userId, "extract", 30);
  if (!quota.allowed)
    return Response.json(
      { error: "Daily document limit reached." },
      { status: 429 },
    );
  try {
    const { url } = await request.json();
    const data = await fetchPdf(url);
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(data));
        controller.close();
      },
    });
    return new Response(body, {
      headers: {
        "content-type": "application/pdf",
        "Content-Disposition": "attachment; filename=source.pdf",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json(
      { error: "Couldn’t read this public PDF." },
      { status: 422 },
    );
  }
}
