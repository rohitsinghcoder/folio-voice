import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/lib/auth";
import { getUserPreferences, saveUserPreferences } from "@/lib/cache";
import type { UserPreferencesData } from "@/types/article";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const preferences = await getUserPreferences(authResult.user.userId);
    return NextResponse.json({ preferences });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load preferences",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  try {
    const body = (await request.json()) as Partial<UserPreferencesData>;
    await saveUserPreferences(authResult.user.userId, body);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save preferences",
      },
      { status: 500 }
    );
  }
}
