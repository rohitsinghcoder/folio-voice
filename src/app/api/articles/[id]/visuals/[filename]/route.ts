import * as fs from "node:fs";
import * as path from "node:path";
import { NextResponse } from "next/server";
import { getVisualsDir } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; filename: string }> }
) {
  const { id, filename } = await context.params;
  const safeName = path.basename(filename);
  const filePath = path.join(getVisualsDir(id), safeName);

  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Visual not found" }, { status: 404 });
  }

  const buffer = fs.readFileSync(filePath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(buffer.length),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
