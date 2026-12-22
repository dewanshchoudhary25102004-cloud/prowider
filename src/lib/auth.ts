import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";

const ADMIN_COOKIE_NAME = "prowider_admin_session";

function getAdminSecret(): string {
  return process.env.ADMIN_TEST_KEY || "prowider-admin-2026";
}

function getSigningKey(): string {
  return process.env.WEBHOOK_SECRET || "prowider-webhook-secret-change-in-production";
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminKey(candidate: string | null | undefined): boolean {
  if (!candidate) return false;
  return timingSafeStringEqual(candidate.trim(), getAdminSecret());
}

export function createAdminSessionToken(): string {
  const issuedAt = Date.now().toString();
  const sig = crypto
    .createHmac("sha256", getSigningKey())
    .update(`admin:${issuedAt}:${getAdminSecret()}`)
    .digest("hex");
  return `${issuedAt}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [issuedAt, sig] = parts;
  if (!issuedAt || !sig) return false;
  const ageMs = Date.now() - Number(issuedAt);
  if (Number.isNaN(ageMs) || ageMs < 0 || ageMs > 24 * 60 * 60 * 1000) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", getSigningKey())
    .update(`admin:${issuedAt}:${getAdminSecret()}`)
    .digest("hex");
  return timingSafeStringEqual(sig, expected);
}

export async function isAuthorizedAdminRequest(req?: NextRequest): Promise<boolean> {
  if (req) {
    const headerKey = req.headers.get("x-admin-key");
    if (verifyAdminKey(headerKey)) {
      return true;
    }
    const reqCookie = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
    if (verifyAdminSessionToken(reqCookie)) {
      return true;
    }
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}

export { ADMIN_COOKIE_NAME };
