import { isIP } from "node:net";
import { RetrievalError } from "./types.ts";
const PRIVATE_NAMES =
  /(?:^|\.)(?:localhost|local|internal|intranet|home|lan|corp|test|invalid|onion|example|arpa)$/i;
/** Canonicalize web URLs before storing or displaying; arbitrary user URLs still need DNS and pinned transport. */
export function publicUrl(input: unknown): URL {
  if (
    typeof input !== "string" ||
    input.length > 2048 ||
    /[\u0000-\u0020\u007f\\]/.test(input)
  )
    throw new RetrievalError("UNSAFE_URL");
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new RetrievalError("UNSAFE_URL");
  }
  const host = url.hostname.toLowerCase();
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    !host.includes(".") ||
    host.endsWith(".") ||
    isIP(host.replace(/^\[|\]$/g, "")) ||
    PRIVATE_NAMES.test(host)
  )
    throw new RetrievalError("UNSAFE_URL");
  url.hash = "";
  return url;
}
export function canonicalUrl(input: unknown): string | null {
  try {
    const url = publicUrl(input);
    for (const key of [...url.searchParams.keys()])
      if (/^(?:utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key))
        url.searchParams.delete(key);
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}
/** Only public IPv4 addresses are dialled, with all resolved IPv4 records checked. Fail closed for special use. */
export function publicIPv4(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split(".").map(Number);
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}
