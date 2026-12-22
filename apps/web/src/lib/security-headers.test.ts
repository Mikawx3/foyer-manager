import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../../../..");

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const vercel = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8")) as VercelConfig;
const headers = vercel.headers[0]?.headers ?? [];

describe("security headers", () => {
  it("are the same on Vercel and on a self-hosted nginx", () => {
    const nginx = readFileSync(path.join(root, "docker/security-headers.conf"), "utf8")
      .split("\n")
      .filter((line) => line.startsWith("add_header"));
    expect(nginx).toEqual(headers.map(({ key, value }) => `add_header ${key} "${value}" always;`));
  });

  it("forbid inline scripts and framing", () => {
    const csp = headers.find((item) => item.key === "Content-Security-Policy")?.value ?? "";
    const scripts = csp.split("; ").find((item) => item.startsWith("script-src"));
    expect(scripts).toBeDefined();
    expect(scripts).not.toMatch(/unsafe|\*|data:/);
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
