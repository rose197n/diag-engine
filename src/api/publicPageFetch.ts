import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 10_000;

const NON_PUBLIC_IPV4_RANGES: ReadonlyArray<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

export class UnsafePageUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafePageUrlError";
  }
}

export class PublicPageFetchError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PublicPageFetchError";
  }
}

function ipv4Value(address: string): number {
  return address.split(".").reduce((value, part) => ((value << 8) | Number(part)) >>> 0, 0);
}

function inRange(address: string, network: string, prefix: number): boolean {
  const shift = 32 - prefix;
  return Math.floor(ipv4Value(address) / 2 ** shift) === Math.floor(ipv4Value(network) / 2 ** shift);
}

function isPublicIpv4(address: string): boolean {
  return isIP(address) === 4 && !NON_PUBLIC_IPV4_RANGES.some(([network, prefix]) => inRange(address, network, prefix));
}

export function validatePublicPageUrl(value: unknown): URL {
  if (typeof value !== "string" || value.length === 0) throw new UnsafePageUrlError("URL must be a non-empty string.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafePageUrlError("URL is malformed.");
  }
  if (url.protocol !== "https:") throw new UnsafePageUrlError("Only HTTPS page URLs are supported.");
  if (url.username || url.password) throw new UnsafePageUrlError("URLs containing credentials are not supported.");
  if (url.port && url.port !== "443") throw new UnsafePageUrlError("Only the standard HTTPS port is supported.");
  const hostname = url.hostname.toLowerCase();
  if (isIP(hostname) !== 0 || !hostname.includes(".")) throw new UnsafePageUrlError("A public DNS hostname is required.");
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new UnsafePageUrlError("Local and internal hostnames are not supported.");
  }
  return url;
}

async function resolvePublicIpv4(hostname: string): Promise<string> {
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname, { all: true, family: 4, verbatim: true });
  } catch (cause) {
    throw new PublicPageFetchError("Page host DNS lookup failed.", { cause });
  }
  const addresses = [...new Set(records.map((record) => record.address).filter(isPublicIpv4))].sort();
  if (addresses.length === 0) throw new UnsafePageUrlError("Page host does not resolve to a public IPv4 address.");
  return addresses[0];
}

interface PinnedResponse {
  status: number;
  location?: string;
  contentType: string;
  body: Buffer;
}

function requestPinned(url: URL, address: string): Promise<PinnedResponse> {
  return new Promise((resolve, reject) => {
    const request = httpsRequest(url, {
      method: "GET",
      headers: { Accept: "text/html,application/xhtml+xml" },
      lookup: (_hostname, options, callback) =>
  options.all
    ? callback(null, [{ address, family: 4 }])
    : callback(null, address, 4),
      servername: url.hostname,
      timeout: REQUEST_TIMEOUT_MS,
      maxHeaderSize: 16 * 1024,
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (value: Buffer | string) => {
        const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
        size += chunk.length;
        if (size > MAX_RESPONSE_BYTES) {
          request.destroy(new PublicPageFetchError("Page response exceeds the configured size limit."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({
        status: response.statusCode ?? 502,
        ...(typeof response.headers.location === "string" ? { location: response.headers.location } : {}),
        contentType: typeof response.headers["content-type"] === "string" ? response.headers["content-type"] : "",
        body: Buffer.concat(chunks),
      }));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new PublicPageFetchError("Page request timed out.")));
    request.on("error", (cause) => reject(cause instanceof PublicPageFetchError
      ? cause
      : new PublicPageFetchError("Page request failed.", { cause })));
    request.end();
  });
}

export async function fetchPublicPage(input: RequestInfo | URL): Promise<Response> {
  let current = validatePublicPageUrl(String(input));
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
    const address = await resolvePublicIpv4(current.hostname);
    const result = await requestPinned(current, address);
    if ([301, 302, 303, 307, 308].includes(result.status)) {
      if (!result.location) throw new PublicPageFetchError("Page redirect is missing a Location header.");
      if (redirect === MAX_REDIRECTS) throw new PublicPageFetchError("Page exceeded the redirect limit.");
      let next: URL;
      try {
        next = new URL(result.location, current);
      } catch (cause) {
        throw new PublicPageFetchError("Page redirect URL is malformed.", { cause });
      }
      current = validatePublicPageUrl(next.href);
      continue;
    }
    if (result.status < 200 || result.status >= 300) {
      throw new PublicPageFetchError(`Page server returned HTTP ${result.status}.`);
    }
    if (!/^text\/(html|xhtml\+xml)(?:\s*;|$)/i.test(result.contentType)) {
      throw new PublicPageFetchError("Page response is not HTML.");
    }
    return new Response(result.body.toString("utf8"), { status: result.status, headers: { "content-type": result.contentType } });
  }
  throw new PublicPageFetchError("Page exceeded the redirect limit.");
}
