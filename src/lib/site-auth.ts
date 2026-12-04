import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export const SITE_AUTH_COOKIE = "site_auth";

const TOKEN_PAYLOAD = "site-auth-v1";
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;

export function sitePassword(): string | null {
  const password = process.env.SITE_PASSWORD?.trim() ?? "";
  return password.length > 0 ? password : null;
}

export function siteAuthToken(password: string): string {
  return createHmac("sha256", password).update(TOKEN_PAYLOAD).digest("hex");
}

export function siteAuthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: THIRTY_DAYS_SECONDS,
  };
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function passwordsMatch(submitted: string, expected: string): boolean {
  return safeEqual(submitted, expected);
}

export function isSiteAuthed(token: string | undefined): boolean {
  const password = sitePassword();
  if (!password || !token) return false;
  return safeEqual(token, siteAuthToken(password));
}
