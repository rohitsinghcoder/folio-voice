import * as fs from "node:fs";
import * as path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/lib/auth";
import { getAudioDir } from "@/lib/cache";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; filename: string }> }
) {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) return authResult.response;

  const { id, filename } = await context.params;
  const safeName = path.basename(filename);
  if (!safeName || !/\.(m4a|wav)$/i.test(safeName)) {
    return NextResponse.json({ error: "Invalid audio file" }, { status: 400 });
  }

  const filePath = path.join(getAudioDir(id, false), safeName);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Audio not found" }, { status: 404 });
  }

  const contentType = safeName.toLowerCase().endsWith(".m4a")
    ? "audio/mp4"
    : "audio/wav";
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = request.headers.get("range");

  if (range) {
    const match = range.match(/^bytes=(\d+)-(\d*)$/);
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const start = Number.parseInt(match[1], 10);
    const end = match[2]
      ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
      : fileSize - 1;

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= fileSize ||
      start > end
    ) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const nodeStream = fs.createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  }

  const nodeStream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
