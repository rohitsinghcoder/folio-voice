/**
 * Downloads a media file even when hosted on a cross-origin CDN (e.g. Vercel Blob),
 * where the HTML `download` attribute on `<a>` is ignored by browsers.
 */
export async function downloadMediaFile(
  url: string,
  filename: string
): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
  } catch {
    // Graceful fallback if CORS blocks fetch
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
