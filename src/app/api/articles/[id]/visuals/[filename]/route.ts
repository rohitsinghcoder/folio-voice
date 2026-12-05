import * as fs from "node:fs";
import * as path from "node:path";
import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/lib/auth";
import { getVisualsDir } from "@/lib/cache";

export const runtime = "nodejs";

function getImageMimeType(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; filename: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  const { id, filename } = await context.params;
  const safeName = path.basename(filename);
  const contentType = getImageMimeType(safeName);
  if (!safeName || !contentType) {
    return NextResponse.json({ error: "Invalid visual file" }, { status: 400 });
  }

  const filePath = path.join(getVisualsDir(id, false), safeName);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Visual not found" }, { status: 404 });
  }

  const buffer = fs.readFileSync(filePath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buffer.length),
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
