"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SITE_AUTH_COOKIE,
  passwordsMatch,
  siteAuthCookieOptions,
  siteAuthToken,
  sitePassword,
} from "@/lib/site-auth";

export type UnlockState = { error: string | null };

export async function unlockSite(
  _previous: UnlockState,
  formData: FormData,
): Promise<UnlockState> {
  const password = sitePassword();
  if (!password) {
    return { error: "Password is not configured." };
  }

  const submitted = formData.get("password");
  if (typeof submitted !== "string" || !passwordsMatch(submitted, password)) {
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
