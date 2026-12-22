import type { Context } from "hono";
import { isIPv6 } from "node:net";

/** One IPv6 customer owns a whole /64: count it as one address. */
function ipv6Prefix(ip: string): string {
  const [head = "", tail = ""] = ip.split("::");
  const left = head.split(":").filter(Boolean);
  const right = tail.split(":").filter(Boolean);
  const groups = ip.includes("::")
    ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((group) => group.toLowerCase().replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/**
 * The address that opened the connection. Vercel sets its own header, which a client
 * cannot forge. Elsewhere, only the last `X-Forwarded-For` entry was written by our proxy.
 */
export function clientIp(c: Context): string {
  const raw =
    process.env.VERCEL === "1"
      ? (c.req.header("x-vercel-forwarded-for")?.split(",")[0] ?? c.req.header("x-real-ip"))
      : c.req.header("x-forwarded-for")?.split(",").at(-1);
  const ip = raw?.trim() ?? "";
  if (ip.length === 0) {
    return "unknown";
  }
  return isIPv6(ip) && !ip.includes(".") ? ipv6Prefix(ip) : ip;
}
