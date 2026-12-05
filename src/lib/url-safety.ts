/**
 * Shared SSRF protection & tracker-blocking helpers.
 * Pure JS/TS (zero Node built-ins) so both Next.js and the Cloudflare Worker can import it.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "instance-data",
]);

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".home.arpa",
  ".lan",
  ".corp",
  ".intranet",
];

const TRACKER_DOMAINS = [
  "google-analytics.com",
  "googletagmanager.com",
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "connect.facebook.net",
  "facebook.com/tr",
  "analytics.tiktok.com",
  "hotjar.com",
  "segment.com",
  "segment.io",
  "mixpanel.com",
  "mxpnl.com",
  "sentry.io",
  "sentry-cdn.com",
  "intercom.io",
  "intercomcdn.com",
  "hs-scripts.com",
  "hs-analytics.net",
  "hs-banner.com",
  "clarity.ms",
  "plausible.io",
  "posthog.com",
  "fullstory.com",
  "bat.bing.com",
  "ads.linkedin.com",
  "snap.licdn.com",
  "ads-twitter.com",
  "amplitude.com",
  "heapanalytics.com",
  "datadoghq-browser-agent.com",
  "newrelic.com",
  "nr-data.net",
  "cookiebot.com",
  "cookielaw.org",
  "onetrust.com",
  "quantserve.com",
  "scorecardresearch.com",
  "chartbeat.com",
  "chartbeat.net",
  "optimizely.com",
];

function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const octets = parseIpv4(ip);
  if (!octets) return false;
  const [a, b, c] = octets;

  // 0.0.0.0/8 (this host/network)
  if (a === 0) return true;
  // 10.0.0.0/8 (RFC1918)
  if (a === 10) return true;
  // 100.64.0.0/10 (CGNAT / Tailscale)
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (a === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 (RFC1918)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.0.0.0/24, 192.0.2.0/24 (IETF / TEST-NET-1)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 168) return true;
  // 198.18.0.0/15 (benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true;
  // 198.51.100.0/24 (TEST-NET-2)
  if (a === 198 && b === 51 && c === 100) return true;
  // 203.0.113.0/24 (TEST-NET-3)
  if (a === 203 && b === 0 && c === 113) return true;
  // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved / broadcast)
  if (a >= 224) return true;

  return false;
}

export function isPrivateOrReservedIpv6(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!ip.includes(":")) return false;

  // Unspecified (::) and loopback (::1)
  if (ip === "::" || ip === "::1" || ip === "0:0:0:0:0:0:0:0" || ip === "0:0:0:0:0:0:0:1") {
    return true;
  }

  // IPv4-mapped IPv6: ::ffff:a.b.c.d or ::ffff:xxxx:yyyy
  const mappedDotted = ip.match(/^(?:0+:){0,5}ffff:(\d+\.\d+\.\d+\.\d+)$/i) ||
    ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mappedDotted) {
    return isPrivateOrReservedIpv4(mappedDotted[1]);
  }
  const mappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1], 16);
    const lo = Number.parseInt(mappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateOrReservedIpv4(ipv4);
  }

  // Expand first hextet for prefix checks
  const firstHextetStr = ip.split(":")[0];
  if (firstHextetStr) {
    const first = Number.parseInt(firstHextetStr, 16);
    if (Number.isFinite(first)) {
      // fc00::/7 (Unique Local Address)
      if ((first & 0xfe00) === 0xfc00) return true;
      // fe80::/10 (Link-Local)
      if ((first & 0xffc0) === 0xfe80) return true;
      // fec0::/10 (Deprecated Site-Local)
      if ((first & 0xffc0) === 0xfec0) return true;
      // ff00::/8 (Multicast)
      if ((first & 0xff00) === 0xff00) return true;
      // 0100::/64 (Discard-Only)
      if (first === 0x0100) return true;
    }
  }

  // 2001:db8::/32 (Documentation)
  if (ip.startsWith("2001:db8:") || ip.startsWith("2001:0db8:")) return true;

  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, "").trim();
  if (parseIpv4(cleaned)) return isPrivateOrReservedIpv4(cleaned);
  if (cleaned.includes(":")) return isPrivateOrReservedIpv6(cleaned);
  return false;
}

/**
 * Synchronous static validation of a target URL (safe for Cloudflare Workers & browsers).
 * Blocks non-HTTP(S) schemes, credentials, localhost/internal hostnames, and private/reserved IPs.
 */
export function assertSafePublicHttpUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new Error("Please provide a valid HTTP(S) URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid URL format.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) {
    throw new Error("URL is missing a hostname.");
  }

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new Error("Access to local or internal hosts is not allowed.");
  }

  for (const suffix of BLOCKED_HOST_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      throw new Error("Access to internal network hostnames is not allowed.");
    }
  }

  // Reject bare IPv4/IPv6 private/reserved literals
  const stripped = hostname.replace(/^\[|\]$/g, "");
  if (parseIpv4(stripped)) {
    if (isPrivateOrReservedIpv4(stripped)) {
      throw new Error("Access to private or reserved IP addresses is not allowed.");
    }
    return parsed;
  }

  if (stripped.includes(":")) {
    if (isPrivateOrReservedIpv6(stripped)) {
      throw new Error("Access to private or reserved IPv6 addresses is not allowed.");
    }
    return parsed;
  }

  // Reject single-label hostnames (e.g., http://redis:6379, http://internal-api/)
  if (!hostname.includes(".")) {
    throw new Error("Please provide a fully-qualified public domain name.");
  }

  return parsed;
}

export function isSafeSubresourceUrl(rawUrl: string): boolean {
  if (rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) {
    return true;
  }
  try {
    assertSafePublicHttpUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

export function isBlockedTrackerUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    for (const domain of TRACKER_DOMAINS) {
      if (domain.includes("/")) {
        if (`${host}${u.pathname}`.includes(domain)) return true;
      } else if (host === domain || host.endsWith(`.${domain}`)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
