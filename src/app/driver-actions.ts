"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import type { Driver, DriverInput } from "@/lib/driver";
import { parseDriverInput } from "@/lib/driver-input";
import { createDriver, deleteDriver, updateDriver } from "@/lib/drivers";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { SITE_AUTH_COOKIE, isSiteAuthed } from "@/lib/site-auth";

export type DriverMutation =
  | { ok: true; driver: Driver }
  | { ok: false; error: string };

export type DriverRemoval = { ok: true } | { ok: false; error: string };

async function guardDriverWrite(): Promise<string | null> {
  const cookieStore = await cookies();
  if (!isSiteAuthed(cookieStore.get(SITE_AUTH_COOKIE)?.value)) {
    return "Sign in required.";
  }

  const headerStore = await headers();
  if (!rateLimit(`drivers-write:${clientIp(headerStore)}`, 30, 60_000)) {
    return "Too many requests. Wait a minute and try again.";
  }

  return null;
}

export async function saveDriverRecord(
  input: DriverInput,
  id?: string,
): Promise<DriverMutation> {
  const denied = await guardDriverWrite();
  if (denied) return { ok: false, error: denied };

  const parsed = parseDriverInput(input);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  try {
    const driver = id
      ? await updateDriver(id, parsed.input)
      : await createDriver(parsed.input);
    if (!driver) return { ok: false, error: "Driver not found." };
    revalidatePath("/");
    return { ok: true, driver };
  } catch (caught) {
    return {
      ok: false,
      error: caught instanceof Error ? caught.message : "Could not save the driver.",
    };
  }
}

export async function removeDriverRecord(id: string): Promise<DriverRemoval> {
  const denied = await guardDriverWrite();
  if (denied) return { ok: false, error: denied };

  if (!id) return { ok: false, error: "Driver not found." };

  try {
    const removed = await deleteDriver(id);
    if (!removed) return { ok: false, error: "Driver not found." };
    revalidatePath("/");
    return { ok: true };
  } catch (caught) {
    return {
      ok: false,
      error:
        caught instanceof Error ? caught.message : "Could not remove the driver.",
    };
  }
}
