import { SignJWT, jwtVerify } from "jose";

export interface JwtPayload {
  userId: string;
  /** Must match the user's current `sessionVersion`; tokens issued before it existed count as 0. */
  sessionVersion?: number;
}

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }
  return new TextEncoder().encode(secret);
}

function getExpiresIn(): string {
  return process.env.JWT_EXPIRES_IN ?? "7d";
}

export async function signToken(payload: JwtPayload, expiresIn?: string): Promise<string> {
  return new SignJWT({ userId: payload.userId, sv: payload.sessionVersion ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn ?? getExpiresIn())
    .sign(getSecret());
}

export async function verifyToken(token: string): Promise<JwtPayload> {
  const { payload } = await jwtVerify(token, getSecret(), { algorithms: ["HS256"] });
  const userId = payload.userId;
  if (typeof userId !== "string" || userId.length === 0) {
    throw new Error("Invalid token payload");
  }
  return { userId, sessionVersion: typeof payload.sv === "number" ? payload.sv : 0 };
}
