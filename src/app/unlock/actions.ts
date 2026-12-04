"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  SITE_AUTH_COOKIE,
  passwordsMatch,
  siteAuthCookieOptions,
  siteAuthToken,
  sitePassword,
} from "@/lib/site-auth";

const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_MS = 15 * 60_000;

export type UnlockState = { error: string | null };

export async function unlockSite(
  _previous: UnlockState,
  formData: FormData,
): Promise<UnlockState> {
  const password = sitePassword();
  if (!password) {
    return { error: "Password is not configured." };
  }

  const headerStore = await headers();
  if (
    !rateLimit(
      `unlock:${clientIp(headerStore)}`,
      ATTEMPT_LIMIT,
      ATTEMPT_WINDOW_MS,
    )
  ) {
    return { error: "Too many attempts. Try again in a few minutes." };
  }

  const honeypot = formData.get("website");
  if (typeof honeypot === "string" && honeypot.trim().length > 0) {
    return { error: "Wrong password." };
  }

  const submitted = formData.get("password");
  if (
    typeof submitted !== "string" ||
    submitted.length > 200 ||
    !passwordsMatch(submitted, password)
  ) {
    return { error: "Wrong password." };
  }

  const cookieStore = await cookies();
  cookieStore.set(
    SITE_AUTH_COOKIE,
    siteAuthToken(password),
    siteAuthCookieOptions(),
  );
  redirect("/");
}
