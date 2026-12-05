import * as dns from "node:dns/promises";
import { assertSafePublicHttpUrl, isPrivateOrReservedIp } from "./url-safety";

/**
 * Full Node.js SSRF guard: performs static URL validation AND resolves DNS records
 * to ensure the hostname doesn't resolve to loopback, RFC1918, link-local, or cloud metadata IPs.
 */
export async function assertSafePublicUrlWithDns(rawUrl: string): Promise<URL> {
  const parsed = assertSafePublicHttpUrl(rawUrl);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");

  // If already a public IP literal, static validation already checked it
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname) || hostname.includes(":")) {
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve domain "${hostname}". Please check the URL.`);
  }

  if (addresses.length === 0) {
    throw new Error(`Domain "${hostname}" has no DNS records.`);
  }

  for (const { address } of addresses) {
    if (isPrivateOrReservedIp(address)) {
      throw new Error(
        "This URL resolves to a private or internal IP address and cannot be fetched."
      );
    }
  }

  return parsed;
}
