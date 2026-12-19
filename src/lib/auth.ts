import { auth, currentUser } from "@clerk/nextjs/server";
import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, hasDatabase } from "@/db";
import { usageEvents } from "@/db/schema";

export interface AuthorizedUser {
  userId: string;
  email: string;
}

interface CachedEmailIdentity {
  emails: string[];
  primaryEmail: string;
  expiresAt: number;
}

const USER_EMAIL_CACHE_TTL_MS = 5 * 60 * 1000;
const USER_EMAIL_CACHE_MAX = 500;
const userEmailCache = new Map<string, CachedEmailIdentity>();

function getAllowedEmails(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS || "";
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );
}

function extractEmailsFromClaims(
  claims: Record<string, unknown> | null | undefined
): { emails: string[]; primaryEmail: string } | null {
  if (!claims) return null;
  const found: string[] = [];

  for (const key of [
    "email",
    "primaryEmail",
    "primary_email",
    "primary_email_address",
    "email_address",
  ]) {
    const v = claims[key];
    if (typeof v === "string" && v.includes("@")) {
      found.push(v.trim().toLowerCase());
    }
  }

  if (Array.isArray(claims.emails)) {
    for (const item of claims.emails) {
      if (typeof item === "string" && item.includes("@")) {
        found.push(item.trim().toLowerCase());
      }
    }
  }

  const unique = Array.from(new Set(found));
  if (unique.length === 0) return null;
  return { emails: unique, primaryEmail: unique[0] };
}

async function resolveUserEmails(
  userId: string,
  sessionClaims: Record<string, unknown> | null | undefined
): Promise<{ emails: string[]; primaryEmail: string }> {
  // 1) Zero-latency path: read directly from verified Clerk session JWT claims if present
  const fromClaims = extractEmailsFromClaims(sessionClaims);
  if (fromClaims) return fromClaims;

  // 2) Short-lived in-memory cache avoids hitting Clerk Backend API on every 6s progress ping
  const now = Date.now();
  const cached = userEmailCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return { emails: cached.emails, primaryEmail: cached.primaryEmail };
  }

  // 3) Fallback: fetch once from Clerk Backend API and cache for 5 minutes
  const user = await currentUser();
  const emails = (user?.emailAddresses || [])
    .map((e) => e.emailAddress.trim().toLowerCase())
    .filter(Boolean);
  const primaryEmail =
    user?.primaryEmailAddress?.emailAddress?.trim().toLowerCase() ||
    emails[0] ||
    "";

  if (userEmailCache.size >= USER_EMAIL_CACHE_MAX) {
    const oldestKey = userEmailCache.keys().next().value;
    if (oldestKey) userEmailCache.delete(oldestKey);
  }
  userEmailCache.set(userId, {
    emails,
    primaryEmail,
    expiresAt: now + USER_EMAIL_CACHE_TTL_MS,
  });

  return { emails, primaryEmail };
}

export type ServerAuthResult =
  | { status: "ok"; user: AuthorizedUser }
  | { status: "unauthenticated" }
  | { status: "forbidden"; error: string }
  | { status: "misconfigured"; error: string };

/**
 * Shared Clerk + ALLOWED_EMAILS check usable in both Server Components and Route Handlers.
 */
export async function getServerAuthorizedUser(): Promise<ServerAuthResult> {
  if (!process.env.CLERK_SECRET_KEY) {
    if (process.env.NODE_ENV === "production") {
      return {
        status: "misconfigured",
        error: "Authentication is not configured on this server.",
      };
    }
    return {
      status: "ok",
      user: { userId: "local-dev", email: "local@dev" },
    };
  }

  const { userId, sessionClaims } = await auth();
  if (!userId) {
    return { status: "unauthenticated" };
  }

  const allowed = getAllowedEmails();
  const claimsObj = (sessionClaims ?? null) as Record<string, unknown> | null;

  if (allowed.size === 0) {
    const fromClaims = extractEmailsFromClaims(claimsObj);
    return {
      status: "ok",
      user: { userId, email: fromClaims?.primaryEmail || "" },
    };
  }

  const { emails, primaryEmail } = await resolveUserEmails(userId, claimsObj);
  const isAllowed = emails.some((e) => allowed.has(e));
  if (!isAllowed) {
    return {
      status: "forbidden",
      error: `Access restricted. ${primaryEmail || "This account"} is not on the invite allowlist.`,
    };
  }

  return {
    status: "ok",
    user: { userId, email: primaryEmail },
  };
}

/**
 * Enforces Clerk authentication + ALLOWED_EMAILS allowlist so strangers cannot
 * trigger Playwright extractions or burn Gemini API quota.
 */
export async function requireAuthorizedUser(): Promise<
  | { ok: true; user: AuthorizedUser }
  | { ok: false; response: NextResponse }
> {
  const result = await getServerAuthorizedUser();
  if (result.status === "ok") {
    return { ok: true, user: result.user };
  }
  if (result.status === "misconfigured") {
    return {
      ok: false,
      response: NextResponse.json({ error: result.error }, { status: 500 }),
    };
  }
  if (result.status === "unauthenticated") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please sign in to access Folio Voice." },
        { status: 401 }
      ),
    };
  }
  return {
    ok: false,
    response: NextResponse.json(
      { error: result.error, code: "EMAIL_NOT_ALLOWED" },
      { status: 403 }
    ),
  };
}

/**
 * Optional lightweight daily quota guard (uses Neon Postgres, zero Redis needed).
 */
export async function checkAndRecordUsage(
  userId: string,
  eventType: "extract" | "tts_section" | "voice_preview" | "resolve",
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
