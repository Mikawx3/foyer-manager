import type { CompleteBankConnectionPayload } from "@foyer/types";

/** Reads what the bank sent back. It sits in the URL fragment, which browsers never send out. */
export function parseBankCallback(hash: string): CompleteBankConnectionPayload {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const result: CompleteBankConnectionPayload = {};
  for (const name of ["state", "code", "error"] as const) {
    const value = params.get(name);
    if (value) {
      result[name] = value;
    }
  }
  return result;
}
