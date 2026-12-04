import * as fs from "node:fs";
import * as path from "node:path";
import { del, put } from "@vercel/blob";

export function isCloudBlobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/**
 * Upload an image or compressed audio buffer to Vercel Blob (production / cloud)
 * or fall back cleanly to local disk (offline dev).
 */
export async function uploadMediaBuffer(params: {
  cloudKey: string;
  localFilePath?: string;
  localServeUrl?: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const { cloudKey, localFilePath, localServeUrl, buffer, contentType } = params;

  if (isCloudBlobEnabled()) {
    const blob = await put(cloudKey, buffer, {
      access: "public",
      contentType,
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 31536000,
    });
    return blob.url;
  }

  if (localFilePath && localServeUrl) {
    const dir = path.dirname(localFilePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(localFilePath, buffer);
    return localServeUrl;
  }

  throw new Error(
    "Neither BLOB_READ_WRITE_TOKEN nor local fallback path is configured."
  );
}

export async function deleteCloudMediaUrls(urls: string[]): Promise<void> {
  if (!isCloudBlobEnabled()) return;
  const blobUrls = urls.filter((u) => /^https?:\/\//i.test(u));
  if (blobUrls.length === 0) return;
  try {
    await del(blobUrls);
  } catch (err) {
    console.warn(
      "[media-storage] Non-fatal blob cleanup error:",
      err instanceof Error ? err.message : err
    );
  }
}
