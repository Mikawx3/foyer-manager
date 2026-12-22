import { SignJWT, jwtVerify } from "jose";

const PURPOSE = "bank-connect";

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }
  return new TextEncoder().encode(secret);
}

/**
 * The `state` sent to the bank and echoed back on the callback. Signed, short-lived
 * and bound to one pending connection, so a forged callback cannot attach a bank.
 */
export async function signBankState(connectionId: string): Promise<string> {
  return new SignJWT({ purpose: PURPOSE, connectionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(getSecret());
}

export async function verifyBankState(state: string): Promise<string> {
  const { payload } = await jwtVerify(state, getSecret(), { algorithms: ["HS256"] });
  if (payload.purpose !== PURPOSE || typeof payload.connectionId !== "string") {
    throw new Error("Invalid bank state");
  }
  return payload.connectionId;
}
