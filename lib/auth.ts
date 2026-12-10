import crypto from "node:crypto";

export const ADMIN_COOKIE = "bbm_admin";

export function expectedPin(): string {
  const pin = process.env.ADMIN_PIN;
  if (pin === undefined || pin === "") return "1911";
  return pin;
}

export function pinMatches(input: unknown): boolean {
  if (typeof input !== "string") return false;
  const actual = crypto.createHash("sha256").update(input, "utf8").digest();
  const expected = crypto.createHash("sha256").update(expectedPin(), "utf8").digest();
  return crypto.timingSafeEqual(actual, expected);
}

function sessionSecret(): string {
  return process.env.ADMIN_SECRET || `bbm-oxygen:${expectedPin()}`;
}

export function issueSessionToken(): string {
  return crypto.createHmac("sha256", sessionSecret()).update("bbm-admin-session-v1").digest("hex");
}

export function sessionTokenMatches(token: unknown): boolean {
  if (typeof token !== "string") return false;
  const expected = issueSessionToken();
  if (token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) === name) return trimmed.slice(eq + 1);
  }
  return null;
}

export function isAdminRequest(request: Request): boolean {
  return sessionTokenMatches(readCookie(request.headers.get("cookie"), ADMIN_COOKIE));
}

export function adminCookie(token: string, secure: boolean, maxAge: number): string {
  const parts = [
    `${ADMIN_COOKIE}=${token}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Strict",
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
