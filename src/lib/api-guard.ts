import "server-only";

import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { SITE_AUTH_COOKIE, isSiteAuthed } from "@/lib/site-auth";

const MINUTE = 60_000;

export async function guardApi(
  bucket: string,
  limit: number,
  windowMs = MINUTE,
  limitedMessage = "Too many requests. Wait a minute and try again.",
): Promise<NextResponse | null> {
  const cookieStore = await cookies();
  if (!isSiteAuthed(cookieStore.get(SITE_AUTH_COOKIE)?.value)) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const headerStore = await headers();
  if (!rateLimit(`${bucket}:${clientIp(headerStore)}`, limit, windowMs)) {
    return NextResponse.json(
      { error: limitedMessage },
      { status: 429 },
    );
  }
  return null;
}
