import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/lib/auth";
import { saveUserProgress } from "@/lib/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      activeSectionIndex?: number;
      playbackTimeSec?: number;
      activeBlockId?: string | null;
      progressPct?: number;
    };

    await saveUserProgress(authResult.user.userId, id, {
      activeSectionIndex: Number(body.activeSectionIndex ?? 0),
      playbackTimeSec: Number(body.playbackTimeSec ?? 0),
      activeBlockId: body.activeBlockId ?? null,
      progressPct: Number(body.progressPct ?? 0),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save progress" },
      { status: 500 }
    );
  }
}

// Support navigator.sendBeacon (POST) on tab close / visibilitychange on mobile Chrome
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return PATCH(request, context);
}
