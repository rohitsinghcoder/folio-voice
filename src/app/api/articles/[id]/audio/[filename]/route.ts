import * as fs from "node:fs";
import * as path from "node:path";
import { NextResponse } from "next/server";
import { getAudioDir } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; filename: string }> }
) {
  const { id, filename } = await context.params;
  const safeName = path.basename(filename);
  const filePath = path.join(getAudioDir(id), safeName);

  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Audio not found" }, { status: 404 });
  }

  const contentType = safeName.endsWith(".m4a") ? "audio/mp4" : "audio/wav";
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Number.parseInt(match[1], 10);
      const end = match[2]
        ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
        : fileSize - 1;
      const chunkSize = end - start + 1;

      const fd = fs.openSync(filePath, "r");
      const chunk = Buffer.alloc(chunkSize);
      try {
        fs.readSync(fd, chunk, 0, chunkSize, start);
      } finally {
        fs.closeSync(fd);
      }

      return new NextResponse(chunk, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunkSize),
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }
  }

  const buffer = fs.readFileSync(filePath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
