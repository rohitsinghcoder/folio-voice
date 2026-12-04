import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";

const execFileAsync = promisify(execFile);

export interface EncodedAudio {
  buffer: Buffer;
  mimeType: "audio/mp4" | "audio/wav";
  ext: "m4a" | "wav";
}

function resolveFfmpegBinary(): string | null {
  if (ffmpegPath && fs.existsSync(ffmpegPath)) {
    return ffmpegPath;
  }
  // Handle Next.js server output tracing path variations if needed
  const candidate = path.join(
    process.cwd(),
    "node_modules",
    "ffmpeg-static",
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
  );
  if (fs.existsSync(candidate)) return candidate;
  return null;
}

/**
 * Transcodes 24kHz mono WAV (~2.88 MB/min) -> 64kbps mono AAC-LC M4A (~0.48 MB/min, 6x smaller)
 * with `-movflags +faststart` so the MP4 moov seek table sits at byte 0 for instant millisecond seeking.
 * Gracefully falls back to original WAV if ffmpeg binary isn't available.
 */
export async function encodeWavToM4a(wavBuffer: Buffer): Promise<EncodedAudio> {
  const bin = resolveFfmpegBinary();
  if (!bin) {
    return { buffer: wavBuffer, mimeType: "audio/wav", ext: "wav" };
  }

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `fv-in-${stamp}.wav`);
  const outPath = path.join(os.tmpdir(), `fv-out-${stamp}.m4a`);

  try {
    fs.writeFileSync(inPath, wavBuffer);
    await execFileAsync(
      bin,
      [
        "-y",
        "-i",
        inPath,
        "-c:a",
        "aac",
        "-b:a",
        "64k",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-movflags",
        "+faststart",
        outPath,
      ],
      { timeout: 60000 }
    );

    const m4aBuffer = fs.readFileSync(outPath);
    if (m4aBuffer.length > 0) {
      return { buffer: m4aBuffer, mimeType: "audio/mp4", ext: "m4a" };
    }
    return { buffer: wavBuffer, mimeType: "audio/wav", ext: "wav" };
  } catch (err) {
    console.warn(
      "[audio-encode] FFmpeg M4A transcode failed, falling back to WAV:",
      err instanceof Error ? err.message : err
    );
    return { buffer: wavBuffer, mimeType: "audio/wav", ext: "wav" };
  } finally {
    try {
      if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
    } catch {}
    try {
      if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    } catch {}
  }
}
