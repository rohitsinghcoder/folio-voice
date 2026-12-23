const HTTP_URL_REGEX = /^https?:\/\/[^\s<>"']+$/i;
const INLINE_URL_REGEX = /https?:\/\/[^\s<>"']+/i;
const BARE_DOMAIN_REGEX =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}(?::\d{2,5})?(?:[/?#][^\s]*)?$/i;

export const PASTED_TEXT_DOMAIN = "Pasted text";
export const PASTED_TEXT_URL_PREFIX = "folio://text/";

export function isHttpUrl(value: string | undefined | null): boolean {
  if (!value) return false;
  return HTTP_URL_REGEX.test(value.trim());
}

export function isPastedTextUrl(value: string | undefined | null): boolean {
  if (!value) return false;
  return value.startsWith(PASTED_TEXT_URL_PREFIX);
}

/**
 * Distinguishes a pasted URL (or short share snippet containing a link)
 * from pasted prose/article text.
 */
export function extractLinkInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (HTTP_URL_REGEX.test(trimmed)) {
    return trimmed;
  }

  // Single token bare domain like "anthropic.com/research"
  if (!/\s/.test(trimmed) && BARE_DOMAIN_REGEX.test(trimmed)) {
    return `https://${trimmed}`;
  }

  // Short single-line share text carrying an explicit http(s) URL (e.g. from X / browsers)
  if (!trimmed.includes("\n") && trimmed.length <= 260) {
    const match = trimmed.match(INLINE_URL_REGEX);
    if (match) {
      let value = match[0].replace(/[.,;:!?]+$/, "");
      while (
        value.endsWith(")") &&
        value.split(")").length > value.split("(").length
      ) {
        value = value.slice(0, -1);
      }
      return value;
    }
  }

  return null;
}
