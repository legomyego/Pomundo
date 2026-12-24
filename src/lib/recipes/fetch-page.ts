import { lookup as resolve } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

// Runs on the server. The address comes from a user, so it must not lead into the network of the server:
// only http(s) on the usual ports, and the address is checked at the moment of the connection, so that a name
// cannot be pointed somewhere else after the check.

const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;
const USER_AGENT = "Mozilla/5.0 (compatible; Pomona/0.1)";

export class PageError extends Error {
  /** refused = the site does not let programs in. */
  constructor(readonly reason: "invalid" | "refused" | "unavailable") {
    super(`Recipe page: ${reason}`);
  }
}

const closed = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) closed.addSubnet(net, bits, "ipv4"); // prettier-ignore

/** Of IPv6 only the addresses of the public internet, without those that wrap an IPv4 address. */
const open6 = new BlockList();
open6.addSubnet("2000::", 3, "ipv6");
const wrapped6 = new BlockList();
for (const [net, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
] as const) {
  wrapped6.addSubnet(net, bits, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return !closed.check(address, "ipv4");
  return kind === 6 && open6.check(address, "ipv6") && !wrapped6.check(address, "ipv6");
}

export function parsePageUrl(text: string): URL | null {
  const trimmed = text.trim();
  if (trimmed.length > 2000) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.port || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? !isPublicAddress(host) : !host.includes(".")) return null;
  url.hash = "";
  return url;
}

const safeLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const [first] = addresses;
    if (!first || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new PageError("invalid"), "", 0);
    }
    if (options.all) callback(null, addresses);
    else callback(null, first.address, first.family);
  });
};

function open(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((done, fail) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        lookup: safeLookup,
        signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "ru,lv;q=0.8,en;q=0.7",
          "Accept-Encoding": "gzip, br, deflate",
        },
      },
      done,
    );
    request.on("error", fail);
    request.end();
  });
}

async function readBody(response: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new PageError("unavailable");
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  const limit = { maxOutputLength: MAX_BYTES };
  switch (response.headers["content-encoding"]) {
    case "gzip":
      return gunzipSync(body, limit);
    case "br":
      return brotliDecompressSync(body, limit);
    case "deflate":
      return inflateSync(body, limit);
    default:
      return body;
  }
}

/** Older Russian sites are in windows-1251 and say so in the header or in the page. */
export function decodePage(body: Buffer, contentType: string): string {
  const inPage = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(body.subarray(0, 4096).toString("latin1"));
  const charset = /charset\s*=\s*"?([\w-]+)/i.exec(contentType)?.[1] ?? inPage?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

export async function fetchPage(address: URL): Promise<string> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = address;
  try {
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      const response = await open(url, signal);
      const { statusCode = 0, headers } = response;
      if (statusCode >= 300 && statusCode < 400 && headers.location) {
        response.destroy();
        const next = parsePageUrl(new URL(headers.location, url).href);
        if (!next) throw new PageError("invalid");
        url = next;
        continue;
      }
      if (statusCode !== 200) {
        response.destroy();
        throw new PageError([401, 403, 429, 503].includes(statusCode) ? "refused" : "unavailable");
      }
      return decodePage(await readBody(response), headers["content-type"] ?? "");
    }
  } catch (e) {
    throw e instanceof PageError ? e : new PageError("unavailable");
  }
  throw new PageError("unavailable");
}
