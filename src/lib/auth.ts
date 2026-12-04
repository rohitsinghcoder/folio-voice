import { auth, currentUser } from "@clerk/nextjs/server";
import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, hasDatabase } from "@/db";
import { usageEvents } from "@/db/schema";

export interface AuthorizedUser {
  userId: string;
  email: string;
}

function getAllowedEmails(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS || "";
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Enforces Clerk authentication + ALLOWED_EMAILS allowlist so strangers cannot
 * trigger Playwright extractions or burn Gemini API quota.
 */
export async function requireAuthorizedUser(): Promise<
  | { ok: true; user: AuthorizedUser }
  | { ok: false; response: NextResponse }
> {
  // If Clerk isn't configured in a stripped local environment, fail closed in production
  if (!process.env.CLERK_SECRET_KEY) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Authentication is not configured on this server." },
          { status: 500 }
        ),
      };
    }
    return {
      ok: true,
      user: { userId: "local-dev", email: "local@dev" },
    };
  }

  const { userId } = await auth();
  if (!userId) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please sign in to access Folio Voice." },
        { status: 401 }
      ),
    };
  }

  const user = await currentUser();
  const emails = (user?.emailAddresses || [])
    .map((e) => e.emailAddress.trim().toLowerCase())
    .filter(Boolean);
  const primaryEmail =
    user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ||
    emails[0] ||
    "";

  const allowed = getAllowedEmails();
  if (allowed.size > 0) {
    const isAllowed = emails.some((e) => allowed.has(e));
    if (!isAllowed) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: `Access restricted. ${primaryEmail || "This account"} is not on the invite allowlist.`,
            code: "EMAIL_NOT_ALLOWED",
          },
          { status: 403 }
        ),
      };
    }
  }

  return {
    ok: true,
    user: { userId, email: primaryEmail },
  };
}

/**
 * Optional lightweight daily quota guard (uses Neon Postgres, zero Redis needed).
 */
export async function checkAndRecordUsage(
  userId: string,
  eventType: "extract" | "tts_section" | "voice_preview",
  dailyLimit: number,
  charsCount = 0
): Promise<{ allowed: boolean; usedToday: number }> {
  if (!hasDatabase()) return { allowed: true, usedToday: 0 };

  try {
    const db = getDb();
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.userId, userId),
          eq(usageEvents.eventType, eventType),
          gte(usageEvents.createdAt, since)
        )
      );
    const usedToday = rows[0]?.count ?? 0;
    if (usedToday >= dailyLimit) {
      return { allowed: false, usedToday };
    }

    await db.insert(usageEvents).values({
      userId,
      eventType,
      charsCount,
    });

    return { allowed: true, usedToday: usedToday + 1 };
  } catch (err) {
    console.warn("[quota] Non-fatal quota check error:", err);
    return { allowed: true, usedToday: 0 };
  }
}
